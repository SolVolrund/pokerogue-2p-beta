import { Battle } from "#app/battle";
import { BattleType } from "#enums/battle-type";
import { Command } from "#enums/command";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { PokemonMove } from "#moves/pokemon-move";
import { CommandPhase } from "#phases/command-phase";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { PrivateFightPhase, type PlannedFight } from "#phases/private-fight-phase";
import { canPlanPrivateTurn, TurnInitPhase } from "#phases/turn-init-phase";
import { TurnStartPhase } from "#phases/turn-start-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, expect, it, onTestFinished, vi } from "vitest";

let phaser: Phaser.Game;
beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });

async function setup(count: 2 | 3, species = SpeciesId.ARCEUS, waveIndex = 200, multiEnemy = false) {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count);
  scene.twoPlayerLocalInputSeat = count === 2 ? 1 : 2;
  scene.privateTurnSelection = true;
  scene.currentBattle = new Battle(scene.gameMode, { waveIndex, battleType: BattleType.WILD, double: multiEnemy });
  scene.currentBattle.incrementTurn();
  const previousInputs = scene.uiInputs;
  scene.uiInputs = Object.create(previousInputs ?? null);
  Object.defineProperties(scene.uiInputs, {
    privateFightSeats: { configurable: true, value: count },
    privateDeferredMovesEnabled: { configurable: true, value: true },
    privateBattleTeamEditEnabled: { configurable: true, value: false },
  });
  onTestFinished(() => {
    scene.uiInputs = previousInputs;
    scene.privateFinalBossPeers.clear();
  });
  const players = scene.getActivePlayerIndexes().map(owner => {
    scene.privateFinalBossPeers.add(owner);
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 100);
    scene.getPlayerParty(owner).push(pokemon);
    pokemon.fieldPosition = [FieldPosition.LEFT, FieldPosition.RIGHT, FieldPosition.CENTER][owner];
    pokemon.moveset = [new PokemonMove(MoveId.SPLASH)];
    vi.spyOn(pokemon, "isActive").mockReturnValue(true);
    vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
    return pokemon;
  });
  const enemies = Array.from({ length: multiEnemy ? count : 1 }, (_, slot) => {
    const pokemon = scene.addEnemyPokemon(getPokemonSpecies(species), 200, TrainerSlot.NONE, true);
    scene.getEnemyParty().push(pokemon);
    pokemon.fieldPosition = multiEnemy ? [FieldPosition.LEFT, FieldPosition.RIGHT, FieldPosition.CENTER][slot] : FieldPosition.CENTER;
    pokemon.moveset = [new PokemonMove(MoveId.TACKLE)];
    vi.spyOn(pokemon, "isActive").mockReturnValue(true);
    vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
    return pokemon;
  });
  return { scene, players, enemies };
}

const bosses = [
  { species: SpeciesId.ETERNATUS, form: 0 }, { species: SpeciesId.ETERNATUS, form: 1 },
  { species: SpeciesId.NECROZMA, form: "dusk-mane" }, { species: SpeciesId.NECROZMA, form: "ultra" },
  { species: SpeciesId.ARCEUS, form: 0 }, { species: SpeciesId.ARCEUS, form: "legend" },
  { species: SpeciesId.MEW, form: 0 }, { species: SpeciesId.MEWTWO, form: 0, multi: true },
  { species: SpeciesId.MEWTWO, form: "armored", multi: true },
  { species: SpeciesId.UNOWN, form: 0 }, { species: SpeciesId.UNOWN, form: "schooling", wave: 220, multi: true },
];

it.each(bosses.flatMap(boss => [2, 3].map(count => ({ ...boss, count: count as 2 | 3 }))))(
  "permits private selection for $count players against boss $species form $form",
  async ({ count, species, form, wave, multi }) => {
    const { scene, enemies } = await setup(count, species, wave, multi);
    const boss = enemies[0];
    const formIndex = typeof form === "number" ? form : boss.species.forms.findIndex(f => f.formKey === form);
    expect(formIndex).toBeGreaterThanOrEqual(0);
    boss.formIndex = formIndex;
    expect(scene.currentBattle.isClassicFinalBoss).toBe(true);
    expect(canPlanPrivateTurn()).toBe(true);
  },
);

