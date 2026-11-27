import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { PokemonHeldItemModifier } from "#modifiers/modifier";
import { PokemonPpRestoreModifierType } from "#modifiers/modifier-type";
import { canDepositBagItem, canUseBagMedicine, canUseBagTm, depositBagItem, getBagMedicineType,
  getBagWithdrawCapacity, useBagMedicine, withdrawBagItem } from "#utils/item-bag";
import { rewardDigest, type PrivateInventoryAction, type RewardItemSelection } from "#utils/private-rewards";

export function rewardItemKey(item: PokemonHeldItemModifier): string {
  return rewardDigest([item.constructor.name, item.type.id, item.getArgs(), item.stackCount,
    item.isTransferable, item.eonFluteGuestItem, item.recoverableBattleTransfer]);
}

export function rewardItemSelection(owner: PlayerIndex, item: PokemonHeldItemModifier, quantity: number, bag = false): RewardItemSelection {
  return { index: (bag ? globalScene.getPlayerBag(owner) : globalScene.getPlayerModifiers(owner)).indexOf(item),
    key: rewardItemKey(item), quantity };
}

export function validInventoryAction(owner: PlayerIndex, action: PrivateInventoryAction): boolean {
  const scene = globalScene;
  const party = scene.getPlayerParty(owner);
  const pokemon = party.find(p => p.id === action.pokemonId);
  if (!pokemon) return false;
  if (action.kind === "bag-tm") {
    const tm = scene.getPlayerBagTms(owner).find(tm => tm.moveId === action.moveId);
    return !!tm && canUseBagTm(owner, pokemon, tm);
  }
  if (action.kind === "bag-medicine") {
    const medicine = scene.getPlayerBagMedicines(owner).find(m => m.typeId === action.typeId);
    if (!medicine || !canUseBagMedicine(owner, pokemon, medicine, action.moveIndex)) return false;
    return getBagMedicineType(medicine) instanceof PokemonPpRestoreModifierType
      ? action.moveIndex !== undefined : action.moveIndex === undefined;
  }
  if (!Array.isArray(action.items) || !action.items.length || action.items.length > 128
    || new Set(action.items.map(i => i.index)).size !== action.items.length) return false;
  const target = party.find(p => p.id === action.targetId);
  if (action.operation === "transfer" ? !target || target === pokemon : action.targetId !== undefined) return false;
  if ((action.operation === "deposit" || action.operation === "withdraw") && action.items.length !== 1) return false;
  const inventory = action.operation === "withdraw" ? scene.getPlayerBag(owner) : scene.getPlayerModifiers(owner);
  let usable = false;
  for (const entry of action.items) {
    const item = inventory[entry.index];
    if (!(item instanceof PokemonHeldItemModifier) || !item.isTransferable
      || rewardItemKey(item) !== entry.key || !Number.isSafeInteger(entry.quantity)
      || entry.quantity < 1 || entry.quantity > item.stackCount
      || (action.operation !== "withdraw" && item.pokemonId !== pokemon.id)) return false;
    switch (action.operation) {
      case "deposit": if (!canDepositBagItem(owner, pokemon, item, entry.quantity)) return false; usable = true; break;
      case "withdraw": if (getBagWithdrawCapacity(owner, pokemon, item) < entry.quantity) return false; usable = true; break;
      case "discard": usable = true; break;
      case "transfer": usable ||= scene.canTransferHeldItemModifier(item, target!, entry.quantity); break;
      default: return false;
    }
  }
  return usable;
}

/** Commit only; resolve every reference before removals can shift inventory indexes. */
export function applyInventoryAction(owner: PlayerIndex, action: Exclude<PrivateInventoryAction, { kind: "bag-tm" }>): boolean {
  const scene = globalScene;
  const pokemon = scene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!;
  if (action.kind === "bag-medicine") {
    return useBagMedicine(owner, pokemon, scene.getPlayerBagMedicines(owner).find(m => m.typeId === action.typeId)!, action.moveIndex, false);
  }
  const inventory = action.operation === "withdraw" ? scene.getPlayerBag(owner) : scene.getPlayerModifiers(owner);
  const items = action.items.map(entry => ({ item: inventory[entry.index] as PokemonHeldItemModifier, quantity: entry.quantity }));
  const target = scene.getPlayerParty(owner).find(p => p.id === action.targetId);
  let applied = false;
  for (const { item, quantity } of items) {
    switch (action.operation) {
      case "deposit": applied = depositBagItem(owner, pokemon, item, quantity) || applied; break;
      case "withdraw": applied = withdrawBagItem(owner, pokemon, item, quantity) || applied; break;
      case "discard": applied = scene.tryDiscardHeldItemModifier(item, quantity) || applied; break;
      case "transfer":
        if (scene.canTransferHeldItemModifier(item, target!, quantity))
          applied = scene.tryTransferHeldItemModifier(item, target!, false, quantity, true, false, false) || applied;
        break;
    }
  }
  scene.updateModifiers(true, true, owner);
  return applied;
}
