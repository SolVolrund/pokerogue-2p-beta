import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { BiomePoolTier } from "#enums/biome-pool-tier";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Unlockables } from "#enums/unlockables";
import { Pokemon } from "#field/pokemon";
import { getGameMode } from "#app/game-mode";
import { Phase } from "#app/phase";
import type { TwoPlayerTitleStart } from "#app/two-player-input-transport";
import { UiInputs } from "#app/ui-inputs";
import { PrivatePauseMenuPhase } from "#phases/private-fight-phase";
import { TitlePhase } from "#phases/title-phase";
import { GameOverPhase } from "#phases/game-over-phase";
import { pokerogueApi } from "#api/api";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import type { SettingsBossesUiHandler } from "#ui/settings-bosses-ui-handler";
import { NavigationManager } from "#ui/navigation-menu";
import { FINAL_BOSS_SPECIES, getDefeatedFinalBosses, getEnabledFinalBosses,
  getFinalBossSettingKey, getNewRunFinalBossPool, normalizeFinalBossPool } from "#utils/final-boss-settings";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Final boss pool rules", () => {
  it("recognizes legacy boss unlocks, without guessing an Arceus victory", () => {
    expect(getDefeatedFinalBosses({ unlocks: {
      [Unlockables.MINI_BLACK_HOLE]: true,
      [Unlockables.GAMMA_RAY_BURST]: true,
      [Unlockables.OLD_SEA_MAP]: true,
      [Unlockables.UNOWN_BOX]: true,
      [Unlockables.BERSERK_GENE]: true,
    } })).toEqual(FINAL_BOSS_SPECIES.filter(id => id !== SpeciesId.ARCEUS));
    expect(getDefeatedFinalBosses({ defeatedFinalBosses: [SpeciesId.ARCEUS, SpeciesId.ARCEUS, SpeciesId.EEVEE] }))
      .toEqual([SpeciesId.ARCEUS]);
  });

  it("ignores Off preferences for unbeaten bosses", () => {
    const settings = Object.fromEntries(FINAL_BOSS_SPECIES.map(id => [getFinalBossSettingKey(id), 1]));
    expect(getEnabledFinalBosses(settings, {})).toEqual(FINAL_BOSS_SPECIES);
    expect(getEnabledFinalBosses(settings, { defeatedFinalBosses: [SpeciesId.NECROZMA] }))
      .toEqual(FINAL_BOSS_SPECIES.filter(id => id !== SpeciesId.NECROZMA));
  });

  it.each([undefined, null, [], [SpeciesId.EEVEE], "invalid"].map(value => [value]))("defaults invalid or old pools to all bosses: %j", value => {
    expect(normalizeFinalBossPool(value)).toEqual(FINAL_BOSS_SPECIES);
  });

  it("deduplicates valid pools and excludes Unown in Vs, with a nonempty fallback", () => {
    expect(normalizeFinalBossPool([SpeciesId.MEW, SpeciesId.MEW, SpeciesId.EEVEE])).toEqual([SpeciesId.MEW]);
    expect(normalizeFinalBossPool([SpeciesId.UNOWN, SpeciesId.MEW], true)).toEqual([SpeciesId.MEW]);
    expect(normalizeFinalBossPool([SpeciesId.UNOWN], true)).toEqual(FINAL_BOSS_SPECIES.filter(id => id !== SpeciesId.UNOWN));
  });
});

