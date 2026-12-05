import { MoveId } from "#enums/move-id";
import { moveEditKey } from "#utils/private-move-edits";
import type { PrivateRewardController } from "#utils/private-rewards";
import { BattlerIndex } from "#enums/battler-index";
import { MoveUseMode } from "#enums/move-use-mode";
import { TerrainType } from "#data/terrain";
import { Status } from "#data/status-effect";
import { StatusEffect } from "#enums/status-effect";
import { SpeciesId } from "#enums/species-id";
import { PokemonMove } from "#moves/pokemon-move";
import { CommandPhase } from "#phases/command-phase";
import { GameManager } from "#test/framework/game-manager";
import { setSetting, SettingKeys } from "#system/settings";
import { UiInputs } from "#app/ui-inputs";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { PrivateFightPhase, PrivatePauseMenuPhase, type PlannedFight } from "#phases/private-fight-phase";
import { Button } from "#enums/buttons";
import { Command } from "#enums/command";
import { UiMode } from "#enums/ui-mode";
import { PartyUiMode } from "#enums/party-ui-mode";
import { PokeballType } from "#enums/pokeball";
import type { BallUiHandler } from "#ui/ball-ui-handler";
import { PartyOption, PartyUiHandler } from "#ui/party-ui-handler";
import * as theme from "#ui/ui-theme";
import { CommandUiHandler } from "#ui/command-ui-handler";
import type { OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import { FightUiHandler } from "#ui/fight-ui-handler";
import * as moveUtils from "#moves/move-utils";
import type { PrivateTurnPick, PrivateTurnBatch, ReviewPrivateTurn } from "#utils/private-turn";
import { canPlanPrivateTurn } from "#phases/turn-init-phase";
import { BattleType } from "#enums/battle-type";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { PalletExhibitionEncounter } from "#mystery-encounters/pallet-exhibition-encounter";
import { FieldPosition } from "#enums/field-position";
import { AttemptCapturePhase } from "#phases/attempt-capture-phase";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { Trainer } from "#field/trainer";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { TrainerSlot } from "#enums/trainer-slot";
import * as medicineAi from "#utils/battle-medicine-ai";
import { BerserkGeneModifier, TerastallizeAccessModifier, ZCrystalModifier, ZMoveAccessModifier } from "#modifiers/modifier";
import { modifierTypes } from "#data/data-lists";
import { ZCrystal } from "#enums/z-crystal";
import { ZCrystalModifierType } from "#modifiers/modifier-type";
import { beforeAll, expect, it, onTestFinished, vi } from "vitest";

let phaser: Phaser.Game;
beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });

it.each([2, 3] as const)("refreshes reordered battle slots and replays the intended attack (%i players)", async count => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count);
  scene.newBattle();
  scene.currentBattle.double = true;
  scene.twoPlayerLocalInputSeat = 1;
  scene.privateTurnSelection = true;
  const actors = scene.getActivePlayerIndexes().map(owner => {
    const p = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 20);
    const e = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 20, TrainerSlot.NONE);
    scene.getPlayerParty(owner).push(p); scene.getEnemyParty().push(e);
    p.moveset = [new PokemonMove(MoveId.GROWTH), new PokemonMove(MoveId.PROTECT)];
    for (const mon of [p, e]) {
      mon.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][owner];
      vi.spyOn(mon, "getFieldIndex").mockReturnValue(owner);
      vi.spyOn(mon, "isActive").mockReturnValue(true);
      vi.spyOn(mon, "isOnField").mockReturnValue(true);
    }
    return p;
  });
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  let controller: PrivateRewardController;
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  vi.spyOn(scene.uiInputs, "privateBattleTeamEditEnabled", "get").mockReturnValue(true);
  vi.spyOn(scene.uiInputs, "privateBattleMoveEditEnabled", "get").mockReturnValue(true);
  scene.uiInputs.beginPrivateDraft = vi.fn();
  scene.uiInputs.openBattleTeamEdits = vi.fn((_key, c) => { controller = c; c.ready(); });
  const expected = actors.map((p, owner) => ({ actor: p.id, slot: 0,
    move: owner === 1 ? MoveId.PROTECT : MoveId.GROWTH, target: p.getBattlerIndex() }));
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(expected[1]);
    const stale = expected.map(p => ({ ...p })); stale[1].move = MoveId.GROWTH;
    expect(review(stale)).toBe(false);
    expect(review(expected)).toBe(true);
    return expected;
  });
  phase.start();
  const action = { kind: "swap-moves", revision: 0, pokemonId: actors[1].id,
    movesKey: moveEditKey(actors[1]), from: 0, to: 1 } as const;
  expect(controller!.review(1, action).accepted).toBe(true);
  await controller!.apply(1, action);
  expect(phase.chooseMove(0)).toBe(true);
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  for (let i = 0; i < count; i++) {
    const replay = new CommandPhase(i, plans);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene.currentBattle.turnCommands[actors[i].getBattlerIndex()]?.move?.move).toBe(expected[i].move);
  }
});

function setupTowerFloor(scene: GameManager["scene"], floor: number) {
  const previousInputs = scene.uiInputs;
  const previousTower = scene.seasonalEncounters.tower;
  const visits = scene.seasonalEncounters.towerVisits;
  scene.uiInputs = Object.create(previousInputs ?? null);
  Object.defineProperty(scene.uiInputs, "privateTowerFightsEnabled", { configurable: true, value: false });
  scene.seasonalEncounters.towerVisits = 1;
  scene.seasonalEncounters.tower = { returnWave: 51, floor, boss: false, completed: false };
  scene.resetSeed(scene.currentBattle.waveIndex);
  onTestFinished(() => {
    scene.uiInputs = previousInputs;
    scene.seasonalEncounters.tower = previousTower;
    scene.seasonalEncounters.towerVisits = visits;
  });
}

it.each([false, true])("keeps the Great Haunt sequential but permits ordinary Tower floors (EP=%s)", async ep => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, ep ? 1 : 2, undefined, false, ep);
  scene.newBattle();
  scene.currentBattle.double = !ep;
  scene.currentBattle.battleType = BattleType.WILD;
  scene.privateTurnSelection = true;
  setupTowerFloor(scene, 1);
  Object.defineProperty(scene.uiInputs, ep ? "privateEpSeats" : "privateFightSeats", { configurable: true, value: 2 });
  expect(canPlanPrivateTurn()).toBe(false);
  Object.defineProperty(scene.uiInputs, "privateTowerFightsEnabled", { configurable: true, value: true });
  expect(canPlanPrivateTurn()).toBe(true);
  scene.seasonalEncounters.tower!.boss = true;
  expect(canPlanPrivateTurn()).toBe(false);
  scene.seasonalEncounters.tower!.boss = false;
  for (const stage of ["ghost", "clones", "marowak"] as const) {
    scene.currentBattle.greatHauntState = { stage, fallen: [], forcedFaintIds: [] };
    expect(canPlanPrivateTurn()).toBe(false);
  }
});

