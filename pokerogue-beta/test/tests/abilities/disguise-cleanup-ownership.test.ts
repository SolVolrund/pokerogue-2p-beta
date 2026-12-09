import { Battle } from "#app/battle";
import { BattleType } from "#enums/battle-type";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { QuietFormChangePhase } from "#phases/quiet-form-change-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Disguise - multiplayer cleanup ownership", () => {
  let phaser: Phaser.Game;
  let game: GameManager;

  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    for (const owner of [0, 1, 2] as const) {
      for (let slot = 0; slot < 2; slot++) {
        const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MIMIKYU), 50);
        pokemon.formIndex = 1;
        game.scene.getPlayerParty(owner).push(pokemon);
      }
    }
    vi.spyOn(game.scene, "trySpreadPokerus").mockImplementation(() => {});
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  for (const transition of ["trainer", "biome", "ordinary wild"] as const) {
    it.each([0, 1, 2] as const)(`${transition} cleanup handles all parties with active owner %i`, async activeOwner => {
      const wave = transition === "biome" ? 10 : 4;
      const previous = new Battle(game.scene.gameMode, { waveIndex: wave, battleType: BattleType.WILD, double: true });
      game.scene.currentBattle = new Battle(game.scene.gameMode, {
        waveIndex: wave + 1,
        battleType: transition === "trainer" ? BattleType.TRAINER : BattleType.WILD,
        double: true,
      });
      game.scene.setActivePlayerIndex(activeOwner);
      const queued = vi.spyOn(game.scene.phaseManager, "unshiftPhase");
      game.scene["doPostBattleCleanup"](previous, game.scene.getMaxExpLevel());
      const changes = queued.mock.calls.map(([phase]) => phase)
        .filter((phase): phase is QuietFormChangePhase => phase instanceof QuietFormChangePhase);
      const party = game.scene.getActivePlayerIndexes().flatMap(owner => game.scene.getPlayerParty(owner));
      if (transition === "ordinary wild") {
        expect(changes).toHaveLength(0);
        expect(party.map(p => p.formIndex)).toEqual([1, 1, 1, 1, 1, 1]);
        return;
      }
      expect(changes).toHaveLength(6);
      expect(new Set(changes.map(phase => phase.pokemon))).toEqual(new Set(party));
      // Exercise the queued form change without its presentation or shared-queue advancement.
      for (const phase of changes) {
        await phase["doChangeForm"]();
      }
      expect(party.map(p => p.formIndex)).toEqual([0, 0, 0, 0, 0, 0]);
      expect(game.scene.activePlayerIndex).toBe(activeOwner);
    });
  }
});
