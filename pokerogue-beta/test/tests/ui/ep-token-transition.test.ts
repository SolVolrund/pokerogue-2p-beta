import * as Tokens from "#data/vs-enemy-tokens";
import { UiMode } from "#enums/ui-mode";
import { EnemyPlayerTokenRewardPhase } from "#phases/enemy-player-token-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("EP token screen transitions", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, true, 3, [0, 1, 2], false, true);
    game.scene.newBattle();
    game.scene.currentBattle.waveIndex = 20;
    vi.spyOn(game.scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    vi.spyOn(game.scene.ui, "setModeWithoutClear").mockResolvedValue();
  });
  afterEach(() => game.scene.configureTwoPlayerMode(false));

  it("waits for the previous screen to clear before displaying the token overlay", async () => {
    const scene = game.scene;
    let finishTransition!: () => void;
    vi.spyOn(scene.ui, "setMode").mockReturnValue(new Promise(resolve => { finishTransition = resolve; }));
    const text = vi.spyOn(scene.ui, "showText").mockImplementation((_text, _delay, callback) => { callback?.(); });
    const opening = new EnemyPlayerTokenRewardPhase().start();
    expect(scene.ui.setMode).toHaveBeenCalledWith(UiMode.MESSAGE);
    expect(text).not.toHaveBeenCalled();
    expect(scene.ui.setModeWithoutClear).not.toHaveBeenCalled();
    finishTransition();
    await opening;
    expect(scene.ui.setModeWithoutClear).toHaveBeenCalledWith(UiMode.OPTION_SELECT,
      expect.objectContaining({ noCancel: true, options: expect.any(Array) }), null, true);
    expect(scene.inputOwner).toBe("ep");
  });

  it("also clears the previous screen when there are no eligible tokens", async () => {
    const scene = game.scene;
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(Tokens, "getEnemyPlayerTokenRewardOptions").mockReturnValue([]);
    await new EnemyPlayerTokenRewardPhase().start();
    expect(scene.ui.setMode).toHaveBeenCalledExactlyOnceWith(UiMode.MESSAGE);
    expect(scene.ui.setModeWithoutClear).not.toHaveBeenCalled();
    expect(scene.phaseManager.shiftPhase).toHaveBeenCalledOnce();
  });
});
