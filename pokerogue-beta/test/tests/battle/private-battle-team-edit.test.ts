import { Button } from "#enums/buttons";
import { Challenges } from "#enums/challenges";
import { modifierTypes } from "#data/data-lists";
import type { ConfirmUiHandler } from "#ui/confirm-ui-handler";
import { MoveId } from "#enums/move-id";
import { moveEditKey } from "#utils/private-move-edits";
import type { SummaryUiHandler } from "#ui/summary-ui-handler";
import type { BaseOptionSelectUiHandler } from "#ui/base-option-select-ui-handler";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { PrivateFightPhase, type PlannedFight } from "#phases/private-fight-phase";
import { GameManager } from "#test/framework/game-manager";
import { PartyOption, PartyUiMode, type PartyUiHandler } from "#ui/party-ui-handler";
import type { RenameFormUiHandler } from "#ui/rename-form-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import type { PrivateRewardController } from "#utils/private-rewards";
import Phaser from "phaser";
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";

describe("Private battle team edits", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let phase: PrivateFightPhase;
  let controller: PrivateRewardController;
  let plans: Map<number, PlannedFight>;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    scene.twoPlayerLocalInputSeat = 1;
    scene.privateTurnSelection = true;
    for (const owner of [0, 1, 2] as const) {
      scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 5));
    }
    plans = new Map();
    phase = new PrivateFightPhase(plans);
    phase["actor"] = scene.getPlayerParty(1)[0];
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.uiInputs, "privateBattleTeamEditEnabled", "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "openBattleTeamEdits").mockImplementation((_key, c) => { controller = c; });
    vi.spyOn(scene.uiInputs, "submitBattleTeamEdit").mockImplementation(() => {});
    phase["openTeamEdits"]("battle:test");
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });
  async function party() {
    await game.scene.ui.setMode(UiMode.PARTY, PartyUiMode.SWITCH, 0, undefined, undefined, undefined,
      undefined, undefined, undefined, { playerIndex: 1 });
    return game.scene.ui.getHandler() as PartyUiHandler;
  }

  function hardcoreReserve(owner: 0 | 1 | 2 = 1) {
    const scene = game.scene;
    vi.spyOn(scene.gameMode, "hasChallenge").mockImplementation(challenge => challenge === Challenges.HARDCORE);
    vi.spyOn(scene.uiInputs, "privateBattleHardcoreReleaseEnabled", "get").mockReturnValue(true);
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 5);
    scene.getPlayerParty(owner).push(pokemon);
    pokemon.hp = 0;
    return pokemon;
  }

  it.each([0, 1, 2] as const)("releases only P%i's fainted Hardcore reserve and recovers its items", async owner => {
    const pokemon = hardcoreReserve(owner);
    controller.ready();
    const scene = game.scene;
    const item = modifierTypes.LEFTOVERS().newModifier(pokemon)!;
    scene.addModifier(item, true, false, false, true, undefined, owner);
    const action = { kind: "release-fainted", revision: 0, pokemonId: pokemon.id } as const;
    const before = controller.review(owner, action).digest;
    expect(controller.review(owner, action).accepted).toBe(true);
    expect(controller.review((owner + 1) % 3, action).accepted).toBe(false);
    await controller.apply(owner, action);
    expect(scene.getPlayerParty(owner)).not.toContain(pokemon);
    expect(scene.getPlayerBag(owner)).toHaveLength(1);
    expect(scene.getPlayerModifiers(owner)).not.toContain(item);
    for (const other of [0, 1, 2] as const) if (other !== owner) {
      expect(scene.getPlayerParty(other)).toHaveLength(1);
      expect(scene.getPlayerBag(other)).toHaveLength(0);
    }
    expect(controller.review(owner, action).accepted).toBe(false);
    expect(controller.review(owner, action).digest).not.toBe(before);
    expect(plans.size).toBe(0);
    expect(phase["localPicks"]).toEqual([]);
  });

  it("protects live Pokemon, active field slots, unnegotiated rooms and locked commands", () => {
    const pokemon = hardcoreReserve();
    controller.ready();
    const action = { kind: "release-fainted", revision: 0, pokemonId: pokemon.id } as const;
    const review = () => controller.review(1, action).accepted;
    expect(review()).toBe(true);
    pokemon.hp = 1;
    expect(review()).toBe(false);
    pokemon.hp = 0;
    vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
    expect(review()).toBe(false);
    vi.spyOn(pokemon, "isOnField").mockReturnValue(false);
    const lead = game.scene.getPlayerParty(1)[0];
    lead.hp = 0;
    expect(controller.review(1, { ...action, pokemonId: lead.id }).accepted).toBe(false);
    phase["commandLocked"] = true;
    expect(phase.canReleaseFainted(pokemon.id)).toBe(false);
    phase["commandLocked"] = false;
    phase["localPicks"] = [{ kind: "pass", actor: lead.id }];
    expect(phase.canReleaseFainted(pokemon.id)).toBe(false);
    phase["localPicks"] = [];
    vi.spyOn(game.scene.uiInputs, "privateBattleHardcoreReleaseEnabled", "get").mockReturnValue(false);
    expect(review()).toBe(false);
    vi.spyOn(game.scene.uiInputs, "privateBattleHardcoreReleaseEnabled", "get").mockReturnValue(true);
    vi.spyOn(game.scene.gameMode, "hasChallenge").mockReturnValue(false);
    expect(review()).toBe(false);
  });

  it("cancels Hardcore release locally and removes the reserve only after synchronized confirmation", async () => {
    const pokemon = hardcoreReserve();
    controller.ready();
    const scene = game.scene;
    const handler = await party();
    handler.setCursor(1);
    handler.showOptions();
    expect(handler["options"]).toEqual([PartyOption.SUMMARY, PartyOption.POKEDEX, PartyOption.RELEASE, PartyOption.CANCEL]);
    vi.spyOn(handler, "showText").mockImplementation((_text, _delay, callback) => { callback?.(); });
    for (const button of [Button.ACTION, Button.CANCEL]) {
      handler["processActionButtonForOptions"](PartyOption.RELEASE);
      await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.CONFIRM));
      const dialog = scene.ui.getHandler() as ConfirmUiHandler;
      dialog.setCursor(1); dialog.processInput(button);
      await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
      expect(scene.uiInputs.submitBattleTeamEdit).not.toHaveBeenCalled();
      expect(scene.getPlayerParty(1)).toContain(pokemon);
    }
    handler["processActionButtonForOptions"](PartyOption.RELEASE);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.CONFIRM));
    (scene.ui.getHandler() as ConfirmUiHandler).processInput(Button.ACTION);
    const action = { kind: "release-fainted", revision: 0, pokemonId: pokemon.id } as const;
    await vi.waitFor(() => expect(scene.uiInputs.submitBattleTeamEdit).toHaveBeenCalledWith(action));
    expect(scene.getPlayerParty(1)).toContain(pokemon);
    expect(phase.teamEditingLocked).toBe(true);
    await controller.apply(1, action); controller.result(1, true, false);
    expect(scene.getPlayerParty(1)).not.toContain(pokemon);
    expect(handler.getCursor()).toBe(0);
    expect(handler.active).toBe(true);
    expect(phase.teamEditingLocked).toBe(false);
    expect(plans.size).toBe(0);
  });

  it("only exposes editing after negotiation, for human seats that have not locked a move", async () => {
    expect(phase.canEditTeam).toBe(false);
    controller.ready();
    expect(phase.canEditTeam).toBe(true);
    const handler = await party();
    handler.updateOptions();
    expect(handler["options"]).toContain(PartyOption.RENAME);
    expect(handler["options"]).toContain(PartyOption.UNPAUSE_EVOLUTION);
    expect(handler["options"]).not.toContain(PartyOption.RELEASE);
    phase["commandLocked"] = true;
    handler.updateOptions();
    expect(handler["options"]).not.toContain(PartyOption.RENAME);
    expect(phase.canEditTeam).toBe(false);
    phase["commandLocked"] = false;
    game.scene.twoPlayerLocalInputSeat = "ep";
    expect(phase.canEditTeam).toBe(false);
  });

  it.each([0, 1, 2] as const)("commits P%i's edits without modifying another party or consuming a command", async owner => {
    controller.ready();
    const pokemon = game.scene.getPlayerParty(owner)[0];
    const action = { kind: "rename", revision: 0, pokemonId: pokemon.id, nickname: btoa("Sprout") } as const;
    const before = controller.review(owner, action).digest;
    expect(controller.review(owner, action).accepted).toBe(true);
    expect(controller.review((owner + 1) % 3, action).accepted).toBe(false);
    expect(controller.review(3, action).accepted).toBe(false);
    await controller.apply(owner, action);
    expect(pokemon.nickname).toBe(action.nickname);
    expect(controller.review(owner, action).accepted).toBe(false);
    expect(controller.review(owner, action).digest).not.toBe(before);
    await controller.apply(owner, { kind: "set-evolution-paused", revision: 1, pokemonId: pokemon.id, paused: true });
    expect(pokemon.pauseEvolutions).toBe(true);
    await controller.apply(owner, { kind: "set-evolution-paused", revision: 2, pokemonId: pokemon.id, paused: false });
    expect(pokemon.pauseEvolutions).toBe(false);
    expect(plans.size).toBe(0);
    expect(phase["localPicks"]).toEqual([]);
    expect(phase["commandLocked"]).toBe(false);
  });

  it("keeps an already-locked move while reviewing another player's edit", async () => {
    controller.ready();
    phase["commandLocked"] = true;
    const pick = { kind: "pass", actor: 123 } as const;
    phase["localPicks"] = [pick];
    plans.set(123, pick);
    const pokemon = game.scene.getPlayerParty(2)[0];
    const action = { kind: "rename", revision: 0, pokemonId: pokemon.id, nickname: btoa("Leaf") } as const;
    expect(controller.review(2, action).accepted).toBe(true);
    await controller.apply(2, action);
    controller.result(2, true, false);
    expect(phase["localPicks"]).toEqual([pick]);
    expect(plans.get(123)).toEqual(pick);
    expect(phase["commandLocked"]).toBe(true);
  });

  it("submits a battle menu evolution toggle and refreshes that menu only after commit", async () => {
    controller.ready();
    const handler = await party();
    const pokemon = game.scene.getPlayerParty(1)[0];
    handler.showOptions();
    handler["optionsCursor"] = handler["options"].indexOf(PartyOption.UNPAUSE_EVOLUTION);
    game.scene.uiInputs["processLocalButtonInput"](Button.ACTION, true);
    const action = { kind: "set-evolution-paused", revision: 0, pokemonId: pokemon.id, paused: true } as const;
    await vi.waitFor(() => expect(game.scene.uiInputs.submitBattleTeamEdit).toHaveBeenCalledWith(action));
    expect(pokemon.pauseEvolutions).toBeFalsy();
    expect(phase.teamEditingLocked).toBe(true);
    expect(game.scene.uiInputs["processLocalButtonInput"](Button.CANCEL, true)).toBe(false);
    await controller.apply(1, action);
    controller.result(1, true, false);
    expect(pokemon.pauseEvolutions).toBe(true);
    expect(game.scene.ui.getMode()).toBe(UiMode.PARTY);
    expect(handler.active).toBe(true);
    expect(phase.teamEditingLocked).toBe(false);
  });

  it("uses the normal Rename dialog, cancels locally, and ignores callbacks after a pause", async () => {
    controller.ready();
    const scene = game.scene;
    const handler = await party();
    const pokemon = scene.getPlayerParty(1)[0];
    const rename = scene.ui.handlers[UiMode.RENAME_POKEMON] as RenameFormUiHandler;
    rename["inputs"][0].setFocus = vi.fn();
    const show = vi.spyOn(rename, "show");
    handler["processRenameOption"](pokemon);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.RENAME_POKEMON));
    rename["cancelAction"]!();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    expect(scene.uiInputs.submitBattleTeamEdit).not.toHaveBeenCalled();
    handler["processRenameOption"](pokemon);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.RENAME_POKEMON));
    const stale = show.mock.calls.at(-1)![0][0].buttonActions[0];
    phase.pausing = true;
    await scene.ui.dismissPrivateDraft();
    stale(btoa("Too late"));
    expect(scene.uiInputs.submitBattleTeamEdit).not.toHaveBeenCalled();
    expect(rename.active).toBe(false);
    expect(pokemon.nickname).toBeFalsy();
  });

  it("accepts Enter in the battle Rename form without turning it into a move command", async () => {
    controller.ready();
    const scene = game.scene;
    const handler = await party();
    const pokemon = scene.getPlayerParty(1)[0];
    const rename = scene.ui.handlers[UiMode.RENAME_POKEMON] as RenameFormUiHandler;
    rename["inputs"][0].setFocus = vi.fn();
    handler["processRenameOption"](pokemon);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.RENAME_POKEMON));
    rename["inputs"][0].text = "Sprout";
    expect(scene.uiInputs["processLocalButtonInput"](Button.SUBMIT, true)).toBe(true);
    const action = { kind: "rename", revision: 0, pokemonId: pokemon.id, nickname: btoa("Sprout") } as const;
    await vi.waitFor(() => expect(scene.uiInputs.submitBattleTeamEdit).toHaveBeenCalledWith(action));
    expect(pokemon.nickname).toBeFalsy();
    await controller.apply(1, action);
    controller.result(1, true, false);
    expect(pokemon.nickname).toBe(action.nickname);
    expect(scene.ui.getMode()).toBe(UiMode.PARTY);
    expect(plans.size).toBe(0);
  });

  it("rejects malformed edits and an evolution preference for a fully evolved Pokemon", () => {
    controller.ready();
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.VENUSAUR), 50);
    game.scene.getPlayerParty(1).push(pokemon);
    expect(controller.review(1, { kind: "set-evolution-paused", revision: 0, pokemonId: pokemon.id, paused: true }).accepted).toBe(false);
    expect(controller.review(1, { kind: "rename", revision: 0, pokemonId: pokemon.id, nickname: "bad base64" }).accepted).toBe(false);
    expect(controller.review(1, { kind: "buy", revision: 0, option: 0, bag: true }).accepted).toBe(false);
  });

  it("synchronizes summary swaps without forgetting moves or unlocking selected commands", async () => {
    controller.ready();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.moveset = [];
    [MoveId.GROWTH, MoveId.PROTECT].forEach((id, i) => pokemon.setMove(i, id));
    const original = [...pokemon.moveset];
    const action = { kind: "swap-moves", revision: 0, pokemonId: pokemon.id, movesKey: moveEditKey(pokemon), from: 0, to: 1 } as const;
    expect(controller.review(1, action).accepted).toBe(false);
    vi.spyOn(scene.uiInputs, "privateBattleMoveEditEnabled", "get").mockReturnValue(true);
    expect(controller.review(0, action).accepted).toBe(false);
    expect(controller.review(1, { kind: "delete-move", revision: 0, pokemonId: pokemon.id, movesKey: action.movesKey, from: 0 }).accepted).toBe(false);
    phase["commandLocked"] = true;
    expect(phase.editMoves(action)).toBe(false);
    phase["commandLocked"] = false;
    phase["localPicks"] = [{ kind: "pass", actor: pokemon.id }];
    expect(phase.editMoves(action)).toBe(false);
    phase["localPicks"] = [];
    const handler = await party();
    handler["processSummaryOption"](pokemon);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.SUMMARY));
    const summary = scene.ui.getHandler() as SummaryUiHandler;
    summary.setCursor(2);
    scene.tweens.getTweensOf(summary["summaryPageTransitionContainer"]).forEach(t => t.complete());
    summary.showMoveSelect();
    summary.processInput(Button.ACTION);
    const options = scene.ui.getHandler() as BaseOptionSelectUiHandler;
    expect(options["config"]!.options.map(o => o.label)).toEqual(["Swap Move", "Cancel"]);
    options.processInput(Button.ACTION);
    summary.setCursor(1); summary.processInput(Button.ACTION);
    expect(scene.uiInputs.submitBattleTeamEdit).toHaveBeenCalledWith(action);
    expect(pokemon.moveset).toEqual(original);
    expect(scene.uiInputs["processLocalButtonInput"](Button.CANCEL, true)).toBe(false);
    const refresh = phase["refreshMoveChoices"] = vi.fn();
    const before = controller.review(1, action).digest;
    await controller.apply(1, action); controller.result(1, true, false);
    expect(refresh).toHaveBeenCalledOnce();
    expect(pokemon.moveset).toEqual([original[1], original[0]]);
    expect(controller.review(1, { ...action, revision: 1 }).accepted).toBe(false);
    expect(controller.review(1, action).digest).not.toBe(before);
    expect(scene.ui.getMode()).toBe(UiMode.SUMMARY);
    expect(summary["moveCursor"]).toBe(1);
    expect(phase.teamEditingLocked).toBe(false);
  });
});
