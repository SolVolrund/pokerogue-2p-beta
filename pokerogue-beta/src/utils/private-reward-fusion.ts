import type { FusionOptions } from "#data/fusion-options";
import { PokemonType } from "#enums/pokemon-type";
import type { PlayerPokemon } from "#field/pokemon";
import { isSoulLinkEnabled } from "#utils/soul-bond";

/** Only choices travel over the wire; donor traits are read from the owned party at commit. */
export type RewardFusionChoices = Pick<FusionOptions,
  "statPrimary" | "bodyTypeSlot" | "donorTypeSlot" | "teraSource" | "abilitySource" | "natureMode" | "passiveSource" | "moves">;

export function rewardFusionChoices(options: FusionOptions): RewardFusionChoices {
  return {
    statPrimary: options.statPrimary, bodyTypeSlot: options.bodyTypeSlot, donorTypeSlot: options.donorTypeSlot,
    teraSource: options.teraSource, abilitySource: options.abilitySource, natureMode: options.natureMode,
    passiveSource: options.passiveSource, moves: options.moves.slice(),
  };
}

export function validRewardFusion(body: PlayerPokemon, donor: PlayerPokemon, choices: RewardFusionChoices): boolean {
  if (isSoulLinkEnabled()) return false;
  if (body.penPal || donor.penPal || body.penPalMewNoDex || donor.penPalMewNoDex) return false;
  if (!choices || typeof choices !== "object" || Array.isArray(choices)) return false;
  if (Object.keys(choices).length !== 8 || Object.keys(choices).some(key => ![
    "statPrimary", "bodyTypeSlot", "donorTypeSlot", "teraSource", "abilitySource", "natureMode", "passiveSource", "moves",
  ].includes(key))) return false;
  if (![choices.statPrimary, choices.teraSource, choices.abilitySource, choices.passiveSource]
    .every(value => value === "body" || value === "donor")
    || !["body", "donor", "mixed"].includes(choices.natureMode)
    || ![choices.bodyTypeSlot, choices.donorTypeSlot].every(value => value === 0 || value === 1)
    || !Array.isArray(choices.moves) || choices.moves.length > 4) return false;
  const moves = new Set([...body.getMoveset(true), ...donor.getMoveset(true)].map(move => move.moveId));
  if (!choices.moves.every(move => move === null || (Number.isSafeInteger(move) && moves.has(move)))) return false;
  const typeAt = (pokemon: PlayerPokemon, slot: number): PokemonType => pokemon
    .getTypes({ includeTeraType: false, bypassSummonData: true, ignoreThirdType: true })
    .filter(type => type !== PokemonType.UNKNOWN)[slot] ?? PokemonType.UNKNOWN;
  return typeAt(body, choices.bodyTypeSlot) !== PokemonType.UNKNOWN || typeAt(donor, choices.donorTypeSlot) !== PokemonType.UNKNOWN;
}
