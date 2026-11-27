import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { Command } from "#enums/command";
import { MoveFlags } from "#enums/move-flags";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { GameManager } from "#test/framework/game-manager";
import { choosePlannerMove } from "#utils/battle-planner-ai";
import * as protection from "#utils/planner-protection";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Planner - Wide Guard", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let user: Pokemon;
  let ally: Pokemon;
  let enemy: Pokemon;
  let secondEnemy: Pokemon;
  let damage: (source: Pokemon, target: Pokemon, move: Move) => number;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("double")
      .startingLevel(50)
      .enemyLevel(50)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.WIDE_GUARD, MoveId.TACKLE]);
    await game.classicMode.startBattle(SpeciesId.HITMONTOP, SpeciesId.HAXORUS);
    [user, ally] = game.scene.getPlayerField(true);
    [enemy, secondEnemy] = game.scene.getEnemyField(true);
    damage = source => (source === user ? 5 : source === ally ? 100 : 60);
    for (const pokemon of [user, ally, enemy, secondEnemy]) {
      vi.spyOn(pokemon, "getMaxHp").mockReturnValue(100);
      pokemon.hp = 100;
      pokemon.setStat(Stat.SPD, pokemon === ally ? 30 : pokemon === user ? 50 : 100);
      const original = pokemon.getAttackDamage.bind(pokemon);
      vi.spyOn(pokemon, "getAttackDamage").mockImplementation(args => ({
        ...original(args),
        damage: damage(args.source, pokemon, args.move),
      }));
    }
    ally.hp = 50;
    game.move.changeMoveset(ally, MoveId.TACKLE);
    game.move.changeMoveset(enemy, MoveId.SWIFT);
    vi.spyOn(game.scene, "randBattleSeedInt").mockReturnValue(0);
    vi.spyOn(protection, "evaluatePlannerProtection");
  });

  function choose(actor = user) {
    return choosePlannerMove(actor, actor.getMoveset()).move;
  }
  function forecast() {
    choose();
    return vi.mocked(protection.evaluatePlannerProtection).mock.results.at(-1)!.value as ReturnType<
      typeof protection.evaluatePlannerProtection
    >;
  }

  it("blocks a spread KO and enables the slower ally's attack", () => {
    expect(choose()).toBe(MoveId.WIDE_GUARD);
    expect(forecast().enabledAction).toBeGreaterThan(0);
  });

  it("rejects protection against single-target attacks", () => {
    game.move.changeMoveset(enemy, MoveId.TACKLE);
    expect(choose()).toBe(MoveId.TACKLE);
    expect(forecast().spreadLikelihood).toBe(0);
  });

  it("discounts spread protection when a good single-target alternative exists", () => {
    const spreadOnly = forecast();
    game.move.changeMoveset(enemy, [MoveId.SWIFT, MoveId.TACKLE]);
    const mixed = forecast();
    expect(mixed.spreadLikelihood).toBeGreaterThan(0);
    expect(mixed.spreadLikelihood).toBeLessThan(1);
    expect(mixed.score).toBeLessThan(spreadOnly.score);
  });

  it("rejects Wide Guard when a weak spread move is much less useful than a single-target move", () => {
    game.move.changeMoveset(enemy, [MoveId.SWIFT, MoveId.TACKLE]);
    damage = source => (source === user ? 5 : source === ally ? 100 : 90);
    const base = damage;
    damage = (source, target, move) => (source === enemy && move.id === MoveId.SWIFT ? 2 : base(source, target, move));
    expect(choose()).toBe(MoveId.TACKLE);
    expect(forecast().spreadLikelihood).toBeLessThan(0.01);
  });

  it("does not predict exhausted spread moves", () => {
    game.move.changeMoveset(enemy, [MoveId.SWIFT, MoveId.TACKLE]);
    enemy.getMoveset()[0].ppUsed = 999;
    expect(forecast().spreadLikelihood).toBe(0);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("takes an immediate KO instead of guarding harmless chip damage", () => {
    user.setStat(Stat.SPD, 200);
    damage = source => (source === user ? 100 : source === ally ? 5 : 2);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("can protect the user even when its ally has fainted", () => {
    ally.hp = 0;
    user.hp = 50;
    expect(choose()).toBe(MoveId.WIDE_GUARD);
  });

  it("does not claim to block a spread move that bypasses protection", () => {
    const original = allMoves[MoveId.SWIFT].doesFlagEffectApply.bind(allMoves[MoveId.SWIFT]);
    vi.spyOn(allMoves[MoveId.SWIFT], "doesFlagEffectApply").mockImplementation(
      args => args.flag === MoveFlags.IGNORE_PROTECT || original(args),
    );
    expect(forecast().score).toBeLessThan(0);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("values blocking an ally's queued Surf while leaving its enemy damage intact", () => {
    game.move.changeMoveset(enemy, MoveId.SPLASH);
    game.move.changeMoveset(ally, MoveId.SURF);
    game.scene.currentBattle.turnCommands[ally.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: {
        move: MoveId.SURF,
        targets: [user, enemy, secondEnemy].map(p => p.getBattlerIndex()),
        useMode: MoveUseMode.NORMAL,
      },
    };
    expect(choose()).toBe(MoveId.WIDE_GUARD);
    expect(forecast().userCost).toBeLessThan(0);
    expect(forecast().spreadLikelihood).toBe(0);
  });

  it("values preventing spread stat drops against a physical team", () => {
    game.move.changeMoveset(enemy, MoveId.GROWL);
    expect(forecast().preventedStatus).toBeGreaterThan(0);
    expect(choose()).toBe(MoveId.WIDE_GUARD);
  });

  it("does not value Growl protection for a special attacking team", () => {
    game.move.changeMoveset(user, [MoveId.WIDE_GUARD, MoveId.WATER_GUN]);
    game.move.changeMoveset(ally, MoveId.WATER_GUN);
    game.move.changeMoveset(enemy, MoveId.GROWL);
    expect(forecast().preventedStatus).toBe(0);
    expect(choose()).toBe(MoveId.WATER_GUN);
  });

  it("allows repeated Wide Guard without inventing a failure chance", () => {
    const first = forecast().score;
    for (let i = 0; i < 3; i++) {
      user.getMoveHistory().push({
        move: MoveId.WIDE_GUARD,
        targets: [user.getBattlerIndex()],
        useMode: MoveUseMode.NORMAL,
        result: MoveResult.SUCCESS,
      });
    }
    expect(forecast().score).toBe(first);
    expect(choose()).toBe(MoveId.WIDE_GUARD);
  });

  it("does not duplicate an ally's queued Wide Guard", () => {
    game.scene.currentBattle.turnCommands[ally.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: {
        move: MoveId.WIDE_GUARD,
        targets: [user, ally].map(p => p.getBattlerIndex()),
        useMode: MoveUseMode.NORMAL,
      },
    };
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("does not protect against an attack that KOs the user before Wide Guard", () => {
    vi.spyOn(allMoves[MoveId.SWIFT], "getPriority").mockReturnValue(4);
    damage = source => (source === user ? 5 : source === ally ? 100 : 120);
    expect(choose()).toBe(MoveId.TACKLE);
    expect(forecast().score).toBeLessThan(0);
  });

  it("keeps side protection after the user faints later in the turn", () => {
    user.hp = 10;
    ally.setStat(Stat.SPD, 10);
    game.move.changeMoveset(enemy, MoveId.EXTREME_SPEED);
    game.move.changeMoveset(secondEnemy, MoveId.SWIFT);
    damage = (source, target) =>
      source === user ? 5 : source === ally ? 100 : source === enemy ? (target === user ? 20 : 1) : 60;
    expect(choose()).toBe(MoveId.WIDE_GUARD);
    expect(forecast().allyBenefit).toBeGreaterThan(200);
  });

  it("accounts for Feint removing protection before a later spread attack", () => {
    user.hp = 20;
    game.move.changeMoveset(enemy, MoveId.FEINT);
    game.move.changeMoveset(secondEnemy, MoveId.SWIFT);
    damage = (source, target) =>
      source === user ? 5 : source === ally ? 100 : source === enemy ? (target === user ? 10 : 1) : 60;
    expect(forecast().score).toBeLessThan(0);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("does not assume enemy queued commands are known", () => {
    const expected = forecast().score;
    game.scene.currentBattle.turnCommands[enemy.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: { move: MoveId.SPLASH, targets: [enemy.getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    };
    expect(forecast().score).toBe(expected);
  });

  it("works for enemy trainers too", () => {
    game.move.changeMoveset(enemy, [MoveId.WIDE_GUARD, MoveId.TACKLE]);
    game.move.changeMoveset(secondEnemy, MoveId.TACKLE);
    game.move.changeMoveset(user, MoveId.SWIFT);
    game.move.changeMoveset(ally, MoveId.SPLASH);
    secondEnemy.hp = 50;
    secondEnemy.setStat(Stat.SPD, 30);
    user.setStat(Stat.SPD, 100);
    damage = source => (source === enemy ? 5 : source === secondEnemy ? 100 : 60);
    expect(choose(enemy)).toBe(MoveId.WIDE_GUARD);
  });

  it("does not change real HP, move PP, tags, or queue phases during its forecast", () => {
    const snapshot = () =>
      [user, ally, enemy, secondEnemy].map(p => ({
        hp: p.hp,
        tags: [...p.summonData.tags],
        pp: p.getMoveset().map(m => m.ppUsed),
      }));
    const before = snapshot();
    const addTag = vi.spyOn(game.scene.arena, "addTag");
    const push = vi.spyOn(game.scene.phaseManager, "pushPhase");
    expect(choose()).toBe(MoveId.WIDE_GUARD);
    expect(snapshot()).toEqual(before);
    expect(addTag).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("rejects an already active Wide Guard", () => {
    game.scene.arena.addTag(ArenaTagType.WIDE_GUARD, 1, MoveId.WIDE_GUARD, user.id, ArenaTagSide.PLAYER);
    expect(choose()).toBe(MoveId.TACKLE);
  });
});
