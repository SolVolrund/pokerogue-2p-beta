import { globalScene } from "#app/global-scene";
import { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import { CustomPokemonData } from "#data/pokemon/pokemon-data";
import type { Gender } from "#data/gender";
import { PenPalLetterModifier, type PokemonHeldItemModifier } from "#modifiers/modifier";

export interface PenPalIdentity {
  student: string;
  hiddenMew: boolean;
  revealed?: boolean;
  disguise?: PenPalForm;
  mew?: PenPalForm;
}

/** Only species-specific properties are banked; moves, health and earned upgrades stay shared. */
export interface PenPalForm {
  speciesId: SpeciesId;
  formIndex: number;
  abilityIndex: number;
  passiveIndex: number;
  gender: Gender;
  custom: Pick<CustomPokemonData, "ability" | "passive" | "types" | "spriteScale" | "eventVariant">;
}

function readForm(value: PenPalForm | undefined): PenPalForm | undefined {
  if (!value || !Number.isInteger(value.speciesId) || !SpeciesId[value.speciesId]
    || !Number.isInteger(value.formIndex) || value.formIndex < 0
    || ![0, 1, 2].includes(value.abilityIndex) || !Number.isInteger(value.passiveIndex)
    || value.passiveIndex < 0 || ![-1, 0, 1].includes(value.gender)) return;
  const custom = new CustomPokemonData(value.custom);
  return { speciesId: value.speciesId, formIndex: value.formIndex, abilityIndex: value.abilityIndex,
    passiveIndex: value.passiveIndex, gender: value.gender,
    custom: { ability: custom.ability, passive: custom.passive, types: [...custom.types],
      spriteScale: custom.spriteScale, eventVariant: custom.eventVariant } };
}

/** Save/load copies own their identity; newly-created duplicates must omit it. */
export function readPenPalIdentity(value: unknown): PenPalIdentity | undefined {
  if (!value || typeof value !== "object") return;
  const identity = value as Partial<PenPalIdentity>;
  if (typeof identity.student !== "string" || !identity.student || typeof identity.hiddenMew !== "boolean") return;
  const disguise = readForm(identity.disguise);
  const mew = readForm(identity.mew);
  return {
    student: identity.student,
    hiddenMew: identity.hiddenMew,
    ...(typeof identity.revealed === "boolean" ? { revealed: identity.revealed } : {}),
    ...(disguise ? { disguise } : {}),
    ...(mew ? { mew } : {}),
  };
}

export function isRevealedPenPalMew(pokemon: Pick<Pokemon, "penPal" | "species" | "penPalMewNoDex">): boolean {
  return pokemon.species.speciesId === SpeciesId.MEW
    && (pokemon.penPalMewNoDex || (pokemon.penPal?.hiddenMew === true && pokemon.penPal.revealed === true));
}

export function canRevealPenPalMew(pokemon: Pokemon): boolean {
  return pokemon.penPal?.hiddenMew === true && pokemon.species.speciesId !== SpeciesId.MEW
    && (pokemon.penPal.revealed === true || pokemon.friendship >= 255) && !pokemon.isFusion();
}

export function canTransformPenPalMew(pokemon: Pokemon): boolean {
  return pokemon.penPal?.hiddenMew === true && pokemon.penPal.revealed === true
    && isRevealedPenPalMew(pokemon) && !!pokemon.penPal.disguise
    && pokemon.penPal.disguise.speciesId !== SpeciesId.MEW && !pokemon.isFusion();
}

export function isPenPalBoundItem(item: PokemonHeldItemModifier): boolean {
  return item instanceof PenPalLetterModifier || item.penPalGift !== undefined;
}

/** Replacement-style encounters cannot rebind a pen pal's letter or gifts to another Pokemon. */
export function hasPenPalBinding(pokemon: Pokemon): boolean {
  return !!pokemon.penPal || pokemon.penPalMewNoDex || pokemon.getHeldItems().some(isPenPalBoundItem);
}

/** Called only at a between-battle boundary, never from friendship mutation. */
export function queuePenPalReveals(): void {
  const manager = globalScene.phaseManager;
  if (manager.hasPhaseOfType("GameOverPhase")) return;
  for (const owner of globalScene.getActivePlayerIndexes()) {
    for (const pokemon of globalScene.getPlayerParty(owner)) {
      if (pokemon.penPal?.revealed || !canRevealPenPalMew(pokemon)) continue;
      const current = manager.getCurrentPhase();
      if (current?.is("PenPalRevealPhase") && current.pokemon === pokemon) continue;
      if (!manager.hasPhaseOfType("PenPalRevealPhase", phase => phase.pokemon === pokemon)) {
        manager.unshiftNew("PenPalRevealPhase", pokemon);
      }
    }
  }
}
