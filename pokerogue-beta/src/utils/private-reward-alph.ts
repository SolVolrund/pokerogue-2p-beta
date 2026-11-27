import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { ALPH_STAT_SPELLS, ALPH_LEGENDARY_HELPER_SPELLS, ALPH_UNOWN_SCHOOLING_SPELLS,
  getAlphAbilityId, getAlphMoveId } from "#data/alph/alph-spells";
import { ALPH_TILE_CHARACTERS, getAlphTileLookupKey, removeAlphTile } from "#data/alph/alph-tiles";
import { ALPH_LEGENDARY_HELPER_CONFIGS } from "#data/alph/legendary-helpers";
import { allAbilities, modifierTypes } from "#data/data-lists";
import { CustomPokemonData } from "#data/pokemon-data";
import { SpeciesFormChange } from "#data/pokemon-forms";
import { SpeciesFormChangeManualTrigger } from "#data/pokemon-forms/form-change-triggers";
import { SpeciesId } from "#enums/species-id";
import { LegendaryHelperModifier, UnownBoxModifier } from "#modifiers/modifier";
import type { RewardProgressionStep } from "#utils/private-reward-progression";
import type { PrivateRewardAlphAction } from "#utils/private-rewards";

/** Resolve the spell from owned tiles, never from client-supplied effect IDs or remaining counts. */
export function resolveRewardAlphSpell(owner: PlayerIndex, action: PrivateRewardAlphAction) {
  if (!Array.isArray(action.characters) || !action.characters.length || action.characters.length > 48
    || action.characters.some(c => ![...ALPH_TILE_CHARACTERS, "blank", "hyphen"].includes(c))) return;
  const counts = { ...globalScene.getPlayerAlphTiles(owner) };
  if (!action.characters.every(c => removeAlphTile(counts, c))) return;
  const box = globalScene.findModifierForPlayer(m => m instanceof UnownBoxModifier, owner) as UnownBoxModifier | undefined;
  const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === box?.pokemonId);
  if (!pokemon?.hasSpecies(SpeciesId.UNOWN)) return;
  const word = getAlphTileLookupKey(action.characters);
  const helper = ALPH_LEGENDARY_HELPER_SPELLS[word];
  const stat = ALPH_STAT_SPELLS[word];
  const schooling = ALPH_UNOWN_SCHOOLING_SPELLS.has(word);
  const move = getAlphMoveId(word);
  const ability = getAlphAbilityId(word);
  if (action.passive !== undefined && (typeof action.passive !== "boolean" || helper || stat || schooling || move !== undefined || ability === undefined)) return;
  if (helper) {
    if (globalScene.hasUsedAlphLegendaryHelper(helper, owner)
      || globalScene.findModifierForPlayer(m => m instanceof LegendaryHelperModifier && m.getHelperId() === helper, owner)) return;
  } else if (stat) {
    // Stat spells are repeatable; each use consumes another complete set of tiles.
  } else if (schooling) {
    if (pokemon.species.speciesId !== SpeciesId.UNOWN || pokemon.getFormKey() === "schooling"
      || !pokemon.species.forms.some(f => f.formKey === "schooling")) return;
  } else if (move !== undefined) {
    if (pokemon.getMoveset().some(m => m.moveId === move)) return;
  } else if (ability !== undefined) {
    if (typeof action.passive !== "boolean"
      || (action.passive ? pokemon.getPassiveAbility() : pokemon.getAbility()).id === ability) return;
  } else return;
  return { counts, pokemon, helper, stat, schooling, move, ability };
}

export function applyRewardAlphSpell(owner: PlayerIndex, action: PrivateRewardAlphAction, queue: RewardProgressionStep[]): void {
  const result = resolveRewardAlphSpell(owner, action);
  if (!result) throw new Error("Alph spell eligibility changed");
  const { counts, pokemon, helper, stat, schooling, move, ability } = result;
  const name = getPokemonNameWithAffix(pokemon);
  let message: string | undefined;
  if (helper) {
    const factory = modifierTypes.GLASS_BALL;
    if (!globalScene.addModifier(factory().withIdFromFunc(factory).newModifier(helper), false, false, false, true, undefined, owner))
      throw new Error("Validated Glass Ball could not be granted");
    globalScene.markAlphLegendaryHelperUsed(helper, owner);
    message = `${ALPH_LEGENDARY_HELPER_CONFIGS[helper].nickname}'s Glass Ball began to shine!`;
  } else if (stat) {
    const boosts = (pokemon.customPokemonData.alphBaseStatBoosts ??= {});
    boosts[stat.stat] = (boosts[stat.stat] ?? 0) + 10;
    pokemon.calculateStats();
    message = `${name}'s base ${stat.label} rose by 10!`;
  } else if (schooling) {
    queue.push({ kind: "form", pokemonId: pokemon.id, formChange: new SpeciesFormChange({
      speciesId: SpeciesId.UNOWN, preFormKey: pokemon.getFormKey(), evoFormKey: "schooling",
      trigger: new SpeciesFormChangeManualTrigger(), quiet: true,
    }) });
  } else if (move !== undefined) {
    queue.push({ kind: "move", pokemonId: pokemon.id, moveId: move });
  } else if (ability !== undefined) {
    if (action.passive) pokemon.customPokemonData.passive = ability;
    else if (pokemon.isFusion()) (pokemon.fusionCustomPokemonData ??= new CustomPokemonData()).ability = ability;
    else pokemon.customPokemonData.ability = ability;
    message = `${name}'s ${action.passive ? "Passive" : "Ability"} became ${allAbilities[ability].name}!`;
  }
  const owned = globalScene.getPlayerAlphTiles(owner);
  for (const c of ALPH_TILE_CHARACTERS) delete owned[c];
  Object.assign(owned, counts);
  if (message) queue.push({ kind: "message", pokemonId: pokemon.id, text: message });
}
