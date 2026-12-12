import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { FormChangeItem } from "#enums/form-change-item";
import { SpeciesId } from "#enums/species-id";
import { Pokemon, type PlayerPokemon } from "#field/pokemon";
import { PokemonFormChangeItemModifier } from "#modifiers/modifier";
import { FormChangeItemModifierType, getDowsingItemOptions } from "#modifiers/modifier-type";
import { ModifierData } from "#system/modifier-data";
import { GameManager } from "#test/framework/game-manager";
import * as Utils from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Legend Plate boss unlock", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let arceus: PlayerPokemon;

  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    game.scene.newBattle();
    arceus = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.ARCEUS), 50);
    game.scene.getPlayerParty(0).push(arceus);
    game.scene.getPlayerGameData(0).defeatedFinalBosses = [];
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  function eligible(pokemon = arceus): boolean {
    return getDowsingItemOptions([pokemon], "FORM_CHANGE_ITEM")
      .find(option => option.item === FormChangeItem.LEGEND_PLATE)!.available;
  }

  function equip(item: FormChangeItem, pokemon = arceus): PokemonFormChangeItemModifier {
    const type = new FormChangeItemModifierType(item);
    const modifier = new PokemonFormChangeItemModifier(type, pokemon.id, item, false);
    game.scene.addModifier(modifier, true, false, false, true, undefined, game.scene.getPlayerIndexForPokemon(pokemon));
    return modifier;
  }

  it("requires an Arceus finale clear even when all 17 elemental Plates are held", () => {
    expect(eligible()).toBe(false);
    for (let item = FormChangeItem.FIST_PLATE; item <= FormChangeItem.PIXIE_PLATE; item++) {
      equip(item);
    }
    expect(arceus.getHeldItems()).toHaveLength(17);
    expect(eligible()).toBe(false);
    game.scene.getPlayerGameData(0).defeatedFinalBosses = [SpeciesId.NECROZMA];
    expect(eligible()).toBe(false);
  });

  it("unlocks the normal reward generator and Dowsing without any elemental Plates", () => {
    game.scene.getPlayerGameData(0).defeatedFinalBosses = [SpeciesId.ARCEUS];
    expect(arceus.getHeldItems()).toHaveLength(0);
    expect(eligible()).toBe(true);
    vi.spyOn(Utils, "randSeedInt").mockImplementation(range => range - 1);
    const type = modifierTypes.FORM_CHANGE_ITEM().generateType([arceus]) as FormChangeItemModifierType;
    expect(type.formChangeItem).toBe(FormChangeItem.LEGEND_PLATE);
  });

  it("allows an already typed Arceus but suppresses duplicate Legend Plates", () => {
    game.scene.getPlayerGameData(0).defeatedFinalBosses = [SpeciesId.ARCEUS];
    arceus.formIndex = arceus.species.forms.findIndex(form => form.formKey === "fire");
    expect(arceus.formIndex).toBeGreaterThan(0);
    expect(eligible()).toBe(true);
    equip(FormChangeItem.LEGEND_PLATE);
    expect(eligible()).toBe(false);
  });

  it("still requires Arceus and respects Fresh Start", () => {
    game.scene.getPlayerGameData(0).defeatedFinalBosses = [SpeciesId.ARCEUS];
    const eevee = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 50);
    game.scene.getPlayerParty(0).push(eevee);
    expect(eligible(eevee)).toBe(false);
    vi.spyOn(game.scene.gameMode, "isFreshStartChallenge").mockReturnValue(true);
    expect(eligible()).toBe(false);
  });

  it.each([0, 1, 2] as const)("uses reward owner %i's clear, not the active menu owner's", owner => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    for (const seat of [0, 1, 2] as const) {
      game.scene.getPlayerGameData(seat).defeatedFinalBosses = seat === owner ? [SpeciesId.ARCEUS] : [];
      if (!game.scene.getPlayerParty(seat).some(p => p.hasSpecies(SpeciesId.ARCEUS))) {
        game.scene.getPlayerParty(seat).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.ARCEUS), 50));
      }
    }
    game.scene.setActivePlayerIndex(owner === 0 ? 1 : 0);
    for (const seat of [0, 1, 2] as const) {
      expect(eligible(game.scene.getPlayerParty(seat).find(p => p.hasSpecies(SpeciesId.ARCEUS))!)).toBe(seat === owner);
    }
  });

  it("restores existing Legend Plates without requiring the unlock again", () => {
    const type = modifierTypes.FORM_CHANGE_ITEM().withIdFromFunc(modifierTypes.FORM_CHANGE_ITEM)
      .generateType([arceus], [FormChangeItem.LEGEND_PLATE]) as FormChangeItemModifierType;
    const item = type.newModifier(arceus) as PokemonFormChangeItemModifier;
    expect(new ModifierData(item, true).toModifier(PokemonFormChangeItemModifier))
      .toMatchObject({ pokemonId: arceus.id, formChangeItem: FormChangeItem.LEGEND_PLATE });
    expect(arceus.hasAbility(AbilityId.MULTITYPE)).toBe(true);
    expect(type.selectFilter!(arceus)).toBeNull();
  });
});
