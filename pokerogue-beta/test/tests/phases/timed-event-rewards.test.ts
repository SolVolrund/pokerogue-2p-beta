import type { PlayerIndex } from "#app/battle-scene";
import { getGameMode } from "#app/game-mode";
import { audioManager } from "#app/global-audio-manager";
import { timedEventManager } from "#app/global-event-manager";
import { Phase } from "#app/phase";
import { timedEvents } from "#balance/timed-events";
import { modifierTypes } from "#data/data-lists";
import { TrainerConfig } from "#data/trainers/trainer-config";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { ModifierTier } from "#enums/modifier-tier";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { Pokemon } from "#field/pokemon";
import type { PersistentModifier } from "#modifiers/modifier";
import type { ModifierTypeKeys } from "#modifiers/modifier-type";
import { ModifierRewardPhase } from "#phases/modifier-reward-phase";
import { SelectBiomePhase } from "#phases/select-biome-phase";
import { VictoryPhase } from "#phases/victory-phase";
import { GameManager } from "#test/framework/game-manager";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { getModifierType } from "#utils/modifier-utils";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Timed event wave rewards", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.newBattle();
    game.scene.currentBattle.battleType = BattleType.WILD;
    game.scene.currentBattle.waveIndex = 115;
    vi.spyOn(Phase.prototype, "end").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    vi.spyOn(game.scene, "applyPartyExp").mockImplementation(() => {});
    vi.spyOn(audioManager, "playSound").mockReturnValue(null);
    vi.spyOn(game.scene.ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    vi.spyOn(timedEventManager, "getFixedBattleEventRewards").mockReturnValue(["MEGA_BRACELET", "DYNAMAX_BAND"]);
  });

  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  function win() {
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 5, TrainerSlot.NONE);
    enemy.hp = 0;
    game.scene.currentBattle.enemyParty = [enemy];
    const phase = new VictoryPhase(BattlerIndex.ENEMY);
    vi.spyOn(phase, "getPokemon").mockReturnValue(enemy);
    const push = vi.spyOn(game.scene.phaseManager, "pushNew");
    phase.start();
    return push.mock.calls;
  }

  function give(player: PlayerIndex, type: ModifierTypeFunc, count?: number) {
    const item = getModifierType(type).newModifier() as PersistentModifier;
    item.stackCount = count ?? item.getMaxStackCount();
    game.scene.getPlayerModifiers(player).push(item);
    return item;
  }

  it.each([8, 25, 55, 95, 115, 123, 145, 195])("checks scheduled rewards on floor %i", wave => {
    game.scene.currentBattle.waveIndex = wave;
    const calls = win();
    expect(timedEventManager.getFixedBattleEventRewards).toHaveBeenCalledExactlyOnceWith(wave);
    expect(calls.filter(call => call[0] === "ModifierRewardPhase")).toEqual([
      ["ModifierRewardPhase", modifierTypes.MEGA_BRACELET, undefined, true],
      ["ModifierRewardPhase", modifierTypes.DYNAMAX_BAND, undefined, true],
    ]);
    expect(calls.findIndex(call => call[0] === "ModifierRewardPhase")).toBeLessThan(
      calls.findIndex(call => call[0] === "SelectModifierPhase"),
    );
  });

  it("keeps the floor-165 Lock Capsule before event rewards and the shop", () => {
    game.scene.currentBattle.waveIndex = 165;
    const calls = win();
    expect(calls.filter(call => call[0] === "ModifierRewardPhase")).toEqual([
      ["ModifierRewardPhase", modifierTypes.LOCK_CAPSULE, undefined, false],
      ["ModifierRewardPhase", modifierTypes.MEGA_BRACELET, undefined, true],
      ["ModifierRewardPhase", modifierTypes.DYNAMAX_BAND, undefined, true],
    ]);
    expect(calls.findIndex(call => call[0] === "SelectModifierPhase")).toBeGreaterThan(
      calls.findLastIndex(call => call[0] === "ModifierRewardPhase"),
    );
  });

  it.each([8, 25, 55, 95, 115, 145, 165, 195])("routes floor %i to private rewards with its fixed settings", wave => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 1;
    vi.spyOn(scene.uiInputs, "privateRewardsEnabled", "get").mockReturnValue(true);
    scene.currentBattle.battleType = BattleType.TRAINER;
    scene.currentBattle.waveIndex = wave;
    const settings = scene.gameMode.getFixedBattle(wave)?.customModifierRewardSettings;
    const calls = win();
    expect(calls.filter(call => call[0] === "PrivateRewardPhase")).toEqual([
      ["PrivateRewardPhase", undefined, undefined, false, undefined, settings],
    ]);
    expect(calls.some(call => call[0] === "SelectModifierPhase")).toBe(false);
    expect(calls.findIndex(call => call[0] === "PrivateRewardPhase")).toBeGreaterThan(
      calls.findLastIndex(call => call[0] === "ModifierRewardPhase"),
    );
  });

  it("keeps fixed rewards sequential when private mode is disabled", () => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.privateTurnSelection = false;
    scene.currentBattle.waveIndex = 195;
    const settings = scene.gameMode.getFixedBattle(195)!.customModifierRewardSettings;
    const calls = win();
    expect(calls.some(call => call[0] === "PrivateRewardPhase")).toBe(false);
    expect(calls.filter(call => call[0] === "SelectModifierPhase")).toEqual(
      [0, 1, 2].map(owner => ["SelectModifierPhase", undefined, undefined, settings, false, owner]),
    );
  });

  it.each([GameModes.ENDLESS, GameModes.DAILY])("does not apply Classic event rewards in mode %i", mode => {
    game.scene.gameMode = getGameMode(mode);
    win();
    expect(timedEventManager.getFixedBattleEventRewards).not.toHaveBeenCalled();
  });

  it("does not grant calendar rewards when none are scheduled", () => {
    vi.mocked(timedEventManager.getFixedBattleEventRewards).mockReturnValue([]);
    expect(win().some(call => call[0] === "ModifierRewardPhase")).toBe(false);
  });

  it("does not repeat main-route event rewards on Pokemon Tower floors", () => {
    game.scene.seasonalEncounters.enterTower(115);
    const calls = win();
    expect(timedEventManager.getFixedBattleEventRewards).not.toHaveBeenCalled();
    expect(calls.some(call => call[0] === "ModifierRewardPhase")).toBe(false);
    expect(calls.some(call => call[0] === "SelectModifierPhase")).toBe(true);
  });

  it.each([
    [false, false, false, 2],
    [false, true, false, 3],
    [false, false, true, 6],
    [false, true, true, 11],
    [true, false, false, 2],
    [true, false, true, 10],
  ] as const)("adds event candy only to catches (egg=%s, boss=%s, shiny=%s)", async (fromEgg, boss, shiny, expected) => {
    vi.spyOn(timedEventManager, "getExtraCatchCandy").mockReturnValue(1);
    const pokemon = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 5, TrainerSlot.NONE);
    vi.spyOn(pokemon, "isBoss").mockReturnValue(boss);
    vi.spyOn(pokemon, "isShiny").mockReturnValue(shiny);
    pokemon.variant = 0;
    const human = vi.spyOn(game.scene.gameData, "addStarterCandy");
    const cpu = vi.spyOn(game.scene.gameData, "addComputerPartnerStarterCandy");
    await game.scene.gameData.setPokemonCaught(pokemon, true, fromEgg, false);
    game.scene.gameData.recordComputerPartnerPokemonCaught("joy", pokemon, fromEgg);
    expect(human).toHaveBeenCalledExactlyOnceWith(SpeciesId.BULBASAUR, expected);
    expect(cpu).toHaveBeenCalledExactlyOnceWith("joy", SpeciesId.BULBASAUR, expected);
  });

  it("adds event routes without bypassing the separate Pokemon Tower entry vote", () => {
    vi.spyOn(timedEventManager, "activeEvent").mockReturnValue(timedEvents.find(e => e.name === "Halloween 26"));
    const phase = new SelectBiomePhase();
    expect(phase["getAvailableBiomeLinks"](BiomeId.METROPOLIS)).toContain(BiomeId.GRAVEYARD);
    expect(phase["getAvailableBiomeLinks"](BiomeId.TALL_GRASS)).toContain(BiomeId.GRAVEYARD);
    expect(phase["getAvailableBiomeLinks"](BiomeId.GRAVEYARD)).not.toContain(BiomeId.POKEMON_TOWER);
  });

  it("loads the male and female Halloween rival atlases by their actual filenames", () => {
    vi.spyOn(timedEventManager, "getEventTrainerSpriteReplacement").mockReturnValue("halloween_rival");
    const trainer = new TrainerConfig(TrainerType.RIVAL);
    expect(trainer.getSpriteKey(false)).toBe("halloween_rival_m");
    expect(trainer.getSpriteKey(true)).toBe("halloween_rival_f");
  });

  it.each([2, 3] as const)("queues each event reward once per seat for %i players", count => {
    game.scene.configureTwoPlayerMode(true, 6, false, count);
    game.scene.twoPlayerEnemyPlayerMode = true;
    vi.spyOn(game.scene, "isComputerPartnerPlayer").mockReturnValue(true);
    expect(win().filter(call => call[0] === "ModifierRewardPhase")).toEqual(
      [modifierTypes.MEGA_BRACELET, modifierTypes.DYNAMAX_BAND].flatMap(type =>
        game.scene.getActivePlayerIndexes().map(player => ["ModifierRewardPhase", type, player, true]),
      ),
    );
  });

  it("uses each recipient's inventory, independently of the active player", async () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.setActivePlayerIndex(1);
    give(0, modifierTypes.MEGA_BRACELET);
    give(2, modifierTypes.DYNAMAX_BAND);
    const add = vi.spyOn(game.scene, "addModifier").mockReturnValue(true);
    for (const type of [modifierTypes.MEGA_BRACELET, modifierTypes.DYNAMAX_BAND]) {
      for (const player of game.scene.getActivePlayerIndexes()) {
        await new ModifierRewardPhase(type, player, true).doReward();
      }
    }
    expect(add.mock.calls.map(call => [call[0]?.type.id, call[6]])).toEqual([
      ["ROGUE_BALL", 0],
      ["MEGA_BRACELET", 1],
      ["MEGA_BRACELET", 2],
      ["DYNAMAX_BAND", 0],
      ["DYNAMAX_BAND", 1],
      ["ROGUE_BALL", 2],
    ]);
    expect(game.scene.activePlayerIndex).toBe(1);
  });

  it("delivers the Halloween Z-Ring reward to all three player seats", () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    vi.mocked(timedEventManager.getFixedBattleEventRewards).mockReturnValue([
      "MEGA_BRACELET",
      "DYNAMAX_BAND",
      "Z_RING",
    ]);
    expect(win().filter(call => call[0] === "ModifierRewardPhase")).toEqual(
      [modifierTypes.MEGA_BRACELET, modifierTypes.DYNAMAX_BAND, modifierTypes.Z_RING].flatMap(type =>
        game.scene.getActivePlayerIndexes().map(player => ["ModifierRewardPhase", type, player, true]),
      ),
    );
  });

  it("uses the Z-Ring recipient's own inventory for duplicate equipment", async () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.setActivePlayerIndex(0);
    give(1, modifierTypes.Z_RING);
    const add = vi.spyOn(game.scene, "addModifier").mockReturnValue(true);
    for (const player of game.scene.getActivePlayerIndexes()) {
      await new ModifierRewardPhase(modifierTypes.Z_RING, player, true).doReward();
    }
    expect(add.mock.calls.map(call => [call[0]?.type.id, call[6]])).toEqual([
      ["Z_RING", 0],
      ["ROGUE_BALL", 1],
      ["Z_RING", 2],
    ]);
  });

  it.each([
    [ModifierTier.COMMON, "POKEBALL"],
    [ModifierTier.GREAT, "GREAT_BALL"],
    [ModifierTier.ULTRA, "ULTRA_BALL"],
    [ModifierTier.ROGUE, "ROGUE_BALL"],
    [ModifierTier.MASTER, "MASTER_BALL"],
  ] as const)("replaces a full tier-%i reward with %s", async (tier, replacement) => {
    const item = give(0, modifierTypes.MEGA_BRACELET);
    vi.spyOn(item.type, "getOrInferTier").mockReturnValue(tier);
    const add = vi.spyOn(game.scene, "addModifier").mockReturnValue(true);
    await new ModifierRewardPhase(modifierTypes.MEGA_BRACELET, 0, true).doReward();
    expect(add.mock.calls[0][0]?.type.id).toBe(replacement);
    expect(vi.mocked(game.scene.ui.showText).mock.calls[0][0]).toContain(
      getModifierType(modifierTypes[replacement]).name,
    );
  });

  it("checks stacks at payout time, including earlier rewards in the same batch", async () => {
    const item = give(0, modifierTypes.SHINY_CHARM, 3);
    const rewards = [
      new ModifierRewardPhase(modifierTypes.SHINY_CHARM, 0, true),
      new ModifierRewardPhase(modifierTypes.SHINY_CHARM, 0, true),
    ];
    const add = vi.spyOn(game.scene, "addModifier");
    vi.spyOn(game.scene, "updateModifiers").mockImplementation(() => {});
    for (const reward of rewards) {
      await reward.doReward();
    }
    expect(item.stackCount).toBe(4);
    expect(add.mock.calls.map(call => call[0]?.type.id)).toEqual(["SHINY_CHARM", "MASTER_BALL"]);
  });

  it("keeps ordinary rewards on the existing reward path", async () => {
    give(0, modifierTypes.MEGA_BRACELET);
    const add = vi.spyOn(game.scene, "addModifier").mockReturnValue(true);
    await new ModifierRewardPhase(modifierTypes.MEGA_BRACELET, 0).doReward();
    expect(add.mock.calls[0][0]?.type.id).toBe("MEGA_BRACELET");
  });

  it.each([
    null,
    ModifierTier.LUXURY,
  ])("skips unsupported full stacks without losing later rewards (tier %s)", async tier => {
    const item = give(0, modifierTypes.MEGA_BRACELET);
    vi.spyOn(item.type, "getOrInferTier").mockReturnValue(tier);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const add = vi.spyOn(game.scene, "addModifier").mockReturnValue(true);
    const rewards: ModifierTypeKeys[] = ["MEGA_BRACELET", "DYNAMAX_BAND"];
    for (const reward of rewards) {
      await new ModifierRewardPhase(modifierTypes[reward], 0, true).doReward();
    }
    expect(warning).toHaveBeenCalledOnce();
    expect(add.mock.calls.map(call => call[0]?.type.id)).toEqual(["DYNAMAX_BAND"]);
  });
});
