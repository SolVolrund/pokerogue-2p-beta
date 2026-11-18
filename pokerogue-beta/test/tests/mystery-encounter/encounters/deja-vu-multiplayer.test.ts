import { Battle } from "#app/battle";
import { BattleType } from "#enums/battle-type";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { DejaVuEncounter } from "#mystery-encounters/deja-vu-encounter";
import { ensureDejaVuScheduledEncounters, getDueDejaVuSchedule } from "#mystery-encounters/deja-vu-ghosts";
import * as Dialogue from "#mystery-encounters/encounter-dialogue-utils";
import * as EncounterUtils from "#mystery-encounters/encounter-phase-utils";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { GameOverPhase } from "#phases/game-over-phase";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import type { OptionSelectConfig } from "#ui/abstract-option-select-ui-handler";
import { getDejaVuGhostRunKey } from "#utils/deja-vu-run-key";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Deja Vu in three-player co-op", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let encounter: MysteryEncounter;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.currentBattle = new Battle(scene.gameMode, { waveIndex: 25, battleType: BattleType.MYSTERY_ENCOUNTER, double: false });
    for (const player of scene.getActivePlayerIndexes()) {
      const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.PIKACHU), 25);
      scene.getPlayerParty(player).splice(0, Infinity, pokemon);
      scene.getPlayerTrainerBackSprite(player).setVisible(true);
    }
    scene.getPlayerGameData(0).setDejaVuGhost({
      mode: scene.gameMode.modeId,
      runKey: getDejaVuGhostRunKey(scene),
      timestamp: 1,
      waveIndex: 22,
      playerGender: scene.getTrainerGender(0),
      party: [{ pokemon: new PokemonData(scene.getPlayerParty(0)[0]), heldItems: [] }],
    });
    ensureDejaVuScheduledEncounters(scene, wave => wave === 25);
    encounter = new MysteryEncounter(DejaVuEncounter);
    scene.currentBattle.mysteryEncounter = encounter;
    expect(encounter.onInit!()).toBe(true);
    vi.spyOn(scene, "savePlayerSystemSaveLocal").mockImplementation(() => {});
    vi.spyOn(Dialogue, "showEncounterText").mockResolvedValue();
    vi.spyOn(EncounterUtils, "initBattleWithEnemyConfig").mockImplementation(async () => {
      encounter.encounterMode = MysteryEncounterMode.TRAINER_BATTLE;
    });
  });

  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  async function chooseSave() {
    encounter.misc.choices = [{ playerIndex: 0, optionIndex: 1 }];
    await encounter.options[0].onOptionPhase!();
  }

  function savedGhost() {
    return game.scene.getPlayerGameData(0).getDejaVuGhost(game.scene.gameMode.modeId, getDejaVuGhostRunKey(game.scene));
  }

  function runRewards() {
    const rewards = game.scene.phaseManager["phaseQueue"].find("MysteryEncounterRewardsPhase")!;
    const continued = vi.spyOn(rewards, "doEncounterRewardsAndContinue").mockImplementation(() => {});
    rewards.start();
    return continued;
  }

  it("hides spectators and keeps the ghost without a reward when only P1 loses", async () => {
    const scene = game.scene;
    const visibility = scene.getActivePlayerIndexes().map(player => vi.spyOn(scene.getPlayerTrainerBackSprite(player), "setVisible"));
    await chooseSave();
    expect(scene.getPlayerFieldOwners()).toEqual([0]);
    expect(visibility[0]).not.toHaveBeenCalledWith(false);
    expect(visibility[1]).toHaveBeenCalledWith(false);
    expect(visibility[2]).toHaveBeenCalledWith(false);
    scene.getPlayerParty(0)[0].hp = 0;
    const prompt = vi.spyOn(scene, "waitForPlayerInput");
    EncounterUtils.handleMysteryEncounterBattleFailed();
    const continued = runRewards();
    await vi.waitFor(() => expect(continued).toHaveBeenCalled());
    expect(prompt).not.toHaveBeenCalled();
    expect(savedGhost()?.timestamp).toBe(1);
    expect(scene.mysteryEncounterSaveData.dejaVuScheduledEncounters[0].completed).toBe(true);
    expect(getDueDejaVuSchedule(scene, 26)).toBeUndefined();
  });

  it("offers recovery to P1 on victory", async () => {
    await chooseSave();
    const prompt = vi.spyOn(game.scene, "waitForPlayerInput");
    vi.spyOn(game.scene.ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    const menu = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue();
    EncounterUtils.handleMysteryEncounterVictory();
    const continued = runRewards();
    expect(prompt.mock.calls).toEqual([[0]]);
    const options = menu.mock.calls.find(([mode]) => mode === UiMode.OPTION_SELECT)![1] as OptionSelectConfig;
    expect(options.options).toHaveLength(2); // The ghost's Pokemon and Let It Fade
    options.options[1].handler();
    await vi.waitFor(() => expect(continued).toHaveBeenCalled());
    expect(savedGhost()).toBeUndefined();
  });

  it("replaces the previous ghost with the current party on a full run loss", async () => {
    const scene = game.scene;
    await chooseSave();
    for (const player of scene.getActivePlayerIndexes()) {
      scene.getPlayerParty(player)[0].hp = 0;
    }
    EncounterUtils.handleMysteryEncounterBattleFailed();
    expect(scene.phaseManager.hasPhaseOfType("GameOverPhase")).toBe(true);
    expect(scene.phaseManager.hasPhaseOfType("MysteryEncounterRewardsPhase")).toBe(false);
    new GameOverPhase(false)["saveDejaVuGhosts"]();
    expect(savedGhost()?.timestamp).not.toBe(1);
    expect(savedGhost()?.waveIndex).toBe(25);
  });

  it("spends a declined ghost without completing another player's overdue encounter", async () => {
    const scene = game.scene;
    const schedules = scene.mysteryEncounterSaveData.dejaVuScheduledEncounters;
    schedules[0].scheduledWave = 24;
    scene.getPlayerGameData(1).setDejaVuGhost({ ...savedGhost()!, timestamp: 2 });
    schedules.push({ ...schedules[0], scheduledWave: 25, ghostTimestampsByPlayer: { 1: 2 } });
    encounter.misc.choices = [{ playerIndex: 0, optionIndex: 2 }];
    await encounter.options[1].onOptionPhase!();
    const continued = runRewards();
    await vi.waitFor(() => expect(continued).toHaveBeenCalled());
    expect(savedGhost()).toBeUndefined();
    expect(schedules[0].completed).toBe(true);
    expect(getDueDejaVuSchedule(scene)).toBe(schedules[1]);
  });
});
