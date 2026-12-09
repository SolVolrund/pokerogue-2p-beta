import { PostAttackStealHeldItemAbAttr, PostDefendStealHeldItemAbAttr } from "#abilities/ab-attrs";
import type { PlayerIndex } from "#app/battle-scene";
import { allMoves, modifierTypes } from "#data/data-lists";
import { TerrainType } from "#data/terrain";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BerryType } from "#enums/berry-type";
import { Command } from "#enums/command";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { SwitchType } from "#enums/switch-type";
import { TrainerSlot } from "#enums/trainer-slot";
import { WeatherType } from "#enums/weather-type";
import { Pokemon } from "#field/pokemon";
import { BerryModifier, BypassSpeedChanceModifier, FieldEffectModifier, SwitchEffectTransferModifier } from "#modifiers/modifier";
import { BerryModifierType } from "#modifiers/modifier-type";
import { EatBerryAttr, StealEatBerryAttr, StealHeldItemChanceAttr } from "#moves/move";
import { SwitchSummonPhase } from "#phases/switch-summon-phase";
import { TurnStartPhase } from "#phases/turn-start-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Held items - multiplayer ownership", () => {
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
      for (let i = 0; i < 2; i++) {
        game.scene.getPlayerParty(owner).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50));
      }
    }
    vi.spyOn(game.scene, "updateModifiers").mockImplementation(() => {});
  });

  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  const holder = (owner: PlayerIndex) => game.scene.getPlayerParty(owner)[0];
  const berry = (pokemon: Pokemon) => new BerryModifier(
    new BerryModifierType(BerryType.SITRUS), pokemon.id, BerryType.SITRUS, 1,
  );
  const rock = (pokemon: Pokemon) => new FieldEffectModifier(
    modifierTypes.MYSTICAL_ROCK().withIdFromFunc(modifierTypes.MYSTICAL_ROCK), pokemon.id, 2,
  );
  const baton = (pokemon: Pokemon) => new SwitchEffectTransferModifier(modifierTypes.BATON(), pokemon.id);

  it.each([0, 1, 2] as const)("extends owner %i's weather and terrain regardless of the active player", owner => {
    const pokemon = holder(owner);
    game.scene.getPlayerModifiers(owner).push(rock(pokemon));
    game.scene.setMysteryEncounterBattlePlayerFieldOwners([0, 2]);
    for (const activeOwner of [0, 1, 2] as const) {
      game.scene.setActivePlayerIndex(activeOwner);
      game.scene.arena.weather = null;
      game.scene.arena.terrain = null;
      expect(game.scene.arena.trySetWeather(WeatherType.SUNNY, pokemon, true)).toBe(true);
      expect(game.scene.arena.weather).toMatchObject({ turnsLeft: 9 });
      expect(game.scene.arena.trySetTerrain(TerrainType.GRASSY, true, pokemon)).toBe(true);
      expect(game.scene.arena.terrain).toMatchObject({ turnsLeft: 9 });
      expect(game.scene.activePlayerIndex).toBe(activeOwner);
    }
  });

  it("does not share Mystical Rock with an unequipped teammate", () => {
    game.scene.getPlayerModifiers(0).push(rock(holder(0)));
    game.scene.setActivePlayerIndex(0);
    game.scene.arena.trySetWeather(WeatherType.SUNNY, holder(2), true);
    game.scene.arena.trySetTerrain(TerrainType.GRASSY, true, holder(2));
    expect(game.scene.arena.weather?.turnsLeft).toBe(5);
    expect(game.scene.arena.terrain?.turnsLeft).toBe(5);
  });

  it("retains enemy Mystical Rock effects", async () => {
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    game.scene.currentBattle.enemyParty.push(enemy);
    await game.scene.addEnemyModifier(rock(enemy), true);
    game.scene.setActivePlayerIndex(2);
    game.scene.arena.trySetWeather(WeatherType.SUNNY, enemy, true);
    game.scene.arena.trySetTerrain(TerrainType.GRASSY, true, enemy);
    expect(game.scene.arena.weather?.turnsLeft).toBe(9);
    expect(game.scene.arena.terrain?.turnsLeft).toBe(9);
  });

  it.each([0, 1, 2] as const)("rolls Quick Claw for owner %i, not the active menu owner", owner => {
    const pokemon = holder(owner);
    game.scene.getPlayerModifiers(owner).push(new BypassSpeedChanceModifier(modifierTypes.QUICK_CLAW(), pokemon.id));
    game.scene.setActivePlayerIndex(((owner + 1) % 3) as PlayerIndex);
    const field = [holder(0), holder(1), holder(2)];
    for (const member of field) {
      vi.spyOn(member, "isActive").mockReturnValue(true);
      vi.spyOn(member, "randBattleSeedInt").mockReturnValue(0);
      game.scene.currentBattle.turnCommands[member.getBattlerIndex()] = { command: Command.FIGHT };
    }
    const phase = new TurnStartPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(pokemon.getTag(BattlerTagType.BYPASS_SPEED)).toBeDefined();
    for (const other of field.filter(p => p !== pokemon)) {
      expect(other.getTag(BattlerTagType.BYPASS_SPEED)).toBeUndefined();
    }
  });

  it.each([0, 1, 2] as const)("requires Stuff Cheeks' user to hold its own berry (owner %i)", owner => {
    const pokemon = holder(owner);
    const bench = game.scene.getPlayerParty(owner)[1];
    game.scene.getPlayerModifiers(owner).push(berry(bench));
    const move = allMoves[MoveId.STUFF_CHEEKS];
    game.scene.setActivePlayerIndex(owner);
    expect(move.checkRestrictions(pokemon)[0]).toBe(false);
    game.scene.getPlayerModifiers(owner).push(berry(pokemon));
    game.scene.setActivePlayerIndex(((owner + 1) % 3) as PlayerIndex);
    expect(move.checkRestrictions(pokemon)[0]).toBe(true);
  });

  it.each([MoveId.STUFF_CHEEKS, MoveId.TEATIME, MoveId.PLUCK, MoveId.BUG_BITE])(
    "consumes and refreshes the correct owner's berry for move %i", moveId => {
      const user = holder(0);
      const target = holder(2);
      const selfTarget = moveId === MoveId.STUFF_CHEEKS;
      const stolen = moveId === MoveId.PLUCK || moveId === MoveId.BUG_BITE;
      const berryOwner = selfTarget ? user : target;
      const consumer = selfTarget || stolen ? user : target;
      const owner = game.scene.getPlayerIndexForPokemon(berryOwner)!;
      const item = berry(berryOwner);
      game.scene.getPlayerModifiers(owner).push(item);
      const unrelatedBerry = berry(holder(1));
      game.scene.getPlayerModifiers(1).push(unrelatedBerry);
      game.scene.setActivePlayerIndex(1);
      const record = vi.spyOn(consumer, "recordEatenBerry");
      const attr = stolen ? new StealEatBerryAttr() : new EatBerryAttr(selfTarget);
      expect(attr.apply(user, target, allMoves[moveId], [])).toBe(true);
      expect(berryOwner.getHeldItems()).not.toContain(item);
      expect(holder(1).getHeldItems()).toContain(unrelatedBerry);
      expect(record).toHaveBeenCalled();
      expect(game.scene.updateModifiers).toHaveBeenCalledWith(true, undefined, owner);
      expect(game.scene.activePlayerIndex).toBe(1);
    },
  );

  it.each(["Thief/Covet", "Magician", "Pickpocket"])("%s steals from the actual holder's inventory", kind => {
    const user = holder(0);
    const target = holder(2);
    const item = rock(target);
    game.scene.getPlayerModifiers(2).push(item);
    game.scene.setActivePlayerIndex(1);
    if (kind === "Thief/Covet") {
      expect(new StealHeldItemChanceAttr(1).apply(user, target, allMoves[MoveId.THIEF], [])).toBe(true);
    } else {
      const attr = kind === "Magician" ? new PostAttackStealHeldItemAbAttr() : new PostDefendStealHeldItemAbAttr();
      const params = { pokemon: user, opponent: target, move: allMoves[MoveId.TACKLE], hitResult: HitResult.EFFECTIVE, damage: 1 };
      expect(attr.canApply(params)).toBe(true);
      attr.apply(params);
    }
    expect(item.stackCount).toBe(1);
    expect(user.getHeldItems().find(m => m instanceof FieldEffectModifier)?.stackCount).toBe(1);
    expect(holder(1).getHeldItems()).toHaveLength(0);
    expect(game.scene.activePlayerIndex).toBe(1);
  });

  it.each([false, true])("Baton transfer uses P3's party in a compacted event (recipient already equipped: %s)", equipped => {
    const outgoing = holder(2);
    const incoming = game.scene.getPlayerParty(2)[1];
    const item = baton(outgoing);
    game.scene.getPlayerModifiers(2).push(item);
    if (equipped) {
      game.scene.getPlayerModifiers(2).push(baton(incoming));
    }
    game.scene.setMysteryEncounterBattlePlayerFieldOwners([0, 2]);
    game.scene.setActivePlayerIndex(0);
    const phase = new SwitchSummonPhase(SwitchType.BATON_PASS, 1, 1, false);
    vi.spyOn(phase, "summon").mockImplementation(() => {});
    vi.spyOn(game.scene, "waitForPlayerInput").mockImplementation(() => {});
    phase.switchAndSummon();
    expect(incoming.getHeldItems().filter(m => m instanceof SwitchEffectTransferModifier)).toHaveLength(1);
    expect(outgoing.getHeldItems().filter(m => m instanceof SwitchEffectTransferModifier)).toHaveLength(equipped ? 1 : 0);
    expect(holder(0).getHeldItems()).toHaveLength(0);
  });

  it("retains enemy Quick Claw rolls", async () => {
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    game.scene.currentBattle.enemyParty.push(enemy);
    await game.scene.addEnemyModifier(new BypassSpeedChanceModifier(modifierTypes.QUICK_CLAW(), enemy.id), true);
    vi.spyOn(enemy, "isActive").mockReturnValue(true);
    vi.spyOn(enemy, "randBattleSeedInt").mockReturnValue(0);
    game.scene.currentBattle.turnCommands[enemy.getBattlerIndex()] = { command: Command.FIGHT };
    game.scene.setActivePlayerIndex(2);
    const phase = new TurnStartPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(enemy.getTag(BattlerTagType.BYPASS_SPEED)).toBeDefined();
  });

  it.each([false, true])("transfers stolen items between P3 and enemies (enemy steals: %s)", async enemySteals => {
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    game.scene.currentBattle.enemyParty.push(enemy);
    const target = enemySteals ? holder(2) : enemy;
    const user = enemySteals ? enemy : holder(2);
    const item = rock(target);
    if (enemySteals) {
      game.scene.getPlayerModifiers(2).push(item);
    } else {
      await game.scene.addEnemyModifier(item, true);
    }
    game.scene.setActivePlayerIndex(0);
    expect(new StealHeldItemChanceAttr(1).apply(user, target, allMoves[MoveId.THIEF], [])).toBe(true);
    expect(target.getHeldItems().find(m => m instanceof FieldEffectModifier)?.stackCount).toBe(1);
    expect(user.getHeldItems().find(m => m instanceof FieldEffectModifier)?.stackCount).toBe(1);
    expect(holder(0).getHeldItems()).toHaveLength(0);
  });

  it("consumes enemy berries without refreshing an unrelated player's inventory", async () => {
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    game.scene.currentBattle.enemyParty.push(enemy);
    const item = berry(enemy);
    await game.scene.addEnemyModifier(item, true);
    game.scene.setActivePlayerIndex(2);
    expect(new EatBerryAttr(false).apply(holder(0), enemy, allMoves[MoveId.TEATIME], [])).toBe(true);
    expect(enemy.getHeldItems()).not.toContain(item);
    expect(game.scene.updateModifiers).toHaveBeenCalledWith(false, undefined, undefined);
  });

  it("passes an enemy's Baton to its replacement, not a player's Pokemon", async () => {
    const outgoing = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    const incoming = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50, TrainerSlot.NONE);
    game.scene.currentBattle.enemyParty.push(outgoing, incoming);
    await game.scene.addEnemyModifier(baton(outgoing), true);
    game.scene.setActivePlayerIndex(2);
    const phase = new SwitchSummonPhase(SwitchType.BATON_PASS, 0, 1, false, false);
    // Stop presentation timers; item transfer and party swap run synchronously before them.
    vi.spyOn(game.scene.time, "delayedCall").mockReturnValue({} as Phaser.Time.TimerEvent);
    phase.switchAndSummon();
    expect(incoming.getHeldItems().filter(m => m instanceof SwitchEffectTransferModifier)).toHaveLength(1);
    expect(outgoing.getHeldItems()).toHaveLength(0);
    expect(holder(2).getHeldItems()).toHaveLength(0);
  });
});
