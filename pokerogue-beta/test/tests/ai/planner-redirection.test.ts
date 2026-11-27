import { allAbilities } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import { GameManager } from "#test/framework/game-manager";
import { choosePlannerMove } from "#utils/battle-planner-ai";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Planner - Follow Me", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let user: Pokemon;
  let ally: Pokemon;
  let enemy: Pokemon;
  let secondEnemy: Pokemon;
  let redirectedDamage: number;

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
      .moveset([MoveId.FOLLOW_ME, MoveId.TACKLE]);
    await game.classicMode.startBattle(SpeciesId.CLEFABLE, SpeciesId.HAXORUS);
    [user, ally] = game.scene.getPlayerField(true);
    [enemy, secondEnemy] = game.scene.getEnemyField(true);
    redirectedDamage = 20;
    for (const pokemon of [user, ally, enemy, secondEnemy]) {
      vi.spyOn(pokemon, "getMaxHp").mockReturnValue(100);
      pokemon.hp = 100;
      pokemon.setStat(Stat.SPD, pokemon === ally ? 30 : pokemon === user ? 50 : 100);
      const original = pokemon.getAttackDamage.bind(pokemon);
      vi.spyOn(pokemon, "getAttackDamage").mockImplementation(args => ({
        ...original(args),
        damage: args.source === user ? 5 : args.source === ally ? 100 : pokemon === user ? redirectedDamage : 60,
      }));
    }
    ally.hp = 50;
    game.move.changeMoveset(ally, MoveId.TACKLE);
    game.move.changeMoveset(enemy, MoveId.TACKLE);
    vi.spyOn(game.scene, "randBattleSeedInt").mockReturnValue(0);
  });

  function choose() {
    return choosePlannerMove(user, user.getMoveset()).move;
  }

  it("redirects a lethal hit so the slower ally can secure a KO", () => {
    expect(choose()).toBe(MoveId.FOLLOW_ME);
  });

  it("accepts a sacrifice when it saves the ally and enables a KO", () => {
    user.hp = 10;
    expect(choose()).toBe(MoveId.FOLLOW_ME);
  });

  it("does not sacrifice the user to protect an ally with no useful action", () => {
    user.hp = 10;
    game.move.changeMoveset(ally, MoveId.SPLASH);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("values enabling a setup turn when the ally survives afterward", () => {
    game.move.changeMoveset(ally, MoveId.SWORDS_DANCE);
    expect(choose()).toBe(MoveId.FOLLOW_ME);
  });

  it("does not redirect when the ally already outspeeds and KOs the threat", () => {
    ally.setStat(Stat.SPD, 200);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("respects an ally's queued Protect instead of assuming it will attack", () => {
    game.move.changeMoveset(ally, [MoveId.TACKLE, MoveId.PROTECT]);
    game.scene.currentBattle.turnCommands[ally.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: { move: MoveId.PROTECT, targets: [ally.getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    };
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it.each([
    MoveId.SURF,
    MoveId.SNIPE_SHOT,
    MoveId.EXTREME_SPEED,
  ])("does not claim protection against spread, bypass or earlier attacks (%i)", move => {
    game.move.changeMoveset(enemy, move);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("accounts for Trick Room within the same priority bracket", () => {
    game.move.changeMoveset(enemy, MoveId.EXTREME_SPEED);
    game.scene.arena.addTag(ArenaTagType.TRICK_ROOM, 5, MoveId.TRICK_ROOM, user.id);
    expect(choose()).toBe(MoveId.FOLLOW_ME);
  });

  it("respects abilities that bypass redirection", () => {
    vi.spyOn(enemy, "getAbility").mockReturnValue(allAbilities[AbilityId.STALWART]);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("does not duplicate an ally's already queued Follow Me", () => {
    game.scene.currentBattle.turnCommands[ally.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: { move: MoveId.FOLLOW_ME, targets: [ally.getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    };
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("does not credit an attack from a recharging ally", () => {
    user.hp = 10;
    ally.addTag(BattlerTagType.RECHARGING, 1, MoveId.HYPER_BEAM, ally.id);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("does not claim to protect an absent ally", () => {
    ally.hp = 0;
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("makes the same useful redirection decision for an enemy trainer", () => {
    game.move.changeMoveset(enemy, [MoveId.FOLLOW_ME, MoveId.TACKLE]);
    game.move.changeMoveset(secondEnemy, MoveId.TACKLE);
    game.move.changeMoveset(user, MoveId.TACKLE);
    game.move.changeMoveset(ally, MoveId.SPLASH);
    enemy.setStat(Stat.SPD, 50);
    secondEnemy.setStat(Stat.SPD, 30);
    user.setStat(Stat.SPD, 100);
    secondEnemy.hp = 50;
    for (const pokemon of [user, ally, enemy, secondEnemy]) {
      vi.mocked(pokemon.getAttackDamage).mockRestore();
      const original = pokemon.getAttackDamage.bind(pokemon);
      vi.spyOn(pokemon, "getAttackDamage").mockImplementation(args => ({
        ...original(args),
        damage: args.source === enemy ? 5 : args.source === secondEnemy ? 100 : pokemon === enemy ? 20 : 60,
      }));
    }
    expect(choosePlannerMove(enemy, enemy.getMoveset()).move).toBe(MoveId.FOLLOW_ME);
  });

  it("stops redirecting once the user faints, exposing the ally to the next attack", () => {
    user.hp = 10;
    game.move.changeMoveset(secondEnemy, MoveId.TACKLE);
    expect(choose()).toBe(MoveId.TACKLE);
  });

  it("keeps redirecting after Feint, which only removes protection", () => {
    user.setStat(Stat.SPD, 200);
    game.move.changeMoveset(enemy, MoveId.FEINT);
    game.move.changeMoveset(secondEnemy, MoveId.TACKLE);
    expect(choose()).toBe(MoveId.FOLLOW_ME);
  });

  it("does not read an opponent's queued move to predict its action", () => {
    game.scene.currentBattle.turnCommands[enemy.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: { move: MoveId.SPLASH, targets: [enemy.getBattlerIndex()], useMode: MoveUseMode.NORMAL },
    };
    expect(choose()).toBe(MoveId.FOLLOW_ME);
  });

  it("leaves battle HP, tags, moves and phase queue unchanged", () => {
    const snapshot = () =>
      [user, ally, enemy, secondEnemy].map(pokemon => ({
        hp: pokemon.hp,
        status: pokemon.status,
        tags: [...pokemon.summonData.tags],
        moves: pokemon.getMoveset().map(slot => [slot.moveId, slot.ppUsed]),
      }));
    const before = snapshot();
    const addPhase = vi.spyOn(game.scene.phaseManager, "pushPhase");
    const addTag = vi.spyOn(user, "addTag");
    expect(choose()).toBe(MoveId.FOLLOW_ME);
    expect(snapshot()).toEqual(before);
    expect(addPhase).not.toHaveBeenCalled();
    expect(addTag).not.toHaveBeenCalled();
  });
});
