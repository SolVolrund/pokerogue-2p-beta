import type { PlayerIndex } from "#app/battle-scene";
import { BattleType } from "#enums/battle-type";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { PokeballType } from "#enums/pokeball";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { UiMode } from "#enums/ui-mode";
import { Trainer } from "#field/trainer";
import { PokemonMove } from "#moves/pokemon-move";
import { ATrainersTestEncounter } from "#mystery-encounters/a-trainers-test-encounter";
import { BugTypeSuperfanEncounter } from "#mystery-encounters/bug-type-superfan-encounter";
import { ChefsOnVacationEncounter } from "#mystery-encounters/chefs-on-vacation-encounter";
import { MysteriousChallengersEncounter } from "#mystery-encounters/mysterious-challengers-encounter";
import { PalletExhibitionEncounter } from "#mystery-encounters/pallet-exhibition-encounter";
import { DejaVuEncounter } from "#mystery-encounters/deja-vu-encounter";
import { WeirdDreamEncounter } from "#mystery-encounters/weird-dream-encounter";
import { LifeIsWonderfulEncounter } from "#mystery-encounters/life-is-wonderful-encounter";
import { JollyRocketEncounter } from "#mystery-encounters/jolly-rocket-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { CommandPhase } from "#phases/command-phase";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { PrivateFightPhase, PrivatePauseMenuPhase, type PlannedFight } from "#phases/private-fight-phase";
import { canPlanPrivateTurn } from "#phases/turn-init-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { isPrivateTurnPick, type PrivateTurnPick } from "#utils/private-turn";
import Phaser from "phaser";
import { beforeAll, expect, it, vi } from "vitest";

let phaser: Phaser.Game;
beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });

const templates = [ATrainersTestEncounter, BugTypeSuperfanEncounter, ChefsOnVacationEncounter,
  MysteriousChallengersEncounter, PalletExhibitionEncounter, DejaVuEncounter, WeirdDreamEncounter, LifeIsWonderfulEncounter, JollyRocketEncounter];

async function setup(count: 2 | 3, template = ATrainersTestEncounter, ep = false) {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count);
  scene.twoPlayerEnemyPlayerMode = ep;
  scene.newBattle();
  scene.privateTurnSelection = true;
  scene.currentBattle.battleType = BattleType.MYSTERY_ENCOUNTER;
  scene.currentBattle.mysteryEncounter = new MysteryEncounter(template);
  scene.currentBattle.mysteryEncounter.encounterMode = MysteryEncounterMode.TRAINER_BATTLE;
  scene.currentBattle.trainer = new Trainer(TrainerType.BROCK, TrainerVariant.DEFAULT);
  Object.defineProperties(scene.uiInputs, {
    privateFightSeats: { configurable: true, value: count },
    privateTrainerFightsEnabled: { configurable: true, value: true },
    privateDeferredMovesEnabled: { configurable: true, value: true },
    privateEpSeats: { configurable: true, value: ep ? count + 1 : 0 },
    privateEpTrainerEncountersEnabled: { configurable: true, value: ep },
  });
  return scene;
}

it.each(templates.flatMap(template => [2, 3].flatMap(count => [false, true].map(ep => ({ template, count: count as 2 | 3, ep })))))(
  "enables trainer event $template.encounterType with $count seats (EP=$ep), without enabling its intro or wild mode", async ({ template, count, ep }) => {
    const scene = await setup(count, template, ep);
    expect(canPlanPrivateTurn()).toBe(true);
    scene.currentBattle.mysteryEncounter!.encounterMode = MysteryEncounterMode.DEFAULT;
    expect(canPlanPrivateTurn()).toBe(false);
    scene.currentBattle.mysteryEncounter!.encounterMode = MysteryEncounterMode.WILD_BATTLE;
    expect(canPlanPrivateTurn()).toBe(false);
    scene.currentBattle.mysteryEncounter!.encounterMode = MysteryEncounterMode.TRAINER_BATTLE;
    scene.setMysteryEncounterBattlePlayerFieldOwners([1]);
    scene.currentBattle.double = false;
    expect(canPlanPrivateTurn()).toBe(true);
    scene.privateTurnSelection = false;
    expect(canPlanPrivateTurn()).toBe(false);
  },
);

