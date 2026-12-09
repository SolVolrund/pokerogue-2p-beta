import { GrowthRate } from "#data/exp";
import { PokemonSpecies } from "#data/pokemon-species";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import type { SpeciesDataMap } from "#types/pokemon-species";

export const MECHA_TYRANITAR_MOVES = [MoveId.LOCK_ON, MoveId.ZAP_CANNON, MoveId.FOCUS_BLAST, MoveId.SHEER_COLD];

export function initMechaTyranitar(): Partial<SpeciesDataMap> {
  return {
    [SpeciesId.MECHA_TYRANITAR]: {
      species: new PokemonSpecies({
        id: SpeciesId.MECHA_TYRANITAR,
        generation: 9,
        category: "Rocket Mecha",
        type1: PokemonType.STEEL,
        type2: PokemonType.DARK,
        height: 2,
        weight: 460,
        ability1: AbilityId.FILTER,
        ability2: AbilityId.NONE,
        abilityHidden: AbilityId.NONE,
        baseTotal: 750,
        baseHp: 200,
        baseAtk: 25,
        baseDef: 200,
        baseSpatk: 100,
        baseSpdef: 200,
        baseSpd: 25,
        catchRate: 0,
        baseFriendship: 0,
        baseExp: 270,
        growthRate: GrowthRate.FAST,
        malePercent: null,
        genderDiffs: false,
      }),
      starter: SpeciesId.MECHA_TYRANITAR,
      prevolution: null,
      evolutions: [],
      passives: { 0: AbilityId.SOLID_ROCK },
      levelMoves: MECHA_TYRANITAR_MOVES.map(move => [1, move]),
      tms: [],
    },
  };
}
