import type { PlayerIndex } from "#app/battle-scene";
import { BattleType } from "#enums/battle-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { PokemonMove } from "#moves/pokemon-move";
import { AbsoluteAvariceEncounter } from "#mystery-encounters/absolute-avarice-encounter";
import { BerriesAboundEncounter } from "#mystery-encounters/berries-abound-encounter";
import { ClowningAroundEncounter } from "#mystery-encounters/clowning-around-encounter";
import { DancingLessonsEncounter } from "#mystery-encounters/dancing-lessons-encounter";
import { FightOrFlightEncounter } from "#mystery-encounters/fight-or-flight-encounter";
import { FieryFalloutEncounter } from "#mystery-encounters/fiery-fallout-encounter";
import { SlumberingSnorlaxEncounter } from "#mystery-encounters/slumbering-snorlax-encounter";
import { TheStrongStuffEncounter } from "#mystery-encounters/the-strong-stuff-encounter";
import { TrashToTreasureEncounter } from "#mystery-encounters/trash-to-treasure-encounter";
import { UncommonBreedEncounter } from "#mystery-encounters/uncommon-breed-encounter";
import { DarkDealEncounter } from "#mystery-encounters/dark-deal-encounter";
import { GtsMalfunctionEncounter } from "#mystery-encounters/gts-malfunction-encounter";
import { TeleportingHijinksEncounter } from "#mystery-encounters/teleporting-hijinks-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { CommandPhase } from "#phases/command-phase";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { PrivateFightPhase, type PlannedFight } from "#phases/private-fight-phase";
import { TurnInitPhase, canPlanPrivateTurn } from "#phases/turn-init-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import type { PrivateTurnPick } from "#utils/private-turn";
import * as moveUtils from "#moves/move-utils";
import Phaser from "phaser";
import { beforeAll, expect, it, onTestFinished, vi } from "vitest";

let phaser: Phaser.Game;
beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
const templates = [ClowningAroundEncounter, TrashToTreasureEncounter, AbsoluteAvariceEncounter,
  BerriesAboundEncounter, DancingLessonsEncounter, FightOrFlightEncounter, FieryFalloutEncounter,
  SlumberingSnorlaxEncounter, TheStrongStuffEncounter, UncommonBreedEncounter,
  DarkDealEncounter, GtsMalfunctionEncounter, TeleportingHijinksEncounter];

async function setup(template: MysteryEncounter, count: 2 | 3 = 3,
  owners: PlayerIndex[] = [0, 1, 2].slice(0, count) as PlayerIndex[], ep = false) {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count, undefined, false, ep);
  const previousInputs = scene.uiInputs;
  scene.uiInputs = Object.create(previousInputs ?? null);
  onTestFinished(() => { scene.uiInputs = previousInputs; });
  scene.newBattle();
  scene.privateTurnSelection = true;
  scene.twoPlayerLocalInputSeat = 1;
  scene.currentBattle.battleType = BattleType.MYSTERY_ENCOUNTER;
  const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(template);
  event.encounterMode = MysteryEncounterMode.BOSS_BATTLE;
  scene.setMysteryEncounterBattlePlayerFieldOwners(owners);
  scene.currentBattle.double = owners.length > 1;
  scene.currentBattle.mysteryEncounterBattlerCount = owners.length;
  Object.defineProperties(scene.uiInputs, {
    privateFightSeats: { configurable: true, value: count },
    privateDeferredMovesEnabled: { configurable: true, value: true },
    privateEpSeats: { configurable: true, value: ep ? count + 1 : 0 },
    privateEpWildEncountersEnabled: { configurable: true, value: ep },
  });
  const actors = owners.map((owner, slot) => {
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 20);
    scene.getPlayerParty(owner).push(pokemon);
    pokemon.moveset = [new PokemonMove(MoveId.GROWTH), new PokemonMove(MoveId.TACKLE)];
    pokemon.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][slot];
    vi.spyOn(pokemon, "getFieldIndex").mockReturnValue(slot);
    vi.spyOn(pokemon, "isActive").mockReturnValue(true);
    vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
    scene.getPlayerPokeballCounts(owner)[PokeballType.POKEBALL] = 5;
    scene.getPlayerPokeballCounts(owner)[PokeballType.MASTER_BALL] = 1;
    return pokemon;
  });
  const enemies = owners.map((_, slot) => {
    const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 20, TrainerSlot.NONE);
    scene.getEnemyParty().push(enemy);
    enemy.moveset = [new PokemonMove(MoveId.GROWTH), new PokemonMove(MoveId.TACKLE)];
    enemy.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][slot];
    vi.spyOn(enemy, "getFieldIndex").mockReturnValue(slot);
    vi.spyOn(enemy, "isActive").mockReturnValue(true);
    vi.spyOn(enemy, "isOnField").mockReturnValue(true);
    return enemy;
  });
  vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  return { scene, event, actors, enemies };
}

