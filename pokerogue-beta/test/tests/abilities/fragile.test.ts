import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import { getMissfitToyMoves } from "#balance/missfit-toy";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { PokemonMove } from "#moves/pokemon-move";
import { getCloneBallTargets } from "#utils/clone-ball";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Missfit Toy - Fragile", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.battleStyle("single").enemySpecies(SpeciesId.MISSFIT_TOY)
      .enemyAbility(AbilityId.FRAGILE).enemyMoveset(MoveId.SPLASH).enemyLevel(50)
      .moveset(MoveId.SPLASH).ability(AbilityId.BALL_FETCH);
  });
  it("breaks at half HP, changes passive, and repairs when healed", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const toy = game.field.getEnemyPokemon();
    toy.passive = true;
    expect(toy.formIndex).toBe(0);
    expect(toy.getPassiveAbility().id).toBe(AbilityId.DAMP);
    toy.hp = Math.floor(toy.getMaxHp() / 2);
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(toy.formIndex).toBe(1);
    expect(toy.getPassiveAbility().id).toBe(AbilityId.SCRAPPY);
    toy.hp = toy.getMaxHp();
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(toy.formIndex).toBe(0);
    expect(toy.getPassiveAbility().id).toBe(AbilityId.DAMP);
  });
  it("blocks sleep only while intact", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const toy = game.field.getEnemyPokemon();
    expect(toy.trySetStatus(StatusEffect.SLEEP)).toBe(false);
    toy.hp = Math.floor(toy.getMaxHp() / 2);
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(toy.trySetStatus(StatusEffect.SLEEP)).toBe(true);
  });
  it("never voluntarily selects its explosion while Damp is active", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const toy = game.field.getEnemyPokemon();
    toy.passive = true;
    game.override.enemyMoveset([MoveId.EXPLOSION, MoveId.SELF_DESTRUCT, MoveId.PRESENT]);
    toy.moveset = [MoveId.EXPLOSION, MoveId.SELF_DESTRUCT, MoveId.PRESENT].map(m => new PokemonMove(m));
    for (let attempt = 0; attempt < 20; attempt++) expect(toy.getNextMove().move).toBe(MoveId.PRESENT);
  });
  it("excludes the toy from Clone Ball targets", async () => {
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    expect(getCloneBallTargets(0)).not.toContain(game.field.getEnemyPokemon());
  });
  it("has the supplied stats, sprites, cry and encounter moves", async () => {
    await game.runToTitle();
    const species = getPokemonSpecies(SpeciesId.MISSFIT_TOY);
    expect(species.forms[0].baseStats).toEqual([150, 75, 100, 75, 100, 75]);
    expect(species.forms[1].baseStats).toEqual([150, 125, 75, 75, 75, 100]);
    expect(species.isCatchable()).toBe(false);
    expect(species.getCryKey()).toBe(getPokemonSpecies(SpeciesId.KLANG).getCryKey());
    expect(species.getSpriteAtlasPath(false, 1, true, 0, true)).toBe("missfit-toy/broken-toy-back-shiny");
    expect(getMissfitToyMoves(56)).toEqual([MoveId.WORK_UP, MoveId.WILD_CHARGE, MoveId.SELF_DESTRUCT, MoveId.PRESENT]);
    expect(getMissfitToyMoves(57)).toEqual([MoveId.DRAGON_DANCE, MoveId.FLARE_BLITZ, MoveId.EXPLOSION, MoveId.PRESENT]);
  });
});
