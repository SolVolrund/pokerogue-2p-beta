import { pokerogueApi } from "#api/api";
import * as account from "#app/account";
import { loggedInUser, updateUserInfo } from "#app/account";
import { getGameMode } from "#app/game-mode";
import * as appConstants from "#constants/app-constants";
import { Challenges } from "#enums/challenges";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameOverPhase } from "#phases/game-over-phase";
import { LoginPhase } from "#phases/login-phase";
import { GameData } from "#system/game-data";
import { RibbonData } from "#system/ribbons/ribbon-data";
import { GameManager } from "#test/framework/game-manager";
import { decrypt } from "#utils/data";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Monotype achievements and permanent profile ownership", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let own: GameData;
  const url = window.location.href;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    vi.spyOn(appConstants, "bypassLogin", "get").mockReturnValue(true);
    await updateUserInfo();
    vi.spyOn(GameData.prototype, "verify").mockResolvedValue(true);
    own = new GameData(true);
    own.trainerId = 100;
    game.scene.gameData = own;
    game.scene.markLocalPlayerSystemSaveLoaded();
    own.saveSystemLocal();
    window.history.replaceState({}, "", "?onlineLobby=1&twoPlayerSession=award-audit");
    game.scene.twoPlayerLocalInputSeat = 0;
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    for (const index of [1, 2] as const) {
      const remote = new GameData(true);
      remote.trainerId = 100 + index;
      game.scene.applyTwoPlayerProfileSnapshot({
        playerIndex: index,
        playerCardVersion: 1,
        systemSave: remote.getSystemSaveDataString(),
      });
    }
    game.scene.gameMode = getGameMode(GameModes.CHALLENGE);
    game.scene.gameMode.setChallengeValue(Challenges.SINGLE_TYPE_P1, 1);
    game.scene.gameMode.setChallengeValue(Challenges.SINGLE_TYPE_P2, 11);
    game.scene.gameMode.setChallengeValue(Challenges.SINGLE_TYPE_P3, 16);
    const species = [SpeciesId.MILTANK, SpeciesId.SQUIRTLE, SpeciesId.DRATINI];
    for (const index of [0, 1, 2] as const) {
      const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(species[index]), 100);
      game.scene.getPlayerParty(index).push(pokemon);
    }
    game.scene.newBattle();
    game.scene.currentBattle.waveIndex = 200;
    await own.saveAll(true);
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
    window.history.replaceState({}, "", url);
    localStorage.removeItem(`data_${loggedInUser?.username}`);
  });

  function saved() {
    return GameData.fromRawSystem(decrypt(localStorage.getItem(`data_${loggedInUser?.username}`)!, true), false);
  }
  function mono(profile: GameData) {
    return Object.keys(profile.achvUnlocks)
      .filter(k => k.startsWith("MONO_"))
      .sort();
  }
  async function complete() {
    const phase = new GameOverPhase(true);
    phase["getRunHistoryEntry"] = async () => game.scene.gameData.getSessionSaveData();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    vi.spyOn(game.scene.gameData, "saveRunHistory").mockResolvedValue(true);
    vi.spyOn(game.scene.ui, "shouldSkipDialogue").mockReturnValue(true);
    vi.spyOn(pokerogueApi.savedata.session, "newclear").mockResolvedValue(true);
    vi.spyOn(game.scene.gameData, "offlineNewClear").mockResolvedValue(true);
    const delayed = vi.spyOn(game.scene.time, "delayedCall").mockReturnValue({} as Phaser.Time.TimerEvent);
    let finishFade!: () => void;
    vi.spyOn(game.scene.ui, "fadeOut").mockReturnValue(
      new Promise(resolve => {
        finishFade = resolve;
      }),
    );
    phase.handleGameOver();
    await vi.waitFor(() => expect(delayed.mock.calls.some(call => call[0] === 1000)).toBe(true));
    delayed.mock.calls.find(call => call[0] === 1000)![1]();
    finishFade();
    await Promise.resolve();
    await Promise.resolve();
  }

  it.each([
    0, 1, 2,
  ] as const)("keeps P1's achievements/ribbons isolated through victory and save with active player %s", async active => {
    game.scene.setActivePlayerIndex(active);
    await complete();
    expect(mono(own)).toEqual(["MONO_NORMAL"]);
    await game.scene.gameData.saveAll(true, true, true);
    expect(mono(saved())).toEqual(["MONO_NORMAL"]);
    expect(saved().dexData[SpeciesId.MILTANK].ribbons.has(RibbonData.MONO_NORMAL)).toBe(true);
    expect(saved().dexData[SpeciesId.SQUIRTLE].ribbons.has(RibbonData.MONO_WATER)).toBe(false);
    for (const index of [1, 2] as const) {
      const remote = game.scene.getPlayerGameData(index);
      expect(
        game.scene.applyTwoPlayerProfileSnapshot({
          playerIndex: index,
          playerCardVersion: 1,
          systemSave: remote.getSystemSaveDataString(),
        }),
      ).toBe(true);
    }
    await game.scene.gameData.saveAll(true, true, true);
    expect(mono(saved())).toEqual(["MONO_NORMAL"]);
  });

  it.each([false, true])("discards retired partner writes, including after leaving multiplayer=%s", async leave => {
    const oldRemote = game.scene.getPlayerGameData(1);
    oldRemote.achvUnlocks.MONO_WATER = 1234;
    game.scene.applyTwoPlayerProfileSnapshot({
      playerIndex: 1,
      playerCardVersion: 1,
      systemSave: oldRemote.getSystemSaveDataString(),
    });
    if (leave) {
      game.scene.configureTwoPlayerMode(false);
    }
    oldRemote.saveSystemLocal();
    expect(mono(saved())).toEqual([]);
    vi.spyOn(appConstants, "bypassLogin", "get").mockReturnValue(false);
    const update = vi.spyOn(pokerogueApi.savedata.system, "update").mockResolvedValue("");
    expect(await oldRemote.saveSystem()).toBe(true);
    expect(update).not.toHaveBeenCalled();
    vi.spyOn(appConstants, "bypassLogin", "get").mockReturnValue(true);
    expect(saved().trainerId).toBe(own.trainerId);
  });

  it("checks reloading a local save into the active partner profile cannot retain partner achievements", async () => {
    own.achvUnlocks.MONO_NORMAL = 1000;
    own.dexData[SpeciesId.MILTANK].ribbons.award(RibbonData.MONO_NORMAL);
    own.saveSystemLocal();
    const remote = game.scene.getPlayerGameData(1);
    remote.achvUnlocks.MONO_WATER = 2000;
    remote.dexData[SpeciesId.SQUIRTLE].ribbons.award(RibbonData.MONO_WATER);
    game.scene.setActivePlayerIndex(1);
    await game.scene.gameData.loadSystem();
    game.scene.markLocalPlayerSystemSaveLoaded();
    await game.scene.gameData.saveAll(true);
    expect(saved().dexData[SpeciesId.SQUIRTLE].ribbons.has(RibbonData.MONO_WATER)).toBe(false);
    expect(saved().dexData[SpeciesId.MILTANK].ribbons.has(RibbonData.MONO_NORMAL)).toBe(true);
    expect(mono(saved())).toEqual(["MONO_NORMAL"]);
  });

  it("loading the explicit local profile avoids the achievement leak while P2 is active", async () => {
    own.achvUnlocks.MONO_NORMAL = 1000;
    own.saveSystemLocal();
    game.scene.getPlayerGameData(1).achvUnlocks.MONO_WATER = 2000;
    game.scene.setActivePlayerIndex(1);
    await game.scene.getLocalPlayerSystemSave().loadSystem();
    await game.scene.gameData.saveAll(true);
    expect(mono(saved())).toEqual(["MONO_NORMAL"]);
  });

  it("replaces achievement and voucher unlocks when reloading a profile, including empty snapshots", async () => {
    own.achvUnlocks.MONO_NORMAL = 1000;
    own.voucherUnlocks.CLASSIC_VICTORY = 1000;
    const clean = own.getSystemSaveDataString();
    own.achvUnlocks.MONO_WATER = 2000;
    own.voucherUnlocks.MONO_WATER = 2000;
    expect(await own.initSystem(clean)).toBe(true);
    expect(mono(own)).toEqual(["MONO_NORMAL"]);
    expect(own.voucherUnlocks).toEqual({ CLASSIC_VICTORY: 1000 });
    const empty = own.getSystemSaveData();
    empty.achvUnlocks = {};
    empty.voucherUnlocks = {};
    expect(await own.initSystem(JSON.stringify(empty, (_key, v) => (typeof v === "bigint" ? v.toString() : v)))).toBe(
      true,
    );
    expect(own.achvUnlocks).toEqual({});
    expect(own.voucherUnlocks).toEqual({});
  });

  it.each([
    1, 2,
  ] as const)("login loads the device owner's profile with P%s active, even if the active player changes during loading", async active => {
    own.achvUnlocks.MONO_NORMAL = 1000;
    own.saveSystemLocal();
    const remote = game.scene.getPlayerGameData(active);
    remote.achvUnlocks.MONO_WATER = 2000;
    game.scene.setActivePlayerIndex(active);
    vi.spyOn(account, "updateUserInfo").mockResolvedValue([true, 200]);
    const remoteLoad = vi.spyOn(remote, "loadSystem");
    const load = own.loadSystem.bind(own);
    vi.spyOn(own, "loadSystem").mockImplementation(async () => {
      const success = await load();
      game.scene.setActivePlayerIndex(active === 1 ? 2 : 1);
      return success;
    });
    const phase = new LoginPhase();
    vi.spyOn(phase, "end").mockResolvedValue();
    await phase.start();
    expect(own.loadSystem).toHaveBeenCalledOnce();
    expect(remoteLoad).not.toHaveBeenCalled();
    expect(game.scene.getLocalPlayerSystemSave()).toBe(own);
    expect(mono(remote)).toEqual(["MONO_WATER"]);
    expect(mono(own)).toEqual(["MONO_NORMAL"]);
  });

  it("the login form also loads and retains the device owner's profile", async () => {
    game.scene.setActivePlayerIndex(1);
    const phase = new LoginPhase();
    vi.spyOn(phase, "end").mockResolvedValue();
    vi.spyOn(account, "updateUserInfo").mockResolvedValue([true, 200]);
    const load = vi.spyOn(own, "loadSystem").mockResolvedValue(true);
    const mode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue();
    phase.goToLogin();
    const config = mode.mock.calls.find(call => call[0] === UiMode.LOGIN_FORM)![1];
    game.scene.setActivePlayerIndex(2);
    await config.buttonActions[0]();
    expect(load).toHaveBeenCalledOnce();
    expect(game.scene.getLocalPlayerSystemSave()).toBe(own);
  });

  it("still caches updates for the current partner without touching the permanent save", () => {
    const remote = game.scene.getPlayerGameData(1);
    remote.achvUnlocks.MONO_WATER = 2000;
    remote.saveSystemLocal();
    expect(mono(saved())).toEqual([]);
    const cached = GameData.fromRawSystem(localStorage.getItem("pokerogue_2p_session_system_save_1")!, false);
    expect(mono(cached)).toEqual(["MONO_WATER"]);
  });
});
