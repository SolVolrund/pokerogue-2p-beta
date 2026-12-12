import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import type { SpeciesFormChange } from "#data/pokemon-forms";
import { FormChangeItem } from "#enums/form-change-item";
import { SpeciesId } from "#enums/species-id";
import { Pokemon, type PlayerPokemon } from "#field/pokemon";
import { FormChangeItemModifierType } from "#modifiers/modifier-type";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const formCases: [SpeciesId, string, FormChangeItem, string][] = [
  ...[SpeciesId.PIKACHU, SpeciesId.EEVEE].flatMap(species =>
    ["", "partner"].map(original => [species, original, FormChangeItem.MAX_MUSHROOMS, "gigantamax"] as [SpeciesId, string, FormChangeItem, string])),
  ...["vanilla-cream", "ruby-cream", "matcha-cream", "mint-cream", "lemon-cream", "salted-cream",
    "ruby-swirl", "caramel-swirl", "rainbow-swirl"].map(original =>
    [SpeciesId.ALCREMIE, original, FormChangeItem.MAX_MUSHROOMS, "gigantamax"] as [SpeciesId, string, FormChangeItem, string]),
  ...["complete", "10-complete"].map(original =>
    [SpeciesId.ZYGARDE, original, FormChangeItem.ZYGARDITE, "mega"] as [SpeciesId, string, FormChangeItem, string]),
];

describe("Mega and Gigantamax original forms", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    game.scene.newBattle();
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
  });

  it.each(formCases.flatMap(row => [false, true].map(donor => [...row, donor] as const)))(
    "restores species %i form '%s' with item %i from %s after save/reload (donor: %s)",
    async (speciesId, original, item, transformed, donor) => {
    const species = getPokemonSpecies(speciesId);
    const formIndex = species.forms.findIndex(form => form.formKey === original);
    expect(formIndex).toBeGreaterThanOrEqual(0);
    let pokemon = game.scene.addPlayerPokemon(
      donor ? getPokemonSpecies(SpeciesId.BULBASAUR) : species, 50, 0, donor ? 0 : formIndex,
    );
    if (donor) {
      pokemon.fusionSpecies = species;
      pokemon.fusionFormIndex = formIndex;
    }
    game.scene.getPlayerParty(0).push(pokemon);
    const modifier = new FormChangeItemModifierType(item).newModifier(pokemon);
    if (!modifier?.is("PokemonFormChangeItemModifier")) throw new Error("Expected a form item");
    game.scene.getPlayerModifiers(0).push(modifier);
    const change = async () => {
      let selected: SpeciesFormChange | undefined;
      expect(game.scene.triggerPokemonFormChange(pokemon, SpeciesFormChangeItemTrigger, false, false, undefined,
        form => { selected = form; })).toBe(true);
      expect(selected).toBeDefined();
      await pokemon.changeForm(selected!);
    };
    for (let cycle = 0; cycle < 2; cycle++) {
      modifier.active = true;
      await change();
      expect(pokemon.getFormKeyForComponent(donor ? "donor" : "body")).toBe(transformed);
      pokemon = new PokemonData(JSON.parse(JSON.stringify(new PokemonData(pokemon)))).toPokemon() as PlayerPokemon;
      game.scene.getPlayerParty(0)[0] = pokemon;
      modifier.active = false;
      await change();
      expect(pokemon.getFormKeyForComponent(donor ? "donor" : "body")).toBe(original);
    }
    if (donor) expect(pokemon.species.speciesId).toBe(SpeciesId.BULBASAUR);
  });

  it.each([
    [SpeciesId.EEVEE, "gigantamax", FormChangeItem.MAX_MUSHROOMS, ""],
    [SpeciesId.ALCREMIE, "gigantamax", FormChangeItem.MAX_MUSHROOMS, "vanilla-cream"],
    [SpeciesId.ZYGARDE, "mega", FormChangeItem.ZYGARDITE, "complete"],
  ] as const)("keeps the legacy fallback for species %i without saved original-form data", async (id, transformed, item, original) => {
    const species = getPokemonSpecies(id);
    const pokemon = game.scene.addPlayerPokemon(species, 50, 0, species.forms.findIndex(f => f.formKey === transformed));
    game.scene.getPlayerParty(0).push(pokemon);
    const modifier = new FormChangeItemModifierType(item).newModifier(pokemon);
    if (!modifier?.is("PokemonFormChangeItemModifier")) throw new Error("Expected a form item");
    modifier.active = false;
    game.scene.getPlayerModifiers(0).push(modifier);
    let selected: SpeciesFormChange | undefined;
    expect(game.scene.triggerPokemonFormChange(pokemon, SpeciesFormChangeItemTrigger, false, false, undefined,
      form => { selected = form; })).toBe(true);
    await pokemon.changeForm(selected!);
    expect(pokemon.getFormKey()).toBe(original);
  });
});
