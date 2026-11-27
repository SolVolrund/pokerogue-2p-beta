import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { ALL_COOLDOWN_HELD_ITEM_IDS, getCooldownHeldItemId, getSavedCooldownHeldItemId,
  isCooldownHeldItem, type CooldownHeldItemId } from "#data/cooldown-held-items";
import type { PlayerPokemon } from "#field/pokemon";
import { LinkingCordGoldModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import { isSoulLinkPartyChangeSafe } from "#utils/soul-link";

export function getTradePartners(owner: PlayerIndex): PlayerIndex[] {
  const hasCord = (player: PlayerIndex) => !!globalScene.findModifierForPlayer(m => m instanceof LinkingCordGoldModifier, player);
  return hasCord(owner) ? globalScene.getActivePlayerIndexes().filter(p => p !== owner && hasCord(p)) : [];
}

export function getTradeHeldItems(owner: PlayerIndex, id: number): PokemonHeldItemModifier[] {
  return globalScene.getPlayerModifiers(owner).filter((m): m is PokemonHeldItemModifier =>
    m instanceof PokemonHeldItemModifier && m.pokemonId === id);
}

function cooldownCountAfterTrade(itemId: CooldownHeldItemId, owner: PlayerIndex, outgoing: PlayerPokemon,
  incoming: PlayerPokemon, incomingItems: PokemonHeldItemModifier[]): number {
  const receivesItem = incomingItems.some(m => isCooldownHeldItem(m) && getCooldownHeldItemId(m) === itemId && m.stackCount > 0)
    || incoming.battleData.removedHeldItems.some(m => getSavedCooldownHeldItemId(m) === itemId && m.stackCount > 0);
  if (!receivesItem) return 0;
  const held = [...globalScene.getPlayerModifiers(owner), ...globalScene.getPlayerBag(owner), ...incomingItems].reduce(
    (count, m) => isCooldownHeldItem(m) && getCooldownHeldItemId(m) === itemId && m.pokemonId !== outgoing.id
      ? count + m.getStackCount() : count, 0);
  return [...globalScene.getPlayerParty(owner).filter(p => p !== outgoing), incoming].reduce((count, p) => count
    + p.battleData.removedHeldItems.reduce((n, m) => getSavedCooldownHeldItemId(m) === itemId && m.stackCount > 0
      ? n + m.stackCount : n, 0), held);
}

/** Shared exchange rules; callers also enforce their UI/permission restrictions. */
export function canSwapPlayerPokemon(firstOwner: PlayerIndex, firstId: number, secondOwner: PlayerIndex, secondId: number): boolean {
  const first = globalScene.getPlayerParty(firstOwner).find(p => p.id === firstId);
  const second = globalScene.getPlayerParty(secondOwner).find(p => p.id === secondId);
  if (firstOwner === secondOwner || !first || !second || first === second) return false;
  if (!isSoulLinkPartyChangeSafe(new Map([
    [firstOwner, globalScene.getPlayerParty(firstOwner).map(p => p === first ? second : p)],
    [secondOwner, globalScene.getPlayerParty(secondOwner).map(p => p === second ? first : p)],
  ]))) return false;
  const firstItems = getTradeHeldItems(firstOwner, firstId);
  const secondItems = getTradeHeldItems(secondOwner, secondId);
  return !ALL_COOLDOWN_HELD_ITEM_IDS.some(id => cooldownCountAfterTrade(id, firstOwner, first, second, secondItems) > 1
    || cooldownCountAfterTrade(id, secondOwner, second, first, firstItems) > 1);
}

export function swapPlayerPokemon(firstOwner: PlayerIndex, firstId: number, secondOwner: PlayerIndex, secondId: number): boolean {
  if (!canSwapPlayerPokemon(firstOwner, firstId, secondOwner, secondId)) return false;
  const firstParty = globalScene.getPlayerParty(firstOwner);
  const secondParty = globalScene.getPlayerParty(secondOwner);
  const firstIndex = firstParty.findIndex(p => p.id === firstId);
  const secondIndex = secondParty.findIndex(p => p.id === secondId);
  const first = firstParty[firstIndex], second = secondParty[secondIndex];
  const firstItems = getTradeHeldItems(firstOwner, firstId), secondItems = getTradeHeldItems(secondOwner, secondId);
  firstParty[firstIndex] = second;
  secondParty[secondIndex] = first;
  if (second.gtsMalfunctionOriginalPlayerIndex === firstOwner) second.gtsMalfunctionOriginalPlayerIndex = undefined;
  if (first.gtsMalfunctionOriginalPlayerIndex === secondOwner) first.gtsMalfunctionOriginalPlayerIndex = undefined;
  const moveItems = (items: PokemonHeldItemModifier[], from: PlayerIndex, to: PlayerIndex) => {
    const source = globalScene.getPlayerModifiers(from), target = globalScene.getPlayerModifiers(to);
    for (const item of items) {
      const index = source.indexOf(item);
      if (index >= 0) { source.splice(index, 1); target.push(item); }
    }
  };
  moveItems(firstItems, firstOwner, secondOwner);
  moveItems(secondItems, secondOwner, firstOwner);
  for (const owner of [firstOwner, secondOwner]) globalScene.updateModifiers(true, true, owner);
  return true;
}