it.each([
  { count: 1 as const, event: false }, { count: 2 as const, event: false }, { count: 3 as const, event: false },
  { count: 2 as const, event: true }, { count: 3 as const, event: true },
])("drafts enemy commands privately opposite $count player seats (event=$event)", async ({ count, event }) => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count, undefined, false, true);
  const previousInputs = scene.uiInputs;
  scene.uiInputs = Object.create(previousInputs ?? null);
  onTestFinished(() => { scene.uiInputs = previousInputs; });
  scene.newBattle();
  scene.currentBattle.double = true;
  scene.currentBattle.battleType = BattleType.TRAINER;
  const trainer = scene.currentBattle.trainer = new Trainer(TrainerType.BROCK, TrainerVariant.DEFAULT);
  if (event) {
    scene.currentBattle.battleType = BattleType.MYSTERY_ENCOUNTER;
    scene.currentBattle.mysteryEncounter = new MysteryEncounter(PalletExhibitionEncounter);
    scene.currentBattle.mysteryEncounter.encounterMode = MysteryEncounterMode.TRAINER_BATTLE;
    Object.defineProperties(scene.uiInputs, {
      privateEpTrainerEncountersEnabled: { configurable: true, value: true },
      privateDeferredMovesEnabled: { configurable: true, value: true },
    });
  }
  scene.twoPlayerLocalInputSeat = "ep";
  scene.privateTurnSelection = true;
  scene.uiInputs ??= {} as typeof scene.uiInputs;
  expect(canPlanPrivateTurn()).toBe(false);
  Object.defineProperty(scene.uiInputs, "privateEpSeats", { configurable: true, value: count + 1 });
  expect(canPlanPrivateTurn()).toBe(true);
  const playerGroups: PrivateTurnPick[][] = Array.from({ length: count }, () => []);
  const enemyGroup: PrivateTurnPick[] = [];
  for (let i = 0; i < Math.max(count, 2); i++) {
    const player = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PSYDUCK), 20, TrainerSlot.TRAINER);
    const owner = count === 1 ? 0 : i as 0 | 1 | 2;
    scene.getPlayerParty(owner).push(player);
    scene.getEnemyParty().push(enemy);
    for (const mon of [player, enemy]) {
      vi.spyOn(mon, "isOnField").mockReturnValue(true);
      vi.spyOn(mon, "isActive").mockReturnValue(true);
      vi.spyOn(mon, "getMoveset").mockReturnValue([new PokemonMove(MoveId.GROWTH)]);
    }
    enemy.hp = 1;
    enemy.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][i];
    playerGroups[owner].push({ actor: player.id, slot: 0, move: MoveId.GROWTH, target: player.getBattlerIndex() });
    enemyGroup.push(i === 0 && !event ? { actor: enemy.id, kind: "medicine", typeId: "POTION", targetId: enemy.id }
      : count === 3 && i === 1 ? { actor: enemy.id, kind: "reposition", position: FieldPosition.LEFT }
      : count === 3 && i === 2 ? { actor: enemy.id, kind: "pass" }
      : { actor: enemy.id, slot: 0, move: MoveId.GROWTH, target: enemy.getBattlerIndex() });
  }
  trainer.medicineBags[TrainerSlot.TRAINER] = ["POTION", "POTION"];
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  const menu = vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
  const menuOption = (label: string): OptionSelectItem => {
    expect(menu.mock.lastCall?.[0]).toBe(UiMode.OPTION_SELECT);
    const option = menu.mock.lastCall![1].options.find((o: OptionSelectItem) => o.label === label);
    expect(option).toBeDefined();
    return option;
  };
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  scene.uiInputs.submitPrivateEpFight = vi.fn(async (_key, picks, review) => {
    expect(picks).toEqual(enemyGroup);
    expect(review([enemyGroup, ...playerGroups])).toBe(false);
    expect(review([...playerGroups, enemyGroup.map((p, i) => i === 1
      ? { actor: p.actor, kind: "reposition", position: FieldPosition.FAR_LEFT } : p)])).toBe(false);
    expect(review([...playerGroups, enemyGroup.map(p => ({ actor: p.actor, kind: "medicine", typeId: "POTION", targetId: p.actor }))])).toBe(false);
    expect(review([...playerGroups, enemyGroup])).toBe(true);
    return [...playerGroups, enemyGroup];
  });
  phase.start();
  const enemies = scene.getEnemyParty();
  expect(phase.getPokemon()).toBe(enemies[0]);
  expect(phase.chooseBall(PokeballType.POKEBALL)).toBe(false);
  expect(phase.handleMedicineCommand("POTION", enemies[0].id)).toBe(!event);
  if (event) expect(phase.chooseMove(0)).toBe(true);
  for (let i = 1; i < enemies.length; i++) {
    await vi.waitFor(() => expect(phase.getPokemon()).toBe(enemies[i]));
    expect(phase.canUseEnemyCommand(Command.BALL)).toBe(false);
    expect(phase.chooseFieldAction({ kind: "reposition", actor: enemies[i].id, position: enemies[i].fieldPosition })).toBe(false);
    if (count === 3) {
      phase.cursors.command = Command.POKEMON;
      new CommandUiHandler().processInput(Button.ACTION);
      expect(menuOption("Pokemon").disabled).toBe(false);
      if (i === 1) {
        menuOption("Switch").handler();
        expect(menuOption("Switch to Center").disabled).toBe(true);
        menuOption("Switch to Left").handler();
      } else {
        menuOption("Pass").handler();
      }
    } else {
      expect(phase.chooseFieldAction({ kind: "pass", actor: enemies[i].id })).toBe(false);
      expect(phase.chooseMove(0)).toBe(true);
    }
  }
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  expect(plans.size).toBe(enemies.length * 2);
  enemies.forEach((enemy, i) => {
    const replay = new EnemyCommandPhase(i, plans);
    current.mockReturnValue(replay);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene.currentBattle.turnCommands[enemy.getBattlerIndex()]).toMatchObject(i === 0 && !event ? { command: Command.MEDICINE }
      : count === 3 && i === 1 ? { command: Command.REPOSITION, cursor: FieldPosition.LEFT }
      : count === 3 && i === 2 ? { command: Command.FIGHT, skip: true } : { command: Command.FIGHT });
  });
  expect(trainer.medicineBags[TrainerSlot.TRAINER]).toHaveLength(2);
  if (count === 3) {
    scene.currentBattle.battleType = BattleType.WILD;
    scene.currentBattle.trainer = null;
    const sequential = new EnemyCommandPhase(0);
    current.mockReturnValue(sequential);
    vi.spyOn(sequential, "end").mockImplementation(() => {});
    const ui = new CommandUiHandler();
    vi.spyOn(ui, "getCursor").mockReturnValue(Command.POKEMON);
    ui.processInput(Button.ACTION);
    expect(menuOption("Pokemon").disabled).toBe(true);
    menuOption("Switch").handler();
    menuOption("Switch to Center").handler();
    expect(scene.currentBattle.turnCommands[enemies[0].getBattlerIndex()]).toMatchObject({
      command: Command.REPOSITION, cursor: FieldPosition.CENTER,
    });
    ui.processInput(Button.ACTION);
    menuOption("Pass").handler();
    expect(scene.currentBattle.turnCommands[enemies[0].getBattlerIndex()]).toMatchObject({ skip: true });
  }
});