it("keeps scripted events, EP, duplicate lanes, and incompatible transports out", async () => {
  const scene = await setup(3);
  const event = scene.currentBattle.mysteryEncounter!;
  for (const type of [MysteryEncounterType.THE_WINSTRATE_CHALLENGE, MysteryEncounterType.POKE_POACHERS,
    MysteryEncounterType.FUN_AND_GAMES, MysteryEncounterType.MYSTERIOUS_CHEST, MysteryEncounterType.LEGENDARY_CONFLICT,
    MysteryEncounterType.THE_EXPERT_POKEMON_BREEDER, MysteryEncounterType.TRAINING_SESSION,
    MysteryEncounterType.SAFARI_ZONE, MysteryEncounterType.GAME_CORNER]) {
    event.encounterType = type;
    for (const mode of [MysteryEncounterMode.TRAINER_BATTLE, MysteryEncounterMode.WILD_BATTLE, MysteryEncounterMode.BOSS_BATTLE]) {
      event.encounterMode = mode;
      expect(canPlanPrivateTurn()).toBe(false);
    }
  }
  event.encounterType = MysteryEncounterType.A_TRAINERS_TEST;
  event.encounterMode = MysteryEncounterMode.TRAINER_BATTLE;
  event.onTurnStart = () => false;
  expect(canPlanPrivateTurn()).toBe(false);
  event.onTurnStart = undefined;
  scene.twoPlayerEnemyPlayerMode = true;
  expect(canPlanPrivateTurn()).toBe(false);
  scene.twoPlayerEnemyPlayerMode = false;
  scene.setMysteryEncounterBattlePlayerFieldOwners([1], true);
  expect(canPlanPrivateTurn()).toBe(false);
  scene.setMysteryEncounterBattlePlayerFieldOwners([1]);
  Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { configurable: true, value: false });
  expect(canPlanPrivateTurn()).toBe(false);
  Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { configurable: true, value: true });
  Object.defineProperty(scene.uiInputs, "privateTrainerFightsEnabled", { configurable: true, value: false });
  expect(canPlanPrivateTurn()).toBe(false);
});

it.each(["capability", "deferred", "turn-hook", "faint-hook", "skip-enemy", "skip-input", "missing-trainer", "duplicate-owner", "player-enemy"])(
  "keeps EP trainer events sequential for %s", async reason => {
    const scene = await setup(3, PalletExhibitionEncounter, true);
    expect(canPlanPrivateTurn()).toBe(true);
    const event = scene.currentBattle.mysteryEncounter!;
    switch (reason) {
      case "capability": Object.defineProperty(scene.uiInputs, "privateEpTrainerEncountersEnabled", { value: false }); break;
      case "deferred": Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { value: false }); break;
      case "turn-hook": event.onTurnStart = () => false; break;
      case "faint-hook": event.onPokemonFaint = () => false; break;
      case "skip-enemy": event.skipEnemyBattleTurns = true; break;
      case "skip-input": event.skipToFightInput = true; break;
      case "missing-trainer": scene.currentBattle.trainer = null; break;
      case "duplicate-owner": scene.setMysteryEncounterBattlePlayerFieldOwners([1], true); break;
      case "player-enemy": scene.currentBattle.mysteryEncounterEnemySidePlayerIndexes = [1]; break;
    }
    expect(canPlanPrivateTurn()).toBe(false);
  },
);