describe("Final boss settings integration", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let originalSettings: string | null;

  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    originalSettings = localStorage.getItem("settings") ?? null;
    localStorage.removeItem("settings");
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    localStorage.setItem("settings", "{}");
    game.scene.configureTwoPlayerMode(false);
    game.scene.twoPlayerLocalInputSeat = 0;
    game.scene.newBattle();
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
    if (originalSettings === null) localStorage.removeItem("settings");
    else localStorage.setItem("settings", originalSettings);
  });

  const handler = () => game.scene.ui.handlers[UiMode.SETTINGS_BOSSES] as SettingsBossesUiHandler;

  it.each([false, true])("routes F/R out of Bosses (private pause %s)", privatePause => {
    if (privatePause) {
      vi.spyOn(game.scene.phaseManager, "getCurrentPhase")
        .mockReturnValue(new PrivatePauseMenuPhase(0, new Map(), 0, 0));
    }
    const menu = handler();
    menu.show([]);
    vi.spyOn(game.scene.ui, "getHandler").mockReturnValue(menu);
    const setMode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue();
    const navigation = NavigationManager.getInstance();
    const inputs: UiInputs = Object.create(UiInputs.prototype);
    const actions = inputs.getActionsKeyDown();
    try {
      navigation.selectedMode = UiMode.SETTINGS_BOSSES;
      actions[Button.CYCLE_FORM]();
      expect(setMode).toHaveBeenLastCalledWith(UiMode.SETTINGS_EVENTS);
      expect(navigation.selectedMode).toBe(UiMode.SETTINGS_EVENTS);

      navigation.selectedMode = UiMode.SETTINGS_BOSSES;
      actions[Button.CYCLE_SHINY]();
      expect(setMode).toHaveBeenLastCalledWith(UiMode.SETTINGS_ITEMS);
      expect(navigation.selectedMode).toBe(UiMode.SETTINGS_ITEMS);
    } finally {
      menu.clear();
      navigation.reset();
    }
  });

  it("only unlocks Off for the host's defeated bosses", () => {
    const menu = handler();
    game.scene.configureTwoPlayerMode(true, 6, false, 2);
    game.scene.getPlayerGameData(1).defeatedFinalBosses = [SpeciesId.ARCEUS];
    game.scene.setActivePlayerIndex(1);
    menu.show([]);
    const index = FINAL_BOSS_SPECIES.indexOf(SpeciesId.ARCEUS);
    expect(menu["getOptionCount"](index)).toBe(1);
    expect(menu.setOptionCursor(index, 1, true)).toBe(false);
    menu.clear();
    game.scene.getPlayerGameData(0).defeatedFinalBosses = [SpeciesId.ARCEUS];
    menu.show([]);
    expect(menu["getOptionCount"](index)).toBe(2);
    expect(menu.setOptionCursor(index, 1, true)).toBe(true);
    menu.clear();
    menu.show([]);
    expect(menu["optionCursors"][index]).toBe(1);
    menu.clear();
  });

  it.each([false, true])("keeps one compatible boss enabled (Vs %s)", vsMode => {
    game.scene.twoPlayerVsMode = vsMode;
    game.scene.gameData.defeatedFinalBosses = [...FINAL_BOSS_SPECIES];
    const menu = handler();
    menu.show([]);
    const eligible = FINAL_BOSS_SPECIES.filter(id => !vsMode || id !== SpeciesId.UNOWN);
    for (const species of eligible.slice(0, -1)) {
      expect(menu.setOptionCursor(FINAL_BOSS_SPECIES.indexOf(species), 1, true)).toBe(true);
    }
    expect(menu.setOptionCursor(FINAL_BOSS_SPECIES.indexOf(eligible.at(-1)!), 1, true)).toBe(false);
    expect(getNewRunFinalBossPool(game.scene.gameData, vsMode).filter(id => eligible.includes(id)))
      .toEqual([eligible.at(-1)]);
    menu.clear();
  });

  it.each([1, 2, "ep"] as const)("syncs boss preferences to seat %s", seat => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.twoPlayerLocalInputSeat = 0;
    const key = getFinalBossSettingKey(SpeciesId.NECROZMA);
    game.scene.gameData.saveSetting(key, 1);
    const snapshot = game.scene.getTwoPlayerSettingsSnapshot()!;
    expect(snapshot.settings[key]).toBe(1);
    game.scene.gameData.saveSetting(key, 0);
    game.scene.twoPlayerLocalInputSeat = seat;
    expect(game.scene.applyTwoPlayerSettingsSnapshot(snapshot)).toBe(true);
    expect(JSON.parse(localStorage.getItem("settings")!)[key]).toBe(1);
  });

  it("serializes and merges defeat records without losing earlier wins", () => {
    game.scene.gameData.defeatedFinalBosses = [SpeciesId.ARCEUS];
    const target = game.scene.gameData.getSystemSaveData();
    expect(target.defeatedFinalBosses).toContain(SpeciesId.ARCEUS);
    const source = { ...target, defeatedFinalBosses: [SpeciesId.NECROZMA] };
    GameData["mergeSystemSaveProgress"](target, source);
    expect(target.defeatedFinalBosses).toEqual(expect.arrayContaining([SpeciesId.ARCEUS, SpeciesId.NECROZMA]));
    const restored = GameData.fromRawSystem(JSON.stringify(target, (_, value) => typeof value === "bigint" ? String(value) : value), false);
    expect(restored.defeatedFinalBosses).toEqual(target.defeatedFinalBosses);
  });

  it.each([[true, 200], [false, 200], [true, 150]] as const)("records an Arceus defeat only for a won finale (%s, wave %s)", async (victory, wave) => {
    game.scene.currentBattle.waveIndex = wave;
    game.scene.currentBattle.classicFinalBossSpeciesId = SpeciesId.ARCEUS;
    expect(game.scene.currentBattle.isClassicFinalBoss).toBe(wave === 200);
    vi.spyOn(pokerogueApi.savedata.session, "newclear").mockResolvedValue(true);
    vi.spyOn(game.scene.gameData, "offlineNewClear").mockResolvedValue(true);
    vi.spyOn(game.scene.gameData, "saveSystemLocal").mockImplementation(() => {});
    vi.spyOn(game.scene.ui, "fadeOut").mockImplementation(() => new Promise(() => {}));
    vi.spyOn(game.scene.time, "delayedCall").mockImplementation((delay, callback) => {
      if (delay === 1000) callback();
      return {} as Phaser.Time.TimerEvent;
    });
    new GameOverPhase(victory).handleGameOver();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(game.scene.gameData.defeatedFinalBosses.includes(SpeciesId.ARCEUS)).toBe(victory && wave === 200);
  });

  it("saves the frozen run pool, independently of later preferences", () => {
    game.scene.finalBossPool = [SpeciesId.ARCEUS];
    game.scene.gameData.saveSetting(getFinalBossSettingKey(SpeciesId.ARCEUS), 1);
    const save = game.scene.gameData.getSessionSaveData();
    expect(save.finalBossPool).toEqual([SpeciesId.ARCEUS]);
    game.scene.finalBossPool.push(SpeciesId.MEW);
    expect(save.finalBossPool).toEqual([SpeciesId.ARCEUS]);
  });

  it.each([false, true])("restores session pools without consulting current preferences (legacy %s)", async legacy => {
    vi.spyOn(game.scene, "loadBiomeAssets").mockResolvedValue();
    game.scene.finalBossPool = [SpeciesId.MEW];
    const save = game.scene.gameData.getSessionSaveData();
    if (legacy) delete save.finalBossPool;
    game.scene.finalBossPool = [SpeciesId.ARCEUS];
    game.scene.gameData.saveSetting(getFinalBossSettingKey(SpeciesId.MEW), 1);
    await game.scene.gameData["initSessionFromData"](save);
    expect(game.scene.finalBossPool).toEqual(legacy ? FINAL_BOSS_SPECIES : [SpeciesId.MEW]);
  });

  it.each([2, 3] as const)("starts %s-player runs with the host's pool, not the guest's preferences", count => {
    game.scene.gameData.defeatedFinalBosses = [SpeciesId.NECROZMA];
    game.scene.gameData.saveSetting(getFinalBossSettingKey(SpeciesId.NECROZMA), 1);
    const host = new TitlePhase();
    host["announceTwoPlayerProfileForStartup"] = () => {};
    host["waitForTwoPlayerProfilesBeforeRun"] = callback => callback();
    vi.spyOn(host, "end").mockImplementation(() => {});
    vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    const broadcast = vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerTitleStart").mockReturnValue(false);
    host["startMultiplayerRun"](GameModes.CLASSIC, count, 6);
    const payload: TwoPlayerTitleStart = JSON.parse(JSON.stringify(broadcast.mock.calls[0][0]));
    expect(payload.finalBossPool).not.toContain(SpeciesId.NECROZMA);
    game.scene.gameData.saveSetting(getFinalBossSettingKey(SpeciesId.NECROZMA), 0);
    game.scene.twoPlayerLocalInputSeat = 1;
    const guest = new TitlePhase();
    guest["announceTwoPlayerProfileForStartup"] = () => {};
    guest["waitForTwoPlayerProfilesBeforeRun"] = callback => callback();
    vi.spyOn(Phase.prototype, "end").mockImplementation(() => {});
    expect(guest["applyRemoteTwoPlayerTitleStart"](payload)).toBe(true);
    expect(game.scene.finalBossPool).toEqual(payload.finalBossPool);
  });

  it.each([GameModes.CLASSIC, GameModes.CHALLENGE])("uses only the saved pool for the finale in mode %s", mode => {
    game.scene.gameMode = getGameMode(mode);
    game.scene.newArena(BiomeId.END);
    game.scene.finalBossPool = [SpeciesId.NECROZMA];
    for (let i = 0; i < 10; i++) {
      expect(game.scene.arena.randomSpecies(200, 200).speciesId).toBe(SpeciesId.NECROZMA);
    }
  });

  it("keeps the original boss pool and ordering when all bosses are enabled", () => {
    game.scene.newArena(BiomeId.END);
    expect(game.scene.arena["pokemonPool"][BiomePoolTier.BOSS]).toEqual(FINAL_BOSS_SPECIES);
  });

  it("does not change ordinary encounters or the scripted Unown finale", () => {
    game.scene.newArena(BiomeId.TOWN);
    game.scene.finalBossPool = [SpeciesId.NECROZMA];
    expect(game.scene.arena.randomSpecies(1, 5).speciesId).not.toBe(SpeciesId.NECROZMA);
    game.scene.newArena(BiomeId.END);
    expect(game.scene.arena.randomSpecies(220, 200).speciesId).toBe(SpeciesId.UNOWN);
  });
});
