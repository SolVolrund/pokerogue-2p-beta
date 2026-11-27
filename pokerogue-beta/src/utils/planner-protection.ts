import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { isSpreadMove, isVsLaneTargetLegal } from "#moves/move-utils";
import { getAiMoveTargetData } from "#utils/ai-targeting";

export interface ProtectionAction {
  user: Pokemon;
  move: Move;
  targets: Pokemon[];
  score: number;
}

export interface ProtectionForecastContext {
  damage: (source: Pokemon, target: Pokemon, move: Move) => number;
  visibleMoves: (viewer: Pokemon, source: Pokemon) => Move[];
  allyActions: (ally: Pokemon) => ProtectionAction[];
  heal: (action: ProtectionAction, target: Pokemon) => number;
  statusBenefit: (source: Pokemon, target: Pokemon, move: Move) => number;
  residual: (pokemon: Pokemon) => number;
}

export function isPlannerProtectionMove(move: Move): boolean {
  // Spotlight has a different target and is deliberately not treated as self-redirection.
  return move.id === MoveId.FOLLOW_ME || move.id === MoveId.WIDE_GUARD;
}

interface ProtectionScenario {
  actions: ProtectionAction[];
  weight: number;
}

/** Keep at most three plausible moves per opponent and 32 joint outcomes. */
export function combineProtectionScenarios(options: ProtectionAction[][]): ProtectionScenario[] {
  let scenarios: ProtectionScenario[] = [{ actions: [], weight: 1 }];
  for (const choices of options) {
    if (choices.length === 0) {
      continue;
    }
    const best = Math.max(1, choices[0].score);
    const weights = choices.map(choice => (Math.max(0, choice.score) / best) ** 3);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    scenarios = scenarios
      .flatMap(scenario =>
        choices.map((choice, index) => ({
          actions: [...scenario.actions, choice],
          weight: (scenario.weight * weights[index]) / total,
        })),
      )
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 32);
  }
  const total = scenarios.reduce((sum, scenario) => sum + scenario.weight, 0);
  return scenarios.map(scenario => ({ ...scenario, weight: scenario.weight / total }));
}

/**
 * Compare plausible turns with and without Follow Me or Wide Guard. Each opponent gets
 * one action, rather than independently threatening every ally with its best hit.
 * HP is kept in local maps; forecasting never applies redirection tags to the battle.
 */
