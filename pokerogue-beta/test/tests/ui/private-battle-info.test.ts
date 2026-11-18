import { UiInputs } from "#app/ui-inputs";
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { PrivateFightPhase } from "#phases/private-fight-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

describe("Private battle inspection", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let inputs: UiInputs;
  let events: Phaser.Events.EventEmitter;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    const scene = game.scene;
    scene.newBattle();
    const player = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 5);
    const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 5, TrainerSlot.NONE);
    scene.getPlayerParty(0).push(player);
    scene.getEnemyParty().push(enemy);
    scene.field.add([player, enemy]);
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(new PrivateFightPhase(new Map()));
    const previous = scene.uiInputs;
    const previousMode = scene.ui.getMode();
    events = new Phaser.Events.EventEmitter();
    inputs = scene.uiInputs = Object.assign(Object.create(UiInputs.prototype), { events });
    inputs.listenInputs();
    onTestFinished(() => {
      scene.ui["mode"] = previousMode;
      scene.uiInputs = previous;
      events.removeAllListeners();
    });
  });

  it.each([UiMode.COMMAND, UiMode.FIGHT, UiMode.TARGET_SELECT, UiMode.MESSAGE, UiMode.CONFIRM])("holds C and V independently in mode %i", mode => {
    const scene = game.scene;
    scene.ui["mode"] = mode;
    scene.showMovesetFlyout = scene.showArenaFlyout = true;
    const stats = vi.spyOn(game.field.getPlayerPokemon(), "toggleStats").mockImplementation(() => {});
    const moves = vi.spyOn(game.field.getEnemyPokemon(), "toggleFlyout").mockImplementation(() => {});
    const field = vi.spyOn(scene, "processInfoButton").mockImplementation(() => {});
    const input = (button: Button, pressed: boolean) => inputs["processLocalButtonInput"](button, pressed);
    expect(input(Button.STATS, true)).toBe(true);
    expect(input(Button.CYCLE_TERA, true)).toBe(true);
    expect(input(Button.CYCLE_TERA, true)).toBe(true); // Controller repeat.
    expect(input(Button.STATS, false)).toBe(true);
    expect(stats.mock.calls).toEqual([[true], [false]]);
    expect(field.mock.calls).toEqual([[true]]);
    expect(input(Button.CYCLE_TERA, false)).toBe(true);
    expect(field.mock.calls).toEqual([[true], [false]]);
    expect(moves.mock.calls).toEqual(field.mock.calls);
  });

  it.each(["lock", "pause"])("dismisses both holds on %s and consumes late releases locally", async transition => {
    const scene = game.scene;
    scene.ui["mode"] = UiMode.COMMAND;
    const stats = vi.spyOn(inputs, "buttonStats").mockImplementation(() => {});
    const info = vi.spyOn(inputs, "buttonInfo").mockImplementation(() => {});
    const shared = vi.spyOn(scene, "getLocalInputSeatForInput");
    inputs["processLocalButtonInput"](Button.STATS, true);
    inputs["processLocalButtonInput"](Button.CYCLE_TERA, true);
    if (transition === "pause") await scene.ui.dismissPrivateDraft();
    else await scene.ui.setMode(UiMode.MESSAGE);
    expect(stats.mock.calls).toEqual([[true], [false]]);
    expect(info.mock.calls).toEqual([[true], [false]]);
    vi.mocked(scene.phaseManager.getCurrentPhase).mockRestore();
    vi.spyOn(scene, "canAcceptLocalInput").mockReturnValue(false);
    for (const button of [Button.STATS, Button.CYCLE_TERA]) {
      events.emit("input_up", { button });
      expect(inputs["privateInfoHolds"]?.has(button)).toBe(false);
    }
    expect(shared).not.toHaveBeenCalled();
    expect(stats).toHaveBeenCalledTimes(2);
    expect(info).toHaveBeenCalledTimes(2);
  });
});
