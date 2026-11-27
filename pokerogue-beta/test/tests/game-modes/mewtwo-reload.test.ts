import { getGameMode } from "#app/game-mode";
import { BattleType } from "#enums/battle-type";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { getTrainerSlotForFieldIndex } from "#enums/trainer-slot";
import { Pokemon } from "#field/pokemon";
import { EncounterPhase } from "#phases/encounter-phase";
import { FaintPhase } from "#phases/faint-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Mewtwo finale save restoration", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    await game.runToTitle();
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    vi.spyOn(game.scene.phaseManager, "shiftPhase").mockImplementation(() => {});
  });
  afterEach(() => game.scene.configureTwoPlayerMode(false));

  function setup(count: 1 | 2 | 3, vs = false) {
    const scene = game.scene;
    scene.configureTwoPlayerMode(count > 1, 6, count > 1, count, count === 3 ? [1, 2] : [1], vs);
    scene.newArena(BiomeId.END);
    const battle = scene.newBattle();
    battle.waveIndex = 200;
    battle.battleType = BattleType.WILD;
    for (const owner of scene.getActivePlayerIndexes()) {
      for (let i = 0; i < 2 + owner; i++) {
        scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 180));
      }
    }
    new EncounterPhase(false)["initMewtwoFinalBossCloneParty"]();
    return battle;
  }

  async function reload(legacy = false) {
    const save = game.scene.gameData.getSessionSaveData();
    if (legacy) delete save.mewtwoFinalBossState;
    await game.scene.gameData.loadSessionSnapshot(JSON.stringify(save, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ));
    return game.scene.currentBattle;
  }

  it.each([1, 2, 3] as const)("restores %i player clone lanes, reserves and HP without regenerating them", async count => {
    const before = setup(count);
    before.enemyParty.at(-1)!.hp -= 5;
    const ids = before.enemyParty.map(p => p.id);
    const hp = before.enemyParty.map(p => p.hp);
    const state = JSON.parse(JSON.stringify(before.mewtwoFinalBossState));
    const battle = await reload();
    expect(battle.getBattlerCount()).toBe(count);
    expect(game.scene.getEnemyField()).toHaveLength(count);
    expect(battle.enemyParty.map(p => p.id)).toEqual(ids);
    expect(battle.enemyParty.map(p => p.hp)).toEqual(hp);
    expect(battle.mewtwoFinalBossState).toEqual(state);
    expect(battle.classicFinalBossSpeciesId).toBe(SpeciesId.MEWTWO);
    for (const lane of battle.mewtwoFinalBossState!.lanes) {
      expect(battle.enemyParty[lane.fieldIndex].trainerSlot).toBe(lane.trainerSlot);
      expect(battle.enemyParty.filter(p => lane.clonePokemonIds.includes(p.id)).every(p => p.trainerSlot === lane.trainerSlot)).toBe(true);
    }
    // The final clone can advance the fight after all saved reserves are defeated.
    battle.enemyParty.forEach(p => { p.hp = 0; });
    const phase = new FaintPhase(0);
    await phase["queueMewtwoFinalBossReplacement"](battle.enemyParty[0]);
    expect(battle.mewtwoFinalBossState!.stage).toBe(2);
    expect(battle.enemyParty.filter(p => p.species.speciesId === SpeciesId.MEWTWO)).toHaveLength(1);
  });

  it("recovers legacy clone saves from their serialized trainer slots", async () => {
    const before = setup(3);
    const cloneIds = before.mewtwoFinalBossState!.lanes.map(lane => lane.clonePokemonIds);
    const battle = await reload(true);
    expect(battle.getBattlerCount()).toBe(3);
    expect(battle.mewtwoFinalBossState!.lanes.map(lane => lane.clonePokemonIds)).toEqual(cloneIds);
  });

  it.each([2, 3] as const)("keeps the shared boss in the center lane in stage %i", async stage => {
    const battle = setup(3);
    battle.enemyParty.forEach(p => { p.hp = 0; });
    const boss = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MEWTWO), 200, getTrainerSlotForFieldIndex(1), true);
    boss.formIndex = stage === 3 ? 1 : 0;
    battle.enemyParty.push(battle.enemyParty[1]);
    battle.enemyParty[1] = boss;
    battle.mewtwoFinalBossState!.stage = stage;
    battle.mewtwoFinalBossState!.lanes.forEach(lane => { lane.bossPokemonId = boss.id; });
    const restored = await reload();
    expect(restored.getBattlerCount()).toBe(3);
    expect(game.scene.getEnemyField()[1].id).toBe(boss.id);
    expect(game.scene.getEnemyField()[1].trainerSlot).toBe(getTrainerSlotForFieldIndex(1));
    expect(restored.enemyParty.filter(p => !p.isFainted()).map(p => p.id)).toEqual([boss.id]);
    expect(restored.mewtwoFinalBossState!.stage).toBe(stage);
  });

  it("retains separate lanes in a VS finale", async () => {
    setup(3, true);
    const battle = await reload();
    expect(game.scene.twoPlayerVsMode).toBe(true);
    expect(battle.getBattlerCount()).toBe(3);
    expect(battle.playerFieldOwners).toEqual([0, 1, 2]);
    expect(battle.enemyParty.slice(0, 3).map(p => p.trainerSlot)).toEqual([1, 2, 3]);
  });

  it("does not turn an ordinary solo-boss finale into a clone battle", async () => {
    const battle = setup(3);
    battle.mewtwoFinalBossState = undefined;
    battle.double = false;
    battle.enemyParty = [game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.ETERNATUS), 200, 0, true)];
    const restored = await reload();
    expect(restored.mewtwoFinalBossState).toBeUndefined();
    expect(restored.getBattlerCount()).toBe(1);
    expect(restored.enemyParty[0].species.speciesId).toBe(SpeciesId.ETERNATUS);
  });
});
