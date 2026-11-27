import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { modifierTypes } from "#data/data-lists";
import { HardcoreChallenge } from "#data/challenge";
import { getGameMode } from "#app/game-mode";
import { GameModes } from "#enums/game-modes";
import { PersistentModifier } from "#modifiers/modifier";
import { getModifierType } from "#utils/modifier-utils";
import { GameManager } from "#test/framework/game-manager";
import * as MoveAi from "#utils/computer-partner-move-ai";
import * as Profiles from "#utils/computer-partner-profile";
import { inviteComputerPartnerToRun } from "#utils/computer-partner-run";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Mid-run CPU recruitment", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    game.scene.newBattle();
    game.scene.currentBattle.waveIndex = 113;
    game.scene.getPlayerParty(0).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 80));
    vi.spyOn(game.scene.gameData, "saveSystemLocal").mockImplementation(() => {});
  });

  function starter(
    speciesId: SpeciesId,
    moveset: Profiles.ComputerPartnerStarter["moveset"],
    evolveAtJoin = false,
  ): Profiles.ComputerPartnerStarter {
    return {
      speciesId,
      moveset,
      evolveAtJoin,
      shiny: false,
      variant: 0,
      formIndex: 0,
      abilityIndex: 0,
      passive: false,
      nature: Nature.MODEST,
      pokerus: false,
      ivs: [20, 20, 20, 20, 20, 20],
    };
  }

  it("uses level-appropriate moves for both the ace and evolved recruits without learning prompts", async () => {
    const starters = [
      starter(SpeciesId.LATIOS, [MoveId.STORED_POWER, MoveId.CONFUSION, MoveId.HELPING_HAND]),
      starter(SpeciesId.CATERPIE, [MoveId.TACKLE, MoveId.STRING_SHOT], true),
    ];
    vi.spyOn(Profiles, "createComputerPartnerStarter").mockReturnValue(starters);
    const learn = vi.spyOn(MoveAi, "chooseComputerPartnerMoveLearningDecision");
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await inviteComputerPartnerToRun("bianca_latias");
    const party = game.scene.getPlayerParty(1);
    expect(party.map(pokemon => pokemon.species.speciesId)).toEqual([SpeciesId.LATIOS, SpeciesId.BUTTERFREE]);
    expect(party.map(pokemon => pokemon.level)).toEqual([80, 80]);
    expect(party[0].computerPartnerAce).toBe(true);
    for (const [index, pokemon] of party.entries()) {
      const moves = pokemon.moveset.map(move => move.moveId);
      expect(moves).toHaveLength(4);
      expect(new Set(moves).size).toBe(4);
      expect(moves.some(move => !starters[index].moveset!.includes(move))).toBe(true);
      const legalMoves = [...starters[index].moveset!, ...pokemon.getLevelMoves(1, true, true).map(([, move]) => move)];
      expect(moves.every(move => legalMoves.includes(move))).toBe(true);
      expect(pokemon.moveset.every(move => move.ppUsed === 0)).toBe(true);
    }
    expect(learn.mock.calls.some(call => call[1].includes(MoveId.STORED_POWER))).toBe(true);
    expect(learn.mock.calls.every(call => call[4]?.profile?.key === "bianca_latias")).toBe(true);
    expect(queue.mock.calls.some(call => call[0] === "LearnMovePhase")).toBe(false);
    expect(game.scene.activePlayerIndex).toBe(0);
  });

  it("keeps recruitment owner-scoped when adding a second CPU", async () => {
    vi.spyOn(Profiles, "createComputerPartnerStarter").mockReturnValue([
      starter(SpeciesId.LATIOS, [MoveId.CONFUSION, MoveId.HELPING_HAND]),
    ]);
    const hostParty = game.scene.getPlayerParty(0).slice();
    await inviteComputerPartnerToRun("bianca_latias");
    const firstCpu = game.scene.getPlayerParty(1).slice();
    await inviteComputerPartnerToRun("bianca_latias");
    expect(game.scene.getPlayerParty(0)).toEqual(hostParty);
    expect(game.scene.getPlayerParty(1)).toEqual(firstCpu);
    expect(game.scene.getPlayerParty(2)).toHaveLength(1);
    expect(game.scene.getPlayerParty(2)[0]).not.toBe(firstCpu[0]);
    expect(game.scene.getPlayerParty(2)[0].moveset.map(move => move.moveId)).toEqual(
      firstCpu[0].moveset.map(move => move.moveId),
    );
  });

  it("copies only approved support stacks as independent items, leaving existing players untouched", async () => {
    const scene = game.scene;
    const ids = ["EXP_CHARM", "SUPER_EXP_CHARM", "GOLDEN_EXP_CHARM", "EXP_SHARE", "HEALING_CHARM",
      "BERRY_POUCH", "MEGA_BRACELET", "DYNAMAX_BAND", "TERA_ORB", "Z_RING"] as const;
    for (const id of [...ids, "SHINY_CHARM"] as const) {
      const item = getModifierType(modifierTypes[id]).newModifier() as PersistentModifier;
      item.stackCount = Math.min(3, item.getMaxStackCount());
      scene.getPlayerModifiers(0).push(item);
    }
    scene.setPlayerMoney(123, 0);
    vi.spyOn(Profiles, "createComputerPartnerStarter").mockReturnValue([starter(SpeciesId.EEVEE, [MoveId.TACKLE])]);
    await inviteComputerPartnerToRun("bianca_latias");
    const firstModifiers = [...scene.getPlayerModifiers(1)];
    const firstBag = JSON.stringify(scene.getPlayerBagMedicines(1));
    const firstMoney = scene.getPlayerMoney(1);
    await inviteComputerPartnerToRun("bianca_latias");
    for (const owner of [1, 2] as const) {
      expect(scene.getPlayerModifiers(owner).map(m => m.type.id)).toEqual([...ids]);
      for (const item of scene.getPlayerModifiers(owner)) {
        const original = scene.getPlayerModifiers(0).find(m => m.type.id === item.type.id)!;
        expect(item).not.toBe(original);
        expect(item.stackCount).toBe(original.stackCount);
      }
    }
    expect(scene.getPlayerMoney(0)).toBe(123);
    expect(scene.getPlayerModifiers(1)).toEqual(firstModifiers);
    expect(JSON.stringify(scene.getPlayerBagMedicines(1))).toBe(firstBag);
    expect(scene.getPlayerMoney(1)).toBe(firstMoney);
    expect(scene.getPlayerBagMedicines(0)).toEqual([]);
    scene.getPlayerModifiers(2)[0].stackCount--;
    expect(scene.getPlayerModifiers(0)[0].stackCount).toBe(3);
    expect(scene.getPlayerModifiers(1)[0].stackCount).toBe(3);
  });

  it.each([
    [2, "POTION", "REVIVE"],
    [51, "SUPER_POTION", "REVIVE"],
    [91, "HYPER_POTION", "MAX_REVIVE"],
    [121, "MAX_POTION", "MAX_REVIVE"],
    [200, "FULL_RESTORE", "MAX_REVIVE"],
  ])("provisions wave %i with capped, level-appropriate supplies", async (wave, heal, revive) => {
    const scene = game.scene;
    scene.currentBattle.waveIndex = wave as number;
    vi.spyOn(Profiles, "createComputerPartnerStarter").mockReturnValue([starter(SpeciesId.EEVEE, [MoveId.TACKLE])]);
    await inviteComputerPartnerToRun("bianca_latias");
    expect(scene.getPlayerBagMedicines(1)).toEqual([
      { typeId: heal, quantity: 2 }, { typeId: revive, quantity: 2 },
    ]);
    expect(scene.getPlayerMoney(1)).toBe(Math.max(scene.gameMode.getStartingMoney(), scene.getWaveMoneyAmount(6)));
  });

  it("does not give banned revives to Hardcore recruits", async () => {
    const scene = game.scene;
    scene.gameMode = getGameMode(GameModes.CHALLENGE);
    const hardcore = new HardcoreChallenge();
    hardcore.value = 1;
    scene.gameMode.challenges = [hardcore];
    vi.spyOn(Profiles, "createComputerPartnerStarter").mockReturnValue([starter(SpeciesId.EEVEE, [MoveId.TACKLE])]);
    await inviteComputerPartnerToRun("bianca_latias");
    expect(scene.getPlayerBagMedicines(1)).toEqual([{ typeId: "MAX_POTION", quantity: 2 }]);
  });
});
