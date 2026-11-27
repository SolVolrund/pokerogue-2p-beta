import type { PlayerIndex } from "#app/battle-scene";
import type { Phase } from "#app/phase";
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { MiningPhase } from "#phases/mining-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const rewards = ["nugget", "lightclay", "normalgem"].map(itemId => ({
  template: { key: itemId, itemId, templateType: "reward", widthCells: 1, heightCells: 1 },
  x: 0,
  y: 0,
  uncovered: true,
}));

describe("Mining reward handoff", () => {
  let phaser: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    for (const owner of [0, 1, 2] as const) {
      scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 30));
    }
    scene.phaseManager.clearAllPhases();
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    // The default text mock auto-accepts prompts, hiding UI/input handoff bugs.
    vi.spyOn(scene.ui, "showText").mockImplementation((text, _delay, callback, callbackDelay, prompt, promptDelay) => {
      scene.ui.getMessageHandler().showText(text, 0, callback, callbackDelay, prompt, promptDelay);
    });
  });

  afterEach(() => {
    game.scene.ui.getMessageHandler().clearText();
    game.scene.configureTwoPlayerMode(false);
  });

  function nextPhase(): Phase | undefined {
    return game.scene.phaseManager["phaseQueue"].getNextPhase();
  }

  function advanceRewardMessage(phase: Phase | undefined): void {
    expect(phase?.phaseName).toBe("MessagePhase");
    const end = vi.spyOn(phase!, "end").mockImplementation(() => {});
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase!);
    phase!.start();
    expect(game.scene.ui.getMode()).toBe(UiMode.MESSAGE);
    expect(game.scene.ui.getMessageHandler().getTwoPlayerMessageInputContextKey()).toBeDefined();
    expect(game.scene.ui.processInput(Button.ACTION)).toBe(true);
    expect(end).toHaveBeenCalledOnce();
  }

  it.each([
    [1, 0], [2, 0], [2, 1], [3, 2],
  ] as const)("advances all three ordinary reward prompts with %i players, owner %i", async (count, owner) => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(count > 1, 6, false, count);
    scene.setActivePlayerIndex(owner);
    const mining = new MiningPhase(owner, true);
    mining["rewards"] = rewards;
    await scene.ui.setMode(UiMode.MINING_INPUT, { onConfirm: () => true });
    expect(mining["finish"](false)).toBe(true);
    expect(mining["finish"](false)).toBe(false);
    await vi.waitFor(() => expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce());

    for (const reward of rewards) {
      advanceRewardMessage(nextPhase());
      const selection = nextPhase();
      expect(selection?.is("SelectModifierPhase")).toBe(true);
      if (selection?.is("SelectModifierPhase")) {
        expect(selection["playerIndex"]).toBe(owner);
        const options = selection["customModifierSettings"]!.guaranteedModifierTypeOptions!;
        expect(options).toHaveLength(1);
        expect(options[0].type.name).toBe(mining["getRewardModifierType"](reward.template)!.name);
        selection["setActiveRewardPlayer"]();
        expect(scene.activePlayerIndex).toBe(owner);
        if (count > 1) expect(scene.inputOwner).toBe(owner);
      }
    }
    expect(nextPhase()?.phaseName).toBe("PostMysteryEncounterPhase");
    expect(nextPhase()).toBeUndefined();
  });

  it.each([2, 3] as const)("finishes each miner's rewards before the next turn in a %i-player run", async count => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, count);
    const miners = Array.from({ length: count }, (_, owner) => new MiningPhase(owner as PlayerIndex, owner === count - 1));
    for (const mining of miners) scene.phaseManager.pushPhase(mining);

    for (const [owner, mining] of miners.entries()) {
      expect(nextPhase()).toBe(mining);
      scene.setActivePlayerIndex(owner as PlayerIndex);
      mining["rewards"] = rewards;
      await scene.ui.setMode(UiMode.MINING_INPUT, { onConfirm: () => true });
      mining["finish"](false);
      await vi.waitFor(() => expect(scene.phaseManager.shiftPhase).toHaveBeenCalledTimes(owner + 1));
      for (let index = 0; index < rewards.length; index++) {
        advanceRewardMessage(nextPhase());
        const selection = nextPhase();
        expect(selection?.is("SelectModifierPhase")).toBe(true);
        if (selection?.is("SelectModifierPhase")) expect(selection["playerIndex"]).toBe(owner);
      }
    }
    expect(nextPhase()?.phaseName).toBe("PostMysteryEncounterPhase");
    expect(nextPhase()).toBeUndefined();
  });

  it("waits for dialogue mode before ending mining or queuing ordinary rewards", async () => {
    const scene = game.scene;
    const mining = new MiningPhase(1, false);
    mining["rewards"] = rewards;
    await scene.ui.setMode(UiMode.MINING_INPUT, { onConfirm: () => true });
    const setMode = scene.ui.setMode.bind(scene.ui);
    let finishTransition!: () => void;
    vi.spyOn(scene.ui, "setMode").mockImplementation((mode, ...args) => new Promise<void>(resolve => {
      finishTransition = () => { void setMode(mode, ...args).then(resolve); };
    }));
    mining["finish"](false);
    expect(scene.ui.getMode()).toBe(UiMode.MINING_INPUT);
    expect(scene.phaseManager.shiftPhase).not.toHaveBeenCalled();
    expect(scene.phaseManager.hasPhaseOfType("MessagePhase")).toBe(false);
    finishTransition();
    await vi.waitFor(() => expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce());
    advanceRewardMessage(nextPhase());
  });

  it.each([
    [false, undefined, "The wall collapsed before you uncovered anything."],
    [true, undefined, "You step away from the mining wall."],
    [false, "The wall crumbles before you can begin mining.", "The wall crumbles before you can begin mining."],
  ] as const)("keeps the non-reward exit responsive (cancelled=%s, override=%s)", async (cancelled, override, message) => {
    const scene = game.scene;
    const mining = new MiningPhase(1, true);
    await scene.ui.setMode(UiMode.MINING_INPUT, { onConfirm: () => true });
    mining["finish"](cancelled, override);
    await vi.waitFor(() => {
      expect(scene.ui.showText).toHaveBeenCalledWith(message, null, expect.any(Function), null, true);
      expect(scene.ui.getMessageHandler().getTwoPlayerMessageInputContextKey()).toBeDefined();
    });
    expect(scene.ui.getMode()).toBe(UiMode.MESSAGE);
    expect(scene.ui.processInput(Button.ACTION)).toBe(true);
    await vi.waitFor(() => expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce());
    expect(nextPhase()?.phaseName).toBe("PostMysteryEncounterPhase");
    expect(nextPhase()).toBeUndefined();
  });
});
