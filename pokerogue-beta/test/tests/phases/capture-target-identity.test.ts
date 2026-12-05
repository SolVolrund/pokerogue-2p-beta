import { Battle } from "#app/battle";
import { Phase } from "#app/phase";
import { createHordeBattleState, HORDE_ENEMY_POSITIONS } from "#data/horde-battle";
import { BattleType } from "#enums/battle-type";
import { Command } from "#enums/command";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { AttemptCapturePhase } from "#phases/attempt-capture-phase";
import { CommandPhase } from "#phases/command-phase";
import { RepositionPhase } from "#phases/reposition-phase";
import { SelectTargetPhase } from "#phases/select-target-phase";
import { TurnStartPhase } from "#phases/turn-start-phase";
import { GameManager } from "#test/framework/game-manager";
import type { TargetSelectCallback } from "#ui/handlers/target-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Capture target identity", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    vi.spyOn(Phase.prototype, "end").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "updateInfo").mockResolvedValue();
    const setPosition = Pokemon.prototype.setFieldPosition;
    vi.spyOn(Pokemon.prototype, "setFieldPosition").mockImplementation(function (
      this: Pokemon, position, _duration, previousCount,
    ) {
      return setPosition.call(this, position, 0, previousCount);
    });
    vi.spyOn(game.scene.phaseManager, "queueTurnEndPhases").mockImplementation(() => {});
  });

  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  function setup(count = 3) {
    const owners = count === 2 ? [0, 1] as const : [0, 1, 2] as const;
    const positions = count === 2
      ? [FieldPosition.LEFT, FieldPosition.RIGHT]
      : [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT];
    game.scene.configureTwoPlayerMode(true, 6, false, owners.length);
    const battle = new Battle(game.scene.gameMode, {
      waveIndex: 21,
      battleType: BattleType.WILD,
      double: true,
      wildBattlerCount: count === 2 ? 2 : 3,
      ...(count === 5 ? { horde: createHordeBattleState([...owners]) } : {}),
    });
    game.scene.currentBattle = battle;
    battle.incrementTurn();
    owners.forEach((owner, index) => {
      const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 50);
      game.scene.getPlayerParty(owner).push(pokemon);
      game.scene.field.add(pokemon);
      pokemon.fieldPosition = positions[index];
      game.scene.getPlayerPokeballCounts(owner)[PokeballType.POKEBALL] = 5;
    });
    battle.enemyParty = (count === 5 ? HORDE_ENEMY_POSITIONS : positions).map(position => {
      const pokemon = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 50, TrainerSlot.NONE);
      game.scene.field.add(pokemon);
      pokemon.fieldPosition = position;
      const [x, y] = pokemon.getFieldPositionOffset();
      pokemon.setPosition(236 + x, 84 + y);
      return pokemon;
    });
    return { battle, enemies: game.scene.getEnemyField(), player: game.scene.getPlayerField()[0] };
  }

  async function swap(pokemon: Pokemon, target: Pokemon) {
    const phase = new RepositionPhase(pokemon.getBattlerIndex(), target.fieldPosition);
    const end = vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    await vi.waitFor(() => expect(end).toHaveBeenCalled());
  }

  function getQueuedCapture(): AttemptCapturePhase {
    let capture: AttemptCapturePhase | undefined;
    game.scene.phaseManager.hasPhaseOfType("AttemptCapturePhase", phase => {
      capture = phase;
      return true;
    });
    expect(capture).toBeDefined();
    return capture!;
  }

  it.each([2, 3, 5])("keeps the selected target through a planned swap with %i enemies", async count => {
    const { battle, enemies, player } = setup(count);
    const target = enemies[0];
    battle.turnCommands[player.getBattlerIndex()] = {
      command: Command.BALL, cursor: PokeballType.POKEBALL, playerIndex: 0,
      targets: [target.getBattlerIndex()], captureTargetId: target.id,
    };
    battle.turnCommands[target.getBattlerIndex()] = {
      command: Command.REPOSITION, cursor: enemies[1].fieldPosition,
    };
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    new TurnStartPhase().start();
    expect(battle.turnCommands[player.getBattlerIndex()]?.targets).toEqual([target.getBattlerIndex()]);
    expect(queue).toHaveBeenNthCalledWith(1, "AttemptCapturePhase", 0, PokeballType.POKEBALL, 0, player);
    const capture = getQueuedCapture();
    expect(capture.getPokemon()).toBe(target);
    await swap(target, enemies[1]);
    expect(capture.getPokemon()).toBe(target);
  });

  it.each([2, 3, 5])("keeps the selected target several turns after a swap with %i enemies", async count => {
    const { battle, enemies, player } = setup(count);
    await swap(enemies[0], enemies[1]);
    for (let turn = 0; turn < 3; turn++) battle.incrementTurn();
    const target = enemies[0];
    // Older command producers still using only battler indexes must not be retargeted either.
    battle.turnCommands[player.getBattlerIndex()] = {
      command: Command.BALL, cursor: PokeballType.POKEBALL, playerIndex: 0,
      targets: [target.getBattlerIndex()],
    };
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    new TurnStartPhase().start();
    expect(queue).toHaveBeenCalledWith("AttemptCapturePhase", 0, PokeballType.POKEBALL, 0, player);
    expect(getQueuedCapture().getPokemon()).toBe(target);
    const [x, y] = target.getFieldPositionOffset();
    expect(target.x).toBe(236 + x);
    expect(target.y).toBe(84 + y);
  });

  it("preserves position-based move targeting while leaving ball targeting unchanged", () => {
    const { battle, enemies, player } = setup();
    const attacker = game.scene.getPlayerField()[1];
    battle.turnCommands[player.getBattlerIndex()] = {
      command: Command.BALL, cursor: PokeballType.POKEBALL, playerIndex: 0,
      targets: [enemies[0].getBattlerIndex()], captureTargetId: enemies[0].id,
    };
    battle.turnCommands[attacker.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: { move: MoveId.TACKLE, targets: [enemies[0].getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    };
    battle.turnCommands[enemies[0].getBattlerIndex()] = {
      command: Command.REPOSITION, cursor: enemies[1].fieldPosition,
    };
    new TurnStartPhase().start();
    expect(getQueuedCapture().getPokemon()).toBe(enemies[0]);
    expect(battle.turnCommands[attacker.getBattlerIndex()]?.move?.targets).toEqual([enemies[1].getBattlerIndex()]);
  });

  it("records the Pokemon selected in the target menu, not the initial default", () => {
    const { battle, enemies, player } = setup();
    const mode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    const command = new CommandPhase(0);
    vi.spyOn(command, "end").mockImplementation(() => {});
    expect(command.handleCommand(Command.BALL, PokeballType.POKEBALL)).toBe(true);
    expect(battle.turnCommands[player.getBattlerIndex()]?.captureTargetId).toBe(enemies[0].id);
    const selection = new SelectTargetPhase(0, enemies.map(pokemon => pokemon.getBattlerIndex()));
    selection.start();
    expect(mode.mock.lastCall?.[0]).toBe(UiMode.TARGET_SELECT);
    const callback = mode.mock.lastCall![3] as TargetSelectCallback;
    callback([enemies[2].getBattlerIndex()]);
    expect(battle.turnCommands[player.getBattlerIndex()]?.captureTargetId).toBe(enemies[2].id);
    new TurnStartPhase().start();
    expect(getQueuedCapture().getPokemon()).toBe(enemies[2]);
  });

  it("resolves a recorded identity even if its old field index now belongs to another Pokemon", () => {
    const { battle, enemies, player } = setup();
    const target = enemies[0];
    battle.turnCommands[player.getBattlerIndex()] = {
      command: Command.BALL, cursor: PokeballType.POKEBALL, playerIndex: 0,
      targets: [target.getBattlerIndex()], captureTargetId: target.id,
    };
    [battle.enemyParty[0], battle.enemyParty[1]] = [battle.enemyParty[1], battle.enemyParty[0]];
    new TurnStartPhase().start();
    expect(getQueuedCapture().getPokemon()).toBe(target);
  });

  it("keeps a queued capture tied to its target after an index change", () => {
    const { battle, enemies } = setup();
    const target = enemies[0];
    const capture = new AttemptCapturePhase(0, PokeballType.POKEBALL);
    [battle.enemyParty[0], battle.enemyParty[1]] = [battle.enemyParty[1], battle.enemyParty[0]];
    expect(capture.getPokemon()).toBe(target);
    const tween = vi.spyOn(game.scene.tweens, "add").mockReturnValue({} as Phaser.Tweens.Tween);
    capture.start();
    expect(capture.fieldIndex).toBe(1);
    expect(game.scene.getPlayerPokeballCounts(0)[PokeballType.POKEBALL]).toBe(4);
    expect(tween).toHaveBeenCalledWith(expect.objectContaining({
      x: { value: 236 + target.getFieldPositionOffset()[0], ease: "Linear" },
      y: { value: 16 + target.getFieldPositionOffset()[1], ease: "Cubic.easeOut" },
    }));
  });

  it.each(["before queue", "after queue"])("does not throw at a replacement when the target leaves %s", when => {
    const { battle, enemies, player } = setup();
    const target = enemies[0];
    battle.turnCommands[player.getBattlerIndex()] = {
      command: Command.BALL, cursor: PokeballType.POKEBALL, playerIndex: 0,
      targets: [target.getBattlerIndex()], captureTargetId: target.id,
    };
    const capture = when === "after queue" ? new AttemptCapturePhase(0, PokeballType.POKEBALL) : undefined;
    battle.enemyParty[0] = enemies[1];
    if (capture) {
      const end = vi.spyOn(capture, "end").mockImplementation(() => {});
      capture.start();
      expect(end).toHaveBeenCalledOnce();
    } else {
      const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
      new TurnStartPhase().start();
      expect(queue.mock.calls.some(call => call[0] === "AttemptCapturePhase")).toBe(false);
    }
    expect(game.scene.getPlayerPokeballCounts(0)[PokeballType.POKEBALL]).toBe(5);
  });
});
