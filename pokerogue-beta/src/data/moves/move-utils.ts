import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { areHordePositionsAdjacent } from "#data/horde-battle";
import { BattlerIndex } from "#enums/battler-index";
import { FieldPosition } from "#enums/field-position";
import { MoveCategory, type MoveDamageCategory } from "#enums/move-category";
import type { MoveId } from "#enums/move-id";
import { MoveTarget } from "#enums/move-target";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PokemonType } from "#enums/pokemon-type";
import type { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { applyMoveAttrs } from "#moves/apply-attrs";
import type { Move } from "#moves/move";
import type { MoveTargetSet } from "#types/move-target-set";
import { areBattlerIndexesAllies } from "#utils/battler-index-utils";
import { areAllies } from "#utils/pokemon-utils";
import { ValueHolder } from "#utils/value-holder";

/**
 * Return whether the move targets the field
 *
 * Examples include
 * - Hazard moves like spikes
 * - Weather moves like rain dance
 * - User side moves like reflect and safeguard
 */
export function isFieldTargeted(move: Move): boolean {
  switch (move.moveTarget) {
    case MoveTarget.BOTH_SIDES:
    case MoveTarget.USER_SIDE:
    case MoveTarget.ENEMY_SIDE:
      return true;
  }
  return false;
}

/**
 * Determine whether a move is a spread move.
 *
 * @param move - The {@linkcode Move} to check
 * @returns Whether {@linkcode move} is spread-targeted.
 * @remarks
 * Examples include:
 * - Moves targeting all adjacent Pokemon (like Surf)
 * - Moves targeting all adjacent enemies (like Air Cutter)
 */

export function isSpreadMove(move: Move): boolean {
  switch (move.moveTarget) {
    case MoveTarget.ALL_ENEMIES:
    case MoveTarget.ALL_NEAR_ENEMIES:
    case MoveTarget.ALL_OTHERS:
    case MoveTarget.ALL_NEAR_OTHERS:
      return true;
  }
  return false;
}

export function getMoveTargets(user: Pokemon, move: MoveId, replaceTarget?: MoveTarget, pendingTera = false): MoveTargetSet {
  const variableTarget = new ValueHolder(replaceTarget ?? allMoves[move].moveTarget);
  getOpponents(user).forEach(p => applyMoveAttrs("VariableTargetAttr", user, p, allMoves[move], variableTarget, pendingTera));

  const moveTarget: MoveTarget = variableTarget.value;
  const opponents = filterVsLaneTargets(user, getOpponents(user));
  const allies = filterVsLaneTargets(user, getAllies(user));

  let set: Pokemon[] = [];
  let multiple = false;
  const forcedDuelTargets = getForcedDuelTargets(user);
  const duelTargets = getShinyBadgeDuelTargets(user);
  switch (moveTarget) {
    case MoveTarget.USER:
    case MoveTarget.PARTY:
      set = [user];
      break;

    // biome-ignore lint/suspicious/noFallthroughSwitchClause: intentional
    case MoveTarget.CURSE:
      // Non ghost-type Curse targets exclusively the user; ghost-type Curse targets any enemy
      // TODO: check if the user is about to Terastallize to/from Ghost type
      if (!user.isOfType(PokemonType.GHOST, { returnOriginalTypesIfStellar: true })) {
        set = [user];
        break;
      }
    case MoveTarget.NEAR_OTHER:
    case MoveTarget.OTHER:
    case MoveTarget.ALL_NEAR_OTHERS:
    case MoveTarget.ALL_OTHERS:
      set = duelTargets ?? opponents.concat(allies);
      if (!duelTargets && (moveTarget === MoveTarget.NEAR_OTHER || moveTarget === MoveTarget.ALL_NEAR_OTHERS)) {
        set = getNearTargets(user, set);
      }
      multiple = moveTarget === MoveTarget.ALL_NEAR_OTHERS || moveTarget === MoveTarget.ALL_OTHERS;
      break;
    case MoveTarget.NEAR_ENEMY:
    case MoveTarget.ALL_NEAR_ENEMIES:
    case MoveTarget.ALL_ENEMIES:
    case MoveTarget.ENEMY_SIDE:
      set = forcedDuelTargets ?? duelTargets ?? opponents;
      if (
        !forcedDuelTargets
        && !duelTargets
        && (moveTarget === MoveTarget.NEAR_ENEMY
          || moveTarget === MoveTarget.ALL_NEAR_ENEMIES)
      ) {
        set = getNearTargets(user, set);
      }
      multiple = moveTarget !== MoveTarget.NEAR_ENEMY;
      break;
    case MoveTarget.RANDOM_NEAR_ENEMY:
      set =
        forcedDuelTargets
        ?? (duelTargets
          ? getRandomNearEnemyTarget(user, duelTargets, false)
          : getRandomNearEnemyTarget(user, opponents));
      break;
    case MoveTarget.ATTACKER:
      // TODO: Remove MoveTarget.ATTACKER and BattlerIndex.ATTACKER
      return { targets: [BattlerIndex.ATTACKER], multiple: false };
    case MoveTarget.ALLY:
      set = globalScene.currentBattle?.horde ? allies : getNearTargets(user, allies);
      break;
    case MoveTarget.NEAR_ALLY:
      set = getNearTargets(user, allies);
      break;
    case MoveTarget.USER_OR_NEAR_ALLY:
    case MoveTarget.USER_AND_ALLIES:
    case MoveTarget.USER_SIDE:
      set = [user].concat(
        moveTarget === MoveTarget.USER_AND_ALLIES || moveTarget === MoveTarget.USER_SIDE
          ? allies
          : getNearTargets(user, allies),
      );
      multiple = moveTarget !== MoveTarget.USER_OR_NEAR_ALLY;
      break;
    case MoveTarget.ALL:
    case MoveTarget.BOTH_SIDES:
      set = [user].concat(allies, opponents);
      multiple = true;
      break;
  }

  return {
    targets: set
      .filter(p => p?.isActive(true))
      .filter(p => isVsLaneTargetLegal(user, p))
      .map(p => p.getBattlerIndex())
      .filter(t => t !== undefined),
    multiple,
  };
}

/** Resolve an absent single opponent without crossing the move's range or a Vs lane. */
export function resolveAbsentMoveTarget(user: Pokemon, move: Move, targetIndex: BattlerIndex): BattlerIndex | undefined {
  if (
    ![MoveTarget.NEAR_OTHER, MoveTarget.OTHER, MoveTarget.NEAR_ENEMY, MoveTarget.RANDOM_NEAR_ENEMY, MoveTarget.CURSE]
      .includes(move.moveTarget)
  ) {
    return targetIndex;
  }
  const target = globalScene.getField()[targetIndex];
  // Explicit ally targets do not redirect to opponents when that ally faints.
  if (target ? user.isAlly(target) : areBattlerIndexesAllies(user.getBattlerIndex(), targetIndex)) {
    return targetIndex;
  }
  const targetSet = getMoveTargets(
    user,
    move.id,
    move.moveTarget === MoveTarget.RANDOM_NEAR_ENEMY ? MoveTarget.NEAR_ENEMY : undefined,
  );
  if (targetSet.multiple) {
    return targetIndex;
  }
  const legalTargets = targetSet.targets;
  if (target?.isActive(true)) {
    return legalTargets.includes(targetIndex) ? targetIndex : undefined;
  }
  const opponents = legalTargets.filter(index => {
    const candidate = globalScene.getField()[index];
    return candidate && user.isOpponent(candidate);
  });
  return opponents.length ? opponents[user.randBattleSeedInt(opponents.length)] : undefined;
}

function filterVsLaneTargets(user: Pokemon, targets: Pokemon[]): Pokemon[] {
  return globalScene.isVsLaneBattle() ? targets.filter(target => isVsLaneTargetLegal(user, target)) : targets;
}

export function isVsLaneTargetLegal(user: Pokemon, target: Pokemon): boolean {
  if (!globalScene.isVsLaneBattle()) {
    return true;
  }

  if (user === target || isForcedDuelAlly(user, target) || isForcedDuelOpponent(user, target)) {
    return true;
  }

  return user.getFieldIndex() === target.getFieldIndex();
}

function getOpponents(user: Pokemon): Pokemon[] {
  const normalOpponents = (user.isPlayer() ? globalScene.getEnemyField() : globalScene.getPlayerField()).filter(p =>
    p.isActive(false) && !isForcedDuelAlly(user, p),
  );
  return uniquePokemon([...normalOpponents, ...getForcedDuelRelatedTargets(user, "opponent")]);
}

function getAllies(user: Pokemon): Pokemon[] {
  const normalAllies = (user.isPlayer() ? globalScene.getPlayerField() : globalScene.getEnemyField()).filter(
    p => p !== user && p.isActive(false) && !isForcedDuelOpponent(user, p),
  );
  return uniquePokemon([...normalAllies, ...getForcedDuelRelatedTargets(user, "ally")]);
}

function uniquePokemon(pokemon: Pokemon[]): Pokemon[] {
  return [...new Set(pokemon)];
}

function getRandomNearEnemyTarget(user: Pokemon, opponents: Pokemon[], requireNear = true): Pokemon[] {
  const nearOpponents = requireNear ? getNearTargets(user, opponents) : opponents;

  if (nearOpponents.length === 0) {
    return [];
  }

  return [nearOpponents[user.randBattleSeedInt(nearOpponents.length)]];
}

function getNearTargets(user: Pokemon, targets: Pokemon[]): Pokemon[] {
  if (!usesTripleAdjacency()) {
    return targets;
  }

  return targets.filter(target => arePokemonMoveTargetsAdjacent(user, target));
}

function usesTripleAdjacency(): boolean {
  return (globalScene.currentBattle?.getBattlerCount() ?? 1) > 2;
}

export function arePokemonMoveTargetsAdjacent(user: Pokemon, target: Pokemon): boolean {
  if (!usesTripleAdjacency()) {
    return user !== target;
  }

  const userIndex = user.getBattlerIndex();
  const targetIndex = target.getBattlerIndex();

  if (userIndex === targetIndex || userIndex === BattlerIndex.ATTACKER || targetIndex === BattlerIndex.ATTACKER) {
    return false;
  }

  if (isForcedDuelOpponent(user, target)) {
    return true;
  }

  if (isForcedDuelAlly(user, target)) {
    return true;
  }

  if (globalScene.currentBattle?.horde) {
    return areHordePositionsAdjacent(user.fieldPosition, target.fieldPosition,
      user.isPlayer(), target.isPlayer(), globalScene.currentBattle.horde.playerCount);
  }
  const userCenter = user.fieldPosition === FieldPosition.CENTER;
  const targetCenter = target.fieldPosition === FieldPosition.CENTER;

  if (areBattlerIndexesAllies(userIndex, targetIndex)) {
    return userCenter || targetCenter;
  }

  return userCenter || targetCenter || user.fieldPosition === target.fieldPosition;
}

function getShinyBadgeDuelTargets(user: Pokemon): Pokemon[] | undefined {
  const misc = globalScene.currentBattle?.mysteryEncounter?.misc;
  if (!user.isPlayer() || !misc?.shinyBadgeDuelActive || !Array.isArray(misc.shinyBadgeDuelPlayerIndexes)) {
    return;
  }

  const userPlayerIndex = globalScene.getPlayerIndexForPokemon(user);
  if (userPlayerIndex == null || !misc.shinyBadgeDuelPlayerIndexes.includes(userPlayerIndex)) {
    return;
  }

  return (misc.shinyBadgeDuelPlayerIndexes as PlayerIndex[])
    .filter(playerIndex => playerIndex !== userPlayerIndex)
    .map(playerIndex => getActiveShinyBadgeDuelPokemon(playerIndex))
    .filter((pokemon): pokemon is Pokemon => !!pokemon && pokemon.isActive(false));
}

function getActiveShinyBadgeDuelPokemon(playerIndex: PlayerIndex): Pokemon | undefined {
  return globalScene
    .getPlayerParty(playerIndex)
    .find(pokemon => pokemon.isOnField() && pokemon.isActive(false));
}

export function isForcedDuelOpponent(user: Pokemon, target: Pokemon): boolean {
  return getForcedDuelRelation(user, target) === "opponent";
}

export function isForcedDuelAlly(user: Pokemon, target: Pokemon): boolean {
  return getForcedDuelRelation(user, target) === "ally";
}

function getForcedDuelRelation(user: Pokemon, target: Pokemon): "ally" | "opponent" | undefined {
  if (isShinyBadgeDuelOpponent(user, target)) {
    return "opponent";
  }

  return getLegendaryConflictDuelRelation(user, target) ?? getPokePoachersDuelRelation(user, target);
}

function isShinyBadgeDuelOpponent(user: Pokemon, target: Pokemon): boolean {
  const misc = globalScene.currentBattle?.mysteryEncounter?.misc;
  if (!misc?.shinyBadgeDuelActive || !Array.isArray(misc.shinyBadgeDuelPlayerIndexes) || user === target) {
    return false;
  }

  const userPlayerIndex = globalScene.getPlayerIndexForPokemon(user);
  const targetPlayerIndex = globalScene.getPlayerIndexForPokemon(target);

  return (
    userPlayerIndex != null
    && targetPlayerIndex != null
    && userPlayerIndex !== targetPlayerIndex
    && misc.shinyBadgeDuelPlayerIndexes.includes(userPlayerIndex)
    && misc.shinyBadgeDuelPlayerIndexes.includes(targetPlayerIndex)
  );
}

function getForcedDuelTargets(user: Pokemon): Pokemon[] | undefined {
  const opponents = getForcedDuelRelatedTargets(user, "opponent");
  return opponents.length > 0 ? opponents : undefined;
}

function getForcedDuelRelatedTargets(user: Pokemon, relation: "ally" | "opponent"): Pokemon[] {
  return globalScene
    .getField()
    .filter(
      (target): target is Pokemon =>
        !!target && target !== user && target.isActive(false) && getForcedDuelRelation(user, target) === relation,
    );
}

function getLegendaryConflictDuelRelation(user: Pokemon, target: Pokemon): "ally" | "opponent" | undefined {
  const battle = globalScene.currentBattle;
  if (
    !battle?.isBattleMysteryEncounter()
    || battle.mysteryEncounter?.encounterType !== MysteryEncounterType.LEGENDARY_CONFLICT
  ) {
    return;
  }

  const misc = battle.mysteryEncounter.misc;
  if (
    !misc?.legendaryConflictDuelActive
    || user === target
  ) {
    return;
  }

  const helpedLegendaryId = misc.helpedLegendaryId;
  const hostileLegendaryId = misc.hostileLegendaryId;
  if (helpedLegendaryId != null && hostileLegendaryId != null) {
    const userIsHelpedLegendary = user.id === helpedLegendaryId;
    const targetIsHelpedLegendary = target.id === helpedLegendaryId;
    const userIsHostileLegendary = user.id === hostileLegendaryId;
    const targetIsHostileLegendary = target.id === hostileLegendaryId;

    if (
      (userIsHelpedLegendary && targetIsHostileLegendary)
      || (userIsHostileLegendary && targetIsHelpedLegendary)
    ) {
      return "opponent";
    }

    if ((userIsHelpedLegendary && target.isPlayer()) || (targetIsHelpedLegendary && user.isPlayer())) {
      return "ally";
    }

    if ((userIsHostileLegendary && target.isPlayer()) || (targetIsHostileLegendary && user.isPlayer())) {
      return "opponent";
    }

    return;
  }

  if (
    !Array.isArray(misc.legendaryConflictPokemonIds)
    || misc.helpedIndex == null
    || misc.phaseTwoIndex == null
  ) {
    return;
  }

  const userLegendaryIndex = getLegacyLegendaryConflictPokemonIndex(user, misc.legendaryConflictPokemonIds);
  const targetLegendaryIndex = getLegacyLegendaryConflictPokemonIndex(target, misc.legendaryConflictPokemonIds);
  if (userLegendaryIndex != null && targetLegendaryIndex != null) {
    return userLegendaryIndex === targetLegendaryIndex ? undefined : "opponent";
  }
  if (
    (userLegendaryIndex === misc.helpedIndex && target.isPlayer())
    || (targetLegendaryIndex === misc.helpedIndex && user.isPlayer())
  ) {
    return "ally";
  }
  if (
    (userLegendaryIndex === misc.phaseTwoIndex && target.isPlayer())
    || (targetLegendaryIndex === misc.phaseTwoIndex && user.isPlayer())
  ) {
    return "opponent";
  }
}

function getLegacyLegendaryConflictPokemonIndex(pokemon: Pokemon, legendaryPokemonIds: number[]): 0 | 1 | undefined {
  const index = legendaryPokemonIds.indexOf(pokemon.id);
  return index === 0 || index === 1 ? index : undefined;
}

function getPokePoachersDuelRelation(user: Pokemon, target: Pokemon): "ally" | "opponent" | undefined {
  const battle = globalScene.currentBattle;
  if (
    !battle?.isBattleMysteryEncounter()
    || battle.mysteryEncounter?.encounterType !== MysteryEncounterType.POKE_POACHERS
  ) {
    return;
  }

  const misc = battle.mysteryEncounter.misc;
  if (
    !misc?.rescueActive
    || misc.protectedLegendaryId == null
    || !Array.isArray(misc.poacherPokemonIds)
    || user === target
  ) {
    return;
  }

  const userIsProtectedLegendary = user.id === misc.protectedLegendaryId;
  const targetIsProtectedLegendary = target.id === misc.protectedLegendaryId;
  const userIsPoacher = misc.poacherPokemonIds.includes(user.id);
  const targetIsPoacher = misc.poacherPokemonIds.includes(target.id);

  if ((userIsProtectedLegendary && target.isPlayer()) || (targetIsProtectedLegendary && user.isPlayer())) {
    return "ally";
  }

  if (globalScene.isVsLaneBattle() && (userIsPoacher || targetIsPoacher)) {
    if (
      (userIsPoacher && targetIsProtectedLegendary)
      || (targetIsPoacher && userIsProtectedLegendary)
    ) {
      return "opponent";
    }

    if (targetIsPoacher && user.isPlayer() && isPokePoachersVsPlayerPoacherPair(user, target)) {
      return "opponent";
    }

    if (userIsPoacher && target.isPlayer() && isPokePoachersVsPlayerPoacherPair(target, user)) {
      return "opponent";
    }

    return;
  }

  if (
    (userIsPoacher && (targetIsProtectedLegendary || target.isPlayer()))
    || (targetIsPoacher && (userIsProtectedLegendary || user.isPlayer()))
  ) {
    return "opponent";
  }
}

function isPokePoachersVsPlayerPoacherPair(playerPokemon: Pokemon, poacherPokemon: Pokemon): boolean {
  const playerIndex = globalScene.getPlayerIndexForPokemon(playerPokemon);
  if (playerIndex == null) {
    return false;
  }

  const idsByPlayer = globalScene.currentBattle?.mysteryEncounter?.misc?.vsPoacherPokemonIdsByPlayer;
  const poacherIds = idsByPlayer?.[playerIndex];
  return Array.isArray(poacherIds) && poacherIds.includes(poacherPokemon.id);
}

/**
 * Determine the target for the `user`'s counter-attack move
 * @param user - The pokemon using the counter-like move
 * @param damageCategory - The category of move to counter (physical or special), or `undefined` to counter both
 * @returns - The battler index of the most recent, non-ally attacker using a move that matches the specified category, or `null` if no such attacker exists
 */
export function getCounterAttackTarget(user: Pokemon, damageCategory?: MoveDamageCategory): BattlerIndex | null {
  for (const attackRecord of user.turnData.attacksReceived) {
    // check if the attacker was an ally
    const moveCategory = attackRecord.category ?? allMoves[attackRecord.move].category;
    const sourceBattlerIndex = attackRecord.sourceBattlerIndex;
    if (
      moveCategory !== MoveCategory.STATUS
      && !areAllies(sourceBattlerIndex, user.getBattlerIndex())
      && (damageCategory === undefined || moveCategory === damageCategory)
    ) {
      return sourceBattlerIndex;
    }
  }
  return null;
}

/**
 * Determine whether the move's {@linkcode Move#moveTarget | target} can target an opponent
 * @param move - The move to check
 * @returns Whether the move can target an opponent
 */
export function mayTargetOpponent(move: Move): boolean {
  switch (move.moveTarget) {
    case MoveTarget.NEAR_ENEMY:
    case MoveTarget.ALL_NEAR_ENEMIES:
    case MoveTarget.ALL_ENEMIES:
    case MoveTarget.ENEMY_SIDE:
    case MoveTarget.RANDOM_NEAR_ENEMY:
    case MoveTarget.ATTACKER:
      return true;
  }
  return false;
}

/**
 * @returns Whether the move is instantly charged by the given weather
 * @param move - The move to check
 * @param weather - The weather to check
 */
export function isWeatherInstantCharge(move: Move, weather: WeatherType): boolean {
  return !!move.findAttr(attr => attr.is("WeatherInstantChargeAttr") && attr.weatherTypes.includes(weather));
}
