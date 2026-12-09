import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { WeatherType, weatherMatches } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Weather - Diamond Dust", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override.weather(WeatherType.DIAMOND_DUST).battleStyle("single")
      .moveset(MoveId.SPLASH).enemyMoveset(MoveId.SPLASH).enemySpecies(SpeciesId.MAGIKARP)
      .ability(AbilityId.BALL_FETCH).enemyAbility(AbilityId.BALL_FETCH);
  });
  it("matches snow and hail without matching rain", () => {
    expect(weatherMatches(WeatherType.DIAMOND_DUST, [WeatherType.SNOW])).toBe(true);
    expect(weatherMatches(WeatherType.DIAMOND_DUST, [WeatherType.HAIL])).toBe(true);
    expect(weatherMatches(WeatherType.DIAMOND_DUST, [WeatherType.RAIN])).toBe(false);
  });
  it("damages non-Ice Pokemon once and boosts Ice defense", async () => {
    await game.classicMode.startBattle(SpeciesId.CLOYSTER);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const boosted = player.getEffectiveStat(Stat.DEF);
    game.scene.arena.weather!.weatherType = WeatherType.NONE;
    const normal = player.getEffectiveStat(Stat.DEF);
    game.scene.arena.weather!.weatherType = WeatherType.DIAMOND_DUST;
    expect(boosted).toBe(Math.floor(normal * 1.5));
    game.move.select(MoveId.SPLASH);
    await game.phaseInterceptor.to("TurnEndPhase");
    expect(player.hp).toBe(player.getMaxHp());
    expect(enemy.hp).toBe(enemy.getMaxHp() - Math.max(Math.floor(enemy.getMaxHp() / 16), 1));
  });
  it("heals Ice Body once rather than damaging or double-healing", async () => {
    game.override.ability(AbilityId.ICE_BODY);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP);
    const player = game.field.getPlayerPokemon();
    player.hp = Math.floor(player.getMaxHp() / 2);
    const before = player.hp;
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(player.hp).toBe(before + Math.max(Math.floor(player.getMaxHp() / 16), 1));
  });
});
