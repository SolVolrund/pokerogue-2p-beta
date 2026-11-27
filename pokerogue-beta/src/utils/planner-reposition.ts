import type { TurnCommand } from "#app/battle";
import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import type { FieldPosition } from "#enums/field-position";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MoveTarget } from "#enums/move-target";
import { MoveUseMode } from "#enums/move-use-mode";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import { isSpreadMove, isVsLaneTargetLegal } from "#moves/move-utils";
import type { TurnMove } from "#types/turn-move";
import { getAiMoveTargetData } from "#utils/ai-targeting";
import { getRepositionPositions } from "#utils/horde-battle";
import {
  combineProtectionScenarios,
  getPlannerOpponentOptions,
  type ProtectionAction,
  type ProtectionForecastContext,
} from "#utils/planner-protection";

export interface PlannerRepositionPlan {
  actor: Pokemon;
  ally: Pokemon;
  targetPosition: FieldPosition;
  /** Chosen from the resulting formation; opposing swaps still remap enemy targets. */
  allyMove?: TurnMove | undefined;
  score: number;
}

/** Swaps are symmetric, but the action cost belongs only to the initiator. */
export function evaluatePlannerReposition(
  user: Pokemon,
  context: ProtectionForecastContext,
  canControl: (pokemon: Pokemon) => boolean,
): PlannerRepositionPlan | undefined {
  const battle = globalScene.currentBattle;
  if (globalScene.isVsLaneBattle() || battle.getBattlerCount() < 3) {
    return;
  }
  const field = globalScene.getField(true).filter(p => p.isAllowedInBattle());
  const friends = field.filter(p => !user.isOpponent(p));
  // A committed switch, item, capture or earlier swap is not ours to replace.
  const available = (p: Pokemon) => {
    const command = battle.turnCommands[p.getBattlerIndex()];
    return (
      !p.isCommandingDondozo()
      && !battle.preTurnCommands[p.getBattlerIndex()]
      && (!command || (!command.skip && command.command === Command.FIGHT && !command.move?.zMove))
    );
  };
  if (!available(user) || friends.some(p => battle.turnCommands[p.getBattlerIndex()]?.command === Command.REPOSITION)) {
    return;
  }
  const originalPositions = new Map(field.map(p => [p, p.fieldPosition]));
  const enemies = field.filter(p => user.isOpponent(p));
  if (enemies.length === 0) {
    return;
  }
  const scenarios = combineProtectionScenarios(getPlannerOpponentOptions(user, enemies, context));
  const actions = (excluded?: Pokemon) =>
    friends.flatMap(p => {
      if (p === excluded) {
        return [];
      }
      const command = battle.turnCommands[p.getBattlerIndex()];
      const locked = p.getMoveQueue()[0];
      if (command && (command.skip || command.command !== Command.FIGHT)) {
        return [];
      }
      const fixedMove = locked ?? (canControl(p) ? undefined : command?.move);
      if (fixedMove) {
        const move = allMoves[fixedMove.move];
        if (!move) {
          return [];
        }
        const targets = remapTargets(
          p,
          move.moveTarget,
          (locked ? locked.targets : (command?.targets ?? fixedMove.targets))
            .map(i => field.find(p => p.getBattlerIndex() === i))
            .filter((p): p is Pokemon => !!p),
          originalPositions,
          field,
        );
        return [{ user: p, move, targets, score: context.allyActions(p).find(a => a.move.id === move.id)?.score ?? 0 }];
      }
      return context
        .allyActions(p)
        .filter(a => !locked || a.move.id === locked.move)
        .sort((a, b) => b.score - a.score)
        .slice(0, 1);
    });
  const baselineActions = actions();
  const baseline = scenarios.map(s => forecastRepositionTurn(user, field, [...s.actions, ...baselineActions], context));
  let best: PlannerRepositionPlan | undefined;
  for (const ally of friends) {
    if (ally === user || !available(ally) || ally.fieldPosition === user.fieldPosition) {
      continue;
    }
    for (const actor of [user, ally]) {
      const retained = actor === user ? ally : user;
      if (
        !canControl(actor)
        || actor.getMoveQueue().length > 0
        || !getRepositionPositions(actor).includes(retained.fieldPosition)
      ) {
        continue;
      }
      const targetPosition = retained.fieldPosition;
      user.fieldPosition = originalPositions.get(ally)!;
      ally.fieldPosition = originalPositions.get(user)!;
      // Protection scoring must know the initiator is forfeiting its attack.
      const previousCommand = battle.turnCommands[actor.getBattlerIndex()];
      battle.turnCommands[actor.getBattlerIndex()] = { command: Command.REPOSITION, cursor: targetPosition };
      try {
        const friendlyActions = actions(actor);
        let score = -25;
        let newlyLostAlly = 0;
        for (const [index, scenario] of scenarios.entries()) {
          const enemyActions = scenario.actions.map(a => ({
            ...a,
            targets: remapTargets(a.user, a.move.moveTarget, a.targets, originalPositions, field),
          }));
          const after = forecastRepositionTurn(user, field, [...enemyActions, ...friendlyActions], context);
          score += scenario.weight * (after.value - baseline[index].value);
          if (friends.some(p => (baseline[index].hp.get(p) ?? 0) > 0 && (after.hp.get(p) ?? 0) <= 0)) {
            newlyLostAlly += scenario.weight;
          }
        }
        // Do not turn a healthy ally into a probable sacrifice to improve damage.
        if (score <= 10 || newlyLostAlly > 0.25 || (best && score <= best.score)) {
          continue;
        }
        const followup = friendlyActions.find(a => a.user === retained);
        const allyMove =
          canControl(retained) && retained.getMoveQueue().length === 0
            ? followup
              ? {
                  move: followup.move.id,
                  targets: followup.targets.map(p => p.getBattlerIndex()),
                  useMode: MoveUseMode.NORMAL,
                }
              : { move: MoveId.NONE, targets: [], useMode: MoveUseMode.NORMAL }
            : undefined;
        best = { actor, ally: retained, targetPosition, allyMove, score };
      } finally {
        if (previousCommand === undefined) {
          delete battle.turnCommands[actor.getBattlerIndex()];
        } else {
          battle.turnCommands[actor.getBattlerIndex()] = previousCommand;
        }
        user.fieldPosition = originalPositions.get(user)!;
        ally.fieldPosition = originalPositions.get(ally)!;
      }
    }
  }
  return best;
}

