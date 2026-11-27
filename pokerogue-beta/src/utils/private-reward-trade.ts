import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { PokemonData } from "#system/pokemon-data";
import { canSwapPlayerPokemon, getTradeHeldItems, getTradePartners } from "#utils/pokemon-trade";
import { rewardItemKey } from "#utils/private-reward-inventory";
import { rewardDigest } from "#utils/private-rewards";

export interface RewardTradeOffer {
  id: string;
  source: PlayerIndex;
  target: PlayerIndex;
  pokemonId: number;
  targetId: number;
  pokemonKey: string;
  targetKey: string;
}

/** No party slot is included: moving the same Pokemon does not change the offer. */
export function rewardTradePokemonKey(owner: PlayerIndex, id: number): string | undefined {
  const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === id);
  if (!pokemon) return;
  return rewardDigest([new PokemonData(pokemon),
    getTradeHeldItems(owner, id).map(rewardItemKey).sort(),
    globalScene.getPlayerGameData(owner).getPokemonContestStats(pokemon)]);
}

export function validRewardTrade(offer: RewardTradeOffer): boolean {
  if (!getTradePartners(offer.source).includes(offer.target)) return false;
  const first = globalScene.getPlayerParty(offer.source).find(p => p.id === offer.pokemonId);
  const second = globalScene.getPlayerParty(offer.target).find(p => p.id === offer.targetId);
  return !!first && !!second && !first.isOnField() && !second.isOnField()
    && rewardTradePokemonKey(offer.source, offer.pokemonId) === offer.pokemonKey
    && rewardTradePokemonKey(offer.target, offer.targetId) === offer.targetKey
    && canSwapPlayerPokemon(offer.source, offer.pokemonId, offer.target, offer.targetId);
}