it.each(templates.flatMap(template => [2, 3].flatMap(count => [false, true].map(ep => ({ template, count: count as 2 | 3, ep })))))(
  "routes event $template.encounterType combat privately with $count players (EP=$ep), but not its intro", async ({ template, count, ep }) => {
    const { scene, event } = await setup(template, count, undefined, ep);
    expect(canPlanPrivateTurn()).toBe(true);
    event.encounterMode = MysteryEncounterMode.WILD_BATTLE;
    expect(canPlanPrivateTurn()).toBe(true);
    for (const mode of [MysteryEncounterMode.DEFAULT, MysteryEncounterMode.NO_BATTLE, MysteryEncounterMode.TRAINER_BATTLE]) {
      event.encounterMode = mode;
      expect(canPlanPrivateTurn()).toBe(false);
    }
    event.encounterMode = MysteryEncounterMode.BOSS_BATTLE;
    scene.privateTurnSelection = false;
    expect(canPlanPrivateTurn()).toBe(false);
  },
);

it.each(templates.flatMap(template => [false, true].map(ep => ({ template, ep }))))(
  "retains capture and flee rules for event $template.encounterType while replaying private choices (EP=$ep)", async ({ template, ep }) => {
  const { scene, event, actors, enemies } = await setup(template, 3, undefined, ep);
  const capture = CommandPhase.getBallOptions(1, PokeballType.POKEBALL);
  expect(capture.targets.length > 0).toBe(event.catchAllowed);
  expect(!!CommandPhase.getRunBlock()).toBe(!event.fleeAllowed);
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  const picks: PrivateTurnPick[] = actors.map(p => ({ actor: p.id, slot: 0, move: MoveId.GROWTH, target: p.getBattlerIndex() }));
  const ball: PrivateTurnPick = { actor: actors[1].id, kind: "ball", ball: PokeballType.POKEBALL, targetId: enemies[1].id };
  if (event.catchAllowed) picks[1] = ball;
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[1]);
    const attemptedCapture = [...picks]; attemptedCapture[1] = ball;
    expect(review(attemptedCapture)).toBe(event.catchAllowed);
    expect(review(picks)).toBe(true);
    return picks;
  });
  const enemyPicks = enemies.map(p => ({ actor: p.id, slot: 0, move: MoveId.GROWTH, target: p.getBattlerIndex() }));
  scene.uiInputs.submitPrivateEpFight = vi.fn(async (key, pick, review) => {
    expect(key).toContain(`ep:wild-encounter:${template.encounterType}:`);
    expect(pick).toEqual([picks[1]]);
    const batch = [...picks.map(p => [p]), enemyPicks];
    const attemptedCapture = [...batch]; attemptedCapture[1] = [ball];
    expect(review(attemptedCapture)).toBe(event.catchAllowed);
    const forged = [...batch]; forged[3] = [{ ...ball, actor: enemies[0].id }, ...enemyPicks.slice(1)];
    expect(review(forged)).toBe(false);
    expect(review(batch)).toBe(true);
    return batch;
  });
  phase.start();
  if (event.catchAllowed) {
    phase.chooseBall(PokeballType.POKEBALL);
    const targetMenu = vi.mocked(scene.ui.setMode).mock.calls.findLast(call => call[0] === UiMode.TARGET_SELECT)!;
    (targetMenu[3] as (targets: number[]) => void)([enemies[1].getBattlerIndex()]);
  } else {
    expect(phase.chooseBall(PokeballType.POKEBALL)).toBe(false);
    expect(scene.uiInputs.submitPrivateFight).not.toHaveBeenCalled();
    expect(phase.chooseMove(0)).toBe(true);
  }
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  expect(plans.size).toBe(ep ? 6 : 3);
  if (event.catchAllowed) expect(plans.get(actors[1].id)).toEqual({ kind: "ball", ball: PokeballType.POKEBALL, target: enemies[1].getBattlerIndex() });
  else expect(plans.get(actors[1].id)).toMatchObject({ cursor: 0 });
  expect(scene.getPlayerPokeballCounts(1)[PokeballType.POKEBALL]).toBe(5);
  for (const actor of actors) {
    const replay = new CommandPhase(actor.getFieldIndex(), plans);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene.currentBattle.turnCommands[actor.getBattlerIndex()]?.command)
      .toBe(event.catchAllowed && actor === actors[1] ? Command.BALL : Command.FIGHT);
  }
  if (ep) for (const enemy of enemies) {
    const replay = new EnemyCommandPhase(enemy.getFieldIndex(), plans);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene.currentBattle.turnCommands[enemy.getBattlerIndex()]?.move?.move).toBe(MoveId.GROWTH);
  }
});

