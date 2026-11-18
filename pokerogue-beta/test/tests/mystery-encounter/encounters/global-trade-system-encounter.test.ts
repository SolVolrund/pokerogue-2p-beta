import type { BattleScene } from "#app/battle-scene";
import { modifierTypes } from "#data/data-lists";
import { BiomeId } from "#enums/biome-id";
import { ModifierTier } from "#enums/modifier-tier";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { PokemonNatureWeightModifier } from "#modifiers/modifier";
import * as EncounterPhaseUtils from "#mystery-encounters/encounter-phase-utils";
import * as EncounterPlayerUtils from "#mystery-encounters/encounter-player-utils";
import { generateModifierType } from "#mystery-encounters/encounter-phase-utils";
import { GlobalTradeSystemEncounter } from "#mystery-encounters/global-trade-system-encounter";
import * as MysteryEncounters from "#mystery-encounters/mystery-encounters";
import { CIVILIZATION_ENCOUNTER_BIOMES } from "#mystery-encounters/mystery-encounters";
import { GameManager } from "#test/framework/game-manager";
import { runMysteryEncounterToEnd } from "#test/utils/encounter-test-utils";
import { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import * as Utils from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const namespace = "mysteryEncounters/globalTradeSystem";
const defaultParty = [SpeciesId.LAPRAS, SpeciesId.GENGAR, SpeciesId.ABRA];
const defaultBiome = BiomeId.CAVE;
const defaultWave = 45;

describe("Global Trade System - Mystery Encounter", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let scene: BattleScene;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    scene = game.scene;
    game.override
      .mysteryEncounterChance(100)
      .startingWave(defaultWave)
      .startingBiome(defaultBiome)
      .disableTrainerWaves();

    const biomeMap = new Map<BiomeId, MysteryEncounterType[]>([
      [BiomeId.VOLCANO, [MysteryEncounterType.MYSTERIOUS_CHALLENGERS]],
    ]);
    CIVILIZATION_ENCOUNTER_BIOMES.forEach(biome => {
      biomeMap.set(biome, [MysteryEncounterType.GLOBAL_TRADE_SYSTEM]);
    });
    vi.spyOn(MysteryEncounters, "mysteryEncountersByBiome", "get").mockReturnValue(biomeMap);
  });

  it("should have the correct properties", async () => {
    await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

    expect(GlobalTradeSystemEncounter.encounterType).toBe(MysteryEncounterType.GLOBAL_TRADE_SYSTEM);
    expect(GlobalTradeSystemEncounter.encounterTier).toBe(MysteryEncounterTier.COMMON);
    expect(GlobalTradeSystemEncounter.dialogue).toBeDefined();
    expect(GlobalTradeSystemEncounter.dialogue.intro).toStrictEqual([{ text: `${namespace}:intro` }]);
    expect(GlobalTradeSystemEncounter.dialogue.encounterOptionsDialogue?.title).toBe(`${namespace}:title`);
    expect(GlobalTradeSystemEncounter.dialogue.encounterOptionsDialogue?.description).toBe(`${namespace}:description`);
    expect(GlobalTradeSystemEncounter.dialogue.encounterOptionsDialogue?.query).toBe(`${namespace}:query`);
    expect(GlobalTradeSystemEncounter.options.length).toBe(4);
  });

  afterEach(() => { scene.configureTwoPlayerMode(false); });

  it("should not loop infinitely when generating trade options for extreme BST non-legendaries", async () => {
    const extremeBstTeam = [SpeciesId.SLAKING, SpeciesId.WISHIWASHI, SpeciesId.SUNKERN];
    await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, extremeBstTeam);

    expect(GlobalTradeSystemEncounter.encounterType).toBe(MysteryEncounterType.GLOBAL_TRADE_SYSTEM);
    expect(GlobalTradeSystemEncounter.encounterTier).toBe(MysteryEncounterTier.COMMON);
    expect(GlobalTradeSystemEncounter.dialogue).toBeDefined();
    expect(GlobalTradeSystemEncounter.dialogue.intro).toStrictEqual([{ text: `${namespace}:intro` }]);
    expect(GlobalTradeSystemEncounter.dialogue.encounterOptionsDialogue?.title).toBe(`${namespace}:title`);
    expect(GlobalTradeSystemEncounter.dialogue.encounterOptionsDialogue?.description).toBe(`${namespace}:description`);
    expect(GlobalTradeSystemEncounter.dialogue.encounterOptionsDialogue?.query).toBe(`${namespace}:query`);
    expect(GlobalTradeSystemEncounter.options.length).toBe(4);
  });

  it("should not spawn outside of CIVILIZATION_ENCOUNTER_BIOMES", async () => {
    game.override.mysteryEncounterTier(MysteryEncounterTier.COMMON).startingBiome(BiomeId.VOLCANO);
    await game.runToMysteryEncounter();

    expect(scene.currentBattle?.mysteryEncounter?.encounterType).not.toBe(MysteryEncounterType.GLOBAL_TRADE_SYSTEM);
  });

  describe("Option 1 - Check Trade Offers", () => {
    it("should have the correct properties", () => {
      const option = GlobalTradeSystemEncounter.options[0];
      expect(option.optionMode).toBe(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT);
      expect(option.dialogue).toBeDefined();
      expect(option.dialogue).toStrictEqual({
        buttonLabel: `${namespace}:option.1.label`,
        buttonTooltip: `${namespace}:option.1.tooltip`,
        secondOptionPrompt: `${namespace}:option.1.tradeOptionsPrompt`,
      });
    });

    it("Should trade a Pokemon from the player's party for the first of 3 Pokemon options", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      const speciesBefore = game.field.getPlayerPokemon().species.speciesId;
      await runMysteryEncounterToEnd(game, 1, { pokemonNo: 1, optionNo: 1 });

      const speciesAfter = scene.getPlayerParty().at(-1)?.species.speciesId;

      expect(speciesAfter).toBeDefined();
      expect(speciesBefore).not.toBe(speciesAfter);
      expect(defaultParty).not.toContain(speciesAfter);
    });

    it("Should trade a Pokemon from the player's party for the second of 3 Pokemon options", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      const speciesBefore = scene.getPlayerParty()[1].species.speciesId;
      await runMysteryEncounterToEnd(game, 1, { pokemonNo: 2, optionNo: 2 });

      const speciesAfter = scene.getPlayerParty().at(-1)?.species.speciesId;

      expect(speciesAfter).toBeDefined();
      expect(speciesBefore).not.toBe(speciesAfter);
      expect(defaultParty.includes(speciesAfter!)).toBeFalsy();
    });

    it("Should trade a Pokemon from the player's party for the third of 3 Pokemon options", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      const speciesBefore = scene.getPlayerParty()[2].species.speciesId;
      await runMysteryEncounterToEnd(game, 1, { pokemonNo: 3, optionNo: 3 });

      const speciesAfter = scene.getPlayerParty().at(-1)?.species.speciesId;

      expect(speciesAfter).toBeDefined();
      expect(speciesBefore).not.toBe(speciesAfter);
      expect(defaultParty.includes(speciesAfter!)).toBeFalsy();
    });

    it("should leave encounter without battle", async () => {
      const leaveEncounterWithoutBattleSpy = vi.spyOn(EncounterPhaseUtils, "leaveEncounterWithoutBattle");

      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);
      await runMysteryEncounterToEnd(game, 1, { pokemonNo: 1, optionNo: 1 });

      expect(leaveEncounterWithoutBattleSpy).toBeCalled();
    });
  });

  describe("Option 2 - Wonder Trade", () => {
    it("should have the correct properties", () => {
      const option = GlobalTradeSystemEncounter.options[1];
      expect(option.optionMode).toBe(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT);
      expect(option.dialogue).toBeDefined();
      expect(option.dialogue).toStrictEqual({
        buttonLabel: `${namespace}:option.2.label`,
        buttonTooltip: `${namespace}:option.2.tooltip`,
      });
    });

    it("Should trade a Pokemon from the player's party for a random wonder trade Pokemon", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      const speciesBefore = scene.getPlayerParty()[2].species.speciesId;
      await runMysteryEncounterToEnd(game, 2, { pokemonNo: 1 });

      const speciesAfter = scene.getPlayerParty().at(-1)?.species.speciesId;

      expect(speciesAfter).toBeDefined();
      expect(speciesBefore).not.toBe(speciesAfter);
      expect(defaultParty.includes(speciesAfter!)).toBeFalsy();
    });

    it("Should roll for shiny twice, with random variant and associated luck", async () => {
      // This ensures that the first shiny roll gets ignored, to test the ME rerolling for shiny
      game.override.enemyShiny(false);

      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      vi.spyOn(Utils, "randSeedInt").mockReturnValue(1); // force shiny on reroll

      await runMysteryEncounterToEnd(game, 2, { pokemonNo: 1 });

      const receivedPokemon = scene.getPlayerParty().at(-1)!;

      expect(receivedPokemon.shiny).toBeTruthy();
      expect(receivedPokemon.variant).toBeDefined();
      expect(receivedPokemon.luck).toBe(receivedPokemon.variant + 1);
    });

    it("should leave encounter without battle", async () => {
      const leaveEncounterWithoutBattleSpy = vi.spyOn(EncounterPhaseUtils, "leaveEncounterWithoutBattle");

      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);
      await runMysteryEncounterToEnd(game, 2, { pokemonNo: 2 });

      expect(leaveEncounterWithoutBattleSpy).toBeCalled();
    });
  });

  describe("Option 3 - Trade an Item", () => {
    it("should have the correct properties", () => {
      const option = GlobalTradeSystemEncounter.options[2];
      expect(option.optionMode).toBe(MysteryEncounterOptionMode.DISABLED_OR_DEFAULT);
      expect(option.dialogue).toBeDefined();
      expect(option.dialogue).toStrictEqual({
        buttonLabel: `${namespace}:option.3.label`,
        buttonTooltip: `${namespace}:option.3.tooltip`,
        disabledButtonTooltip: `${namespace}:option.3.disabledTooltip`,
        secondOptionPrompt: `${namespace}:option.3.tradeOptionsPrompt`,
      });
    });

    it("requires a transferable held item, not just any held item", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);
      scene.getPlayerModifiers(0).splice(0);
      const option = scene.currentBattle.mysteryEncounter!.options[2];
      expect(option.meetsRequirements()).toBe(false);

      const item = generateModifierType(modifierTypes.SOUL_DEW)!.newModifier(scene.getPlayerParty(0)[0]) as PokemonNatureWeightModifier;
      item.isTransferable = false;
      scene.getPlayerModifiers(0).push(item);
      expect(option.meetsRequirements()).toBe(false);
      item.isTransferable = true;
      expect(option.meetsRequirements()).toBe(true);
      scene.getPlayerModifiers(0).splice(0);
      expect(option.meetsRequirements()).toBe(false);
    });

    it("uses each guest's own eligible items and agrees with the Pokemon filter", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);
      scene.configureTwoPlayerMode(true, 6, false, 3);
      for (const owner of [0, 1, 2] as const) {
        scene.getPlayerModifiers(owner).splice(0);
        if (owner !== 0) scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.ABRA), 45));
      }
      const addItem = (owner: 0 | 1 | 2) => {
        const item = generateModifierType(modifierTypes.SOUL_DEW)!.newModifier(scene.getPlayerParty(owner)[0]) as PokemonNatureWeightModifier;
        scene.getPlayerModifiers(owner).push(item);
        return item;
      };
      addItem(0);
      const menu = vi.spyOn(EncounterPlayerUtils, "showMysteryEncounterPlayerMenu").mockResolvedValue(false);
      await scene.currentBattle.mysteryEncounter!.options[3].onPreOptionPhase!();
      for (const owner of [1, 2] as const) {
        const options = menu.mock.lastCall![0].overrideOptions!;
        const option = options[2];
        scene.setActivePlayerIndex(0);
        expect(option.meetsRequirements()).toBe(false);
        const item = addItem(owner);
        item.isTransferable = false;
        expect(option.meetsRequirements()).toBe(false);
        item.isTransferable = true;
        expect(option.meetsRequirements()).toBe(true);

        const selection = vi.spyOn(EncounterPhaseUtils, "selectPokemonForOption").mockImplementation(async (_select, _cancel, filter, playerIndex) => {
          expect(playerIndex).toBe(owner);
          expect(filter!(scene.getPlayerParty(owner)[0])).toBeNull();
          expect(filter!(scene.getPlayerParty(0)[0])).not.toBeNull();
          item.isTransferable = false;
          expect(filter!(scene.getPlayerParty(owner)[0])).not.toBeNull();
          expect(option.meetsRequirements()).toBe(false);
          return false;
        });
        await option.onPreOptionPhase!();
        expect(selection).toHaveBeenCalledOnce();
        selection.mockRestore();
        item.isTransferable = true;
        await options[3].onPreOptionPhase!();
      }
    });

    it("should decrease item stacks of chosen item and have a tiered up item in rewards", async () => {
      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      // Set 2 Soul Dew on party lead
      scene.modifiers = [];
      const soulDew = generateModifierType(modifierTypes.SOUL_DEW)!;
      const modifier = soulDew.newModifier(game.field.getPlayerPokemon()) as PokemonNatureWeightModifier;
      modifier.stackCount = 2;
      scene.addModifier(modifier, true, false, false, true);
      await scene.updateModifiers(true);

      await runMysteryEncounterToEnd(game, 3, { pokemonNo: 1, optionNo: 1 });
      expect(game).toBeAtPhase("SelectModifierPhase");
      await game.phaseInterceptor.to("SelectModifierPhase");

      expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT);
      const modifierSelectHandler = scene.ui.handlers.find(
        h => h instanceof ModifierSelectUiHandler,
      ) as ModifierSelectUiHandler;
      expect(modifierSelectHandler.options.length).toEqual(1);
      expect(modifierSelectHandler.options[0].modifierTypeOption.type.tier).toBe(ModifierTier.MASTER);
      const soulDewAfter = scene.findModifier(m => m instanceof PokemonNatureWeightModifier);
      expect(soulDewAfter?.stackCount).toBe(1);
    });

    it("should leave encounter without battle", async () => {
      const leaveEncounterWithoutBattleSpy = vi.spyOn(EncounterPhaseUtils, "leaveEncounterWithoutBattle");

      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);

      // Set 1 Soul Dew on party lead
      scene.modifiers = [];
      const soulDew = generateModifierType(modifierTypes.SOUL_DEW)!;
      const modifier = soulDew.newModifier(game.field.getPlayerPokemon()) as PokemonNatureWeightModifier;
      modifier.stackCount = 1;
      scene.addModifier(modifier, true, false, false, true);
      await scene.updateModifiers(true);

      await runMysteryEncounterToEnd(game, 3, { pokemonNo: 1, optionNo: 1 });

      expect(leaveEncounterWithoutBattleSpy).toBeCalled();
    });
  });

  describe("Option 4 - Leave", () => {
    it("should have the correct properties", () => {
      const option = GlobalTradeSystemEncounter.options[3];
      expect(option.optionMode).toBe(MysteryEncounterOptionMode.DEFAULT);
      expect(option.dialogue).toBeDefined();
      expect(option.dialogue).toStrictEqual({
        buttonLabel: `${namespace}:option.4.label`,
        buttonTooltip: `${namespace}:option.4.tooltip`,
        selected: [
          {
            text: `${namespace}:option.4.selected`,
          },
        ],
      });
    });

    it("should leave encounter without battle", async () => {
      const leaveEncounterWithoutBattleSpy = vi.spyOn(EncounterPhaseUtils, "leaveEncounterWithoutBattle");

      await game.runToMysteryEncounter(MysteryEncounterType.GLOBAL_TRADE_SYSTEM, defaultParty);
      await runMysteryEncounterToEnd(game, 4);

      expect(leaveEncounterWithoutBattleSpy).toBeCalled();
    });
  });
});
