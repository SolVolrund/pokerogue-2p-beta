import { Battle } from "#app/battle";
import type { PlayerIndex } from "#app/battle-scene";
import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { FieldPosition } from "#enums/field-position";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { EonFluteModifier } from "#modifiers/modifier";
import { FightOrFlightEncounter } from "#mystery-encounters/fight-or-flight-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { EncounterPhase } from "#phases/encounter-phase";
import { MysteryEncounterBattlePhase, PostMysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import { NextEncounterPhase } from "#phases/next-encounter-phase";
import { SummonPhase } from "#phases/summon-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Shared mystery encounter battle cleanup", () => {
  let phaser: Phaser.Game;
  let game: GameManager;

  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    game.override.ability(AbilityId.BALL_FETCH);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.currentBattle = new Battle(scene.gameMode, { waveIndex: 56, battleType: BattleType.MYSTERY_ENCOUNTER, double: true });
    scene.currentBattle.mysteryEncounter = new MysteryEncounter(FightOrFlightEncounter);
    scene.currentBattle.mysteryEncounter.dialogue = { ...scene.currentBattle.mysteryEncounter.dialogue, outro: [] };
    scene.currentBattle.mysteryEncounter.encounterMode = MysteryEncounterMode.BOSS_BATTLE;
    scene.currentBattle.mysteryEncounterBattleStarted = true;
    for (const owner of [0, 1, 2] as const) {
      for (let i = 0; i < 2; i++) {
        scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.GRANBULL), 50));
      }
    }
    scene.setMysteryEncounterBattlePlayerFieldOwners([0, 2]);
    vi.spyOn(scene, "triggerPokemonFormChange").mockReturnValue(false);
    vi.spyOn(scene, "trySpreadPokerus").mockImplementation(() => {});
    vi.spyOn(scene, "isNewBiome").mockReturnValue(false);
    vi.spyOn(scene.arena, "resetArenaEffects").mockImplementation(() => {});
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  const lead = (owner: PlayerIndex) => game.scene.getPlayerParty(owner)[0];
  function finishEvent() {
    const phase = new PostMysteryEncounterPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.continueEncounter();
  }
  function enterWildWave() {
    const previous = game.scene.currentBattle;
    game.scene.currentBattle = new Battle(game.scene.gameMode, { waveIndex: 57, battleType: BattleType.WILD, double: true });
    game.scene["doPostBattleCleanup"](previous, game.scene.getMaxExpLevel());
  }

  it("marks actual battle entry, not merely displaying event choices", () => {
    game.scene.currentBattle.mysteryEncounterBattleStarted = false;
    const phase = new MysteryEncounterBattlePhase();
    vi.spyOn(phase as unknown as { doMysteryEncounterBattle(): void }, "doMysteryEncounterBattle").mockImplementation(() => {});
    phase.start();
    expect(game.scene.currentBattle.mysteryEncounterBattleStarted).toBe(true);
  });

  it.each([false, true])("recalls P3 by identity before restoring P2's slot (EP=%s)", ep => {
    game.scene.twoPlayerEnemyPlayerMode = ep;
    game.scene.field.add([lead(0), lead(2)]);
    lead(2).fieldPosition = FieldPosition.RIGHT;
    const oldOwners: PlayerIndex[][] = [];
    const originalLeave = lead(2).leaveField.bind(lead(2));
    vi.spyOn(lead(2), "leaveField").mockImplementation((...args) => {
      oldOwners.push([...game.scene.getPlayerFieldOwners()]);
      originalLeave(...args);
    });
    const nonparticipant = vi.spyOn(lead(1), "leaveField");
    const hp = [lead(0).hp, lead(1).hp, lead(2).hp];
    const queue = vi.spyOn(game.scene.phaseManager, "pushNew");
    finishEvent();
    expect(oldOwners).toEqual([[0, 2]]);
    expect(nonparticipant).not.toHaveBeenCalled();
    expect(game.scene.getPlayerFieldOwners()).toEqual([0, 1, 2]);
    expect([lead(0).isOnField(), lead(1).isOnField(), lead(2).isOnField()]).toEqual([false, false, false]);
    expect([lead(0).hp, lead(1).hp, lead(2).hp]).toEqual(hp);
    expect(queue).toHaveBeenCalledWith("NewBattlePhase");
    expect(queue.mock.calls.some(call => call[0] === "ReturnPhase")).toBe(false);
    finishEvent();
    expect(lead(2).leaveField).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("restores normal summons after P1 is wiped out (revived=%s)", async revived => {
    game.scene.getPlayerParty(0).forEach(p => { p.hp = 0; });
    if (revived) {
      const target = game.scene.getPlayerParty(0)[1];
      const type = modifierTypes.PARTNER_REVIVE();
      expect(game.scene.addModifier(type.newModifier(target), true, false, false, true, undefined, 0)).toBe(true);
    }
    game.scene.field.add(lead(2));
    finishEvent();
    enterWildWave();
    const queue = vi.spyOn(game.scene.phaseManager, "pushNew");
    queue.mockClear();
    new EncounterPhase().end();
    const summons = queue.mock.calls.filter(call => call[0] === "SummonPhase").map(call => call[1]);
    expect(summons).toEqual(revived ? [0, 1, 2] : [1, 2]);
    expect(new SummonPhase(2).getPokemon()).toBe(lead(2));
    const summon = new SummonPhase(2);
    const end = vi.spyOn(summon, "end").mockImplementation(() => {});
    summon.summonWild();
    expect(lead(2).fieldPosition).toBe(FieldPosition.CENTER);
    await vi.waitFor(() => expect(end).toHaveBeenCalled());
    expect(lead(2).isActive(true)).toBe(true);
  });

  it("resets every party at the battle boundary without removing held items or restoring HP", () => {
    const parties = game.scene.getActivePlayerIndexes().flatMap(owner => game.scene.getPlayerParty(owner));
    const resets = parties.map(p => vi.spyOn(p, "resetBattleAndWaveData"));
    const teras = parties.map(p => vi.spyOn(p, "resetTera"));
    lead(0).hp = 0;
    const item = modifierTypes.FLAME_ORB().newModifier(lead(0))!;
    game.scene.getPlayerModifiers(0).push(item);
    game.scene.setActivePlayerIndex(2);
    finishEvent();
    enterWildWave();
    expect(game.scene.arena.resetArenaEffects).toHaveBeenCalledOnce();
    resets.forEach(reset => expect(reset).toHaveBeenCalledOnce());
    teras.forEach(reset => expect(reset).toHaveBeenCalledOnce());
    expect(lead(0).hp).toBe(0);
    expect(game.scene.getPlayerModifiers(0)).toContain(item);
  });

  it("resets every player's wave data on ordinary wild transitions", () => {
    const resets = game.scene.getActivePlayerIndexes().flatMap(owner => game.scene.getPlayerParty(owner))
      .map(p => vi.spyOn(p, "resetWaveData"));
    game.scene.setActivePlayerIndex(2);
    const phase = new NextEncounterPhase();
    phase["doEncounter"]();
    resets.forEach(reset => expect(reset).toHaveBeenCalledOnce());
  });

  it("preserves non-battle events' field state and ordinary wild-wave reset behavior", () => {
    game.scene.currentBattle.mysteryEncounterBattleStarted = false;
    game.scene.currentBattle.mysteryEncounter!.encounterMode = MysteryEncounterMode.NO_BATTLE;
    game.scene.clearMysteryEncounterBattlePlayerFieldOwners();
    game.scene.field.add(lead(0));
    const leave = vi.spyOn(lead(0), "leaveField");
    finishEvent();
    enterWildWave();
    expect(leave).not.toHaveBeenCalled();
    expect(game.scene.arena.resetArenaEffects).not.toHaveBeenCalled();
  });

  it.each([1, 2] as const)("cleans up battles with %i player(s)", count => {
    game.scene.configureTwoPlayerMode(count > 1, 6, false, count);
    const owners = game.scene.getActivePlayerIndexes();
    game.scene.setMysteryEncounterBattlePlayerFieldOwners(owners);
    game.scene.field.add(owners.map(lead));
    finishEvent();
    enterWildWave();
    expect(game.scene.getPlayerFieldOwners()).toEqual(owners);
    owners.forEach(owner => expect(lead(owner).isOnField()).toBe(false));
    expect(game.scene.arena.resetArenaEffects).toHaveBeenCalledOnce();
  });

  it("recalls both Pokemon in a single-owner double trial before restoring the other players", () => {
    game.scene.setMysteryEncounterBattlePlayerFieldOwners([2], true);
    const party = game.scene.getPlayerParty(2);
    game.scene.field.add(party);
    finishEvent();
    expect(party.every(p => !p.isOnField())).toBe(true);
    expect(game.scene.currentBattle.mysteryEncounterSoloPlayerIndex).toBeUndefined();
    expect(game.scene.getPlayerFieldOwners()).toEqual([0, 1, 2]);
  });

  it("retains temporary helpers while removing them from the old field", () => {
    game.scene.getPlayerParty(0).forEach(p => { p.hp = 0; });
    game.scene.getPlayerModifiers(0).push(new EonFluteModifier(modifierTypes.EON_FLUTE()));
    const guest = game.scene.createEonFluteGuest(0);
    game.scene.field.add(guest);
    finishEvent();
    enterWildWave();
    expect(game.scene.getEonFluteGuest(0)).toBe(guest);
    expect(guest.isOnField()).toBe(false);
    expect(new SummonPhase(0).getPokemon()).toBe(lead(0));
    expect(game.scene.getPlayerPokemonForFieldSlot(0)).toBe(guest);
  });
});