it.each([0, 1, 2] as const)("keeps a P2-only Garbodor fight private from seat %i", async seat => {
  const { scene, actors } = await setup(TrashToTreasureEncounter, 3, [1]);
  scene.twoPlayerLocalInputSeat = seat;
  expect(canPlanPrivateTurn()).toBe(true);
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  const picks: PrivateTurnPick[] = [{ kind: "autoFight", actor: -1 },
    { actor: actors[0].id, slot: 0, move: MoveId.GROWTH, target: actors[0].getBattlerIndex() }, { kind: "autoFight", actor: -3 }];
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[seat]);
    expect(review(picks)).toBe(true);
    return picks;
  });
  phase.start();
  if (seat === 1) phase.chooseMove(0);
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  expect([...plans.keys()]).toEqual([actors[0].id]);
});

it.each([
  { count: 2 as const, owners: [0, 1] },
  { count: 2 as const, owners: [1] },
  { count: 3 as const, owners: [0, 1, 2] },
  { count: 3 as const, owners: [1] },
  { count: 3 as const, owners: [2, 0] },
].flatMap(({ count, owners }) => [...Array.from({ length: count }, (_, i) => i as PlayerIndex), "ep" as const]
  .map(seat => ({ count, owners: owners as PlayerIndex[], seat }))))(
  "drafts EP wild events for $count players, owners $owners, local seat $seat", async ({ count, owners, seat }) => {
    const { scene, actors, enemies } = await setup(FightOrFlightEncounter, count, owners, true);
    scene.twoPlayerLocalInputSeat = seat;
    expect(canPlanPrivateTurn()).toBe(true);
    const playerPicks: PrivateTurnPick[][] = scene.getActivePlayerIndexes().map(owner => {
      const actor = actors[owners.indexOf(owner)];
      return [actor ? { actor: actor.id, slot: 0, move: MoveId.GROWTH, target: actor.getBattlerIndex() }
        : { kind: "autoFight", actor: -owner - 1 }];
    });
    const enemyPicks = enemies.map(enemy => ({ actor: enemy.id, slot: 0, move: MoveId.GROWTH, target: enemy.getBattlerIndex() }));
    const expected = [...playerPicks, enemyPicks];
    const plans = new Map<number, PlannedFight>();
    const phase = new PrivateFightPhase(plans);
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    const end = vi.spyOn(phase, "end").mockImplementation(() => {});
    scene.uiInputs.submitPrivateEpFight = vi.fn(async (key, pick, review) => {
      expect(key).toContain(`ep:wild-encounter:${FightOrFlightEncounter.encounterType}:${owners.join(",")}:`);
      expect(pick).toEqual(expected[seat === "ep" ? count : seat]);
      expect(review(expected.slice(1))).toBe(false);
      const swapped = [...expected]; [swapped[0], swapped[count]] = [swapped[count], swapped[0]];
      expect(review(swapped)).toBe(false);
      for (const owner of scene.getActivePlayerIndexes().filter(p => !owners.includes(p))) {
        const forged = [...expected]; forged[owner] = playerPicks[owners[0]];
        expect(review(forged)).toBe(false);
        forged[owner] = [{ kind: "autoFight", actor: -100 }];
        expect(review(forged)).toBe(false);
      }
      expect(review(expected)).toBe(true);
      return expected;
    });
    phase.start();
    if (seat === "ep") for (const enemy of enemies) {
      await vi.waitFor(() => expect(phase.getPokemon()).toBe(enemy));
      expect(phase.chooseBall(PokeballType.POKEBALL)).toBe(false);
      expect(phase.handleMedicineCommand("POTION", enemy.id)).toBe(false);
      expect(phase.chooseSwitch(actors[0].id, false)).toBe(false);
      expect(phase.chooseMove(0)).toBe(true);
    }
    else if (owners.includes(seat)) {
      expect(phase.getPokemon()).toBe(actors[owners.indexOf(seat)]);
      expect(phase.chooseMove(0)).toBe(true);
    }
    await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
    expect([...plans.keys()]).toEqual([...scene.getActivePlayerIndexes().flatMap(owner =>
      actors.filter(p => scene.getPlayerIndexForPokemon(p) === owner).map(p => p.id)), ...enemies.map(p => p.id)]);
    for (const enemy of enemies) {
      const replay = new EnemyCommandPhase(enemy.getFieldIndex(), plans);
      vi.spyOn(replay, "end").mockImplementation(() => {});
      replay.start();
      expect(scene.currentBattle.turnCommands[enemy.getBattlerIndex()]?.move?.move).toBe(MoveId.GROWTH);
    }
  },
);

