import { allMoves } from "#data/data-lists";
import { FirstMoveCondition } from "#moves/move-condition";
import { Command } from "#enums/command";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { SwitchType } from "#enums/switch-type";
import { TrainerSlot } from "#enums/trainer-slot";
import { SwitchSummonPhase } from "#phases/switch-summon-phase";
import { TurnEndPhase } from "#phases/turn-end-phase";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, expect, it, vi } from "vitest";

let phaser: Phaser.Game;
beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });

const cases = [false, true].flatMap(privateMode => [false, true].flatMap(player =>
  [0, 1, 2].map(lane => ({ privateMode, player, lane })),
));

it.each(cases)("preserves first-turn moves after switching (private=$privateMode, player=$player, lane=$lane)", async ({ privateMode, player, lane }) => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, 3);
  scene.newBattle();
  scene.currentBattle.double = true;
  scene.privateTurnSelection = privateMode;
  for (const owner of scene.getActivePlayerIndexes()) {
    scene.getPlayerParty(owner).push(
      scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 20),
      scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MEOWTH), 20),
    );
    scene.getEnemyParty().push(scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 20, TrainerSlot.NONE));
  }
  scene.getEnemyParty().push(scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MEOWTH), 20, TrainerSlot.NONE));

  const party = player ? scene.getPlayerParty(lane as 0 | 1 | 2) : scene.getEnemyParty();
  const reserveIndex = player ? 1 : 3;
  const incoming = party[reserveIndex];
  const battlerIndex = player ? scene.getPlayerBattlerIndex(lane) : scene.getEnemyBattlerIndex(lane);
  // Other lanes are attacking, so reading a different lane cannot accidentally hide the bug.
  for (let slot = 0; slot < 3; slot++) {
    scene.currentBattle.turnCommands[scene.getPlayerBattlerIndex(slot)] = { command: Command.FIGHT };
    scene.currentBattle.turnCommands[scene.getEnemyBattlerIndex(slot)] = { command: Command.FIGHT };
  }
  scene.currentBattle.turnCommands[battlerIndex] = { command: Command.POKEMON, cursor: reserveIndex };

  const phase = new SwitchSummonPhase(SwitchType.SWITCH, lane, reserveIndex, false, player);
  vi.spyOn(phase, "summon").mockImplementation(() => {});
  vi.spyOn(scene, "waitForPlayerInput").mockImplementation(() => {});
  vi.spyOn(scene.time, "delayedCall").mockReturnValue({} as Phaser.Time.TimerEvent);
  phase.switchAndSummon();
  phase.onEnd();
  expect(phase.getPokemon()).toBe(incoming);
  expect(incoming.tempSummonData.waveTurnCount).toBe(0);

  const turnEnd = new TurnEndPhase();
  vi.spyOn(turnEnd, "executeForAll").mockImplementation(callback => callback(incoming));
  vi.spyOn(turnEnd, "end").mockImplementation(() => {});
  turnEnd.start();
  expect(incoming.tempSummonData.waveTurnCount).toBe(1);
  const condition = new FirstMoveCondition();
  for (const move of [MoveId.FAKE_OUT, MoveId.FIRST_IMPRESSION, MoveId.MAT_BLOCK]) {
    expect(condition.apply(incoming, incoming, allMoves[move])).toBe(true);
  }
  turnEnd.start();
  expect(condition.apply(incoming, incoming, allMoves[MoveId.FAKE_OUT])).toBe(false);
});
