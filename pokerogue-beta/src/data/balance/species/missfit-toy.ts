import { GrowthRate } from "#data/exp";
import { SpeciesFormChangeAbilityTrigger } from "#data/form-change-triggers";
import { SpeciesFormChange } from "#data/pokemon-forms";
import { PokemonForm, PokemonSpecies } from "#data/pokemon-species";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import type { SpeciesDataMap } from "#types/pokemon-species";

export function getMissfitToyMoves(level: number): MoveId[] {
  return level >= 57
    ? [MoveId.DRAGON_DANCE, MoveId.FLARE_BLITZ, MoveId.EXPLOSION, MoveId.PRESENT]
    : [MoveId.WORK_UP, MoveId.WILD_CHARGE, MoveId.SELF_DESTRUCT, MoveId.PRESENT];
}

export function initMissfitToy(): Partial<SpeciesDataMap> {
  const common = {
    type1: PokemonType.STEEL as const, type2: PokemonType.ELECTRIC as const,
    height: 0.4, weight: 8.9, ability1: AbilityId.FRAGILE,
    ability2: AbilityId.NONE, abilityHidden: AbilityId.NONE,
    baseTotal: 575, baseHp: 150, baseAtk: 75, baseDef: 100,
    baseSpatk: 75, baseSpdef: 100, baseSpd: 75,
    catchRate: 45, baseFriendship: 200, baseExp: 88, genderDiffs: false, isUnobtainable: true,
  };
  return {
    [SpeciesId.MISSFIT_TOY]: {
      species: new PokemonSpecies({
        ...common, id: SpeciesId.MISSFIT_TOY, generation: 9, category: "Toy",
        growthRate: GrowthRate.FAST, malePercent: null, canChangeForm: true,
        forms: [
          new PokemonForm({ ...common, formName: "Factory New", formKey: "factory-new", formSpriteKey: "factory-new", isStarterSelectable: false }),
          new PokemonForm({ ...common, formName: "Broken Toy", formKey: "broken-toy", formSpriteKey: "broken-toy", isStarterSelectable: false,
            type2: PokemonType.FIRE, baseTotal: 600, baseAtk: 125, baseDef: 75, baseSpdef: 75, baseSpd: 100 }),
        ],
      }),
      starter: SpeciesId.MISSFIT_TOY,
      prevolution: null,
      evolutions: [],
      passives: { 0: AbilityId.DAMP, 1: AbilityId.SCRAPPY },
      levelMoves: [[1, MoveId.WORK_UP], [1, MoveId.WILD_CHARGE], [1, MoveId.SELF_DESTRUCT], [1, MoveId.PRESENT],
        [57, MoveId.DRAGON_DANCE], [57, MoveId.FLARE_BLITZ], [57, MoveId.EXPLOSION]],
      tms: [],
      formChanges: [["factory-new", "broken-toy"], ["broken-toy", "factory-new"]].map(([preFormKey, evoFormKey]) =>
        new SpeciesFormChange({ speciesId: SpeciesId.MISSFIT_TOY, preFormKey, evoFormKey,
          trigger: new SpeciesFormChangeAbilityTrigger(), quiet: true, conditions: [] })),
    },
  };
}
