import type { PlayerIndex } from "#app/battle-scene";
import { allMoves, modifierTypes } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { Pokemon } from "#field/pokemon";
import { PokemonMoveAccuracyBoosterModifier } from "#modifiers/modifier";
import type { PokemonMoveAccuracyBoosterModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Items - Wide Lens ownership", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.newBattle();
    for (const owner of [0, 1, 2] as const) {
      game.scene.getPlayerParty(owner).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50));
    }
  });

  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  const holder = (owner: PlayerIndex) => game.scene.getPlayerParty(owner)[0];
  const lens = (pokemon: Pokemon) => new PokemonMoveAccuracyBoosterModifier(
    modifierTypes.WIDE_LENS().withIdFromFunc(modifierTypes.WIDE_LENS) as PokemonMoveAccuracyBoosterModifierType, pokemon.id, 5,
  );

  it.each([0, 1, 2] as const)("uses owner %i's lens regardless of the active menu or compacted event lane", owner => {
    const pokemon = holder(owner);
    game.scene.getPlayerModifiers(owner).push(lens(pokemon));
    game.scene.setMysteryEncounterBattlePlayerFieldOwners([0, 2]);
    for (const activeOwner of [0, 1, 2] as const) {
      game.scene.setActivePlayerIndex(activeOwner);
      for (const simulated of [false, true]) {
        expect(allMoves[MoveId.HIGH_HORSEPOWER].calculateBattleAccuracy(pokemon, holder(1), simulated)).toBe(100);
        expect(game.scene.activePlayerIndex).toBe(activeOwner);
      }
    }
  });

  it("does not give another player's lens bonus to an unequipped Pokemon", () => {
    game.scene.getPlayerModifiers(0).push(lens(holder(0)));
    game.scene.setActivePlayerIndex(0);
    expect(allMoves[MoveId.HIGH_HORSEPOWER].calculateBattleAccuracy(holder(2), holder(1))).toBe(95);
  });

  it("retains single-player accuracy bonuses", () => {
    const pokemon = holder(0);
    game.scene.getPlayerModifiers(0).push(lens(pokemon));
    game.scene.configureTwoPlayerMode(false);
    expect(allMoves[MoveId.HIGH_HORSEPOWER].calculateBattleAccuracy(pokemon, pokemon)).toBe(100);
  });

  it("retains enemy-held accuracy bonuses", async () => {
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    game.scene.currentBattle.enemyParty.push(enemy);
    await game.scene.addEnemyModifier(lens(enemy), true);
    game.scene.setActivePlayerIndex(2);
    expect(allMoves[MoveId.HIGH_HORSEPOWER].calculateBattleAccuracy(enemy, holder(0))).toBe(100);
    expect(allMoves[MoveId.HIGH_HORSEPOWER].calculateBattleAccuracy(holder(0), enemy)).toBe(95);
  });
});