const rosters: { count: 2 | 3; owners: PlayerIndex[]; fieldOwners?: PlayerIndex[]; template?: MysteryEncounter }[] = [
  { count: 2, owners: [0, 1] }, { count: 2, owners: [1] },
  { count: 3, owners: [0, 1, 2] }, { count: 3, owners: [1, 2] }, { count: 3, owners: [1] },
  { count: 3, owners: [2, 0] },
  { count: 3, owners: [1, 2], fieldOwners: [0, 1, 2] },
  ...[DejaVuEncounter, WeirdDreamEncounter, LifeIsWonderfulEncounter, JollyRocketEncounter].flatMap(template => [
    { count: 3 as const, owners: [0, 1, 2] as PlayerIndex[], template },
    { count: 3 as const, owners: [1] as PlayerIndex[], template },
  ]),
];
it.each(rosters.flatMap(config => [false, true].flatMap(ep =>
  [...Array.from({ length: config.count }, (_, seat) => seat as PlayerIndex), ...(ep ? ["ep" as const] : [])]
    .map(seat => ({ ...config, seat, ep })))))(
  "drafts and replays only fighters $owners in a $count-player lobby from seat $seat (EP=$ep)", async ({ count, owners, fieldOwners = owners, seat, ep, template = ATrainersTestEncounter }) => {
    const scene = await setup(count, template, ep);
    scene.twoPlayerLocalInputSeat = seat;
    scene.setMysteryEncounterBattlePlayerFieldOwners(fieldOwners);
    scene.currentBattle.double = fieldOwners.length > 1;
    const actors = owners.map(owner => {
      const fieldIndex = fieldOwners.indexOf(owner);
      const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 20);
      scene.getPlayerParty(owner).push(pokemon);
      pokemon.moveset = [new PokemonMove(MoveId.GROWTH)];
      pokemon.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][fieldIndex];
      vi.spyOn(pokemon, "getFieldIndex").mockReturnValue(fieldIndex);
      vi.spyOn(pokemon, "isActive").mockReturnValue(true);
      vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
      return pokemon;
    });
    for (const owner of fieldOwners.filter(owner => !owners.includes(owner))) {
      const fainted = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 20);
      scene.getPlayerParty(owner).push(fainted);
      fainted.hp = 0;
      vi.spyOn(fainted, "isActive").mockReturnValue(false);
    }
    const enemies = Array.from({ length: ep ? fieldOwners.length : 1 }, (_, i) => {
      const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 20, TrainerSlot.TRAINER);
      scene.getEnemyParty().push(enemy);
      enemy.moveset = [new PokemonMove(MoveId.GROWTH)];
      enemy.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][i];
      vi.spyOn(enemy, "isActive").mockReturnValue(true);
      vi.spyOn(enemy, "isOnField").mockReturnValue(true);
      return enemy;
    });
    expect(CommandPhase.getBallOptions(actors[0].getFieldIndex(), PokeballType.POKEBALL).targets).toEqual([]);
    expect(CommandPhase.getRunBlock()).toBeTruthy();
    const expected: PrivateTurnPick[] = scene.getActivePlayerIndexes().map(owner => {
      const actor = actors[owners.indexOf(owner)];
      return actor ? { actor: actor.id, slot: 0, move: MoveId.GROWTH, target: actor.getBattlerIndex() }
        : { kind: "autoFight", actor: -owner - 1 };
    });
    expect(expected.every(isPrivateTurnPick)).toBe(true);
    const plans = new Map<number, PlannedFight>();
    const phase = new PrivateFightPhase(plans);
    const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    const end = vi.spyOn(phase, "end").mockImplementation(() => {});
    scene.uiInputs.beginPrivateDraft = vi.fn();
    scene.uiInputs.submitPrivateFight = vi.fn(async (key, pick, review) => {
      expect(key).toContain(`encounter:${template.encounterType}:${fieldOwners.join(",")}:`);
      expect(pick).toEqual(typeof seat === "number" ? expected[seat] : undefined);
      expect(review(expected.slice(1))).toBe(false);
      const wrongSeat = expected.map(p => ({ ...p }));
      [wrongSeat[0], wrongSeat[1]] = [wrongSeat[1], wrongSeat[0]];
      expect(review(wrongSeat)).toBe(false);
      for (const owner of scene.getActivePlayerIndexes().filter(owner => !owners.includes(owner))) {
        const forged = [...expected];
        forged[owner] = expected[owners[0]];
        expect(review(forged)).toBe(false);
      }
      expect(review(expected)).toBe(true);
      return expected;
    });
    const enemyPicks = enemies.map(enemy => ({ actor: enemy.id, slot: 0, move: MoveId.GROWTH, target: enemy.getBattlerIndex() }));
    scene.uiInputs.submitPrivateEpFight = vi.fn(async (key, picks, review) => {
      expect(key).toContain(`ep:encounter:${template.encounterType}:${fieldOwners.join(",")}:`);
      expect(picks).toEqual(seat === "ep" ? enemyPicks : [expected[seat]]);
      const batch = [...expected.map(p => [p]), enemyPicks];
      expect(review(batch.slice(1))).toBe(false);
      const swapped = [...batch];
      [swapped[0], swapped[count]] = [swapped[count], swapped[0]];
      expect(review(swapped)).toBe(false);
      for (const owner of scene.getActivePlayerIndexes().filter(owner => !owners.includes(owner))) {
        const forged = [...batch];
        forged[owner] = [expected[owners[0]]];
        expect(review(forged)).toBe(false);
        forged[owner] = [];
        expect(review(forged)).toBe(false);
        forged[owner] = [{ kind: "autoFight", actor: -100 }];
        expect(review(forged)).toBe(false);
      }
      expect(review(batch)).toBe(true);
      return batch;
    });
    phase.start();
    if (seat === "ep") {
      for (const enemy of enemies) {
        await vi.waitFor(() => expect(phase.getPokemon()).toBe(enemy));
        expect(phase.chooseMove(0)).toBe(true);
      }
    } else if (owners.includes(seat)) {
      expect(scene.ui.setMode).toHaveBeenCalledWith(UiMode.COMMAND, fieldOwners.indexOf(seat));
      expect(phase.chooseMove(0)).toBe(true);
    }
    await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
    expect(plans.size).toBe(owners.length + (ep ? enemies.length : 0));
    for (const actor of actors) {
      const command = new CommandPhase(actor.getFieldIndex(), plans);
      vi.spyOn(command, "end").mockImplementation(() => {});
      command.start();
      expect(scene.currentBattle.turnCommands[actor.getBattlerIndex()]?.move?.move).toBe(MoveId.GROWTH);
    }
    if (ep) for (const [i, enemy] of enemies.entries()) {
      const command = new EnemyCommandPhase(i, plans);
      current.mockReturnValue(command);
      vi.spyOn(command, "end").mockImplementation(() => {});
      command.start();
      expect(scene.currentBattle.turnCommands[enemy.getBattlerIndex()]?.move?.move).toBe(MoveId.GROWTH);
    }
    expect(Object.values(scene.currentBattle.turnCommands).filter(Boolean)).toHaveLength(owners.length + (ep ? enemies.length : 0));
  },
);

it("allows a spectator to pause and resumes the private draft without changing field ownership", async () => {
  const scene = await setup(3);
  scene.setMysteryEncounterBattlePlayerFieldOwners([1]);
  scene.twoPlayerLocalInputSeat = 0;
  vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  const queue = vi.spyOn(scene.phaseManager, "unshiftNew").mockImplementation(() => undefined);
  const phase = new PrivatePauseMenuPhase(0, new Map(), 1, 0);
  vi.spyOn(phase, "end").mockImplementation(() => {});
  phase.start();
  await phase.resume();
  expect(scene.getPlayerFieldOwners()).toEqual([1]);
  expect(queue).toHaveBeenCalledWith("PrivateFightPhase", expect.any(Map), 1);
  expect(canPlanPrivateTurn()).toBe(true);
});
