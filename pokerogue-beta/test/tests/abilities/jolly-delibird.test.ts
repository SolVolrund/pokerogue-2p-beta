import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Jolly Delibird abilities", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaser);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.DELIBIRD)
      .enemyAbility(AbilityId.POLAR_WINDS)
      .enemyPassiveAbility(AbilityId.GIFT_GIVER)
      .enemyMoveset(MoveId.SPLASH)
      .enemyLevel(100)
      .startingLevel(100)
      .moveset(MoveId.SPLASH)
      .ability(AbilityId.BALL_FETCH)
      .criticalHits(false);
  });
  it("sets Diamond Dust and gives 3x Defense / 2x Special Defense including Snow's boost", async () => {
    await game.classicMode.startBattle(SpeciesId.SHUCKLE);
    const bird = game.field.getEnemyPokemon();
    expect(game.scene.arena.weatherType).toBe(WeatherType.DIAMOND_DUST);
    const defense = bird.getEffectiveStat(Stat.DEF);
    const spdef = bird.getEffectiveStat(Stat.SPDEF);
    game.scene.arena.weather!.weatherType = WeatherType.RAIN;
    expect(defense).toBe(Math.floor(bird.getEffectiveStat(Stat.DEF) * 3));
    expect(spdef).toBe(bird.getEffectiveStat(Stat.SPDEF) * 2);
    game.scene.arena.weather!.weatherType = WeatherType.DIAMOND_DUST;
    vi.spyOn(game.scene.arena.weather!, "isEffectSuppressed").mockReturnValue(true);
    expect(bird.getEffectiveStat(Stat.SPDEF)).toBe(spdef / 2);
  });
  it("no longer retaliates with Present after taking a multi-hit attack", async () => {
    game.override.ability(AbilityId.SKILL_LINK).moveset(MoveId.BULLET_SEED);
    await game.classicMode.startBattle(SpeciesId.SHUCKLE);
    const bird = game.field.getEnemyPokemon();
    game.move.select(MoveId.BULLET_SEED);
    await game.toNextTurn();
    expect(bird.getMoveHistory().some(m => m.move === MoveId.PRESENT)).toBe(false);
    expect(bird.getMoveHistory().some(m => m.move === MoveId.SPLASH)).toBe(true);
  });
});
