import { Battle } from "#app/battle";
import { BattleType } from "#enums/battle-type";
import { Button } from "#enums/buttons";
import { FieldPosition } from "#enums/field-position";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { getMoveTargets } from "#moves/move-utils";
import { CommandPhase } from "#phases/command-phase";
import { RepositionPhase } from "#phases/reposition-phase";
import { GameManager } from "#test/framework/game-manager";
import { TargetSelectUiHandler } from "#ui/target-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, expect, it, vi } from "vitest";

let phaser: Phaser.Game;
beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });

async function setup(playerCount: 1 | 2 | 3 = 3, dittoSeat = 0) {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, playerCount);
  scene.currentBattle = new Battle(scene.gameMode, { waveIndex: 200, battleType: BattleType.WILD, double: false });
  const chanseySeat = (dittoSeat + 1) % 3;
  const players = scene.getActivePlayerIndexes().map(owner => {
    const species = owner === dittoSeat ? SpeciesId.DITTO : owner === chanseySeat ? SpeciesId.CHANSEY : SpeciesId.MAGIKARP;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(species), 100);
    scene.getPlayerParty(owner).push(pokemon);
    pokemon.fieldPosition = owner === dittoSeat ? FieldPosition.LEFT : owner === chanseySeat ? FieldPosition.CENTER : FieldPosition.RIGHT;
    vi.spyOn(pokemon, "isActive").mockReturnValue(true);
    vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
    return pokemon;
  });
  const arceus = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.ARCEUS), 200, TrainerSlot.NONE);
  scene.getEnemyParty().push(arceus);
  arceus.fieldPosition = FieldPosition.CENTER;
  vi.spyOn(arceus, "isActive").mockReturnValue(true);
  vi.spyOn(arceus, "isOnField").mockReturnValue(true);
  return { scene, players, ditto: players[dittoSeat], chansey: players[chanseySeat], arceus };
}

it.each([1, 2, 3] as const)("offers lane actions based on the player's side (%i players, one boss)", async count => {
  const { scene, ditto, arceus } = await setup(count);
  expect(scene.currentBattle.isClassicFinalBoss).toBe(true);
  expect(scene.currentBattle.getBattlerCount()).toBe(1);
  expect(CommandPhase.hasFieldOptions()).toBe(count === 3);
  expect(CommandPhase.canReposition(ditto, FieldPosition.CENTER)).toBe(count === 3);
  expect(CommandPhase.canReposition(ditto, FieldPosition.LEFT)).toBe(false);
  expect(CommandPhase.hasFieldOptions(true)).toBe(false);
  expect(CommandPhase.canReposition(arceus, FieldPosition.LEFT)).toBe(false);
});

it.each([0, 1, 2])("navigates Transform to the actual middle ally against one boss (Ditto seat %i)", async seat => {
  const { scene, ditto, chansey, arceus } = await setup(3, seat);
  expect(ditto.canTransformInto(chansey)).toBe(true);
  expect(getMoveTargets(ditto, MoveId.TRANSFORM).targets).toContain(chansey.getBattlerIndex());
  const selected = vi.fn();
  const handler = scene.ui.handlers[UiMode.TARGET_SELECT] as TargetSelectUiHandler;
  expect(handler.show([seat, MoveId.TRANSFORM, selected])).toBe(true);
  expect(handler.getCursor()).toBe(arceus.getBattlerIndex());
  expect(handler.processInput(Button.DOWN)).toBe(true);
  expect(handler.getCursor()).toBe(chansey.getBattlerIndex());
  expect(handler.processInput(Button.RIGHT)).toBe(true);
  expect(handler.processInput(Button.LEFT)).toBe(true);
  expect(handler.getCursor()).toBe(chansey.getBattlerIndex());
  handler.processInput(Button.ACTION);
  expect(selected).toHaveBeenLastCalledWith([chansey.getBattlerIndex()]);
  handler.clear();
});

it("swaps player positions without changing the single boss setup", async () => {
  const { scene, players, ditto, chansey, arceus } = await setup();
  expect(CommandPhase.canReposition(ditto, FieldPosition.CENTER)).toBe(true);
  for (const pokemon of players) {
    const setPosition = pokemon.setFieldPosition.bind(pokemon);
    vi.spyOn(pokemon, "setFieldPosition").mockImplementation((position, _duration, previousCount) =>
      setPosition(position, 0, previousCount));
  }
  const phase = new RepositionPhase(ditto.getBattlerIndex(), FieldPosition.CENTER);
  const ended = vi.spyOn(phase, "end").mockImplementation(() => {});
  phase.start();
  await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
  expect(ditto.fieldPosition).toBe(FieldPosition.CENTER);
  expect(chansey.fieldPosition).toBe(FieldPosition.LEFT);
  expect(scene.currentBattle.double).toBe(false);
  expect(scene.currentBattle.getBattlerCount()).toBe(1);
  expect(scene.getEnemyField()).toEqual([arceus]);
});
