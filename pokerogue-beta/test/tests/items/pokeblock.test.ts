import { modifierTypes } from "#data/data-lists";
import { CONTEST_STAT_MAX, createEmptyContestStats } from "#data/contests/contest-stats";
import { CONTEST_TYPES, ContestType } from "#data/contests/contest-type";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import type { PokeblockModifier } from "#modifiers/modifier";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const colors = [
  ["RED", ContestType.COOL],
  ["BLUE", ContestType.BEAUTY],
  ["GREEN", ContestType.SMART],
  ["YELLOW", ContestType.TOUGH],
  ["PINK", ContestType.CUTE],
  ["RAINBOW", undefined],
] as const;

describe("Items - Pokeblocks", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let pokemon: PlayerPokemon;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 5);
    game.scene.getPlayerParty().push(pokemon);
    game.scene.gameData.dexData[SpeciesId.BULBASAUR].contestStats = createEmptyContestStats();
    vi.spyOn(game.scene, "savePlayerSystemSaveLocal").mockImplementation(() => {});
  });

  describe.each([false, true])("plus=%s", plus => {
    it.each(colors)("applies and describes the correct %s condition gain", (color, condition) => {
      const amount = plus ? 20 : 10;
      const type = modifierTypes[`POKEBLOCK_${color}${plus ? "_PLUS" : ""}`]();
      const modifier = type.newModifier(pokemon) as PokeblockModifier;
      expect(type.getDescription()).toContain(`by ${amount}.`);
      expect(modifier.shouldApply(pokemon)).toBe(true);
      expect(modifier.apply(pokemon)).toBe(true);
      const stats = game.scene.gameData.getPokemonContestStats(pokemon);
      for (const stat of CONTEST_TYPES) {
        expect(stats[stat]).toBe(condition === undefined || stat === condition ? amount : 0);
      }
      expect(game.scene.savePlayerSystemSaveLocal).toHaveBeenCalledWith(0);
    });

    it("still respects the condition cap", () => {
      const stats = game.scene.gameData.dexData[SpeciesId.BULBASAUR].contestStats!;
      for (const stat of CONTEST_TYPES) stats[stat] = CONTEST_STAT_MAX - 5;
      const type = modifierTypes[plus ? "POKEBLOCK_RAINBOW_PLUS" : "POKEBLOCK_RAINBOW"]();
      const modifier = type.newModifier(pokemon) as PokeblockModifier;
      expect(modifier.apply(pokemon)).toBe(true);
      expect(Object.values(game.scene.gameData.getPokemonContestStats(pokemon))).toEqual(CONTEST_TYPES.map(() => CONTEST_STAT_MAX));
      expect(modifier.shouldApply(pokemon)).toBe(false);
      expect(modifier.apply(pokemon)).toBe(false);
    });
  });
});