it.each([
  [2, false, false], [2, true, false], [3, true, false], [3, false, true],
] as const)("plans VS lanes: %i seats, trainer=%s, cleared last lane=%s", async (count, trainerBattle, cleared) => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  const local = count === 2 ? 1 : 2;
  scene.twoPlayerLocalInputSeat = local;
  scene.configureTwoPlayerMode(true, 6, false, count, undefined, true);
  scene.resetTwoPlayerProfileExchangeForRun();
  scene.newBattle();
  const battle = scene.currentBattle;
  battle.double = true;
  battle.battleType = trainerBattle ? BattleType.TRAINER : BattleType.WILD;
  battle.trainer = trainerBattle ? new Trainer(TrainerType.BROCK, TrainerVariant.DEFAULT) : null;
  scene.privateTurnSelection = true;
  scene.uiInputs ??= {} as typeof scene.uiInputs;
  const seats = scene.getActivePlayerIndexes();
  for (const [key, value] of Object.entries({
    privateFightSeats: count, privateTrainerFightsEnabled: true, privateFieldActionsEnabled: count === 3,
  })) Object.defineProperty(scene.uiInputs, key, { configurable: true, value });
  expect(canPlanPrivateTurn()).toBe(false);
  seats.filter(i => i !== local).forEach(i => scene.privateVsLanePeers.add(i));
  expect(canPlanPrivateTurn()).toBe(true);
  const picks: PrivateTurnPick[] = [];
  const actors = seats.map(i => {
    const ally = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    const foe = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PSYDUCK), 20,
      trainerBattle ? TrainerSlot.TRAINER : TrainerSlot.NONE);
    scene.getPlayerParty(i).push(ally);
    scene.getEnemyParty().push(foe);
    vi.spyOn(ally, "getMoveset").mockReturnValue([new PokemonMove(MoveId.TACKLE)]);
    const idle = cleared && i === local;
    if (idle) foe.hp = 0;
    for (const mon of [ally, foe]) {
      mon.fieldPosition = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT][i];
      vi.spyOn(mon, "getFieldIndex").mockReturnValue(i);
      vi.spyOn(mon, "isActive").mockReturnValue(mon === ally || !idle);
      vi.spyOn(mon, "isOnField").mockReturnValue(true);
    }
    picks.push(idle ? { actor: ally.id, kind: "pass" }
      : { actor: ally.id, slot: 0, move: MoveId.TACKLE, target: scene.getEnemyBattlerIndex(i) });
    return ally;
  });
  if (!trainerBattle && !cleared) {
    scene.getPlayerPokeballCounts(local)[PokeballType.POKEBALL] = 1;
    expect(CommandPhase.getBallOptions(local, PokeballType.POKEBALL).targets).toEqual([scene.getEnemyBattlerIndex(local)]);
  }
  if (cleared) {
    const lead = actors[local];
    const original = lead.status;
    lead.status = new Status(StatusEffect.POISON);
    expect(CommandPhase.shouldAutoSkipClearedVsModeLane(lead)).toBe(false);
    lead.status = original;
  }
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const done = vi.spyOn(phase, "end").mockImplementation(() => {});
  const mode = vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[local]);
    const first = actors[0].id;
    expect(review([{ actor: first, kind: "pass" }, ...picks.slice(1)])).toBe(false);
    expect(review([{ actor: first, slot: 0, move: MoveId.TACKLE, target: scene.getEnemyBattlerIndex(1) }, ...picks.slice(1)])).toBe(false);
    if (cleared) expect(review([...picks.slice(0, -1), { actor: actors[local].id, slot: 0, move: MoveId.TACKLE, target: null }])).toBe(false);
    expect(review(picks)).toBe(true);
    return picks;
  });
  phase.start();
  expect(scene["getPlayerModifierBarPlayerIndex"]()).toBe(local);
  if (cleared) expect(mode).not.toHaveBeenCalledWith(UiMode.COMMAND, local);
  else expect(phase.chooseMove(0)).toBe(true);
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(plans.size).toBe(count - Number(cleared));
  for (const i of seats) {
    const replay = new CommandPhase(i, plans);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene["getPlayerModifierBarPlayerIndex"]()).toBe(local);
    expect(battle.turnCommands[actors[i].getBattlerIndex()]).toMatchObject(cleared && i === local
      ? { skip: true } : { move: { move: MoveId.TACKLE, targets: [scene.getEnemyBattlerIndex(i)] } });
  }
});

it.each([
  [2, MoveId.GROWL, false], [2, MoveId.TAIL_WHIP, false],
  [3, MoveId.GROWL, false], [3, MoveId.TAIL_WHIP, false],
  [3, MoveId.GROWL, true], [3, MoveId.TAIL_WHIP, true],
  [3, MoveId.SLEEP_TALK, true],
  [3, MoveId.COUNTER, false], [3, MoveId.MIRROR_COAT, false], [2, MoveId.METAL_BURST, false], [2, MoveId.COMEUPPANCE, false],
  [3, MoveId.OUTRAGE, false], [2, MoveId.THRASH, false], [3, MoveId.EXPANDING_FORCE, false], [3, MoveId.TERA_STARSTORM, false],
] as const)("checks private move targeting: %i seats, move %i, far foe only: %s", async (count, move, farOnly) => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count);
  scene.newBattle();
  scene.currentBattle.double = true;
  scene.twoPlayerLocalInputSeat = 0;
  const seats = scene.getActivePlayerIndexes();
  const positions = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT];
  const counter = [MoveId.COUNTER, MoveId.MIRROR_COAT, MoveId.METAL_BURST, MoveId.COMEUPPANCE].includes(move);
  const random = move === MoveId.OUTRAGE || move === MoveId.THRASH;
  const tera = move === MoveId.TERA_STARSTORM;
  const actors = seats.map(i => {
    const ally = scene.addPlayerPokemon(getPokemonSpecies(tera ? SpeciesId.TERAPAGOS : SpeciesId.EEVEE), 20);
    scene.getPlayerParty(i).push(ally);
    const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PSYDUCK), 20, 0);
    scene.getEnemyParty().push(enemy);
    for (const mon of [ally, enemy]) {
      mon.fieldPosition = positions[i];
      vi.spyOn(mon, "getFieldIndex").mockReturnValue(i);
      vi.spyOn(mon, "isOnField").mockReturnValue(true);
      vi.spyOn(mon, "isActive").mockReturnValue(mon === ally || !farOnly || i === 2);
    }
    vi.spyOn(ally, "getMoveset").mockReturnValue([new PokemonMove(MoveId.GROWTH), new PokemonMove(move)]);
    return ally;
  });
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  const mode = vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  const fallback = vi.spyOn(phase, "confirmNormalMenus").mockImplementation(() => {});
  scene.uiInputs ??= {} as typeof scene.uiInputs;
  const originalInputs = scene.uiInputs;
  scene.uiInputs = Object.create(originalInputs);
  onTestFinished(() => { scene.uiInputs = originalInputs; });
  Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { configurable: true, value: !counter });
  if (tera) {
    Object.defineProperty(scene.uiInputs, "privateSpecialMovesEnabled", { configurable: true, value: true });
    scene.getPlayerModifiers(0).push(new TerastallizeAccessModifier(modifierTypes.TERA_ORB()));
  }
  if (move === MoveId.EXPANDING_FORCE) vi.spyOn(scene.arena, "terrainType", "get").mockReturnValue(TerrainType.PSYCHIC);
  const roll = vi.spyOn(actors[0], "randBattleSeedInt").mockReturnValue(0);
  scene.uiInputs.beginPrivateDraft = vi.fn();
  const picks = seats.map(i => i === 0
    ? { actor: actors[i].id, slot: 1, move, target: counter ? BattlerIndex.ATTACKER : null, ...(tera && { special: "tera" as const }) }
    : { actor: actors[i].id, slot: 0, move: MoveId.GROWTH, target: scene.getPlayerBattlerIndex(i) });
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[0]);
    expect(review([{ ...picks[0], target: scene.getEnemyBattlerIndex(count - 1) }, ...picks.slice(1)])).toBe(false);
    expect(review(picks)).toBe(true);
    return picks;
  });
  phase.start();
  expect(phase.chooseMove(1, tera ? Command.TERA : Command.FIGHT)).toBe(true);
  expect(fallback).not.toHaveBeenCalled();
  const targets = counter ? [BattlerIndex.ATTACKER] : farOnly || random ? [] : [scene.getEnemyBattlerIndex(0), scene.getEnemyBattlerIndex(1)];
  if (farOnly || random || counter) expect(mode.mock.calls.some(([m]) => m === UiMode.TARGET_SELECT)).toBe(false);
  else {
    expect(mode.mock.lastCall?.[0]).toBe(UiMode.TARGET_SELECT);
    mode.mock.lastCall![3](targets);
  }
  await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
  expect(plans.get(actors[0].id)).toEqual({ cursor: 1, targets, ...(random && { randomMove: move }), ...(tera && { command: Command.TERA }) });
  expect(roll).not.toHaveBeenCalled();
  if (!farOnly && !random) {
    const stalePlans = new Map<number, PlannedFight>([[actors[0].id, { cursor: 1, targets: [] }]]);
    const staleCommand = new CommandPhase(0, stalePlans);
    current.mockReturnValue(staleCommand);
    staleCommand.start();
    expect(stalePlans.size).toBe(0);
    expect(scene.currentBattle.turnCommands[scene.getPlayerBattlerIndex(0)]).toBeFalsy();
  }
  const command = new CommandPhase(0, plans);
  current.mockReturnValue(command);
  vi.spyOn(command, "end").mockImplementation(() => {});
  command.start();
  expect(scene.currentBattle.turnCommands[scene.getPlayerBattlerIndex(0)]).toMatchObject({
    command: Command.FIGHT, move: { move, targets: random ? [scene.getEnemyBattlerIndex(0)] : targets },
  });
  if (random) expect(roll).toHaveBeenCalledOnce();
});

