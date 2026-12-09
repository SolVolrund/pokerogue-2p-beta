import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import type { Pokemon } from "#field/pokemon";
import { JingleBellModifier } from "#modifiers/modifier";

export function getPlayerJingleBell(owner: PlayerIndex): JingleBellModifier | undefined {
  return [...globalScene.getPlayerModifiers(owner), ...globalScene.getPlayerBag(owner)].find(
    (item): item is JingleBellModifier => item instanceof JingleBellModifier && item.stackCount > 0,
  );
}

export function isHoldingJingleBell(pokemon: Pokemon): boolean {
  return pokemon
    .getHeldItems()
    .some(item => item instanceof JingleBellModifier && item.stackCount > 0 && item.isEffectActive(pokemon));
}

export function canReturnJingleBell(owner: PlayerIndex): boolean {
  return !globalScene.seasonalEncounters.winter.delibirdRecruited[owner] && !!getPlayerJingleBell(owner);
}

/** Weight eligible Delibir-dy entries without adding another RNG roll or stacking players' bells. */
export function getJingleBellEncounterWeight(type: MysteryEncounterType): number {
  return type === MysteryEncounterType.DELIBIRDY
    && globalScene.getActivePlayerIndexes().some(owner => globalScene.getPlayerParty(owner).some(isHoldingJingleBell))
    ? 3
    : 1;
}
