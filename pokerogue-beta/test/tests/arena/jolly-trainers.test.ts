import { Battle } from "#app/battle";
import { getGameMode } from "#app/game-mode";
import { activeOverrides } from "#app/overrides";
import { Phase } from "#app/phase";
import type { TwoPlayerTitleStart } from "#app/two-player-input-transport";
import { JollyEncounterState } from "#data/jolly-encounters";
import { SeasonalEncounterState } from "#data/seasonal-encounters";
import { BattleType } from "#enums/battle-type";
import { GameModes } from "#enums/game-modes";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { WeatherType } from "#enums/weather-type";
import { Pokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import { EncounterPhase } from "#phases/encounter-phase";
import { TitlePhase } from "#phases/title-phase";
import { canPlanPrivateTurn } from "#phases/turn-init-phase";
import { TrainerData } from "#system/trainer-data";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import type { NewBattleInitialProps } from "#types/new-battle-props";
import { prepareJollyRocketParty, grantJollyVictoryGift } from "#utils/jolly-encounter-utils";
import * as Common from "#utils/common";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Jolly trainer integration", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => undefined);
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => undefined);
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.seasonalEncounters = new SeasonalEncounterState({ winter: new JollyEncounterState({ active: true }) });
    vi.spyOn(activeOverrides, "BATTLE_TYPE_OVERRIDE", "get").mockReturnValue(null);
    vi.spyOn(activeOverrides, "RANDOM_TRAINER_OVERRIDE", "get").mockReturnValue(null);
    vi.spyOn(activeOverrides, "DISABLE_STANDARD_TRAINERS_OVERRIDE", "get").mockReturnValue(false);
    vi.spyOn(activeOverrides, "WEATHER_OVERRIDE", "get").mockReturnValue(WeatherType.NONE);
  });

  function makeBattle() {
    const trainer = new Trainer(TrainerType.ROCKET_GRUNT, TrainerVariant.DEFAULT);
    trainer.jolly = trainer.jollyRocket = true;
    game.scene.currentBattle = new Battle(game.scene.gameMode, {
      waveIndex: 52, battleType: BattleType.TRAINER, trainer, double: game.scene.twoPlayerMode,
    });
    game.scene.currentBattle.incrementTurn();
    return trainer;
  }

  it.each([TrainerVariant.DEFAULT, TrainerVariant.FEMALE, TrainerVariant.DOUBLE])(
    "keeps Jolly Rocket dialogue separate for variant %i", variant => {
      const regular = new Trainer(TrainerType.ROCKET_GRUNT, variant);
      const seasonal = new Trainer(TrainerType.ROCKET_GRUNT, variant);
      const normalEncounter = [...regular.getEncounterMessages()];
      const normalVictory = [...regular.getVictoryMessages()];
      seasonal.jolly = seasonal.jollyRocket = true;
      expect(seasonal.getEncounterMessages()).toEqual(["Tis the season for giving, now give up your gifts!"]);
      expect(seasonal.getVictoryMessages()).toEqual(["The bosses are not gonna like this"]);
      expect(regular.getEncounterMessages()).toEqual(normalEncounter);
      expect(regular.getVictoryMessages()).toEqual(normalVictory);
      seasonal.jollyRocket = false;
      expect(seasonal.getEncounterMessages()).toEqual(normalEncounter);
      expect(seasonal.getVictoryMessages()).toEqual(normalVictory);
    },
  );

  it.each([1, 10, 25, 200])("protects scripted/boss wave %i", wave => {
    expect(game.scene["rollJollyEncounter"](wave)).toBe(false);
    expect(game.scene.seasonalEncounters.winter.lastProcessedWave).toBe(0);
  });

  it("uses the host's saved December activation even when a guest's calendar differs", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-15T00:00:00Z"));
      const host = new TitlePhase();
      host["announceTwoPlayerProfileForStartup"] = () => {};
      host["waitForTwoPlayerProfilesBeforeRun"] = callback => callback();
      vi.spyOn(host, "end").mockImplementation(() => {});
      vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
      const broadcast = vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerTitleStart").mockReturnValue(false);
      host["startMultiplayerRun"](GameModes.CLASSIC, 3, 6);
      const payload: TwoPlayerTitleStart = JSON.parse(JSON.stringify(broadcast.mock.calls[0][0]));
      expect(payload.jollySeasonActive).toBe(true);
      vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
      const guest = new TitlePhase();
      guest["announceTwoPlayerProfileForStartup"] = () => {};
      guest["waitForTwoPlayerProfilesBeforeRun"] = callback => callback();
      vi.spyOn(Phase.prototype, "end").mockImplementation(() => {});
      expect(guest["applyRemoteTwoPlayerTitleStart"](payload)).toBe(true);
      expect(game.scene.seasonalEncounters.winter.active).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("cannot be both Haunted and Jolly, and switches to regular trainers after resolution", () => {
    vi.spyOn(game.scene as any, "isWaveMysteryEncounter").mockReturnValue(false);
    vi.spyOn(game.scene.gameMode, "isWaveTrainer").mockReturnValue(false);
    vi.spyOn(Common, "randSeedInt").mockReturnValue(0);
    const first: NewBattleInitialProps = { waveIndex: 52 };
    game.scene["handleNonFixedBattle"](first);
    expect(first.trainer?.config.trainerType).toBe(TrainerType.ROCKET_GRUNT);
    expect(first.trainer?.jollyRocket).toBe(true);
    expect(first.trainer?.haunted).toBe(false);
    game.scene.seasonalEncounters.winter.resolve();
    game.scene.seasonalEncounters.winter.battlesUntilEligible = 0;
    const second: NewBattleInitialProps = { waveIndex: 53 };
    game.scene["handleNonFixedBattle"](second);
    expect(second.trainer?.jolly).toBe(true);
    expect(second.trainer?.jollyRocket).toBe(false);
    game.scene.seasonalEncounters.active = true;
    const third: NewBattleInitialProps = { waveIndex: 54 };
    game.scene["handleNonFixedBattle"](third);
    expect(third.trainer?.haunted).toBe(true);
    expect(third.trainer?.jolly).toBe(false);
  });

  it.each([1, 2, 3] as const)("gives each of %i trainers one toy, preserving party limits and owner lanes", count => {
    game.scene.configureTwoPlayerMode(count > 1, 6, false, count);
    makeBattle();
    prepareJollyRocketParty();
    const party = game.scene.getEnemyParty();
    const owners = [...new Set(party.map(p => p.trainerSlot))];
    expect(owners).toHaveLength(count);
    for (const owner of owners) {
      const owned = party.filter(p => p.trainerSlot === owner);
      expect(owned.length).toBeLessThanOrEqual(6);
      expect(owned.filter(p => p.species.speciesId === SpeciesId.MISSFIT_TOY)).toHaveLength(1);
      expect(owned.find(p => p.species.speciesId === SpeciesId.MISSFIT_TOY)?.passive).toBe(true);
    }
    expect(new Set(party.slice(0, count).map(p => p.trainerSlot)).size).toBe(count);
    expect(game.scene.currentBattle.enemyLevels).toEqual(party.map(p => p.level));
    if (count > 1) {
      game.scene.privateTurnSelection = true;
      vi.spyOn(game.scene.uiInputs, "privateFightSeats", "get").mockReturnValue(count);
      vi.spyOn(game.scene.uiInputs, "privateTrainerFightsEnabled", "get").mockReturnValue(true);
      expect(canPlanPrivateTurn()).toBe(true);
    }
  });

  it("replaces the weakest member of a full six rather than adding a seventh", () => {
    const trainer = makeBattle();
    game.scene.currentBattle.waveIndex = 152;
    const generated = vi.spyOn(trainer, "genPartyMember");
    prepareJollyRocketParty();
    const originals = generated.mock.results.map(result => result.value as Pokemon);
    expect(originals).toHaveLength(6);
    const weakest = originals.reduce((a, b) => b.level < a.level
      || (b.level === a.level && b.getSpeciesForm().baseTotal < a.getSpeciesForm().baseTotal) ? b : a);
    expect(game.scene.getEnemyParty()).toHaveLength(6);
    expect(game.scene.getEnemyParty().some(p => p.id === weakest.id)).toBe(false);
    expect(game.scene.getEnemyParty().filter(p => p.species.speciesId === SpeciesId.MISSFIT_TOY)).toHaveLength(1);
  });

  it("starts Diamond Dust, saves Jolly typing, and does not restore weather over a saved replacement", async () => {
    const trainer = makeBattle();
    vi.spyOn(game.scene.gameData, "saveAll").mockResolvedValue(true);
    vi.spyOn(trainer, "loadAssets").mockResolvedValue(undefined);
    vi.spyOn(trainer, "initSprite").mockImplementation(() => {});
    vi.spyOn(trainer, "genAI").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue(undefined);
    vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    const phase = new EncounterPhase(false);
    const encounter = vi.spyOn(phase as any, "doEncounter").mockImplementation(() => {});
    phase.start();
    await vi.waitFor(() => expect(encounter).toHaveBeenCalled());
    for (const p of game.scene.getEnemyParty()) {
      expect(p.getTypes()).toContain(PokemonType.ICE);
      p.resetSummonData();
      expect(p.getTypes()).toContain(PokemonType.ICE);
      expect(new PokemonData(p).jolly).toBe(true);
    }
    expect(game.scene.arena.weatherType).toBe(WeatherType.DIAMOND_DUST);
    expect(game.scene.arena.weather?.turnsLeft).toBe(0);
    const restored = new TrainerData(JSON.parse(JSON.stringify(new TrainerData(trainer)))).toTrainer();
    expect(restored.jollyRocket).toBe(true);
    expect(restored.getName()).toContain("Jolly");
    game.scene.arena.trySetWeather(WeatherType.RAIN);
    const loaded = new EncounterPhase(true);
    const loadedEncounter = vi.spyOn(loaded as any, "doEncounter").mockImplementation(() => {});
    loaded.start();
    await vi.waitFor(() => expect(loadedEncounter).toHaveBeenCalled());
    expect(game.scene.arena.weatherType).toBe(WeatherType.RAIN);
  });

  it("grants one shared parcel per victory, not one per player", () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    makeBattle();
    game.scene.seasonalEncounters.winter.roll(52, () => 0);
    expect(grantJollyVictoryGift()).toHaveLength(1);
    expect(grantJollyVictoryGift()).toHaveLength(0);
    expect(game.scene.seasonalEncounters.winter.gifts).toBe(1);
  });
});