it("defaults an existing host's settings to sequential and shares a saved private preference", async () => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, 2);
  scene.twoPlayerLocalInputSeat = 0;
  const original = localStorage.getItem("settings");
  const key = SettingKeys.Turn_Mode;
  try {
    localStorage.setItem("settings", "{}");
    const sequential = scene.getTwoPlayerSettingsSnapshot()!;
    expect(sequential.settings[key]).toBe(0);
    scene.gameData.saveSetting(key, 1);
    expect(scene.privateTurnSelection).toBe(true);
    const simultaneous = scene.getTwoPlayerSettingsSnapshot()!;
    expect(simultaneous.settings[key]).toBe(1);
    scene.twoPlayerLocalInputSeat = 1;
    for (const snapshot of [sequential, simultaneous]) {
      expect(scene.applyTwoPlayerSettingsSnapshot({ settings: { [key]: snapshot.settings[key] } })).toBe(true);
      expect(scene.privateTurnSelection).toBe(snapshot.settings[key] === 1);
    }
  } finally {
    if (original === null) localStorage.removeItem("settings");
    else localStorage.setItem("settings", original);
  }
});

it.each([
  [3, undefined, false, "route"], [2, TrainerType.BROCK, false, "route"], [3, TrainerType.RIVAL_6, false, "route"],
  [3, undefined, true, "route"], [2, undefined, false, "tower"], [3, TrainerType.BROCK, false, "tower"],
  [2, undefined, false, "boss"], [3, undefined, false, "boss"],
  [2, undefined, false, "tera"], [3, undefined, false, "z"],
] as const)("plans a %i-human turn from the last seat (trainer: %s, field actions: %s, encounter: %s)", async (count, trainerType, fieldActions, encounter) => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, count);
  scene.newBattle();
  scene.currentBattle.double = true;
  const trainer = trainerType === undefined ? null : new Trainer(trainerType, TrainerVariant.DEFAULT);
  scene.currentBattle.battleType = trainer ? BattleType.TRAINER : BattleType.WILD;
  scene.currentBattle.trainer = trainer;
  const local = count === 2 ? 1 : 2;
  scene.twoPlayerLocalInputSeat = local;
  setSetting(SettingKeys.Turn_Mode, 1);
  scene.uiInputs ??= {} as typeof scene.uiInputs;
  const capability = (value: number) => Object.defineProperty(scene.uiInputs, "privateFightSeats", { configurable: true, value });
  capability(0);
  expect(canPlanPrivateTurn()).toBe(false);
  capability(count);
  if (encounter === "tower") {
    setupTowerFloor(scene, 2);
    expect(canPlanPrivateTurn()).toBe(false);
    Object.defineProperty(scene.uiInputs, "privateTowerFightsEnabled", { configurable: true, value: true });
  }
  if (trainer) {
    Object.defineProperty(scene.uiInputs, "privateTrainerFightsEnabled", { configurable: true, value: false });
    expect(canPlanPrivateTurn()).toBe(false);
    Object.defineProperty(scene.uiInputs, "privateTrainerFightsEnabled", { configurable: true, value: true });
  }
  expect(canPlanPrivateTurn()).toBe(true);
  const seats = scene.getActivePlayerIndexes();
  const positions = [FieldPosition.LEFT, FieldPosition.CENTER, FieldPosition.RIGHT];
  if (encounter === "boss") scene.currentBattle.waveIndex = 10;
  const actors = seats.map(i => {
    const ally = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PSYDUCK), 15, trainer ? TrainerSlot.TRAINER : TrainerSlot.NONE,
      encounter === "boss");
    scene.getPlayerParty(i).push(ally);
    scene.getEnemyParty().push(enemy);
    for (const mon of [ally, enemy]) {
      mon.fieldPosition = positions[i];
      vi.spyOn(mon, "isOnField").mockReturnValue(true);
      vi.spyOn(mon, "isActive").mockReturnValue(true);
      vi.spyOn(mon, "getFieldIndex").mockReturnValue(i);
    }
    vi.spyOn(ally, "getMoveset").mockReturnValue([new PokemonMove(MoveId.TACKLE)]);
    return ally;
  });
  if (encounter === "boss") {
    expect(scene.getEnemyField().every(p => p.isBoss())).toBe(true);
    scene.privateBiomeBossPeers.clear();
    for (const peer of seats.filter(i => i !== local)) {
      expect(canPlanPrivateTurn()).toBe(false);
      scene.privateBiomeBossPeers.add(peer);
    }
    for (const wave of [9, 200, 210, 220]) {
      scene.currentBattle.waveIndex = wave;
      expect(canPlanPrivateTurn()).toBe(false);
    }
    scene.currentBattle.waveIndex = 10;
    expect(canPlanPrivateTurn()).toBe(true);
    onTestFinished(() => { scene.privateBiomeBossPeers.clear(); });
  }
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  const done = vi.spyOn(phase, "end").mockImplementation(() => {});
  const mode = vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  const menu = vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
  vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  scene.uiInputs.beginPrivateDraft = vi.fn();
  const slots = seats.map(i => scene.getEnemyBattlerIndex(i));
  const special = encounter === "tera" || encounter === "z" ? encounter : undefined;
  const specialCommand = special === "z" ? Command.Z_MOVE : special === "tera" ? Command.TERA : Command.FIGHT;
  const effectiveMove = special === "z" ? MoveId.BREAKNECK_BLITZ__PHYSICAL : MoveId.TACKLE;
  let crystal: ZCrystalModifier | undefined;
  if (special) {
    Object.defineProperty(scene.uiInputs, "privateSpecialMovesEnabled", { configurable: true, value: true });
    if (special === "tera") scene.getPlayerModifiers(local).push(new TerastallizeAccessModifier(modifierTypes.TERA_ORB()));
    else {
      crystal = new ZCrystalModifier(new ZCrystalModifierType("normaliumZ", ZCrystal.NORMALIUM_Z), actors[local].id, ZCrystal.NORMALIUM_Z, false);
      scene.getPlayerModifiers(local).push(new ZMoveAccessModifier(modifierTypes.Z_RING()), crystal);
    }
  }
  const picks: PrivateTurnPick[] = actors.map((actor, i) => {
    if (i === local && special) return { actor: actor.id, move: effectiveMove, slot: 0, target: slots[i], special };
    if (fieldActions && i === 1) return { actor: actor.id, kind: "pass" };
    if (fieldActions && i === 2) return { actor: actor.id, kind: "reposition", position: FieldPosition.CENTER };
    return { actor: actor.id, move: MoveId.TACKLE, slot: 0, target: slots[i] };
  });
  scene.uiInputs.submitPrivateFight = vi.fn(async (_key, pick, review) => {
    expect(pick).toEqual(picks[local]);
    const preceding = picks.slice(0, -1);
    expect(review(preceding)).toBe(false);
    if (fieldActions) {
      expect(review([...preceding, { actor: actors[local].id, kind: "reposition", position: FieldPosition.FAR_RIGHT }])).toBe(false);
      expect(review([...preceding, { actor: actors[local].id, kind: "reposition", position: positions[local] }])).toBe(false);
    } else if (count === 3) expect(review([...preceding, { actor: actors[local].id, move: MoveId.TACKLE, slot: 0, target: slots[0] }])).toBe(false);
    expect(review([...preceding, picks[0]])).toBe(false);
    if (trainer) expect(review([...preceding, { kind: "ball", actor: actors[local].id, ball: PokeballType.POKEBALL,
      targetId: scene.getEnemyParty()[local].id }])).toBe(false);
    expect(review(picks)).toBe(true);
    return picks;
  });
  phase.start();
  expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, local);
  if (encounter === "tower") {
    const key = vi.mocked(scene.uiInputs.beginPrivateDraft).mock.lastCall![0];
    expect(JSON.parse(key)[0]).toBe(scene.waveSeed);
    expect(scene.waveSeed).toContain(":tower:1:2");
  }
  expect(phase.getPokemon()).toBe(actors[local]);
  if (trainer) {
    phase.chooseRun();
    expect(mode.mock.lastCall?.[0]).toBe(UiMode.MESSAGE);
    expect(menu.mock.calls.some(([m]) => m === UiMode.CONFIRM)).toBe(false);
    vi.mocked(scene.ui.showText).mock.lastCall![2]!();
    expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, local);
    scene.getPlayerPokeballCounts(local)[PokeballType.POKEBALL] = 2;
    expect(phase.chooseBall(PokeballType.POKEBALL)).toBe(false);
    expect(scene.getPlayerPokeballCounts(local)[PokeballType.POKEBALL]).toBe(2);
    expect(scene.uiInputs.submitPrivateFight).not.toHaveBeenCalled();
  }
  if (fieldActions) {
    const capability = (value: boolean) => Object.defineProperty(scene.uiInputs, "privateFieldActionsEnabled", { configurable: true, value });
    phase.cursors.command = Command.POKEMON;
    new CommandUiHandler().processInput(Button.ACTION);
    expect(menu.mock.lastCall?.[0]).toBe(UiMode.OPTION_SELECT);
    const options = menu.mock.lastCall![1].options;
    expect(menu.mock.lastCall![1].noCancel).not.toBe(true);
    expect(options.map((o: { label: string }) => o.label)).toContain("Pass");
    capability(false);
    options.find((o: { label: string }) => o.label === "Pass").handler();
    expect(menu.mock.lastCall?.[0]).toBe(UiMode.CONFIRM);
    expect(scene.uiInputs.submitPrivateFight).not.toHaveBeenCalled();
    menu.mock.lastCall![2]();
    capability(true);
    options.find((o: { label: string }) => o.label === "Switch").handler();
    const positionsMenu = menu.mock.lastCall![1].options;
    expect(menu.mock.lastCall![1].noCancel).not.toBe(true);
    expect(positionsMenu.find((o: { label: string }) => o.label === "Switch to Right").disabled).toBe(true);
    positionsMenu.find((o: { label: string }) => o.label === "Switch to Center").handler();
  } else {
    if (special) {
      phase.cursors.command = specialCommand;
      const commandMenu = new CommandUiHandler();
      Object.defineProperty(scene.uiInputs, "privateSpecialMovesEnabled", { configurable: true, value: false });
      commandMenu.processInput(Button.ACTION);
      expect(menu.mock.lastCall?.[0]).toBe(UiMode.CONFIRM);
      menu.mock.lastCall![2]();
      Object.defineProperty(scene.uiInputs, "privateSpecialMovesEnabled", { configurable: true, value: true });
      commandMenu.processInput(Button.ACTION);
      expect(mode).toHaveBeenLastCalledWith(UiMode.FIGHT, local, specialCommand);
      vi.spyOn(actors[local], "trySelectMove").mockReturnValueOnce([false, "No PP left"]);
      expect(phase.chooseMove(0, specialCommand)).toBe(false);
      const message = vi.mocked(scene.ui.showText).mock.lastCall!;
      expect(message[0]).toBe("No PP left");
      message[2]!();
      expect(mode).toHaveBeenLastCalledWith(UiMode.FIGHT, local, specialCommand);
      expect(scene.uiInputs.submitPrivateFight).not.toHaveBeenCalled();
      expect(phase.chooseMove(0, specialCommand)).toBe(true);
      mode.mock.lastCall![3]([]);
      expect(mode).toHaveBeenLastCalledWith(UiMode.FIGHT, local, specialCommand);
    }
    expect(phase.chooseMove(0, specialCommand)).toBe(true);
    expect(mode.mock.lastCall?.[0]).toBe(UiMode.TARGET_SELECT);
    mode.mock.lastCall![3]([slots[local]]);
  }
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(plans.size).toBe(count);
  if (crystal) expect(crystal.active).toBe(false);
  for (const seat of seats) {
    const command = new CommandPhase(seat, plans);
    current.mockReturnValue(command);
    vi.spyOn(command, "end").mockImplementation(() => {});
    command.start();
    const queued = scene.currentBattle.turnCommands[scene.getPlayerBattlerIndex(seat)];
    if (fieldActions && seat === 1) expect(queued).toMatchObject({ skip: true, move: { move: MoveId.NONE } });
    else if (fieldActions && seat === 2) expect(queued).toMatchObject({ command: Command.REPOSITION, cursor: FieldPosition.CENTER });
    else expect(queued?.move).toMatchObject({ move: seat === local ? effectiveMove : MoveId.TACKLE, targets: [slots[seat]] });
    if (seat === local && special) {
      expect(scene.currentBattle.preTurnCommands[scene.getPlayerBattlerIndex(seat)]?.command).toBe(specialCommand);
      if (crystal) expect(queued?.move?.zMove?.sourceMove).toBe(MoveId.TACKLE);
    }
  }
  if (trainer) {
    const enemy = scene.getEnemyParty()[0];
    const reserve = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PIDGEY), 15, TrainerSlot.TRAINER);
    const index = scene.getEnemyParty().push(reserve) - 1;
    const medicine = { typeId: "POTION", targetId: enemy.id };
    scene.plannerAiEnabled = false;
    vi.spyOn(trainer, "getPartyMemberMatchupScores").mockReturnValue(count === 3 ? [[index, 100]] : []);
    vi.spyOn(enemy, "getMatchupScore").mockReturnValue(1);
    vi.spyOn(trainer, "getNextSummonIndex").mockReturnValue(index);
    const decideMedicine = vi.spyOn(medicineAi, "chooseTrainerMedicine").mockReturnValue(medicine);
    const command = new EnemyCommandPhase(0);
    current.mockReturnValue(command);
    vi.spyOn(command, "end").mockImplementation(() => {});
    expect(scene.currentBattle.turnCommands[slots[0]]).toBeFalsy();
    command.start();
    expect(scene.currentBattle.turnCommands[slots[0]]).toMatchObject(count === 3
      ? { command: Command.POKEMON, cursor: index } : { command: Command.MEDICINE, medicine });
    decideMedicine.mockRestore();
  }
  // No deadlock when a seat has nothing to command on a later turn.
  vi.mocked(actors[1].isActive).mockReturnValue(false);
  phase.start();
  expect(done).toHaveBeenCalledTimes(2);
  expect(scene.uiInputs.beginPrivateDraft).toHaveBeenCalledTimes(1);
});

