import { modifierTypes } from "#data/data-lists";
import { TerastallizeAccessModifier } from "#modifiers/modifier";
import { BattleEndPhase } from "#phases/battle-end-phase";
import { PrivateFightPhase, PrivatePauseMenuPhase } from "#phases/private-fight-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private battle modifier bar ownership", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 0;
    for (const owner of [0, 1, 2] as const) {
      scene.getPlayerModifiers(owner).push(new TerastallizeAccessModifier(modifierTypes.TERA_ORB()));
    }
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  it.each([0, 1, 2] as const)("keeps local P%i items while shared command resolution changes owners", local => {
    const scene = game.scene;
    scene.twoPlayerLocalInputSeat = local;
    scene.setActivePlayerIndex(2);
    scene.setPrivateBattleModifierBar(true);
    for (const owner of [0, 1, 2] as const) {
      scene.setActivePlayerIndex(owner);
      expect(scene.activePlayerIndex).toBe(owner);
      expect(scene.modifiers).toBe(scene.getPlayerModifiers(owner));
      expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(local));
    }
  });

  it("refreshes local item changes and ignores remote item redraws without skipping their updates", () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(2);
    scene.setPrivateBattleModifierBar(true);
    const redraw = vi.spyOn(scene.getModifierBar(), "updateModifiers");
    const recalculate = vi.spyOn(scene, "updatePartyForModifiers");
    scene.getPlayerModifiers(0).push(new TerastallizeAccessModifier(modifierTypes.TERA_ORB()));
    scene.updateModifiers(true, true, 0);
    expect(redraw).toHaveBeenCalledWith(scene.getPlayerModifiers(0));
    redraw.mockClear();
    scene.updateModifiers(true, true, 2);
    expect(redraw).not.toHaveBeenCalled();
    expect(recalculate).toHaveBeenLastCalledWith(scene.getPlayerParty(2), true);
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(0));
    const enemyRedraw = vi.spyOn(scene.getModifierBar(true), "updateModifiers");
    scene.updateModifiers(false);
    expect(enemyRedraw).toHaveBeenCalled();
  });

  it("restores the shared owner's items for the Esc menu", () => {
    const scene = game.scene;
    scene.setPrivateBattleModifierBar(true);
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    const phase = new PrivatePauseMenuPhase(1, new Map(), 1, 0);
    phase.start();
    expect(scene.activePlayerIndex).toBe(1);
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(1));
  });

  it("releases the private display for rewards after battle end", () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(2);
    scene.setPrivateBattleModifierBar(true);
    const phase = new BattleEndPhase(false);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    scene.waitForPlayerInput(1);
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(1));
    scene.refreshPlayerModifierBar(true);
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(1));
  });

  it("releases the private display when a draft cannot start", () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(2);
    scene.setPrivateBattleModifierBar(true);
    // Empty active parties force the ordinary sequential fallback.
    const phase = new PrivateFightPhase(new Map());
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(2));
  });

  it("does not retain the display override across battles or in sequential mode", () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(2);
    scene.setPrivateBattleModifierBar(true);
    scene.privateTurnSelection = false;
    scene.refreshPlayerModifierBar();
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(2));
    scene.privateTurnSelection = true;
    scene.newBattle();
    scene.setActivePlayerIndex(1);
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(1));
  });

  it.each(["ep", "both"] as const)("preserves shared display ownership for seat %s", seat => {
    const scene = game.scene;
    scene.twoPlayerLocalInputSeat = seat;
    scene.setPrivateBattleModifierBar(true);
    scene.setActivePlayerIndex(2);
    expect(scene.getModifierBar()["modifierCache"]).toBe(scene.getPlayerModifiers(2));
  });

  it("keeps the local player's enemy items included in VS mode", () => {
    const scene = game.scene;
    scene.twoPlayerVsMode = true;
    const enemyItem = new TerastallizeAccessModifier(modifierTypes.TERA_ORB());
    scene["vsEnemyModifiersByPlayer"][0].push(enemyItem);
    scene.setActivePlayerIndex(2);
    scene.setPrivateBattleModifierBar(true);
    expect(scene.getModifierBar()["modifierCache"]).toEqual([...scene.getPlayerModifiers(0), enemyItem]);
  });
});