it.each(["capability", "deferred", "turn-hook", "faint-hook", "skip-turns", "skip-input", "enemy-side-player", "unaudited", "duplicate-owner"])(
  "keeps unsupported EP wild event state sequential: %s", async reason => {
    const { scene, event } = await setup(ClowningAroundEncounter, 3, undefined, true);
    expect(canPlanPrivateTurn()).toBe(true);
    switch (reason) {
      case "capability":
        Object.defineProperty(scene.uiInputs, "privateEpWildEncountersEnabled", { configurable: true, value: false });
        Object.defineProperty(scene.uiInputs, "privateEpTrainerEncountersEnabled", { configurable: true, value: true });
        break;
      case "deferred": Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { configurable: true, value: false }); break;
      case "turn-hook": event.onTurnStart = () => false; break;
      case "faint-hook": event.onPokemonFaint = () => false; break;
      case "skip-turns": event.skipEnemyBattleTurns = true; break;
      case "skip-input": event.skipToFightInput = true; break;
      case "enemy-side-player": scene.currentBattle.mysteryEncounterEnemySidePlayerIndexes = [1]; break;
      case "unaudited": event.encounterType = MysteryEncounterType.MYSTERIOUS_CHEST; break;
      case "duplicate-owner": scene.setMysteryEncounterBattlePlayerFieldOwners([1], true); break;
    }
    expect(canPlanPrivateTurn()).toBe(false);
  },
);

it.each([ClowningAroundEncounter, TrashToTreasureEncounter].flatMap(template => [false, true].map(ep => ({ template, ep }))))(
  "queues opening effects and cleanup before any private choices ($template.encounterType, EP=$ep)", async ({ template, ep }) => {
  const { scene, event, actors, enemies } = await setup(template, 3, undefined, ep);
  const moves = template === ClowningAroundEncounter ? [MoveId.ROLE_PLAY, MoveId.TAUNT] : [MoveId.TOXIC, MoveId.STOCKPILE];
  event.startOfBattleEffects = moves.map(move => ({ sourcePokemon: enemies[0], targets: [actors[0].getBattlerIndex()],
    move: new PokemonMove(move), useMode: MoveUseMode.IGNORE_PP }));
  event.startOfBattleEffectsComplete = false;
  const queue = vi.spyOn(scene.phaseManager, "pushNew").mockImplementation(() => undefined);
  const phase = new TurnInitPhase();
  vi.spyOn(phase, "end").mockImplementation(() => {});
  await phase.start();
  const names = queue.mock.calls.map(call => call[0]);
  expect(names.slice(0, 4)).toEqual(["MovePhase", "MovePhase", "MysteryEncounterBattleStartCleanupPhase", "PrivateFightPhase"]);
  expect(names.indexOf("CommandPhase")).toBeGreaterThan(names.indexOf("PrivateFightPhase"));
  expect(event.startOfBattleEffectsComplete).toBe(true);
  queue.mockClear();
  await phase.start();
  expect(queue.mock.calls.some(call => call[0] === "MovePhase")).toBe(false);
});

it("respects Taunt and trapping after the opening effects", async () => {
  const { scene, actors, enemies } = await setup(ClowningAroundEncounter, 2);
  actors[1].addTag(BattlerTagType.TAUNT, 3, MoveId.TAUNT, enemies[0].id);
  vi.spyOn(actors[1], "isTrapped").mockReturnValue(true);
  const reserve = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
  scene.getPlayerParty(1).push(reserve);
  const phase = new PrivateFightPhase(new Map());
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  vi.spyOn(phase, "end").mockImplementation(() => {});
  scene.uiInputs.submitPrivateFight = vi.fn();
  phase.start();
  expect(actors[1].trySelectMove(0)[0]).toBe(false);
  expect(phase.chooseMove(0)).toBe(false);
  expect(phase.chooseSwitch(reserve.id, false)).toBe(false);
  expect(scene.uiInputs.submitPrivateFight).not.toHaveBeenCalled();
});