it.each([[0, "mixed"], [1, "mixed"], [1, "switches"], [0, "fallback"], [1, "fallback"], [0, "bag"], [1, "bag"],
  [0, "shadow"], [1, "gene"], [0, "invalid"], [1, "invalid"], [0, "wild-fights"], [0, "wild-ball-fight"],
  [0, "private-shadow"], [1, "private-gene"], [1, "private-queue"],
  [1, "wild-ball-fight"], [1, "wild-balls"], [0, "wild-same-target"], [0, "late-rejection"],
  [0, "pause"], [1, "pause"], [1, "host-pause"], [0, "sequential-pause"], [1, "sequential-pause"]] as const)("seat %i chooses through native menus (%s)", async (seat, scenario) => {
  const game = new GameManager(phaser);
  await game.runToTitle();
  const scene = game.scene;
  scene.configureTwoPlayerMode(true, 6, false, 2);
  scene.newBattle();
  scene.currentBattle.double = true;
  scene.twoPlayerLocalInputSeat = seat;
  setSetting(SettingKeys.Turn_Mode, 1);
  const plans = new Map<number, PlannedFight>();
  const phase = new PrivateFightPhase(plans);
  const end = vi.spyOn(phase, "end").mockImplementation(() => {});
  const actors = ([0, 1] as const).map(i => {
    const p = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    scene.getPlayerParty(i).push(p);
    vi.spyOn(p, "getBattlerIndex").mockReturnValue(i);
    vi.spyOn(p, "getFieldIndex").mockReturnValue(i);
    vi.spyOn(p, "isOnField").mockReturnValue(true);
    vi.spyOn(p, "isActive").mockReturnValue(true);
    vi.spyOn(p, "getNameToRender").mockReturnValue("Player " + i);
    vi.spyOn(p, "getMoveset").mockReturnValue([new PokemonMove(MoveId.TACKLE), new PokemonMove(MoveId.HELPING_HAND)]);
    return p;
  });
  scene.currentBattle.mysteryEncounter = { misc: { shinyBadgeDuelActive: true, shinyBadgeDuelPlayerIndexes: [0, 1] } } as typeof scene.currentBattle.mysteryEncounter;
  const reserves = ([0, 1] as const).map(i => {
    const p = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.PSYDUCK), 20);
    scene.getPlayerParty(i).push(p);
    return p;
  });
  vi.spyOn(scene, "getPlayerField").mockReturnValue(actors);
  if (scenario.startsWith("wild")) {
    scene.currentBattle.mysteryEncounter = undefined;
    scene.currentBattle.battleType = BattleType.WILD;
    for (const i of [0, 1]) {
      const enemy = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PSYDUCK), 15, 0);
      scene.getEnemyParty().push(enemy);
      vi.spyOn(enemy, "isOnField").mockReturnValue(true);
      vi.spyOn(enemy, "isActive").mockReturnValue(true);
      vi.spyOn(enemy, "getBattlerIndex").mockReturnValue(scene.getEnemyBattlerIndex(i));
      scene.getPlayerPokeballCounts(i as 0 | 1)[PokeballType.POKEBALL] = 2;
    }
  } else vi.spyOn(scene, "getField").mockReturnValue(actors);
  const originalTargets = moveUtils.getMoveTargets;
  const targeting = vi.spyOn(moveUtils, "getMoveTargets").mockImplementation((...args) =>
    args[1] === MoveId.HELPING_HAND ? { targets: [0, 1], multiple: false } : originalTargets(...args));
  let release!: (v: PrivateTurnBatch) => void;
  const submit = vi.fn((_key: string, _pick: PrivateTurnPick | null, review: ReviewPrivateTurn) =>
    new Promise<PrivateTurnBatch>(resolve => { release = batch => resolve(batch && review(batch) ? batch : null); }));
  const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
  scene.uiInputs ??= {} as typeof scene.uiInputs;
  scene.uiInputs.submitPrivateFight = submit;
  scene.uiInputs.beginPrivateDraft = vi.fn();
  const skin = vi.spyOn(theme, "applyWindowAppearance");
  const mode = vi.spyOn(scene.ui, "setMode").mockResolvedValue();
  const message = vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
  const confirm = vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
  vi.spyOn(scene.ui, "playSelect").mockImplementation(() => {});
  if (scenario.startsWith("private-")) {
    const originalInputs = scene.uiInputs;
    scene.uiInputs = Object.create(originalInputs);
    onTestFinished(() => { scene.uiInputs = originalInputs; });
    Object.defineProperty(scene.uiInputs, "privateDeferredMovesEnabled", { configurable: true, value: true });
    const actor = actors[seat];
    const queued = scenario === "private-queue";
    if (queued) actor.getMoveQueue().push({ move: MoveId.BLIZZARD, useMode: MoveUseMode.NORMAL, targets: [] },
      { move: MoveId.NONE, useMode: MoveUseMode.NORMAL, targets: [] });
    else if (scenario === "private-shadow") vi.spyOn(actor, "isShadowPokemon").mockReturnValue(true);
    else vi.spyOn(actor, "getActiveHeldItems").mockReturnValue([Object.create(BerserkGeneModifier.prototype)]);
    const ai = vi.spyOn(actor, "getNextMove").mockReturnValue({ move: MoveId.TACKLE, useMode: MoveUseMode.NORMAL, targets: [1 - seat] });
    phase.start();
    if (!queued) {
      expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, seat);
      phase.chooseFight();
    } else expect(mode.mock.calls.some(([m]) => m === UiMode.COMMAND)).toBe(false);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce());
    const picks: PrivateTurnPick[] = actors.map((p, i) => i === seat ? { kind: "autoFight", actor: p.id }
      : { actor: p.id, slot: 0, move: MoveId.TACKLE, target: seat });
    expect(submit.mock.lastCall?.[1]).toEqual(picks[seat]);
    release(picks);
    await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
    expect(plans.has(actors[1 - seat].id)).toBe(true);
    expect(ai).not.toHaveBeenCalled();
    if (queued) expect(actor.getMoveQueue()).toHaveLength(2); // Browsing never prunes the stale move.
    const replay = new CommandPhase(seat, plans);
    current.mockReturnValue(replay);
    vi.spyOn(replay, "end").mockImplementation(() => {});
    replay.start();
    expect(scene.currentBattle.turnCommands[seat]?.move?.move).toBe(queued ? MoveId.NONE : MoveId.TACKLE);
    expect(ai).toHaveBeenCalledTimes(queued ? 0 : 1);
    targeting.mockRestore();
    return;
  }
  if (scenario === "shadow" || scenario === "gene") {
    expect(scene.uiInputs.privateDeferredMovesEnabled).not.toBe(true);
    if (scenario === "shadow") vi.spyOn(actors[1], "isShadowPokemon").mockReturnValue(true);
    else vi.spyOn(actors[0], "getActiveHeldItems").mockReturnValue([Object.create(BerserkGeneModifier.prototype)]);
    phase.start();
    expect(end).toHaveBeenCalledTimes(1);
    expect(mode).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    targeting.mockRestore();
    return;
  }
  phase.start();
  expect(skin).toHaveBeenLastCalledWith(seat + 1);
  expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, seat);
  if (scenario === "pause" || scenario === "host-pause" || scenario === "sequential-pause") {
    const owner = scenario === "host-pause" ? 0 : 1;
    const other = owner === 0 ? 1 : 0;
    const [oldKey, grant] = vi.mocked(scene.uiInputs.beginPrivateDraft).mock.lastCall!;
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    scene.uiInputs.broadcastTwoPlayerSettingsSnapshot = vi.fn();
    expect(phase.chooseSwitch(reserves[seat].id, false)).toBe(true);
    await Promise.resolve();
    const openedAt = 1800000000000;
    grant(owner, openedAt);
    release(null);
    await vi.waitFor(() => expect(end).toHaveBeenCalledOnce());
    expect(plans.size).toBe(0);
    expect(queue).toHaveBeenCalledWith("PrivatePauseMenuPhase", owner, plans, 1, openedAt);
    const menu = new PrivatePauseMenuPhase(owner, plans, 1, openedAt);
    current.mockReturnValue(menu);
    vi.spyOn(menu, "end").mockImplementation(() => {});
    menu.start();
    expect(mode).toHaveBeenLastCalledWith(UiMode.MENU);
    const turnMode = scenario === "sequential-pause" ? 0 : 1;
    const hostSettings = { settings: { [SettingKeys.Window_Type]: 0, [SettingKeys.Item_Set_Destiny_Knots]: 0, [SettingKeys.Turn_Mode]: turnMode } };
    if (seat === 0) setSetting(SettingKeys.Turn_Mode, turnMode);
    if (seat === 1) {
      expect(scene.applyTwoPlayerSettingsSnapshot(hostSettings)).toBe(true);
      expect(scene.inputOwner).toBe(owner);
      expect(scene.windowType).toBe(owner + 1);
    }
    expect(scene.canAcceptLocalInput()).toBe(seat === owner);
    expect(scene.canAcceptRemoteInput(other)).toBe(false);
    expect(scene.canAcceptRemoteInput(owner)).toBe(true);
    const inputs: UiInputs = Object.assign(Object.create(UiInputs.prototype), { twoPlayerInputDebugEvents: [] });
    vi.spyOn(scene.ui, "getMode").mockReturnValue(UiMode.MENU);
    const navigate = vi.spyOn(scene.ui, "processInput").mockReturnValue(true);
    expect(inputs.processRemoteInput(other, Button.ACTION)).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(inputs.processRemoteInput(owner, Button.ACTION)).toBe(true);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(Button.ACTION);
    expect(inputs.processRemoteInput(other, Button.MENU)).toBe(false);
    expect(menu.end).not.toHaveBeenCalled();
    expect(inputs.processRemoteInput(owner, Button.CANCEL)).toBe(true);
    await Promise.resolve();
    expect(menu.end).toHaveBeenCalledOnce();
    expect(scene.uiInputs.broadcastTwoPlayerSettingsSnapshot).toHaveBeenCalledTimes(2);
    if (scenario === "sequential-pause") {
      expect(queue).not.toHaveBeenCalledWith("PrivateFightPhase", plans, 1);
      expect(plans.size).toBe(0);
      targeting.mockRestore();
      return;
    }
    expect(queue).toHaveBeenCalledWith("PrivateFightPhase", plans, 1);
    const fresh = new PrivateFightPhase(plans, 1);
    current.mockReturnValue(fresh);
    fresh.start();
    expect(vi.mocked(scene.uiInputs.beginPrivateDraft).mock.lastCall![0]).not.toBe(oldKey);
    expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, seat);
    if (seat === 1) {
      // The close snapshot may arrive after the new private draft is already visible.
      scene.applyTwoPlayerSettingsSnapshot(hostSettings);
      expect(scene.windowType).toBe(2);
      expect(scene.inputOwner).toBe("both");
      expect(scene.canAcceptLocalInput()).toBe(true);
      vi.mocked(scene.ui.getMode).mockReturnValue(UiMode.COMMAND);
      expect(inputs.submitUiButton(Button.RIGHT)).toBe(true);
      expect(navigate).toHaveBeenLastCalledWith(Button.RIGHT);
      expect(inputs.processRemoteInput(0, Button.LEFT)).toBe(false);
    }
    targeting.mockRestore();
    return;
  }
  if (scenario.startsWith("wild")) {
    Object.defineProperty(scene.uiInputs, "privateFightSeats", { configurable: true, value: 2 });
    setSetting(SettingKeys.Turn_Mode, 0);
    expect(canPlanPrivateTurn()).toBe(false);
    setSetting(SettingKeys.Turn_Mode, 1);
    expect(canPlanPrivateTurn()).toBe(true);
    scene.currentBattle.battleType = BattleType.TRAINER;
    expect(canPlanPrivateTurn()).toBe(false);
    scene.currentBattle.battleType = BattleType.WILD;
    const slots = [scene.getEnemyBattlerIndex(0), scene.getEnemyBattlerIndex(scenario === "wild-same-target" ? 0 : 1)];
    const picks = actors.map((actor, i) => scenario === "wild-fights" || (scenario === "wild-ball-fight" && i === 1)
      ? { actor: actor.id, slot: 0, move: MoveId.TACKLE, target: slots[i] }
      : { actor: actor.id, kind: "ball", ball: PokeballType.POKEBALL, targetId: scene.getField()[slots[i]].id }) as NonNullable<PrivateTurnBatch>;
    const local = picks[seat];
    expect("kind" in local ? phase.chooseBall(PokeballType.POKEBALL) : phase.chooseMove(0)).toBe(true);
    expect(mode.mock.lastCall?.[0]).toBe(UiMode.TARGET_SELECT);
    mode.mock.lastCall![3]([slots[seat]]);
    await Promise.resolve();
    expect(submit).toHaveBeenCalledWith(expect.any(String), local, expect.any(Function));
    release(picks);
    await Promise.resolve();
    expect(plans.size).toBe(2);
    for (const i of [0, 1] as const) {
      const command = new CommandPhase(i, plans);
      current.mockReturnValue(command);
      vi.spyOn(command, "end").mockImplementation(() => {});
      command.start();
      const queued = scene.currentBattle.turnCommands[i];
      if ("kind" in picks[i]) expect(queued).toMatchObject({
        command: Command.BALL, targets: [slots[i]], captureTargetId: scene.getField()[slots[i]].id,
      });
      else expect(queued?.move).toMatchObject({ move: MoveId.TACKLE, targets: [slots[i]] });
      expect(scene.getPlayerPokeballCounts(i)[PokeballType.POKEBALL]).toBe(2);
      expect(command.end).toHaveBeenCalledTimes(1);
    }
    if (scenario === "wild-same-target") {
      scene.currentBattle.capturedBattlerIndexesThisTurn.add(slots[0]);
      const secondThrow = new AttemptCapturePhase(0, PokeballType.POKEBALL, 1, actors[1]);
      vi.spyOn(secondThrow, "end").mockImplementation(() => {});
      secondThrow.start();
      expect(secondThrow.end).toHaveBeenCalledOnce();
      expect(scene.getPlayerPokeballCounts(1)[PokeballType.POKEBALL]).toBe(2);
    }
    targeting.mockRestore();
    return;
  }
  const commandMenu = new CommandUiHandler();
  const fightMenu = new FightUiHandler();
  phase.cursors.command = Command.POKEMON;
  expect(commandMenu.processInput(Button.ACTION)).toBe(true);
  expect(mode).toHaveBeenLastCalledWith(UiMode.PARTY, PartyUiMode.SWITCH, seat, null, PartyUiHandler.FilterNonFainted);
  const partyMenu = new PartyUiHandler();
  Object.assign(partyMenu, {
    fieldIndex: seat, partyUiMode: PartyUiMode.SWITCH, partyDiscardModeButton: { clear() {} },
    clearOptions() {}, selectFilter: PartyUiHandler.FilterNonFainted,
  });
  expect(partyMenu.processInput(Button.CANCEL)).toBe(true);
  expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, seat);
  expect(submit).not.toHaveBeenCalled();
  expect(phase.chooseSwitch(actors[seat].id, false)).toBe(false);
  expect(phase.chooseSwitch(reserves[1 - seat].id, false)).toBe(false);
  expect(phase.chooseSwitch(reserves[seat].id, true)).toBe(false);
  const trapped = vi.spyOn(actors[seat], "isTrapped").mockImplementation(messages => {
    messages?.push("Trapped by an ability");
    return true;
  });
  expect(phase.chooseSwitch(reserves[seat].id, false)).toBe(false);
  expect(phase.getSwitchBlock(false)).toBe("Trapped by an ability");
  phase.chooseRun();
  expect(message.mock.lastCall?.[0]).toBe("Trapped by an ability");
  expect(submit).not.toHaveBeenCalled();
  trapped.mockRestore();
  phase.cursors.command = Command.BALL;
  commandMenu.processInput(Button.ACTION);
  expect(confirm).toHaveBeenLastCalledWith(UiMode.BALL);
  const balls = scene.ui.handlers[UiMode.BALL] as BallUiHandler;
  if (scenario === "bag") {
    const move = new PokemonMove(MoveId.TACKLE, 3);
    reserves[0].moveset = [move];
    scene.getPlayerBagMedicines(0).push({ typeId: "ETHER", quantity: 1 });
    scene.getPlayerPokeballCounts(1)[PokeballType.CLONE_BALL] = 1;
    balls.show([]);
    scene.getPlayerPokeballCounts(seat)[PokeballType.POKEBALL] = 1;
    balls.setCursor(0);
    balls.processInput(Button.ACTION);
    expect(mode).toHaveBeenLastCalledWith(UiMode.MESSAGE);
    message.mock.lastCall![2]!();
    expect(confirm).toHaveBeenLastCalledWith(UiMode.BALL);
    expect(scene.getPlayerPokeballCounts(seat)[PokeballType.POKEBALL]).toBe(1);
    expect(submit).not.toHaveBeenCalled();
    if (seat === 0) {
      expect(phase.handleMedicineCommand("ETHER", actors[1].id, 0)).toBe(false);
      expect(phase.handleMedicineCommand("ETHER", reserves[0].id)).toBe(false);
      balls.processInput(Button.RIGHT);
      balls.processInput(Button.ACTION);
      expect(mode.mock.lastCall?.slice(0, 3)).toEqual([UiMode.PARTY, PartyUiMode.MOVE_MODIFIER, seat]);
      mode.mock.lastCall![3](6, PartyOption.CANCEL);
      await Promise.resolve();
      expect(confirm).toHaveBeenLastCalledWith(UiMode.BALL, true);
      expect(submit).not.toHaveBeenCalled();
      balls.processInput(Button.ACTION);
      mode.mock.lastCall![3](1, PartyOption.MOVE_1);
    } else {
      balls.setCursor(balls["pokeballTypes"].indexOf(PokeballType.CLONE_BALL));
      balls.processInput(Button.ACTION);
      expect(mode.mock.lastCall?.[0]).toBe(UiMode.TARGET_SELECT);
      mode.mock.lastCall![3]([]);
      expect(submit).not.toHaveBeenCalled();
      balls.processInput(Button.ACTION);
      mode.mock.lastCall![3]([0]);
    }
    balls.clear();
    const batch: PrivateTurnBatch = [
      { kind: "medicine", typeId: "ETHER", actor: actors[0].id, targetId: reserves[0].id, moveIndex: 0 },
      { kind: "ball", actor: actors[1].id, ball: PokeballType.CLONE_BALL, targetId: actors[0].id },
    ];
    await Promise.resolve();
    expect(submit).toHaveBeenCalledWith(expect.any(String), batch[seat], expect.any(Function));
    expect(plans.size).toBe(0);
    release(batch);
    await Promise.resolve();
    expect(end).toHaveBeenCalledTimes(1);
    for (const i of [0, 1]) {
      const command = new CommandPhase(i, plans);
      current.mockReturnValue(command);
      vi.spyOn(command, "end").mockImplementation(() => {});
      command.start();
      expect(command.end).toHaveBeenCalledTimes(1);
    }
    expect(scene.currentBattle.turnCommands[0]?.medicine).toEqual({ typeId: "ETHER", targetId: reserves[0].id, moveIndex: 0 });
    expect(scene.currentBattle.turnCommands[1]).toMatchObject({ command: Command.BALL, targets: [0], cloneTargetId: actors[0].id });
    expect(scene.getPlayerBagMedicines(0)[0].quantity).toBe(1);
    expect(scene.getPlayerPokeballCounts(1)[PokeballType.CLONE_BALL]).toBe(1);
    targeting.mockRestore();
    return;
  }
  phase.cursors.command = Command.RUN;
  commandMenu.processInput(Button.ACTION);
  expect(confirm.mock.lastCall?.[0]).toBe(UiMode.CONFIRM);
  confirm.mock.lastCall![2](); // No: neither player is committed.
  expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, seat);
  phase.cursors.command = Command.FIGHT;
  commandMenu.processInput(Button.ACTION);
  expect(mode).toHaveBeenLastCalledWith(UiMode.FIGHT, seat);
  phase.cursors.move = 1;
  fightMenu.processInput(Button.ACTION);
  expect(mode.mock.lastCall?.[0]).toBe(UiMode.TARGET_SELECT);
  mode.mock.lastCall![3]([]); // Cancel the target on the field.
  expect(mode).toHaveBeenLastCalledWith(UiMode.FIGHT, seat);
  expect(submit).not.toHaveBeenCalled();
  if (scenario === "fallback") {
    fightMenu.processInput(Button.CANCEL);
    expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, seat);
    phase.cursors.command = Command.RUN;
    commandMenu.processInput(Button.ACTION);
    confirm.mock.lastCall![1]();
    await Promise.resolve();
    expect(submit).toHaveBeenCalledWith(expect.any(String), null, expect.any(Function));
    expect(end).not.toHaveBeenCalled();
    release(null);
    await Promise.resolve();
    expect(plans.size).toBe(0);
    expect(end).toHaveBeenCalledTimes(1);
    targeting.mockRestore();
    current.mockReturnValue(new CommandPhase(seat));
    expect(commandMenu.getCursor()).toBe(Command.FIGHT);
    expect(fightMenu.getCursor()).toBe(0);
    return;
  }
  const picks = actors.map((p, i) => i === 1 || scenario === "switches"
    ? { kind: "switch", actor: p.id, reserve: reserves[i].id, baton: false }
    : { actor: p.id, move: 33, slot: 0, target: 1 - i }) as [PrivateTurnPick, PrivateTurnPick];
  if ("kind" in picks[seat]) {
    Object.assign(partyMenu, { optionsMode: true, cursor: 1, optionsCursor: 0, options: [PartyOption.SEND_OUT] });
    expect(partyMenu.processInput(Button.ACTION)).toBe(true);
  } else {
    phase.cursors.move = 0;
    fightMenu.processInput(Button.ACTION);
  }
  await Promise.resolve();
  expect(submit).toHaveBeenCalledWith(expect.any(String), picks[seat], expect.any(Function));
  expect(plans.size).toBe(0);
  expect(end).not.toHaveBeenCalled();
  if (scenario === "invalid") {
    picks[1 - seat] = { ...picks[1 - seat], actor: actors[seat].id };
    release(picks);
    await Promise.resolve();
    expect(plans.size).toBe(0);
    expect(end).toHaveBeenCalledTimes(1);
    targeting.mockRestore();
    return;
  }
  release(picks);
  await Promise.resolve();
  expect(skin).toHaveBeenLastCalledWith(5);
  expect(end).toHaveBeenCalledTimes(1);
  targeting.mockRestore();
  if (scenario === "late-rejection") {
    vi.spyOn(moveUtils, "getMoveTargets").mockReturnValueOnce({ targets: [], multiple: false });
    const command = new CommandPhase(0, plans);
    current.mockReturnValue(command);
    vi.spyOn(command, "end").mockImplementation(() => {});
    command.start();
    expect(plans.size).toBe(0);
    expect(scene.currentBattle.turnCommands[0]).toBeFalsy();
    expect(mode).toHaveBeenLastCalledWith(UiMode.COMMAND, 0);
    expect(command.end).not.toHaveBeenCalled();
    return;
  }
  for (const i of [0, 1]) {
    const command = new CommandPhase(i, plans);
    current.mockReturnValue(command);
    vi.spyOn(command, "end").mockImplementation(() => {});
    command.start();
    if ("kind" in picks[i]) expect(scene.currentBattle.turnCommands[i]).toMatchObject({ command: Command.POKEMON, cursor: 1, args: [false] });
    else expect(scene.currentBattle.turnCommands[i]?.move).toMatchObject({ move: MoveId.TACKLE, targets: [1 - i] });
    expect(command.end).toHaveBeenCalledTimes(1);
  }
});
