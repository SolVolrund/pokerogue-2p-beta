import type { PlayerIndex } from "#app/battle-scene";
import { Egg } from "#data/egg";
import { EggHatchData } from "#data/egg-hatch-data";
import { Button } from "#enums/buttons";
import { EggTier } from "#enums/egg-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { EggHatchPhase } from "#phases/egg-hatch-phase";
import { EggLapsePhase } from "#phases/egg-lapse-phase";
import { EggSummaryPhase } from "#phases/egg-summary-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("UI - Egg hatch ownership", () => {
  let phaser: Phaser.Game;
  let game: GameManager;

  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    vi.spyOn(scene.ui, "setModeForceTransition").mockResolvedValue();
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    vi.spyOn(scene, "savePlayerSystemSaveLocal").mockImplementation(() => {});
    vi.spyOn(scene.uiInputs, "broadcastTwoPlayerCheckpoint").mockReturnValue(false);
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  function summary(owner: PlayerIndex) {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 5);
    const data = new EggHatchData(pokemon, 0);
    vi.spyOn(data, "setDex").mockImplementation(() => {});
    vi.spyOn(data, "updatePokemon").mockResolvedValue();
    const phase = new EggSummaryPhase([data], owner);
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    return { phase, data };
  }

  for (const privateMode of [false, true]) {
    for (const playerCount of [2, 3] as const) {
      it.each((playerCount === 2 ? [0, 1] : [0, 1, 2]) as PlayerIndex[])(
        `gives P%i their summary in ${playerCount}P with private=${privateMode}`,
        async owner => {
          const scene = game.scene;
          scene.configureTwoPlayerMode(true, 6, false, playerCount);
          scene.privateTurnSelection = privateMode;
          const previous = owner === 0 ? 1 : 0;
          scene.waitForPlayerInput(previous);
          const { phase, data } = summary(owner);
          const dispatched = vi.spyOn(scene.uiInputs as any, "processButtonInput").mockReturnValue(true);

          await phase.start();
          expect(scene.activePlayerIndex).toBe(owner);
          expect(scene.inputOwner).toBe(owner);
          expect(scene.windowType).toBe(owner + 1);
          expect(scene.ui.setModeForceTransition).toHaveBeenCalledWith(UiMode.EGG_HATCH_SUMMARY, [data], owner);
          expect(data.setDex).toHaveBeenCalledWith(scene.getPlayerGameData(owner));
          expect(data.updatePokemon).toHaveBeenCalledWith(false, scene.getPlayerGameData(owner), owner);
          expect(scene.savePlayerSystemSaveLocal).toHaveBeenCalledWith(owner);
          for (const seat of scene.getActivePlayerIndexes()) {
            scene.twoPlayerLocalInputSeat = seat;
            expect(scene.canAcceptLocalInput()).toBe(seat === owner);
            expect(scene.uiInputs.processRemoteInput(seat, Button.RIGHT)).toBe(seat === owner);
          }
          expect(scene.uiInputs.processRemoteInput("ep", Button.CANCEL)).toBe(false);
          expect(dispatched).toHaveBeenCalledOnce();

          phase.end();
          await Promise.resolve();
          expect(scene.activePlayerIndex).toBe(previous);
          expect(scene.inputOwner).toBe(previous);
          expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce();
        },
      );
    }
  }

  it("hands control from P2's summary to P3's summary", async () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(0);
    scene.setInputOwner("both");
    const first = summary(1).phase;
    await first.start();
    expect(scene.inputOwner).toBe(1);
    first.end();
    await Promise.resolve();
    expect(scene.inputOwner).toBe("both");
    const second = summary(2).phase;
    await second.start();
    expect(scene.inputOwner).toBe(2);
    expect(scene.canAcceptRemoteInput(1)).toBe(false);
    expect(scene.canAcceptRemoteInput(2)).toBe(true);
    second.end();
    await Promise.resolve();
    expect(scene.activePlayerIndex).toBe(0);
    expect(scene.inputOwner).toBe("both");
  });

  it.each([1, 2] as const)("assigns animated hatches to P%i and restores the lapse's original owner", async owner => {
    const scene = game.scene;
    scene.waitForPlayerInput(0);
    const lapse = new EggLapsePhase();
    lapse.start();
    vi.mocked(scene.ui.setModeForceTransition).mockImplementation(() => new Promise<void>(() => {}));
    vi.spyOn(scene.phaseManager, "hasPhaseOfType").mockReturnValue(false);
    const phase = new EggHatchPhase(lapse, new Egg({ tier: EggTier.COMMON }), 1, owner);
    phase.start();
    expect(scene.activePlayerIndex).toBe(owner);
    expect(scene.inputOwner).toBe(owner);
    expect(scene.canAcceptRemoteInput(0)).toBe(false);
    expect(scene.canAcceptRemoteInput(owner)).toBe(true);
    vi.mocked(scene.ui.setModeForceTransition).mockResolvedValue();
    phase.end();
    await Promise.resolve();
    expect(scene.ui.setModeForceTransition).toHaveBeenLastCalledWith(UiMode.MESSAGE);
    expect(scene.activePlayerIndex).toBe(0);
    expect(scene.inputOwner).toBe(0);
  });

  it("keeps CPU partner summaries controllable by the host", async () => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, true, 3, [1, 2]);
    scene.twoPlayerLocalInputSeat = 0;
    const { phase } = summary(2);
    await phase.start();
    expect(scene.activePlayerIndex).toBe(2);
    expect(scene.inputOwner).toBe(2);
    expect(scene.canAcceptLocalInput()).toBe(true);
    expect(scene.getLocalInputSeatForInput()).toBe(2);
  });

  it("waits for the last animated hatch to close before advancing, even if end is called twice", async () => {
    const scene = game.scene;
    let finishTransition!: () => void;
    vi.mocked(scene.ui.setModeForceTransition).mockReturnValue(new Promise(resolve => { finishTransition = resolve; }));
    vi.spyOn(scene.phaseManager, "hasPhaseOfType").mockReturnValue(false);
    const phase = new EggHatchPhase(new EggLapsePhase(), new Egg({ tier: EggTier.COMMON }), 1);
    phase.end();
    phase.end();
    expect(scene.phaseManager.shiftPhase).not.toHaveBeenCalled();
    expect(scene.ui.setModeForceTransition).toHaveBeenCalledExactlyOnceWith(UiMode.MESSAGE);
    finishTransition();
    await Promise.resolve();
    expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce();
  });

  it("clears between consecutive animated eggs without leaving hatch mode", () => {
    const scene = game.scene;
    vi.spyOn(scene.phaseManager, "hasPhaseOfType").mockReturnValue(true);
    const handler = scene.ui.handlers[UiMode.EGG_HATCH_SCENE];
    const clear = vi.spyOn(handler, "clear");
    const phase = new EggHatchPhase(new EggLapsePhase(), new Egg({ tier: EggTier.COMMON }), 2);
    phase["eggHatchHandler"] = handler as typeof phase["eggHatchHandler"];
    phase.end();
    expect(clear).toHaveBeenCalledOnce();
    expect(scene.ui.setModeForceTransition).not.toHaveBeenCalled();
    expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce();
  });

  it("lets EP advance CPU-owned eggs in CPU-versus-EP mode", async () => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, true, 3, [0, 1, 2], false, true);
    scene.twoPlayerLocalInputSeat = "ep";
    const { phase, data } = summary(1);
    await phase.start();
    expect(scene.activePlayerIndex).toBe(1);
    expect(scene.inputOwner).toBe("ep");
    expect(scene.canAcceptLocalInput()).toBe(true);
    expect(scene.canAcceptRemoteInput(0)).toBe(false);
    expect(data.updatePokemon).toHaveBeenCalledWith(false, scene.getPlayerGameData(1), 1);
  });

  it("does not assign multiplayer control in a single-player game", async () => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(false);
    const wait = vi.spyOn(scene, "waitForPlayerSideProgressionInput");
    const { phase } = summary(0);
    await phase.start();
    expect(wait).not.toHaveBeenCalled();
    expect(scene.inputOwner).toBe("none");
  });
});
