import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { allAbilities, allMoves } from "#data/data-lists";
import { SpeciesFormChangeRevertWeatherFormTrigger, SpeciesFormChangeWeatherTrigger } from "#data/form-change-triggers";
import { getWeatherMultiplierForMove } from "#data/weather";
import { AbilityId } from "#enums/ability-id";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import { GameManager } from "#test/framework/game-manager";
import { Pokemon } from "#field/pokemon";
import { BerryModifier } from "#modifiers/modifier";
import * as Utils from "#utils/common";
import type { GetEffectiveStatParams } from "#types/pokemon-common";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Abilities - Mega Sol", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    // Accessory sprites need real animation frames, which the headless renderer does not provide.
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    game.override
      .battleStyle("single")
      .startingLevel(100)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyLevel(100)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .ability(AbilityId.MEGA_SOL)
      .weather(WeatherType.RAIN);
  });

  describe.each([false, true])("sun ability combinations (Mega Sol passive: %s)", megaSolPassive => {
    function pairWith(ability: AbilityId) {
      game.override
        .ability(megaSolPassive ? ability : AbilityId.MEGA_SOL)
        .passiveAbility(megaSolPassive ? AbilityId.MEGA_SOL : ability)
        .hasPassiveAbility(true);
    }

    it("activates Leaf Guard in rain only for the holder and respects suppression", async () => {
      pairWith(AbilityId.LEAF_GUARD);
      game.override.enemyAbility(AbilityId.LEAF_GUARD);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      expect(holder.canSetStatus(StatusEffect.POISON, true)).toBe(false);
      expect(game.field.getEnemyPokemon().canSetStatus(StatusEffect.POISON, true)).toBe(true);
      holder.summonData.abilitySuppressed = true;
      expect(holder.canSetStatus(StatusEffect.POISON, true)).toBe(true);
    });

    it.each([WeatherType.NONE, WeatherType.RAIN, WeatherType.SUNNY])("charges Dry Skin's sun damage once, without rain healing, in weather %i", async weather => {
      pairWith(AbilityId.DRY_SKIN);
      game.override.weather(weather);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      holder.hp = Math.floor(holder.getMaxHp() / 2);
      const hp = holder.hp;
      game.move.use(MoveId.SPLASH);
      await game.toEndOfTurn();
      expect(holder.hp).toBe(hp - Utils.toDmgValue(holder.getMaxHp() / 8));
      expect(game.scene.arena.weatherType).toBe(weather);
    });

    it("activates Flower Gift for the holder and allies, but not opponents", async () => {
      pairWith(AbilityId.FLOWER_GIFT);
      game.override.battleStyle("double");
      await game.classicMode.startBattle(SpeciesId.CHERRIM, SpeciesId.MAGIKARP);
      const [holder, ally] = game.scene.getPlayerField();
      vi.spyOn(ally, "getAbility").mockReturnValue(allAbilities[AbilityId.BALL_FETCH]);
      vi.spyOn(ally, "getPassiveAbility").mockReturnValue(allAbilities[AbilityId.BALL_FETCH]);
      const enemy = game.field.getEnemyPokemon();
      for (const stat of [Stat.ATK, Stat.SPDEF] as const) {
        expect(holder.getEffectiveStat(stat)).toBe(Math.floor(holder.getStat(stat, false) * 1.5));
        expect(ally.getEffectiveStat(stat)).toBe(Math.floor(ally.getStat(stat, false) * 1.5));
        expect(enemy.getEffectiveStat(stat)).toBe(enemy.getStat(stat, false));
      }
      holder.summonData.abilitySuppressed = true;
      expect(ally.getEffectiveStat(Stat.ATK)).toBe(ally.getStat(Stat.ATK, false));
    });

    it.each([WeatherType.NONE, WeatherType.RAIN])("keeps Protosynthesis through weather changes and disables it when personal sun is lost (%i)", async weather => {
      pairWith(AbilityId.PROTOSYNTHESIS);
      game.override.weather(weather);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      const tag = holder.getTag(BattlerTagType.PROTOSYNTHESIS)!;
      expect(tag).toBeDefined();
      expect(holder.getEffectiveStat(tag.stat)).toBe(Math.floor(holder.getStat(tag.stat, false) * tag.multiplier));
      game.override.weather(WeatherType.NONE);
      expect(game.scene.arena.trySetWeather(WeatherType.SNOW)).toBe(true);
      expect(game.scene.arena.weatherType).toBe(WeatherType.SNOW);
      expect(holder.getTag(BattlerTagType.PROTOSYNTHESIS)).toBe(tag);
      holder.summonData.abilitySuppressed = true;
      expect(holder.getEffectiveStat(tag.stat)).toBe(holder.getStat(tag.stat, false));
      holder.summonData.abilitySuppressed = false;
      expect(holder.getEffectiveStat(tag.stat)).toBe(Math.floor(holder.getStat(tag.stat, false) * tag.multiplier));
    });

    it.each([
      [SpeciesId.CASTFORM, AbilityId.FORECAST],
      [SpeciesId.CHERRIM, AbilityId.FLOWER_GIFT],
    ] as const)("uses the sunny form of species %i despite rain, snow and Cloud Nine", async (species, ability) => {
      pairWith(ability);
      await game.classicMode.startBattle(species);
      const holder = game.field.getPlayerPokemon();
      expect(holder.formIndex).toBe(1);
      game.override.weather(WeatherType.NONE);
      expect(game.scene.arena.trySetWeather(WeatherType.SNOW)).toBe(true);
      expect(game.scene.arena.weatherType).toBe(WeatherType.SNOW);
      game.move.use(MoveId.SPLASH);
      await game.toNextTurn();
      expect(holder.formIndex).toBe(1);
      const enemy = game.field.getEnemyPokemon();
      enemy.setTempAbility(allAbilities[AbilityId.CLOUD_NINE]);
      game.move.use(MoveId.SPLASH);
      await game.toNextTurn();
      expect(holder.formIndex).toBe(1);
      holder.summonData.abilitySuppressed = true;
      game.scene.triggerPokemonFormChange(holder, SpeciesFormChangeRevertWeatherFormTrigger);
      game.move.use(MoveId.SPLASH);
      await game.toNextTurn();
      expect(holder.formIndex).toBe(0);
      holder.summonData.abilitySuppressed = false;
      game.scene.triggerPokemonFormChange(holder, SpeciesFormChangeWeatherTrigger);
      game.move.use(MoveId.SPLASH);
      await game.toNextTurn();
      expect(holder.formIndex).toBe(1);
    });

    it.each([WeatherType.NONE, WeatherType.RAIN])("doubles only the holder's Chlorophyll Speed in weather %i", async weather => {
      pairWith(AbilityId.CHLOROPHYLL);
      game.override.weather(weather).enemyAbility(AbilityId.CHLOROPHYLL);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      expect(holder.getEffectiveStat(Stat.SPD)).toBe(holder.getStat(Stat.SPD, false) * 2);
      expect(enemy.getEffectiveStat(Stat.SPD)).toBe(enemy.getStat(Stat.SPD, false));
      expect(game.scene.arena.weatherType).toBe(weather);

      holder.summonData.abilitySuppressed = true;
      expect(holder.getEffectiveStat(Stat.SPD)).toBe(holder.getStat(Stat.SPD, false));
    });

    it.each([WeatherType.NONE, WeatherType.RAIN, WeatherType.SUNNY])("activates Solar Power and charges HP exactly once in weather %i", async weather => {
      pairWith(AbilityId.SOLAR_POWER);
      game.override.weather(weather);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      expect(holder.getEffectiveStat(Stat.SPATK)).toBe(Math.floor(holder.getStat(Stat.SPATK, false) * 1.5));
      const hp = holder.hp;
      game.move.use(MoveId.SPLASH);
      await game.toEndOfTurn();
      expect(holder.hp).toBe(hp - Utils.toDmgValue(holder.getMaxHp() / 8));
      expect(game.scene.arena.weatherType).toBe(weather);
    });

    it("guarantees Harvest recovery in rain, without granting sun to another Pokemon", async () => {
      pairWith(AbilityId.HARVEST);
      game.override.enemyAbility(AbilityId.HARVEST);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      const enemy = game.field.getEnemyPokemon();
      holder.battleData.berriesEaten = [BerryType.LUM];
      enemy.battleData.berriesEaten = [BerryType.LUM];
      vi.spyOn(Utils, "randSeedFloat").mockReturnValue(0.99);
      applyAbAttrs("PostTurnAbAttr", { pokemon: holder });
      applyAbAttrs("PostTurnAbAttr", { pokemon: enemy });
      expect(game.scene.getModifiers(BerryModifier, true).some(item => item.pokemonId === holder.id)).toBe(true);
      expect(holder.battleData.berriesEaten).toEqual([]);
      expect(enemy.battleData.berriesEaten).toEqual([BerryType.LUM]);
      expect(game.scene.arena.weatherType).toBe(WeatherType.RAIN);
    });

    it("keeps Mega Sol's personal sun through Cloud Nine, but not ability suppression", async () => {
      pairWith(AbilityId.SOLAR_POWER);
      game.override.enemyAbility(AbilityId.CLOUD_NINE);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      expect(holder.getEffectiveStat(Stat.SPATK)).toBe(Math.floor(holder.getStat(Stat.SPATK, false) * 1.5));
      holder.summonData.abilitySuppressed = true;
      expect(holder.getEffectiveStat(Stat.SPATK)).toBe(holder.getStat(Stat.SPATK, false));
      const hp = holder.hp;
      game.move.use(MoveId.SPLASH);
      await game.toEndOfTurn();
      expect(holder.hp).toBe(hp);
    });

    it("does not activate the combination under Neutralizing Gas", async () => {
      pairWith(AbilityId.SOLAR_POWER);
      game.override.enemyAbility(AbilityId.NEUTRALIZING_GAS).weather(WeatherType.NONE);
      await game.classicMode.startBattle(SpeciesId.MEGANIUM);
      const holder = game.field.getPlayerPokemon();
      expect(holder.getEffectiveStat(Stat.SPATK)).toBe(holder.getStat(Stat.SPATK, false));
      const hp = holder.hp;
      game.move.use(MoveId.SPLASH);
      await game.toEndOfTurn();
      expect(holder.hp).toBe(hp);
    });
  });

  it("should allow Solar Beam to skip charging in rain", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const playerPokemon = game.field.getPlayerPokemon();
    const enemyPokemon = game.field.getEnemyPokemon();

    game.move.use(MoveId.SOLAR_BEAM);
    await game.phaseInterceptor.to("TurnEndPhase");

    expect(playerPokemon.getTag(BattlerTagType.CHARGING)).toBeUndefined();
    expect(enemyPokemon.hp).toBeLessThan(enemyPokemon.getMaxHp());
    expect(playerPokemon.getLastXMoves(1)[0].result).toBe(MoveResult.SUCCESS);
  });

  it("should prevent Solar Beam power reduction in rain", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const solarBeam = allMoves[MoveId.SOLAR_BEAM];
    vi.spyOn(solarBeam, "calculateBattlePower");

    game.move.use(MoveId.SOLAR_BEAM);
    await game.phaseInterceptor.to("TurnEndPhase");

    expect(solarBeam.calculateBattlePower).toHaveLastReturnedWith(120);
  });

  it("should reduce Thunder accuracy as if sunny", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const thunder = allMoves[MoveId.THUNDER];
    vi.spyOn(thunder, "calculateBattleAccuracy");

    game.move.use(MoveId.THUNDER);
    await game.phaseInterceptor.to("MoveEffectPhase");

    expect(thunder.calculateBattleAccuracy).toHaveReturnedWith(50);
  });

  it("should boost Fire-type move damage as if sunny", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const playerPokemon = game.field.getPlayerPokemon();

    expect(getWeatherMultiplierForMove(playerPokemon, allMoves[MoveId.EMBER])).toBe(1.5);
  });

  it("should reduce Water-type move damage as if sunny", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const playerPokemon = game.field.getPlayerPokemon();

    expect(getWeatherMultiplierForMove(playerPokemon, allMoves[MoveId.WATER_GUN])).toBe(0.5);
  });

  it("should double Growth stat stage changes as if sunny", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const playerPokemon = game.field.getPlayerPokemon();

    expect(playerPokemon.getStatStage(Stat.ATK)).toBe(0);
    expect(playerPokemon.getStatStage(Stat.SPATK)).toBe(0);

    game.move.use(MoveId.GROWTH);
    await game.toEndOfTurn();

    expect(playerPokemon.getStatStage(Stat.ATK)).toBe(2);
    expect(playerPokemon.getStatStage(Stat.SPATK)).toBe(2);
  });

  it("should change Weather Ball to Fire type and double its power", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const weatherBall = allMoves[MoveId.WEATHER_BALL];
    vi.spyOn(weatherBall, "calculateBattlePower");

    game.move.use(MoveId.WEATHER_BALL);
    await game.phaseInterceptor.to("MoveEffectPhase");

    const moveType = new (await import("#utils/common")).NumberHolder(weatherBall.type);
    weatherBall
      .getAttrs("VariableMoveTypeAttr")[0]
      .apply(game.field.getPlayerPokemon(), game.field.getEnemyPokemon(), weatherBall, [moveType]);
    expect(moveType.value).toBe(PokemonType.FIRE);
    expect(weatherBall.calculateBattlePower).toHaveLastReturnedWith(100);
  });

  it("should cause Synthesis to heal 2/3 HP as if sunny", async () => {
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const playerPokemon = game.field.getPlayerPokemon();
    const maxHp = playerPokemon.getMaxHp();
    playerPokemon.hp = 1;

    game.move.use(MoveId.SYNTHESIS);
    await game.toEndOfTurn();

    const expectedHeal = Math.floor(maxHp * (2 / 3));
    expect(playerPokemon.hp).toBeGreaterThanOrEqual(1 + expectedHeal - 1);
    expect(playerPokemon.hp).toBeLessThanOrEqual(1 + expectedHeal + 1);
  });

  // TODO: This interaction needs to be verified in game; Bulbapedia may be incorrect
  it("should ignore sandstorm's Special Defense boost to rock types", async () => {
    game.override.enemySpecies(SpeciesId.GEODUDE).weather(WeatherType.SANDSTORM);
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const enemyPokemon = game.field.getEnemyPokemon();
    enemyPokemon.stats[Stat.SPDEF] = 100;
    // Override enemy stats to read as 100
    vi.spyOn(enemyPokemon, "getStat").mockReturnValue(100);
    const playerPokemon = game.field.getPlayerPokemon();

    const params: GetEffectiveStatParams = {
      opponent: playerPokemon,
      move: allMoves[MoveId.DISARMING_VOICE],
      forDefend: true,
      // Ignore mega sol to test stat boost WITHOUT factoring in opponent's mega sol
      ignoreOppAbility: true,
      // the extra ignores defensively avoid modifications that are inconsequential to the test
      ignoreAllyAbility: true,
      ignoreAbility: true,
      ignoreHeldItems: true,
    };

    // Ensure sandstorm boost is applied (otherwise we are testing nothing)
    expect(enemyPokemon.getEffectiveStat(Stat.SPDEF, params)).toBe(150);

    params.ignoreOppAbility = false; // test with mega sol factored in
    expect(enemyPokemon.getEffectiveStat(Stat.SPDEF, params)).toBe(100);
  });

  it("should ignore snowscape's defense boost to ice types", async () => {
    game.override.enemySpecies(SpeciesId.SNORUNT).weather(WeatherType.SNOW);
    await game.classicMode.startBattle(SpeciesId.MEGANIUM);

    const enemyPokemon = game.field.getEnemyPokemon();
    enemyPokemon.stats[Stat.DEF] = 100;
    // Override enemy's defense to be 100
    vi.spyOn(enemyPokemon, "getStat").mockReturnValue(100);
    const playerPokemon = game.field.getPlayerPokemon();

    const params: GetEffectiveStatParams = {
      opponent: playerPokemon,
      move: allMoves[MoveId.TACKLE],
      forDefend: true,
      // Ignore mega sol to test stat boost WITHOUT factoring in opponent's mega sol
      ignoreOppAbility: true,
      // the extra ignores defensively avoid modifications that are inconsequential to the test
      ignoreAllyAbility: true,
      ignoreAbility: true,
      ignoreHeldItems: true,
    };

    // Ensure snowscape boost is applied (otherwise nothing is tested)
    expect(enemyPokemon.getEffectiveStat(Stat.DEF, params)).toBe(150);

    params.ignoreOppAbility = false; // test with mega sol factored in
    expect(enemyPokemon.getEffectiveStat(Stat.DEF, params)).toBe(100);
  });
});
