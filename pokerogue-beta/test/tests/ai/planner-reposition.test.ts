import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { AiType } from "#enums/ai-type";
import { Command } from "#enums/command";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import { CommandPhase } from "#phases/command-phase";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { TurnStartPhase } from "#phases/turn-start-phase";
import { GameManager } from "#test/framework/game-manager";
import { getAiMoveTargetData } from "#utils/ai-targeting";
import * as planner from "#utils/battle-planner-ai";
import { getPlannerRepositionPlan } from "#utils/battle-planner-ai";
import type { ProtectionForecastContext } from "#utils/planner-protection";
import {
  evaluatePlannerReposition,
  hasPlannerRepositionCommand,
  queuePlannerReposition,
} from "#utils/planner-reposition";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Planner - coordinated reposition", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let attacker: Pokemon;
  let tank: Pokemon;
  let threat: Pokemon;
  let target: Pokemon;
  let context: ProtectionForecastContext;
  const control = (pokemon: Pokemon) => pokemon === attacker || pokemon === tank;
  const plan = (actor = attacker) => evaluatePlannerReposition(actor, context, control);

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingLevel(50)
      .enemyLevel(50)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.SPLASH)
      .moveset(MoveId.TACKLE);
    await game.classicMode.startBattle(SpeciesId.HAXORUS, SpeciesId.SHUCKLE);
    [attacker, tank] = game.scene.getPlayerField(true);
    [threat, target] = game.scene.getEnemyField(true);
    vi.spyOn(game.scene.currentBattle, "getBattlerCount").mockReturnValue(3);
    attacker.fieldPosition = FieldPosition.LEFT;
    threat.fieldPosition = FieldPosition.LEFT;
    tank.fieldPosition = FieldPosition.RIGHT;
    target.fieldPosition = FieldPosition.CENTER;
    for (const pokemon of [attacker, tank, threat, target]) {
      vi.spyOn(pokemon, "getMaxHp").mockReturnValue(100);
      pokemon.hp = 100;
      pokemon.setStat(Stat.SPD, pokemon === threat ? 100 : 40);
    }
    attacker.hp = 50;
    game.move.changeMoveset(threat, MoveId.TACKLE);
    context = {
      damage: (source, defender) =>
        source === threat ? (defender === attacker ? 80 : 10) : source === attacker ? 100 : 5,
      visibleMoves: (_viewer, source) =>
        source
          .getMoveset()
          .filter(m => m.isUsable(source)[0])
          .map(m => m.getMove()),
      allyActions: source =>
        source.getMoveset().flatMap(slot => {
          const move = slot.getMove();
          const data = getAiMoveTargetData(source, move.id);
          const groups = data.targetSet.multiple ? [data.allTargets] : data.selectableTargets.map(p => [p]);
          return groups.map(targets => ({ user: source, move, targets, score: targets.includes(target) ? 100 : 50 }));
        }),
      heal: () => 0,
      statusBenefit: () => 0,
      residual: () => 0,
    };
  });

  it.each([false, true])("lets the tank initiate and keeps the attack, regardless of caller order (%s)", tankFirst => {
    const result = plan(tankFirst ? tank : attacker)!;
    expect(result.actor).toBe(tank);
    expect(result.ally).toBe(attacker);
    expect(result.targetPosition).toBe(FieldPosition.LEFT);
    expect(result.allyMove?.targets).toEqual([target.getBattlerIndex()]);
    expect(result.score).toBeGreaterThan(200);
  });

  it("preserves the tank's action when it is the more useful attacker", () => {
    const original = context.damage;
    context.damage = (source, defender, move) =>
      source === tank ? 100 : source === attacker ? 5 : original(source, defender, move);
    expect(plan()?.actor).toBe(attacker);
  });

  it("keeps both normal actions when the incoming damage is harmless", () => {
    const original = context.damage;
    context.damage = (source, defender, move) => (source === threat ? 2 : original(source, defender, move));
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("does not move a healthy tank into a lethal hit", () => {
    const original = context.damage;
    context.damage = (source, defender, move) =>
      source === threat && defender === tank ? 200 : original(source, defender, move);
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("does not count a retained attack that cannot reach from the new position", () => {
    target.hp = 0;
    // The attacker must spend its action: only the tank can attack from the new left lane.
    const result = plan()!;
    expect(result.actor).toBe(attacker);
    expect(result.ally).toBe(tank);
    expect(result.allyMove?.targets).toEqual([threat.getBattlerIndex()]);
  });

  it("does not give up a fast KO that already prevents the incoming hit", () => {
    attacker.setStat(Stat.SPD, 200);
    context.allyActions = source => [
      { user: source, move: allMoves[MoveId.TACKLE], targets: [source === attacker ? threat : target], score: 100 },
    ];
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("preserves a useful Wide Guard instead of spending its action moving", () => {
    game.move.changeMoveset(threat, MoveId.SWIFT);
    game.move.changeMoveset(tank, MoveId.WIDE_GUARD);
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("keeps a timely heal that already saves the attacker", () => {
    tank.fieldPosition = FieldPosition.CENTER;
    tank.setStat(Stat.SPD, 200);
    game.move.changeMoveset(tank, MoveId.HEAL_PULSE);
    const original = context.allyActions;
    context.allyActions = source =>
      source === tank
        ? [{ user: tank, move: allMoves[MoveId.HEAL_PULSE], targets: [attacker], score: 200 }]
        : original(source);
    context.heal = (action, recipient) => (action.user === tank && recipient === attacker ? 50 : 0);
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("does not inspect opposing queued commands", () => {
    const first = plan()!;
    Object.defineProperty(game.scene.currentBattle.turnCommands, threat.getBattlerIndex(), {
      configurable: true,
      get: () => {
        throw new Error("opponent command read");
      },
    });
    expect(plan()?.score).toBe(first.score);
  });

  it("excludes singles, doubles and forced-lane battles", () => {
    vi.mocked(game.scene.currentBattle.getBattlerCount).mockReturnValue(2);
    expect(plan()?.actor.id).toBeUndefined();
    vi.mocked(game.scene.currentBattle.getBattlerCount).mockReturnValue(3);
    vi.spyOn(game.scene, "isVsLaneBattle").mockReturnValue(true);
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("allows a CPU to rescue a human without replacing the human command", () => {
    const command = {
      command: Command.FIGHT,
      move: { move: MoveId.TACKLE, targets: [target.getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    };
    game.scene.currentBattle.turnCommands[attacker.getBattlerIndex()] = command;
    const result = evaluatePlannerReposition(tank, context, p => p === tank)!;
    expect(result.actor).toBe(tank);
    expect(result.allyMove).toBeUndefined();
    queuePlannerReposition(result);
    expect(game.scene.currentBattle.turnCommands[attacker.getBattlerIndex()]).toBe(command);
  });

  it("never assigns repositioning to a human", () => {
    const result = evaluatePlannerReposition(attacker, context, p => p === attacker);
    expect(result?.actor).not.toBe(tank);
  });

  it.each([
    Command.POKEMON,
    Command.MEDICINE,
    Command.BALL,
    Command.REPOSITION,
  ])("preserves committed command %s", command => {
    game.scene.currentBattle.turnCommands[tank.getBattlerIndex()] = { command };
    expect(plan()?.actor.id).toBeUndefined();
  });

  it("does not assign a locked Pokémon to initiate the swap", () => {
    tank.getMoveQueue().push({ move: MoveId.TACKLE, targets: [target.getBattlerIndex()], useMode: MoveUseMode.NORMAL });
    expect(plan()?.actor).not.toBe(tank);
  });

  it("restores positions and commands even if scoring throws", () => {
    const original = context.allyActions;
    context.allyActions = source => {
      if (attacker.fieldPosition === FieldPosition.RIGHT) {
        throw new Error("forecast failed");
      }
      return original(source);
    };
    expect(() => plan()).toThrow("forecast failed");
    expect(attacker.fieldPosition).toBe(FieldPosition.LEFT);
    expect(tank.fieldPosition).toBe(FieldPosition.RIGHT);
    expect(game.scene.currentBattle.turnCommands[tank.getBattlerIndex()]).toBeFalsy();
  });

  it("reserves both actions and invalidates reservations when commands are replaced", () => {
    const result = plan()!;
    queuePlannerReposition(result);
    expect(hasPlannerRepositionCommand(attacker)).toBe(true);
    expect(hasPlannerRepositionCommand(tank)).toBe(true);
    expect(plan()?.actor.id).toBeUndefined();
    game.scene.currentBattle.turnCommands[attacker.getBattlerIndex()] = null;
    expect(hasPlannerRepositionCommand(attacker)).toBe(false);
  });

  it("uses the real planner to rescue the attacker and retains a legal attack", () => {
    for (const pokemon of [attacker, tank, threat, target]) {
      const original = pokemon.getAttackDamage.bind(pokemon);
      vi.spyOn(pokemon, "getAttackDamage").mockImplementation(args => ({
        ...original(args),
        damage: context.damage(args.source, pokemon, args.move),
      }));
    }
    const result = getPlannerRepositionPlan(attacker, control)!;
    expect(result.actor).toBe(tank);
    expect(result.allyMove?.move).toBe(MoveId.TACKLE);
    expect(result.allyMove?.targets).toEqual([target.getBattlerIndex()]);
  });

  it("queues one reposition and the retained attack through actual turn-start handling", () => {
    queuePlannerReposition(plan()!);
    const queue = vi.spyOn(game.scene.phaseManager, "pushNew");
    const prepend = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    const phase = new TurnStartPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(prepend.mock.calls.filter(c => c[0] === "RepositionPhase")).toHaveLength(1);
    expect(queue.mock.calls.filter(c => c[0] === "MovePhase").map(c => c[1])).toEqual([attacker]);
  });

  it("does not remap an allied target twice when committing a post-swap support move", () => {
    tank.fieldPosition = FieldPosition.CENTER;
    tank.hp = 60;
    game.move.changeMoveset(attacker, MoveId.HEAL_PULSE);
    context.allyActions = source => [
      { user: source, move: allMoves[MoveId.HEAL_PULSE], targets: [source === attacker ? tank : attacker], score: 100 },
    ];
    context.heal = action => (action.user === attacker ? 30 : 0);
    const healingPlan = plan()!;
    expect(healingPlan.actor.id).toBe(tank.id);
    // A post-swap healing choice names the actual recipient, even in the user's old position.
    expect(healingPlan.allyMove?.targets).toEqual([tank.getBattlerIndex()]);
    queuePlannerReposition(healingPlan);
    const phase = new TurnStartPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(game.scene.currentBattle.turnCommands[attacker.getBattlerIndex()]?.move?.targets).toEqual([
      tank.getBattlerIndex(),
    ]);
  });

  it("enemy command phases honor the coordinated actions when the initiator is processed later", () => {
    game.scene.plannerAiEnabled = true;
    for (const pokemon of game.scene.getEnemyField(true)) {
      pokemon.aiType = AiType.PLANNER;
    }
    vi.spyOn(planner, "getPlannerRepositionPlan").mockReturnValue({
      actor: target,
      ally: threat,
      targetPosition: FieldPosition.LEFT,
      score: 100,
      allyMove: { move: MoveId.TACKLE, targets: [attacker.getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    });
    const first = new EnemyCommandPhase(threat.getFieldIndex());
    const second = new EnemyCommandPhase(target.getFieldIndex());
    vi.spyOn(first, "end").mockImplementation(() => {});
    vi.spyOn(second, "end").mockImplementation(() => {});
    first.start();
    second.start();
    expect(game.scene.currentBattle.turnCommands[threat.getBattlerIndex()]?.command).toBe(Command.FIGHT);
    expect(game.scene.currentBattle.turnCommands[target.getBattlerIndex()]?.command).toBe(Command.REPOSITION);
    expect(planner.getPlannerRepositionPlan).toHaveBeenCalledTimes(1);
  });

  it("still remaps enemy targets if the opposing side also repositions", () => {
    queuePlannerReposition(plan()!);
    game.scene.currentBattle.turnCommands[target.getBattlerIndex()] = {
      command: Command.REPOSITION,
      cursor: FieldPosition.LEFT,
    };
    const phase = new TurnStartPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(game.scene.currentBattle.turnCommands[attacker.getBattlerIndex()]?.move?.targets).toEqual([
      threat.getBattlerIndex(),
    ]);
  });

  it("requests existing human swap consent before committing either action", () => {
    game.scene.plannerAiEnabled = true;
    vi.spyOn(planner, "getPlannerRepositionPlan").mockReturnValue(plan());
    const phase = new CommandPhase(tank.getFieldIndex());
    vi.spyOn(phase, "end").mockImplementation(() => {});
    const consentMethods = phase as unknown as {
      getComputerPartnerRepositionRequest: () => unknown;
      getComputerPartnerRepositionConsent: () => unknown;
      promptComputerPartnerRepositionConsent: () => void;
    };
    vi.spyOn(consentMethods, "getComputerPartnerRepositionRequest").mockReturnValue({
      requesterPlayerIndex: 0,
      targetPlayerIndex: 1,
      targetPosition: FieldPosition.LEFT,
    });
    vi.spyOn(consentMethods, "getComputerPartnerRepositionConsent").mockReturnValue(undefined);
    const prompt = vi.spyOn(consentMethods, "promptComputerPartnerRepositionConsent").mockImplementation(() => {});
    phase["continueComputerPartnerCommand"](game.scene.getPlayerField(true)[1], 0);
    expect(prompt).toHaveBeenCalledOnce();
    expect(hasPlannerRepositionCommand(attacker)).toBe(false);
    expect(hasPlannerRepositionCommand(tank)).toBe(false);
  });

  it("partner command phases preserve the retained attack and later tank command", () => {
    game.scene.plannerAiEnabled = true;
    vi.spyOn(planner, "getPlannerRepositionPlan").mockReturnValue(plan());
    const first = new CommandPhase(attacker.getFieldIndex());
    const second = new CommandPhase(tank.getFieldIndex());
    vi.spyOn(first, "end").mockImplementation(() => {});
    vi.spyOn(second, "end").mockImplementation(() => {});
    first["continueComputerPartnerCommand"](game.scene.getPlayerField(true)[0], 0);
    second["handleComputerPartnerCommand"]();
    expect(game.scene.currentBattle.turnCommands[attacker.getBattlerIndex()]?.command).toBe(Command.FIGHT);
    expect(game.scene.currentBattle.turnCommands[tank.getBattlerIndex()]?.command).toBe(Command.REPOSITION);
    expect(planner.getPlannerRepositionPlan).toHaveBeenCalledTimes(1);
  });
});
