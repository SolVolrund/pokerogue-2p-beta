import { Battle } from "#app/battle";
import { getGameMode } from "#app/game-mode";
import { modifierTypes } from "#data/data-lists";
import { JollyEncounterState } from "#data/jolly-encounters";
import { SeasonalEncounterState } from "#data/seasonal-encounters";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { GameModes } from "#enums/game-modes";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { Pokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import { JingleBellModifier } from "#modifiers/modifier";
import { DelibirdyEncounter, recruitJollyDelibird } from "#mystery-encounters/delibirdy-encounter";
import * as PokemonUtils from "#mystery-encounters/encounter-pokemon-utils";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { ModifierData } from "#system/modifier-data";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { canReturnJingleBell, getPlayerJingleBell, getJingleBellEncounterWeight } from "#utils/jingle-bell";
import { grantJollyVictoryGift } from "#utils/jolly-encounter-utils";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerIndex } from "#app/battle-scene";

describe("Jingle Bell", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.currentBattle = new Battle(game.scene.gameMode, {
      waveIndex: 52,
      battleType: BattleType.MYSTERY_ENCOUNTER,
      double: false,
    });
    game.scene.currentBattle.incrementTurn();
    game.scene.currentBattle.mysteryEncounter = new MysteryEncounter(DelibirdyEncounter);
    game.scene.seasonalEncounters = new SeasonalEncounterState({
      winter: new JollyEncounterState({ active: true, resolved: true }),
    });
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue(undefined);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => undefined);
    for (const owner of [0, 1, 2] as const) {
      game.scene.getPlayerParty(owner).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 35));
      game.scene.setPlayerMoney(0, owner);
    }
  });

  function giveBell(owner: PlayerIndex, bag = false): JingleBellModifier {
    const type = modifierTypes.JINGLE_BELL().withIdFromFunc(modifierTypes.JINGLE_BELL);
    const bell = new JingleBellModifier(type, bag ? -1 : game.scene.getPlayerParty(owner)[0].id);
    (bag ? game.scene.getPlayerBag(owner) : game.scene.getPlayerModifiers(owner)).push(bell);
    return bell;
  }

  it("adds Ice only while held, retains natural Ice and respects Haunted priority", () => {
    const pokemon = game.scene.getPlayerParty(0)[0];
    const bell = giveBell(0);
    expect(pokemon.isJolly()).toBe(true);
    expect(pokemon.getTypes()).toEqual([PokemonType.GRASS, PokemonType.POISON, PokemonType.ICE]);
    pokemon.setHaunted(true);
    expect(pokemon.isJolly()).toBe(false);
    expect(pokemon.getTypes()).not.toContain(PokemonType.ICE);
    pokemon.setHaunted(false);
    game.scene.removeModifier(bell, false, 0);
    expect(pokemon.isJolly()).toBe(false);
    expect(pokemon.getTypes()).not.toContain(PokemonType.ICE);
    const ice = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.DELIBIRD), 35);
    game.scene.getPlayerParty(0).push(ice);
    bell.pokemonId = ice.id;
    game.scene.getPlayerModifiers(0).push(bell);
    game.scene.removeModifier(bell, false, 0);
    expect(ice.getTypes()).toContain(PokemonType.ICE);
  });

  it("counts bag ownership without granting its type effect or encounter boost", () => {
    const bell = giveBell(1, true);
    expect(getPlayerJingleBell(1)).toBe(bell);
    expect(getPlayerJingleBell(0)).toBeUndefined();
    expect(game.scene.getPlayerParty(1)[0].isJolly()).toBe(false);
    expect(getJingleBellEncounterWeight(MysteryEncounterType.DELIBIRDY)).toBe(1);
    game.scene.getPlayerBag(1).splice(0, 1);
    bell.pokemonId = game.scene.getPlayerParty(1)[0].id;
    game.scene.getPlayerModifiers(1).push(bell);
    expect(getJingleBellEncounterWeight(MysteryEncounterType.DELIBIRDY)).toBe(3);
    giveBell(2);
    expect(getJingleBellEncounterWeight(MysteryEncounterType.DELIBIRDY)).toBe(3);
    expect(getJingleBellEncounterWeight(MysteryEncounterType.FIELD_TRIP)).toBe(1);
  });

  it("moves the Ice effect with the bell and respects item suppression", () => {
    const first = game.scene.getPlayerParty(0)[0];
    const second = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 35);
    game.scene.getPlayerParty(0).push(second);
    const bell = giveBell(0);
    bell.pokemonId = second.id;
    expect(first.getTypes()).not.toContain(PokemonType.ICE);
    expect(second.getTypes()).toContain(PokemonType.ICE);
    vi.spyOn(bell, "isEffectActive").mockReturnValue(false);
    expect(second.isJolly()).toBe(false);
    expect(second.getTypes()).not.toContain(PokemonType.ICE);
  });

  it("serializes the item and remains a supported private reward", () => {
    const bell = giveBell(0);
    const saved = new ModifierData(JSON.parse(JSON.stringify(new ModifierData(bell, true))), true);
    const restored = saved.toModifier(JingleBellModifier);
    expect(restored).toBeInstanceOf(JingleBellModifier);
    expect((restored as JingleBellModifier).pokemonId).toBe(bell.pokemonId);
    expect(new PrivateRewardPhase()["simple"](bell)).toBe(true);
  });

  it("appends a selectable bell without replacing normal choices and only for owners without one", () => {
    const settings = {
      guaranteedModifierTypeFuncs: [modifierTypes.RARE_CANDY],
      fillRemaining: false,
      offerJingleBell: true,
      allowBonusRewards: false,
    };
    const phase = new SelectModifierPhase(0, undefined, settings, false, 1);
    expect(phase.getModifierTypeOptions(3).map(option => option.type.id)).toEqual(["RARE_CANDY", "JINGLE_BELL"]);
    giveBell(0);
    expect(phase.getModifierTypeOptions(3)).toHaveLength(2);
    giveBell(1, true);
    expect(phase.getModifierTypeOptions(3).map(option => option.type.id)).toEqual(["RARE_CANDY"]);
  });

  it("makes bell-only players eligible for the fourth private choice", () => {
    for (const owner of [0, 1, 2] as const) giveBell(owner, true);
    expect(DelibirdyEncounter.meetsRequirements(52)).toBe(true);
    const ballot = DelibirdyEncounter.privateOpeningBallot!;
    expect(ballot.partySelection!.legalOptions!(1)).toContain(3);
    expect(ballot.partySelection!.legal(1)).toContain(3);
    game.scene.seasonalEncounters.winter.delibirdRecruited[1] = true;
    expect(ballot.partySelection!.legalOptions!(1)).not.toContain(3);
    expect(ballot.partySelection!.legalOptions!(0)).toContain(3);
  });

  it.each([
    false,
    true,
  ])("consumes only P2's bell after successful recruitment, even from the bag (bag=%s)", async bag => {
    giveBell(0);
    giveBell(1, bag);
    vi.spyOn(PokemonUtils, "catchPokemon").mockImplementation(async (pokemon, _sprite, ball, _show, _obtain, owner) => {
      pokemon.addToParty(ball, -1, owner);
    });
    expect(await recruitJollyDelibird(1)).toBe(true);
    expect(getPlayerJingleBell(1)).toBeUndefined();
    expect(getPlayerJingleBell(0)).toBeDefined();
    const delibird = game.scene.getPlayerParty(1).find(pokemon => pokemon.species.speciesId === SpeciesId.DELIBIRD)!;
    expect(delibird.getAbility().id).toBe(AbilityId.POLAR_WINDS);
    expect(delibird.getPassiveAbility().id).toBe(AbilityId.GIFT_GIVER);
    expect(delibird.hasPassive()).toBe(true);
    expect(delibird.isJolly()).toBe(true);
    const saved = new PokemonData(delibird);
    expect(saved.customPokemonData.ability).toBe(AbilityId.POLAR_WINDS);
    const restored = new JollyEncounterState(JSON.parse(JSON.stringify(game.scene.seasonalEncounters.winter)));
    expect(restored.delibirdRecruited).toEqual([false, true, false]);
    game.scene.seasonalEncounters.winter = restored;
    game.scene.getPlayerParty(1).splice(1); // Losing/releasing/fusing away the recipient never resets the allowance.
    giveBell(1);
    expect(canReturnJingleBell(1)).toBe(false);
    expect(await recruitJollyDelibird(1)).toBe(false);
    expect(getPlayerJingleBell(1)).toBeDefined();
  });

  it("keeps the bell and recruitment allowance when the player cancels", async () => {
    const bell = giveBell(1);
    vi.spyOn(PokemonUtils, "catchPokemon").mockResolvedValue(undefined);
    expect(await recruitJollyDelibird(1)).toBe(false);
    expect(getPlayerJingleBell(1)).toBe(bell);
    expect(canReturnJingleBell(1)).toBe(true);
    expect(game.scene.getEnemyParty()).toHaveLength(0);
  });

  it("consumes the rescued bell when its holder is replaced during recruitment", async () => {
    const bell = giveBell(1);
    vi.spyOn(PokemonUtils, "catchPokemon").mockImplementation(async (pokemon, _sprite, ball, _show, _obtain, owner) => {
      game.scene.removeModifier(bell, false, owner);
      const rescued = bell.clone();
      rescued.pokemonId = -1;
      game.scene.getPlayerBag(owner).push(rescued);
      game.scene.getPlayerParty(owner).splice(0, 1);
      pokemon.addToParty(ball, -1, owner);
    });
    expect(await recruitJollyDelibird(1)).toBe(true);
    expect(getPlayerJingleBell(1)).toBeUndefined();
    expect(game.scene.seasonalEncounters.winter.delibirdRecruited[1]).toBe(true);
  });

  it.each([
    false,
    true,
  ])("adds one gift reward per player after a resolved Jolly trainer win, once (private=%s)", privateMode => {
    const trainer = new Trainer(TrainerType.YOUNGSTER, TrainerVariant.DEFAULT);
    trainer.jolly = true;
    game.scene.currentBattle.trainer = trainer;
    game.scene.currentBattle.battleType = BattleType.TRAINER;
    game.scene.currentBattle.mysteryEncounter = undefined;
    game.scene.privateTurnSelection = privateMode;
    game.scene.twoPlayerLocalInputSeat = 0;
    Object.defineProperty(game.scene.uiInputs, "privateRewardsEnabled", { configurable: true, value: true });
    const queued = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    expect(grantJollyVictoryGift()).toHaveLength(1);
    if (privateMode) {
      expect(queued.mock.calls.filter(call => call[0] === "PrivateRewardPhase")).toHaveLength(1);
      expect(
        Object.keys((queued.mock.calls.find(call => call[0] === "PrivateRewardPhase")![4] as any).settings),
      ).toEqual(["0", "1", "2"]);
    } else {
      const rewards = queued.mock.calls.filter(call => call[0] === "SelectModifierPhase");
      expect(rewards).toHaveLength(3);
      expect(rewards.map(call => (call[3] as any).offerJingleBell)).toEqual([true, true, true]);
    }
    const count = queued.mock.calls.length;
    expect(grantJollyVictoryGift()).toEqual([]);
    expect(queued).toHaveBeenCalledTimes(count);
  });
});
