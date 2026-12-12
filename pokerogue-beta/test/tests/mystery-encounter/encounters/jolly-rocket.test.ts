import { Battle } from "#app/battle";
import { getGameMode } from "#app/game-mode";
import { activeOverrides } from "#app/overrides";
import { MECHA_TYRANITAR_MOVES } from "#balance/mecha-tyranitar";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId as S } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { JollyEncounterState } from "#data/jolly-encounters";
import { SeasonalEncounterState } from "#data/seasonal-encounters";
import { Pokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import { initBattleWithEnemyConfig } from "#mystery-encounters/encounter-phase-utils";
import {
  JollyRocketEncounter,
  createJollyRocketParty,
  declineJollyRocket,
  isJollyRocketAvailable,
  awardJollyRocketGifts,
  getJollyBossPartySize,
} from "#mystery-encounters/jolly-rocket-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { GameManager } from "#test/framework/game-manager";
import { getCloneBallTargets } from "#utils/clone-ball";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { PokemonData } from "#system/pokemon-data";
import { TrainerData } from "#system/trainer-data";
import { getMysteryEncounterEventSettings, getMysteryEncounterSettingKey } from "#system/settings/settings-events";
import i18next from "i18next";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Jolly Rocket boss", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.currentBattle = new Battle(game.scene.gameMode, {
      waveIndex: 52,
      battleType: BattleType.MYSTERY_ENCOUNTER,
      double: false,
    });
    game.scene.currentBattle.incrementTurn();
    game.scene.currentBattle.mysteryEncounter = new MysteryEncounter(JollyRocketEncounter);
    game.scene.seasonalEncounters = new SeasonalEncounterState({
      winter: new JollyEncounterState({ active: true, gifts: 4 }),
    });
    Object.defineProperty(game.scene.arena, "biomeId", { value: BiomeId.SNOWY_FOREST, configurable: true });
    vi.spyOn(activeOverrides, "MYSTERY_ENCOUNTER_OVERRIDE", "get").mockReturnValue(null);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue(undefined);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => undefined);
    vi.spyOn(Trainer.prototype, "loadAssets").mockResolvedValue(undefined);
    vi.spyOn(Trainer.prototype, "initSprite").mockImplementation(() => {});
    vi.spyOn(game.scene, "generateEnemyModifiers").mockResolvedValue(undefined);
  });

  it.each([
    1, 2, 3,
  ] as const)("generates %i teams with guaranteed members, Jolly typing and the correct mech lane", async count => {
    game.scene.configureTwoPlayerMode(count > 1, 6, false, count);
    await initBattleWithEnemyConfig(createJollyRocketParty());
    const party = game.scene.getEnemyParty();
    const mechOwner = count === 3 ? TrainerSlot.TRAINER_PARTNER_2 : TrainerSlot.TRAINER;
    const mech = party.find(p => p.species.speciesId === S.MECHA_TYRANITAR)!;
    expect(mech).toBeDefined();
    expect(mech.level).toBe(game.scene.getMaxExpLevel());
    expect(party[count === 3 ? 2 : 0]).toBe(mech);
    expect(mech.trainerSlot).toBe(mechOwner);
    expect(mech.isBoss()).toBe(true);
    expect(mech.getAbility().id).toBe(AbilityId.FILTER);
    expect(mech.getPassiveAbility().id).toBe(AbilityId.SOLID_ROCK);
    expect(mech.hasPassive()).toBe(true);
    expect(mech.getMoveset().map(move => move.moveId)).toEqual(MECHA_TYRANITAR_MOVES);
    expect(getCloneBallTargets(0)).not.toContain(mech);
    for (const mon of party) expect(mon.getTypes()).toContain(PokemonType.ICE);
    const owned = party.filter(p => p.trainerSlot === mechOwner);
    expect(owned.some(p => p.species.speciesId === S.MEOWTH)).toBe(true);
    const delibird = owned.find(p => p.species.speciesId === S.DELIBIRD)!;
    expect(delibird.getAbility().id).toBe(AbilityId.POLAR_WINDS);
    expect(delibird.getPassiveAbility().id).toBe(AbilityId.GIFT_GIVER);
    expect(delibird.hasPassive()).toBe(true);
    expect(delibird.isShadowPokemon()).toBe(false);
    const saved = new PokemonData(JSON.parse(JSON.stringify(new PokemonData(delibird))));
    expect(saved.customPokemonData.ability).toBe(AbilityId.POLAR_WINDS);
    expect(saved.customPokemonData.passive).toBe(AbilityId.GIFT_GIVER);
    const owners = [...new Set(party.map(p => p.trainerSlot))];
    expect(owners).toHaveLength(count);
    for (const owner of owners)
      expect(party.filter(p => p.trainerSlot === owner)).toHaveLength(getJollyBossPartySize());
    const restored = new TrainerData(
      JSON.parse(JSON.stringify(new TrainerData(game.scene.currentBattle.trainer!))),
    ).toTrainer();
    expect(restored.jolly).toBe(true);
    expect(restored.getPartyTemplate().size).toBe(getJollyBossPartySize());
    expect(restored.getVictoryMessages()).toEqual(game.scene.currentBattle.trainer!.getVictoryMessages());
    if (count === 3) {
      expect(
        party
          .filter(p => p.trainerSlot === TrainerSlot.TRAINER)
          .some(p => [S.EKANS, S.ARBOK].includes(p.species.speciesId)),
      ).toBe(true);
      expect(
        party
          .filter(p => p.trainerSlot === TrainerSlot.TRAINER_PARTNER)
          .some(p => [S.KOFFING, S.WEEZING, S.GALAR_WEEZING].includes(p.species.speciesId)),
      ).toBe(true);
      expect(party.some(p => [S.SILCOON, S.BEAUTIFLY].includes(p.species.speciesId))).toBe(false);
    }
  });

  it.each([
    [12, 3],
    [21, 4],
    [51, 5],
    [81, 6],
  ])("scales wave %i to %i members", (wave, size) => {
    game.scene.currentBattle.waveIndex = wave;
    expect(getJollyBossPartySize()).toBe(size);
  });

  it.each([14, 52, 156])("generates only the mech at the current level cap on wave %i", async wave => {
    game.scene.currentBattle.waveIndex = wave;
    const levelCap = game.scene.getMaxExpLevel();
    await initBattleWithEnemyConfig(createJollyRocketParty());
    const party = game.scene.getEnemyParty();
    for (const [index, pokemon] of party.entries()) {
      expect(pokemon.level).toBe(
        pokemon.species.speciesId === S.MECHA_TYRANITAR
          ? levelCap
          : game.scene.currentBattle.enemyLevels[index],
      );
      expect(pokemon.hp).toBe(pokemon.getMaxHp());
    }
  });

  it("uses normal wave scaling when a developer override disables the level cap", async () => {
    vi.spyOn(activeOverrides, "LEVEL_CAP_OVERRIDE", "get").mockReturnValue(-1);
    await initBattleWithEnemyConfig(createJollyRocketParty());
    const mech = game.scene.getEnemyParty()[0];
    expect(mech.species.speciesId).toBe(S.MECHA_TYRANITAR);
    expect(mech.level).toBe(game.scene.currentBattle.enemyLevels[0]);
  });

  it("only schedules eligible Snowy Forest waves with gifts, and declining allows a later retry", () => {
    game.scene.mysteryEncounterSaveData.contestHallProgress.declined = true;
    expect(isJollyRocketAvailable()).toBe(true);
    expect(game.scene["getForcedMysteryEncounterTypeForWave"](BattleType.WILD, 52)).toBe(
      MysteryEncounterType.JOLLY_ROCKET,
    );
    expect(game.scene["getForcedMysteryEncounterTypeForWave"](BattleType.WILD, 50)).not.toBe(
      MysteryEncounterType.JOLLY_ROCKET,
    );
    expect(game.scene["getForcedMysteryEncounterTypeForWave"](BattleType.TRAINER, 52)).not.toBe(
      MysteryEncounterType.JOLLY_ROCKET,
    );
    declineJollyRocket();
    expect(game.scene.seasonalEncounters.winter.gifts).toBe(0);
    expect(game.scene.seasonalEncounters.winter.resolved).toBe(false);
    expect(isJollyRocketAvailable()).toBe(false);
    game.scene.seasonalEncounters.winter.gifts = 1;
    expect(isJollyRocketAvailable()).toBe(true);
    Object.defineProperty(game.scene.arena, "biomeId", { value: BiomeId.PLAINS, configurable: true });
    expect(isJollyRocketAvailable()).toBe(false);
  });

  it.each([14, 16])("does not force a playtest encounter or gifts on wave %i", waveIndex => {
    expect(game.scene.gameMode.isFixedBattle(waveIndex)).toBe(false);
    game.scene.getPlayerParty(0).push(game.scene.addPlayerPokemon(getPokemonSpecies(S.BULBASAUR), 15));
    Object.defineProperty(game.scene.arena, "biomeId", { value: BiomeId.PLAINS, configurable: true });
    game.scene.seasonalEncounters.winter.active = false;
    game.scene.seasonalEncounters.winter.gifts = 0;
    vi.spyOn(game.scene.gameMode, "isWaveTrainer").mockReturnValue(true);
    const resolved = { waveIndex } as any;
    game.scene["handleNonFixedBattle"](resolved);
    expect(resolved.battleType).toBe(BattleType.TRAINER);
    expect(resolved.mysteryEncounterType).toBeUndefined();
    expect(game.scene.seasonalEncounters.winter.active).toBe(false);
    expect(game.scene.seasonalEncounters.winter.gifts).toBe(0);
    expect(game.scene["isDebugForcedMysteryEncounterWave"](BattleType.WILD, waveIndex)).toBe(false);
  });

  it("uses Gift Grabbers in both the encounter and Events settings", () => {
    expect(i18next.t("mysteryEncounters/jollyRocket:title")).toBe("Gift Grabbers");
    expect(
      getMysteryEncounterEventSettings().find(
        setting => setting.key === getMysteryEncounterSettingKey(MysteryEncounterType.JOLLY_ROCKET),
      )?.label,
    ).toBe("Gift Grabbers");
    expect(i18next.t("mysteryEncounters/jollyRocket:description")).toBe(
      "Team Rocket wants your gifts! Defeat them to open your presents. Walking away forfeits all your gifts.",
    );
  });

  it("zooms out for the mech without enlarging it or making it a Dynamax Pokemon", async () => {
    const mech = game.scene.addEnemyPokemon(getPokemonSpecies(S.MECHA_TYRANITAR), 15, TrainerSlot.TRAINER);
    expect(mech.isMax()).toBe(false);
    expect(mech.getSpriteScale()).toBe(1);
    expect(mech.getFieldScaleReference()).toBe(1.5);
    const ordinary = game.scene.addEnemyPokemon(getPokemonSpecies(S.MEOWTH), 15, TrainerSlot.TRAINER);
    const field = vi.spyOn(game.scene, "getField").mockReturnValue([mech, ordinary]);
    const scale = vi.spyOn(game.scene, "setFieldScale").mockResolvedValue(undefined);
    await game.scene.updateFieldScale();
    expect(scale).toHaveBeenLastCalledWith(0.75);
    field.mockReturnValue([ordinary]);
    await game.scene.updateFieldScale();
    expect(scale).toHaveBeenLastCalledWith(1);
  });

  it("uses the supplied mech stats, Klinklang cry, and no catchable species", () => {
    const species = getPokemonSpecies(S.MECHA_TYRANITAR);
    expect(species.baseStats).toEqual([200, 25, 200, 100, 200, 25]);
    expect(species.baseTotal).toBe(750);
    expect(species.isCatchable()).toBe(false);
    expect(species.catchRate).toBe(0);
    expect(species.getCryKey()).toBe(getPokemonSpecies(S.KLINKLANG).getCryKey());
    expect(species.getSpriteAtlasPath(false, 0, true)).toBe("rocket-mecha/mecha-shiny");
  });

  it.each([
    S.KOFFING,
    S.WEEZING,
    S.GALAR_WEEZING,
  ])("replaces James's Neutralizing Gas with Levitate for species %i only in this encounter", async species => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    vi.spyOn(Pokemon.prototype as any, "generateAbilityIndex").mockReturnValue(1);
    vi.spyOn(getPokemonSpecies(S.KOFFING), "getTrainerSpeciesForLevel").mockReturnValue(species);
    await initBattleWithEnemyConfig(createJollyRocketParty());
    const koffing = game.scene
      .getEnemyParty()
      .find(p => p.trainerSlot === TrainerSlot.TRAINER_PARTNER && p.species.speciesId === species)!;
    expect(koffing.getAbility().id).toBe(AbilityId.LEVITATE);
    expect(new PokemonData(koffing).abilityIndex).toBe(0);
    const ordinary = game.scene.addEnemyPokemon(getPokemonSpecies(species), 50, TrainerSlot.TRAINER);
    expect(ordinary.getAbility().id).toBe(AbilityId.NEUTRALIZING_GAS);
  });

  it("awards four distinct reward rounds per player once, and none on a loss", async () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    vi.spyOn(game.scene.ui, "showText").mockImplementation((_text, _delay, callback) => {
      callback?.();
    });
    const queued = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await awardJollyRocketGifts(false);
    expect(game.scene.seasonalEncounters.winter.gifts).toBe(4);
    await awardJollyRocketGifts(true);
    const rewards = queued.mock.calls.filter(call => call[0] === "SelectModifierPhase");
    expect(rewards).toHaveLength(12);
    for (const owner of [0, 1, 2]) {
      const owned = rewards.filter(call => call[5] === owner);
      expect(owned).toHaveLength(4);
      expect(owned.map(call => (call[3] as any).offerJingleBell)).toEqual([true, false, false, false]);
      expect(new Set(owned.map(call => (call[3] as any).rewardSeedOffset)).size).toBe(4);
    }
    expect(game.scene.seasonalEncounters.winter.resolved).toBe(true);
    expect(game.scene.seasonalEncounters.winter.gifts).toBe(0);
    await awardJollyRocketGifts(true);
    expect(queued.mock.calls.filter(call => call[0] === "SelectModifierPhase")).toHaveLength(12);
    const first = new SelectModifierPhase(0, undefined, { rewardSeedOffset: 100000 }, false, 0);
    const second = new SelectModifierPhase(0, undefined, { rewardSeedOffset: 200000 }, false, 0);
    expect(first["getRewardSeedOffset"]()).not.toBe(second["getRewardSeedOffset"]());
  });

  it.each([false, true])("queues one private reward round per gift, excluding EP from rewards (EP=%s)", async ep => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.twoPlayerEnemyPlayerMode = ep;
    game.scene.twoPlayerLocalInputSeat = ep ? "ep" : 0;
    game.scene.privateTurnSelection = true;
    Object.defineProperties(game.scene.uiInputs, {
      privateRewardsEnabled: { configurable: true, value: true },
      privateMenuObserversEnabled: { configurable: true, value: true },
    });
    vi.spyOn(game.scene.ui, "showText").mockImplementation((_text, _delay, callback) => {
      callback?.();
    });
    const queued = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await awardJollyRocketGifts(true);
    const rewards = queued.mock.calls.filter(call => call[0] === "PrivateRewardPhase");
    expect(rewards).toHaveLength(4);
    expect(queued.mock.calls.some(call => call[0] === "SelectModifierPhase")).toBe(false);
    expect(new Set(rewards.map(call => (call[4] as any).key)).size).toBe(4);
    for (const call of rewards) expect(Object.keys((call[4] as any).settings)).toEqual(["0", "1", "2"]);
  });
});
