import type { Pokemon } from "#field/pokemon";
import { rewardDigest, type PrivateMoveEditAction } from "#utils/private-rewards";

export function moveEditKey(pokemon: Pokemon): string {
  return rewardDigest(pokemon.moveset.map(move => move && [move.moveId, move.ppUsed, move.ppUp,
    move.maxPpOverride, move.zMoveSourceMoveId, move.zMovePower]));
}

export function validMoveEdit(pokemon: Pokemon | undefined, action: PrivateMoveEditAction, allowDelete: boolean): boolean {
  if (!pokemon || pokemon.id !== action.pokemonId || !pokemon.isPlayer()
    || moveEditKey(pokemon) !== action.movesKey || pokemon.moveset.filter(Boolean).length <= 1
    || !Number.isInteger(action.from) || action.from < 0 || action.from > 3 || !pokemon.moveset[action.from]) return false;
  return action.kind === "delete-move" ? allowDelete
    : Number.isInteger(action.to) && action.to >= 0 && action.to <= 3 && action.to !== action.from && !!pokemon.moveset[action.to];
}

export function applyMoveEdit(pokemon: Pokemon, action: PrivateMoveEditAction): void {
  if (action.kind === "delete-move") pokemon.moveset.splice(action.from, 1);
  else [pokemon.moveset[action.from], pokemon.moveset[action.to]] = [pokemon.moveset[action.to], pokemon.moveset[action.from]];
}