it("keeps usable moves with no reachable target private on uneven encounter fields", async () => {
  const { scene, actors } = await setup(TrashToTreasureEncounter);
  for (const actor of actors) actor.moveset = [new PokemonMove(MoveId.TACKLE)];
  vi.spyOn(moveUtils, "getMoveTargets").mockReturnValue({ targets: [], multiple: false });
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  const picks = actors.map(actor => ({ actor: actor.id, slot: 0, move: MoveId.TACKLE, target: null }));
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[1]);
    expect(review(picks)).toBe(true);
    return picks;
  });
  phase.start();
  expect(end).not.toHaveBeenCalled();
  expect(phase.chooseMove(0)).toBe(true);
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  for (const actor of actors) expect(plans.get(actor.id)).toMatchObject({ cursor: 0, targets: [] });
});

it.each(([0, 1, 2] as const).flatMap(seat => [false, true].map(ep => ({ seat, ep }))))(
  "uses current GTS team ownership rather than original custody for seat $seat (EP=$ep)", async ({ seat, ep }) => {
  const { scene, actors, enemies } = await setup(GtsMalfunctionEncounter, 3, undefined, ep);
  scene.twoPlayerLocalInputSeat = seat;
  const traded = [actors[2], actors[0], actors[1]];
  for (const owner of scene.getActivePlayerIndexes()) {
    const pokemon = traded[owner];
    pokemon.gtsMalfunctionOriginalPlayerIndex = actors.indexOf(pokemon) as PlayerIndex;
    scene.getPlayerParty(owner).splice(0, Infinity, pokemon);
    vi.mocked(pokemon.getFieldIndex).mockReturnValue(owner);
  }
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  const picks = traded.map(actor => ({ actor: actor.id, slot: 0, move: MoveId.GROWTH, target: actor.getBattlerIndex() }));
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[seat]);
    expect(review([picks[1], picks[2], picks[0]])).toBe(false);
    expect(review(picks)).toBe(true);
    return picks;
  });
  scene.uiInputs.submitPrivateEpFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual([picks[seat]]);
    const enemyPicks = enemies.map(p => ({ actor: p.id, slot: 0, move: MoveId.GROWTH, target: p.getBattlerIndex() }));
    expect(review([[picks[1]], [picks[2]], [picks[0]], enemyPicks])).toBe(false);
    const batch = [...picks.map(p => [p]), enemyPicks];
    expect(review(batch)).toBe(true);
    return batch;
  });
  phase.start();
  expect(phase.getPokemon()).toBe(traded[seat]);
  phase.chooseMove(0);
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  for (const owner of scene.getActivePlayerIndexes()) {
    const replay = new CommandPhase(owner, plans);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene.activePlayerIndex).toBe(owner);
    expect(scene.currentBattle.turnCommands[traded[owner].getBattlerIndex()]?.move?.move).toBe(MoveId.GROWTH);
  }
});

it("keeps boss shields, solo Clowning doubles, EP, Vs and unaudited events unchanged", async () => {
  const { scene, event, enemies } = await setup(BerriesAboundEncounter);
  for (const enemy of enemies) {
    vi.spyOn(enemy, "isBoss").mockReturnValue(true);
    enemy.bossSegmentIndex = 2;
  }
  expect(CommandPhase.getBallOptions(1, PokeballType.POKEBALL).targets).toEqual([]);
  expect(CommandPhase.getBallOptions(1, PokeballType.MASTER_BALL).targets).toHaveLength(3);
  for (const type of [MysteryEncounterType.MYSTERIOUS_CHEST, MysteryEncounterType.LEGENDARY_CONFLICT,
    MysteryEncounterType.FUN_AND_GAMES, MysteryEncounterType.SAFARI_ZONE]) {
    event.encounterType = type;
    expect(canPlanPrivateTurn()).toBe(false);
  }
  event.encounterType = MysteryEncounterType.CLOWNING_AROUND;
  scene.setMysteryEncounterBattlePlayerFieldOwners([1], true);
  expect(canPlanPrivateTurn()).toBe(false);
  scene.setMysteryEncounterBattlePlayerFieldOwners([0, 1, 2]);
  scene.twoPlayerEnemyPlayerMode = true;
  expect(canPlanPrivateTurn()).toBe(false);
  scene.twoPlayerEnemyPlayerMode = false;
  scene.twoPlayerVsMode = true;
  expect(canPlanPrivateTurn()).toBe(false);
});