export function evaluatePlannerProtection(user: Pokemon, move: Move, context: ProtectionForecastContext) {
  const wideGuard = move.id === MoveId.WIDE_GUARD;
  // Reuse estimates across branches without mutating the real battle state.
  const damageCache = new Map<string, number>();
  const damage = context.damage;
  context = {
    ...context,
    damage: (source, target, attack) => {
      const key = `${source.id}:${target.id}:${attack.id}`;
      if (!damageCache.has(key)) {
        damageCache.set(key, damage(source, target, attack));
      }
      return damageCache.get(key)!;
    },
  };
  const field = globalScene.getField(true).filter(pokemon => pokemon.isAllowedInBattle());
  const friends = field.filter(pokemon => !user.isOpponent(pokemon));
  const allies = friends.filter(pokemon => pokemon !== user);
  const opponents = field.filter(pokemon => user.isOpponent(pokemon));
  const empty = { score: -35, allyBenefit: 0, userCost: 0, enabledAction: 0, preventedStatus: 0, spreadLikelihood: 0 };
  if (
    (!wideGuard && (allies.length === 0 || friends.some(pokemon => pokemon.getTag(BattlerTagType.CENTER_OF_ATTENTION))))
    || (wideGuard
      && globalScene.arena.getTagOnSide(
        ArenaTagType.WIDE_GUARD,
        user.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY,
      ))
  ) {
    return empty;
  }
  if (
    allies.some(ally => {
      const command = globalScene.currentBattle.turnCommands[ally.getBattlerIndex()];
      return command?.command === Command.FIGHT && !command.skip && command.move?.move === move.id;
    })
  ) {
    return empty;
  }

  const allyActions = allies.flatMap(ally => {
    const queued = globalScene.currentBattle.turnCommands[ally.getBattlerIndex()];
    if (queued) {
      if (queued.skip || queued.command !== Command.FIGHT || !queued.move) {
        return [];
      }
      // Only friendly commands are read. Opponent choices are always inferred.
      const planned = allMoves[queued.move.move];
      if (!planned || isPlannerProtectionMove(planned)) {
        return [];
      }
      // Execution-time conditions (such as Protect's last-action check) need not
      // hold during command selection. Preserve a queued action and its targets.
      const targets = field.filter(target => queued.move!.targets.includes(target.getBattlerIndex()));
      const score = planned.hasAttr("ProtectAttr")
        ? 0
        : (context.allyActions(ally).find(action => action.move.id === planned.id)?.score ?? 0);
      return [{ user: ally, move: planned, targets, score }];
    }
    const forcedMove = ally.getMoveQueue()[0]?.move ?? ally.getTag(BattlerTagType.ENCORE)?.moveId;
    const choices = context
      .allyActions(ally)
      .filter(
        action => !isPlannerProtectionMove(action.move) && (forcedMove === undefined || action.move.id === forcedMove),
      );
    return choices.sort((a, b) => b.score - a.score).slice(0, 1);
  });

  const enemyOptions = getPlannerOpponentOptions(user, opponents, context);

  const protection: ProtectionAction = { user, move, targets: [user], score: 0 };
  const orderActions = (enemyActions: ProtectionAction[]) =>
    [...enemyActions, ...allyActions, protection].sort((a, b) => {
      const priority = b.move.getPriority(b.user) - a.move.getPriority(a.user);
      const speed = b.user.getEffectiveStat(Stat.SPD) - a.user.getEffectiveStat(Stat.SPD);
      // On a speed tie, conservatively put the opposing attack first.
      return (
        priority
        || (globalScene.arena.getTag(ArenaTagType.TRICK_ROOM) ? -speed : speed)
        || Number(user.isOpponent(b.user)) - Number(user.isOpponent(a.user))
      );
    });

  const forecast = (actions: ProtectionAction[], protecting: boolean) => {
    const hp = new Map(field.map(pokemon => [pokemon, pokemon.hp]));
    const protectedPokemon = new Set<Pokemon>();
    const support = new Map<Pokemon, number>();
    const statusHarm = new Map<Pokemon, number>();
    let protectionActive = false;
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
      if (action === protection) {
        protectionActive = protecting;
        continue;
      }
      if (action.move.hasAttr("ProtectAttr")) {
        protectedPokemon.add(action.user);
        continue;
      }
      let targets = action.targets;
      if (
        protectionActive
        && !wideGuard
        && (hp.get(user) ?? 0) > 0
        && user.isOpponent(action.user)
        && targets.length === 1
        && targets[0] !== user
        && !getAiMoveTargetData(action.user, action.move.id).targetSet.multiple
        && !action.move.getAttrs("BypassRedirectAttr").some(attr => !attr.abilitiesOnly)
        && !action.user.hasAbilityWithAttr("BlockRedirectAbAttr")
        && isVsLaneTargetLegal(action.user, user)
      ) {
        targets = [user];
      }
      for (const target of targets) {
        const currentHp = hp.get(target) ?? 0;
        if (currentHp <= 0) {
          continue;
        }
        const bypassesProtect = action.move.doesFlagEffectApply({
          flag: MoveFlags.IGNORE_PROTECT,
          user: action.user,
          target,
        });
        if (
          !bypassesProtect
          && (protectedPokemon.has(target)
            || (wideGuard && protectionActive && friends.includes(target) && isSpreadMove(action.move)))
        ) {
          continue;
        }
        // Feint removes side protection before subsequent attacks resolve.
        if (action.move.id === MoveId.FEINT) {
          protectedPokemon.delete(target);
          if (wideGuard && friends.includes(target)) {
            protectionActive = false;
          }
        }
        if (!action.user.isOpponent(target)) {
          const healed = context.heal(action, target);
          if (healed > 0) {
            hp.set(target, Math.min(target.getMaxHp(), currentHp + healed));
            continue;
          }
        }
        if (action.move.category !== MoveCategory.STATUS) {
          hp.set(target, Math.max(0, currentHp - context.damage(action.user, target, action.move)));
        } else if (action.user.isOpponent(target)) {
          statusHarm.set(
            target,
            (statusHarm.get(target) ?? 0) + context.statusBenefit(action.user, target, action.move),
          );
        }
      }
      // Setup/support only earns future value if its user survives the turn.
      // Direct healing and Protect are already represented by projected HP.
      if (
        !user.isOpponent(action.user)
        && action.move.category === MoveCategory.STATUS
        && !action.move.hasAttr("HealAttr")
      ) {
        support.set(action.user, Math.min(140, Math.max(0, action.score)));
      }
    }
    for (const pokemon of field) {
      hp.set(pokemon, Math.max(0, (hp.get(pokemon) ?? 0) - context.residual(pokemon)));
    }
    return { hp, support, statusHarm };
  };

  const result = { ...empty, score: 0 };
  for (const scenario of combineProtectionScenarios(enemyOptions)) {
    const actions = orderActions(scenario.actions);
    const before = forecast(actions, false);
    const after = forecast(actions, true);
    const hpValue = (pokemon: Pokemon, hp: number) => (hp > 0 ? 220 : 0) + (90 * hp) / pokemon.getMaxHp();
    const difference = (pokemon: Pokemon) =>
      hpValue(pokemon, after.hp.get(pokemon) ?? 0) - hpValue(pokemon, before.hp.get(pokemon) ?? 0);
    const allyBenefit = allies.reduce((total, ally) => total + difference(ally), 0);
    const userCost = -difference(user);
    // Extra damage/KOs from an ally that now gets to act are valued on the same
    // scale as saving a teammate. A worthwhile sacrifice can therefore win out.
    const enabledAction =
      -opponents.reduce((total, opponent) => total + difference(opponent), 0)
      + allies.reduce(
        (total, ally) =>
          total
          + ((after.hp.get(ally) ?? 0) > 0 ? (after.support.get(ally) ?? 0) : 0)
          - ((before.hp.get(ally) ?? 0) > 0 ? (before.support.get(ally) ?? 0) : 0),
        0,
      );
    const preventedStatus = friends.reduce(
      (total, friend) => total + (before.statusHarm.get(friend) ?? 0) - (after.statusHarm.get(friend) ?? 0),
      0,
    );
    result.allyBenefit += scenario.weight * allyBenefit;
    result.userCost += scenario.weight * userCost;
    result.enabledAction += scenario.weight * enabledAction;
    result.preventedStatus += scenario.weight * preventedStatus;
    if (scenario.actions.some(action => isSpreadMove(action.move))) {
      result.spreadLikelihood += scenario.weight;
    }
  }
  result.score = Math.max(
    -450,
    Math.min(600, result.allyBenefit - result.userCost + result.enabledAction + result.preventedStatus - 25),
  );
  return result;
}