function remapTargets(
  actor: Pokemon,
  targetType: MoveTarget,
  targets: Pokemon[],
  from: Map<Pokemon, FieldPosition>,
  field: Pokemon[],
): Pokemon[] {
  if (
    [MoveTarget.USER, MoveTarget.PARTY, MoveTarget.USER_SIDE, MoveTarget.ENEMY_SIDE, MoveTarget.BOTH_SIDES].includes(
      targetType,
    )
  ) {
    return targets;
  }
  return targets.map(target =>
    target === actor
      ? target
      : (field.find(p => !p.isOpponent(target) && p.fieldPosition === from.get(target)) ?? target),
  );
}

/** Bounded one-turn projection. Status effects retain utility rather than mutating the battle. */
function forecastRepositionTurn(
  viewer: Pokemon,
  field: Pokemon[],
  actions: ProtectionAction[],
  context: ProtectionForecastContext,
) {
  const hp = new Map(field.map(p => [p, p.hp]));
  const protectedPokemon = new Set<Pokemon>();
  const wideGuard = new Set<boolean>();
  const redirectors = new Map<boolean, Pokemon>();
  const support = new Map<Pokemon, number>();
  const statusHarm = new Map<Pokemon, number>();
  actions.sort((a, b) => {
    const priority = b.move.getPriority(b.user) - a.move.getPriority(a.user);
    const speed = b.user.getEffectiveStat(Stat.SPD) - a.user.getEffectiveStat(Stat.SPD);
    return (
      priority
      || (globalScene.arena.getTag(ArenaTagType.TRICK_ROOM) ? -speed : speed)
      || Number(viewer.isOpponent(b.user)) - Number(viewer.isOpponent(a.user))
    );
  });
  for (const action of actions) {
    if (
      (hp.get(action.user) ?? 0) <= 0
      || action.user.getTag(BattlerTagType.RECHARGING)
      || (action.user.status?.effect === StatusEffect.SLEEP
        && (action.user.status.sleepTurnsRemaining ?? 0) > 0
        && !action.move.hasAttr("BypassSleepAttr"))
    ) {
      continue;
    }
    if (action.move.id === MoveId.WIDE_GUARD) {
      wideGuard.add(action.user.isPlayer());
      continue;
    }
    if (action.move.id === MoveId.FOLLOW_ME) {
      redirectors.set(action.user.isPlayer(), action.user);
      continue;
    }
    if (action.move.hasAttr("ProtectAttr")) {
      protectedPokemon.add(action.user);
      continue;
    }
    const targetData = getAiMoveTargetData(action.user, action.move.id);
    let targets = action.targets.filter(p => targetData.allTargets.includes(p));
    const redirector = redirectors.get(!action.user.isPlayer());
    if (
      redirector
      && (hp.get(redirector) ?? 0) > 0
      && targets.length === 1
      && action.user.isOpponent(targets[0])
      && !targetData.targetSet.multiple
      && !action.move.getAttrs("BypassRedirectAttr").some(a => !a.abilitiesOnly)
      && !action.user.hasAbilityWithAttr("BlockRedirectAbAttr")
      && isVsLaneTargetLegal(action.user, redirector)
    ) {
      targets = [redirector];
    }
    for (const target of targets) {
      const currentHp = hp.get(target) ?? 0;
      if (currentHp <= 0) {
        continue;
      }
      const bypass = action.move.doesFlagEffectApply({ flag: MoveFlags.IGNORE_PROTECT, user: action.user, target });
      if (
        !bypass
        && (protectedPokemon.has(target) || (wideGuard.has(target.isPlayer()) && isSpreadMove(action.move)))
      ) {
        continue;
      }
      if (action.move.id === MoveId.FEINT) {
        protectedPokemon.delete(target);
        wideGuard.delete(target.isPlayer());
      }
      const healed = action.user.isOpponent(target) ? 0 : context.heal(action, target);
      if (healed > 0) {
        hp.set(target, Math.min(target.getMaxHp(), currentHp + healed));
      } else if (action.move.category !== MoveCategory.STATUS) {
        hp.set(target, Math.max(0, currentHp - context.damage(action.user, target, action.move)));
      } else if (action.user.isOpponent(target)) {
        statusHarm.set(target, (statusHarm.get(target) ?? 0) + context.statusBenefit(action.user, target, action.move));
      }
    }
    if (
      targets.length > 0
      && !viewer.isOpponent(action.user)
      && action.move.category === MoveCategory.STATUS
      && !action.move.hasAttr("HealAttr")
      && targets.some(p => !action.user.isOpponent(p))
    ) {
      support.set(action.user, Math.min(140, Math.max(0, action.score)));
    }
  }
  let value = 0;
  for (const pokemon of field) {
    const remaining = Math.max(0, (hp.get(pokemon) ?? 0) - context.residual(pokemon));
    hp.set(pokemon, remaining);
    const side = viewer.isOpponent(pokemon) ? -1 : 1;
    value +=
      side
      * ((remaining > 0 ? 220 : 0)
        + (90 * remaining) / Math.max(1, pokemon.getMaxHp())
        - (statusHarm.get(pokemon) ?? 0));
    if (remaining > 0) {
      value += support.get(pokemon) ?? 0;
    }
  }
  return { value, hp };
}