it("requires every co-op peer, private mode and the existing deferred-move protocol", async () => {
  const { scene } = await setup(3);
  scene.privateFinalBossPeers.clear();
  expect(canPlanPrivateTurn()).toBe(false);
  scene.privateFinalBossPeers.add(0);
  expect(canPlanPrivateTurn()).toBe(false);
  scene.privateFinalBossPeers.add(1);
  expect(canPlanPrivateTurn()).toBe(true);
  scene.privateTurnSelection = false;
  expect(canPlanPrivateTurn()).toBe(false);
  scene.privateTurnSelection = true;
  Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { value: false });
  expect(canPlanPrivateTurn()).toBe(false);
});

it("does not include Unown's intervening crystal boss rush", async () => {
  const { scene } = await setup(3, SpeciesId.UNOWN, 210, true);
  expect(scene.currentBattle.isClassicFinalBoss).toBe(false);
  expect(canPlanPrivateTurn()).toBe(false);
});

it("queues private selection before normal command resolution in a single-boss finale", async () => {
  const { scene } = await setup(3);
  const queued = vi.spyOn(scene.phaseManager, "pushNew");
  const phase = new TurnInitPhase();
  vi.spyOn(phase, "end").mockImplementation(() => {});
  await phase.start();
  expect(queued.mock.calls.map(([name]) => name)).toEqual([
    "PrivateFightPhase", "CommandPhase", "CommandPhase", "EnemyCommandPhase", "CommandPhase", "TurnStartPhase",
  ]);
  const plans = queued.mock.calls[0][1];
  expect(plans).toBeInstanceOf(Map);
  for (const call of queued.mock.calls.filter(([name]) => name === "CommandPhase" || name === "EnemyCommandPhase")) {
    expect(call[2]).toBe(plans);
  }
});

it("falls back without starting a draft when a co-op seat has no active Pokemon", async () => {
  const { scene, players } = await setup(3);
  vi.mocked(players[0].isActive).mockReturnValue(false);
  const phase = new PrivateFightPhase(new Map());
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  phase.start();
  expect(end).toHaveBeenCalledOnce();
  expect(scene.uiInputs.beginPrivateDraft).not.toHaveBeenCalled();
});

it("retains the option to continue a finale with shared menus", async () => {
  const { scene } = await setup(3);
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const done = vi.spyOn(phase, "end").mockImplementation(() => {});
  vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  scene.uiInputs.submitPrivateFight = vi.fn(async () => null);
  phase.start();
  phase.chooseMove(0);
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(plans.size).toBe(0);
});

it.each([2, 3] as const)("replays %i private choices and retains the boss's bonus attacks", async count => {
  const { scene, players, enemies: [boss] } = await setup(count);
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const done = vi.spyOn(phase, "end").mockImplementation(() => {});
  vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  const picks = players.map(p => ({ actor: p.id, slot: 0, move: MoveId.SPLASH, target: p.getBattlerIndex() }));
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, local, review) => {
    expect(local).toEqual(picks[count - 1]);
    expect(review(picks.slice(0, -1))).toBe(false);
    expect(review(picks)).toBe(true);
    return picks;
  });
  phase.start();
  expect(scene.ui.setMode).toHaveBeenLastCalledWith(UiMode.COMMAND, count - 1);
  expect(phase.chooseMove(0)).toBe(true);
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(plans.size).toBe(count);
  players.forEach((pokemon, lane) => {
    const command = new CommandPhase(lane, plans);
    vi.spyOn(command, "end").mockImplementation(() => {});
    command.start();
    expect(scene.currentBattle.turnCommands[pokemon.getBattlerIndex()]?.move?.move).toBe(MoveId.SPLASH);
  });
  const nextMove = vi.spyOn(boss, "getNextMove").mockReturnValue({
    move: MoveId.TACKLE, targets: [players[0].getBattlerIndex()], useMode: MoveUseMode.NORMAL,
  });
  const enemy = new EnemyCommandPhase(0, plans);
  vi.spyOn(enemy, "end").mockImplementation(() => {});
  enemy.start();
  expect(nextMove).toHaveBeenCalled();
  expect(scene.currentBattle.turnCommands[boss.getBattlerIndex()]?.command).toBe(Command.FIGHT);
  const queued = vi.spyOn(scene.phaseManager, "pushNew");
  const turn = new TurnStartPhase();
  vi.spyOn(turn, "end").mockImplementation(() => {});
  turn.start();
  const bossMoves = queued.mock.calls.filter(call => call[0] === "MovePhase" && call[1] === boss);
  expect(bossMoves).toHaveLength(count);
  expect(bossMoves.map(call => call[2])).toEqual(players.map(p => [p.getBattlerIndex()]));
  expect(scene.currentBattle.getBattlerCount()).toBe(1);
});