/** Predict choices without reading queued opposing commands. */
export function getPlannerOpponentOptions(
  user: Pokemon,
  opponents: Pokemon[],
  context: ProtectionForecastContext,
): ProtectionAction[][] {
  return opponents.map(opponent => {
    const choices: ProtectionAction[] = [];
    const forcedMove = opponent.getMoveQueue()[0]?.move ?? opponent.getTag(BattlerTagType.ENCORE)?.moveId;
    for (const attack of context.visibleMoves(user, opponent)) {
      if (isPlannerProtectionMove(attack) || (forcedMove !== undefined && attack.id !== forcedMove)) {
        continue;
      }
      const { targetSet, allTargets, selectableTargets } = getAiMoveTargetData(opponent, attack.id);
      const targets = targetSet.multiple ? allTargets : selectableTargets;
      const groups = targetSet.multiple ? [targets] : targets.map(target => [target]);
      let bestAction: ProtectionAction | undefined;
      for (const group of groups) {
        const score = group.reduce((total, target) => {
          if (attack.category === MoveCategory.STATUS) {
            return total + context.statusBenefit(opponent, target, attack);
          }
          const damage = context.damage(opponent, target, attack);
          if (damage <= 0) {
            return total;
          }
          const offensivePressure = Math.max(
            0,
            ...context
              .visibleMoves(opponent, target)
              .filter(candidate => candidate.category !== MoveCategory.STATUS)
              .map(candidate => context.damage(target, opponent, candidate)),
          );
          return (
            total
            + (opponent.isOpponent(target) ? 1 : -1)
              * (Math.min(1, damage / Math.max(1, target.hp)) * 100
                + (damage >= target.hp ? 220 : 0)
                + Math.min(1, offensivePressure / Math.max(1, opponent.hp)) * 20)
          );
        }, 0);
        if (score > 0 && (!bestAction || score > bestAction.score)) {
          bestAction = { user: opponent, move: attack, targets: group, score };
        }
      }
      if (bestAction) {
        choices.push(bestAction);
      }
    }
    return choices.sort((a, b) => b.score - a.score).slice(0, 3);
  });
}