// Reservations belong to the actual command objects: replacing commands or starting
// a new turn automatically invalidates them, without persistent battle/save fields.
const reservedCommands = new WeakSet<TurnCommand>();
export function hasPlannerRepositionCommand(pokemon: Pokemon): boolean {
  const command = globalScene.currentBattle.turnCommands[pokemon.getBattlerIndex()];
  return !!command && reservedCommands.has(command);
}

export function queuePlannerReposition(plan: PlannerRepositionPlan): void {
  const commands = globalScene.currentBattle.turnCommands;
  const reposition: TurnCommand = { command: Command.REPOSITION, cursor: plan.targetPosition };
  if (plan.actor.isPlayer()) {
    reposition.playerIndex = globalScene.getPlayerIndexForFieldSlot(plan.actor.getFieldIndex());
  }
  commands[plan.actor.getBattlerIndex()] = reposition;
  reservedCommands.add(reposition);
  if (plan.allyMove) {
    const fight: TurnCommand = {
      command: Command.FIGHT,
      move: plan.allyMove,
      skip: plan.allyMove.move === MoveId.NONE,
      targetsAfterAllyReposition: true,
    };
    if (plan.ally.isPlayer()) {
      fight.playerIndex = globalScene.getPlayerIndexForFieldSlot(plan.ally.getFieldIndex());
    }
    commands[plan.ally.getBattlerIndex()] = fight;
    reservedCommands.add(fight);
  }
}
