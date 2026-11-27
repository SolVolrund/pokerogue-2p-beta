import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import {
  getPenPalStudentWeights,
  PEN_PAL_CATEGORIES,
  PEN_PAL_DELIVERY_VICTORIES,
  PEN_PAL_EQUIPMENT,
  PEN_PAL_PREMIUM,
  type PenPalCategory,
  type PenPalDelivery,
  type PenPalGift,
} from "#data/pen-pal";
import { BerryType } from "#enums/berry-type";
import { MoveCategory } from "#enums/move-category";
import { MoveTarget } from "#enums/move-target";
import { PokemonType } from "#enums/pokemon-type";
import { PERMANENT_STATS } from "#enums/stat";
import type { PlayerPokemon } from "#field/pokemon";
import { PenPalLetterModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import { modifierPool } from "#modifiers/modifier-pools";
import { ModifierTypeGenerator } from "#modifiers/modifier-type";
import { getEnumValues } from "#utils/enums";
import { getModifierType } from "#utils/modifier-utils";
import i18next from "i18next";

function createGift(pokemon: PlayerPokemon, gift: PenPalGift): PokemonHeldItemModifier | undefined {
  const factory = modifierTypes[gift.typeId as keyof typeof modifierTypes];
  if (!factory) {
    return;
  }
  const baseType = getModifierType(factory);
  const type = baseType instanceof ModifierTypeGenerator ? baseType.generateType([pokemon], gift.pregenArgs) : baseType;
  const modifier = type?.newModifier(pokemon);
  return modifier instanceof PokemonHeldItemModifier ? modifier : undefined;
}

function hasRoom(pokemon: PlayerPokemon, gift: PokemonHeldItemModifier): boolean {
  // matchType deliberately combines ordinary stacks with every student's bound stacks.
  const count = pokemon
    .getHeldItems()
    .filter(item => gift.matchType(item))
    .reduce((sum, item) => sum + item.getStackCount(), 0);
  return count + 1 + pokemon.getReservedHeldItemCount(gift) <= gift.getMaxHeldItemCount(pokemon);
}

function isUsefulEquipment(pokemon: PlayerPokemon, typeId: string): boolean {
  const moves = pokemon.getMoveset(true).map(slot => slot.getMove());
  switch (typeId) {
    case "WIDE_LENS":
      return moves.some(move => move.accuracy > 0 && move.accuracy < 100);
    case "SCOPE_LENS":
      return moves.some(move => move.is("AttackMove"));
    case "BUDDY_BALL":
      return globalScene
        .getActivePlayerIndexes()
        .flatMap(owner => globalScene.getPlayerParty(owner))
        .some(
          ally =>
            ally.id !== pokemon.id
            && ally.getMoveset(true).some(slot => {
              const move = slot.getMove();
              return (
                move.category !== MoveCategory.STATUS
                && [MoveTarget.ALL_NEAR_OTHERS, MoveTarget.ALL_OTHERS, MoveTarget.ALL].includes(move.moveTarget)
              );
            }),
        );
    case "LIGHT_CLAY":
    case "MYSTICAL_ROCK":
    case "LOADED_DICE": {
      // These reward predicates already account for screen/weather moves, abilities and multi-hit moves.
      const entry = Object.values(modifierPool)
        .flat()
        .find(entry => entry.modifierType.id === typeId);
      return !!entry && (typeof entry.weight === "function" ? entry.weight([pokemon], 0) : entry.weight) > 0;
    }
    default:
      return true;
  }
}

function getBoosterWeights(pokemon: PlayerPokemon): Map<PokemonType, number> {
  const weights = new Map<PokemonType, number>();
  if (!pokemon.isAllowedInChallenge()) {
    return weights;
  }
  // Mirror the existing generator's variable-type support and cap of three votes per move type.
  for (const slot of pokemon.getMoveset()) {
    const move = slot.getMove();
    if (!move.is("AttackMove")) {
      continue;
    }
    const variableType = move.getAttrs("VariableMoveTypeAttr")[0];
    for (const type of variableType?.getTypesForItemSpawn(pokemon, move) ?? pokemon.getMoveTypeForItemSpawn(move)) {
      if (type !== PokemonType.UNKNOWN && type !== PokemonType.STELLAR) {
        weights.set(type, Math.min(3, (weights.get(type) ?? 0) + 1));
      }
    }
  }
  return weights;
}

export function getEligiblePenPalGifts(pokemon: PlayerPokemon, category: PenPalCategory): PenPalGift[] {
  let gifts: PenPalGift[];
  switch (category) {
    case "berry":
      gifts = getEnumValues(BerryType).map(berry => ({ typeId: "BERRY", pregenArgs: [berry] }));
      break;
    case "vitamin":
      gifts = [
        ...PERMANENT_STATS.map(stat => ({ typeId: "BASE_STAT_BOOSTER", pregenArgs: [stat] })),
        ...Array.from(getBoosterWeights(pokemon).keys(), type => ({
          typeId: "ATTACK_TYPE_BOOSTER",
          pregenArgs: [type],
        })),
      ];
      break;
    case "equipment":
      gifts = PEN_PAL_EQUIPMENT.filter(typeId => isUsefulEquipment(pokemon, typeId)).map(typeId => ({ typeId }));
      break;
    case "premium":
      gifts = PEN_PAL_PREMIUM.map(typeId => ({ typeId }));
      break;
  }
  return gifts.filter(choice => {
    const gift = createGift(pokemon, choice);
    return gift && hasRoom(pokemon, gift);
  });
}

export function rollPenPalDelivery(pokemon: PlayerPokemon, student: string): PenPalDelivery | undefined {
  const weights = getPenPalStudentWeights(student);
  const pools = PEN_PAL_CATEGORIES.map(category => getEligiblePenPalGifts(pokemon, category));
  const total = pools.reduce((sum, pool, index) => sum + (pool.length > 0 ? weights[index] : 0), 0);
  if (!total) {
    return;
  }
  let roll = pokemon.randBattleSeedInt(total);
  const index = pools.findIndex((pool, index) => {
    roll -= pool.length > 0 ? weights[index] : 0;
    return roll < 0;
  });
  const category = PEN_PAL_CATEGORIES[index];
  return { category, ...chooseGift(pokemon, category, pools[index]), victories: 0 };
}

function chooseGift(pokemon: PlayerPokemon, category: PenPalCategory, candidates: PenPalGift[]): PenPalGift {
  let pool = candidates;
  if (category === "vitamin") {
    const vitamins = pool.filter(gift => gift.typeId === "BASE_STAT_BOOSTER");
    const boosters = pool.filter(gift => gift.typeId === "ATTACK_TYPE_BOOSTER");
    pool =
      vitamins.length > 0 && boosters.length > 0
        ? pokemon.randBattleSeedInt(2) === 0
          ? vitamins
          : boosters
        : vitamins.length > 0
          ? vitamins
          : boosters;
    if (pool[0].typeId === "ATTACK_TYPE_BOOSTER") {
      const weights = getBoosterWeights(pokemon);
      pool = pool.flatMap(gift => new Array(weights.get(gift.pregenArgs![0]) ?? 1).fill(gift));
    }
  }
  return pool[pokemon.randBattleSeedInt(pool.length)];
}

export async function attachPenPal(pokemon: PlayerPokemon, student: string, hiddenMew: boolean): Promise<void> {
  pokemon.penPal ??= { student, hiddenMew };
  const existing = pokemon.getHeldItems().find(item => item instanceof PenPalLetterModifier);
  if (existing) {
    return;
  }
  const type = (getModifierType(modifierTypes.PEN_PAL_LETTER) as ModifierTypeGenerator).generateType(
    [pokemon],
    [pokemon.penPal.student],
  );
  const letter = type?.newModifier(pokemon);
  if (!(letter instanceof PenPalLetterModifier)) {
    return;
  }
  letter.delivery = rollPenPalDelivery(pokemon, pokemon.penPal.student);
  const owner = globalScene.getPlayerIndexForPokemon(pokemon);
  if (owner !== undefined) {
    globalScene.addModifier(letter, false, false, false, true, undefined, owner);
  }
}

/** Call once per won battle, not once per fainted opponent or elapsed wave. */
export function advancePenPalDelivery(letter: PenPalLetterModifier): void {
  const pokemon = globalScene.getPokemonById(letter.pokemonId);
  if (!pokemon?.isPlayer() || !pokemon.penPal) {
    return;
  }
  const owner = globalScene.getPlayerIndexForPokemon(pokemon);
  if (owner === undefined) {
    return;
  }
  if (!letter.delivery) {
    letter.delivery = rollPenPalDelivery(pokemon, pokemon.penPal.student);
    return;
  }
  const delivery = letter.delivery;
  const required = PEN_PAL_DELIVERY_VICTORIES[delivery.category];
  delivery.victories = Math.min(required, delivery.victories + 1);
  if (delivery.victories < required) {
    return;
  }
  const eligible = getEligiblePenPalGifts(pokemon, delivery.category);
  // Replacements stay in the paid-for category; an entirely full category keeps its completed timer.
  if (eligible.length === 0) {
    return;
  }
  const choice =
    eligible.find(
      gift =>
        gift.typeId === delivery.typeId && JSON.stringify(gift.pregenArgs) === JSON.stringify(delivery.pregenArgs),
    ) ?? chooseGift(pokemon, delivery.category, eligible);
  letter.delivery = { category: delivery.category, ...choice, victories: delivery.victories };
  const gift = createGift(pokemon, choice)!;
  gift.penPalGift = pokemon.penPal.student;
  gift.isTransferable = false;
  if (!globalScene.addModifier(gift, false, false, false, true, undefined, owner)) {
    return;
  }
  globalScene.phaseManager.queueMessage(
    i18next.t("modifier:penPalDelivery", {
      student: pokemon.penPal.student,
      itemName: gift.type.name,
      pokemonName: pokemon.getNameToRender(),
    }),
  );
  letter.delivery = rollPenPalDelivery(pokemon, pokemon.penPal.student);
}
