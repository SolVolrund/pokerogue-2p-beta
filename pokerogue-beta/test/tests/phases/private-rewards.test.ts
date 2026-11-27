import { modifierTypes } from "#data/data-lists";
import { classicFixedBattles } from "#data/trainers/fixed-battle-configs";
import { getPokeballDescription, getPokeballDisplayName } from "#data/pokeball";
import { EvolutionItem } from "#balance/pokemon-evolutions";
import { ContestType } from "#data/contests/contest-type";
import { Nature } from "#enums/nature";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Button } from "#enums/buttons";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { LearnableMoveSource } from "#enums/learnable-move-source";
import { LearnMoveType } from "#enums/learn-move-type";
import { EVOLVE_MOVE } from "#app/constants";
import { activeOverrides } from "#app/overrides";
import { PokeballType } from "#enums/pokeball";
import type { SummaryUiHandler } from "#ui/summary-ui-handler";
import type { ConfirmUiHandler } from "#ui/confirm-ui-handler";
import type { EvolutionSceneUiHandler } from "#ui/evolution-scene-ui-handler";
import { Pokemon } from "#field/pokemon";
import { LockModifierTiersModifier, ShinyBadgeModifier } from "#modifiers/modifier";
import {
  ModifierTypeOption,
  BerryModifierType,
  TmModifierType,
  EvolutionItemModifierType,
  PokemonNatureChangeModifierType,
  TerastallizeModifierType,
  overridePlayerModifierTypeOptions,
  type ModifierOverride,
  type ModifierType,
  type PokemonModifierType,
} from "#modifiers/modifier-type";
import { PrivateRewardPhase, canUsePrivateRewards } from "#phases/private-reward-phase";
import { PrivatePauseMenuPhase } from "#phases/private-fight-phase";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { GameManager } from "#test/framework/game-manager";
import { PartyOption, PartyUiMode, type PartyUiHandler } from "#ui/party-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { validRewardNickname, type PrivateRewardController } from "#utils/private-rewards";
import { moveEditKey } from "#utils/private-move-edits";
import type { BaseOptionSelectUiHandler } from "#ui/base-option-select-ui-handler";
import type { RenameFormUiHandler } from "#ui/rename-form-ui-handler";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import Phaser from "phaser";
import i18next from "i18next";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private rewards", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let phase: PrivateRewardPhase;
  let controller: PrivateRewardController;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 1;
    vi.spyOn(scene.uiInputs, "privateRewardsEnabled", "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "privateRewardProgressionEnabled", "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => {
      controller = c;
    });
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    for (const owner of [0, 1, 2] as const) {
      scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 50));
      scene.setPlayerMoney(100000, owner);
    }
    phase = new PrivateRewardPhase();
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  function offer(owner: 0 | 1 | 2, type: ModifierType = modifierTypes.LEFTOVERS()) {
    const option = new ModifierTypeOption(type, 0);
    phase["sessions"][owner].view.options = [option];
    phase["sessions"][owner].phase["typeOptions"] = [option];
    return type;
  }

  function observeRewards() {
    const scene = game.scene;
    scene.twoPlayerEnemyPlayerMode = true;
    scene.twoPlayerLocalInputSeat = "ep";
    vi.spyOn(scene.uiInputs, "privateMenuObserversEnabled", "get").mockReturnValue(true);
    phase = new PrivateRewardPhase();
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
  }

  it.each([25, 55, 95, 115, 145, 165, 195])("preserves floor %i's fixed offers for every private seat and shared handoff", wave => {
    const settings = classicFixedBattles[wave].customModifierRewardSettings!;
    game.scene.currentBattle.waveIndex = wave;
    phase = new PrivateRewardPhase(undefined, 0, false, undefined, settings);
    phase.start();
    for (const session of phase["sessions"]) {
      expect(session.phase["customModifierSettings"]).toBe(settings);
      expect(session.view.options.map(option => option.type.tier)).toEqual(settings.guaranteedModifierTiers);
      expect(session.done).toBe(false);
    }
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    phase["queueFallback"]();
    expect(queue).toHaveBeenCalledTimes(3);
    for (const [copied] of queue.mock.calls) {
      const shared = copied as SelectModifierPhase;
      const owner = shared["playerIndex"];
      expect(shared["customModifierSettings"]?.guaranteedModifierTypeOptions)
        .toBe(phase["sessions"][owner].view.options);
      expect(shared["customModifierSettings"]?.allowLuckUpgrades).toBe(false);
    }
  });

  it("uses normal rerolls after fixed initial offers, matching sequential rewards", async () => {
    const settings = classicFixedBattles[195].customModifierRewardSettings!;
    phase = new PrivateRewardPhase(undefined, 0, false, undefined, settings);
    phase.start();
    const otherOffers = phase["sessions"][0].view.options;
    const cost = phase["sessions"][1].phase.getRerollCost(false);
    await controller.apply(1, { kind: "reroll", revision: 0 });
    expect(phase["sessions"][1].phase["customModifierSettings"]).toBeUndefined();
    expect(phase["sessions"][1].view.options).toHaveLength(3);
    expect(game.scene.getPlayerMoney(1)).toBe(100000 - cost);
    expect(phase["sessions"][0].view.options).toBe(otherOffers);
  });

  it("keeps locked tiers for the normal reroll slot count, matching sequential rewards", async () => {
    const scene = game.scene;
    const settings = classicFixedBattles[195].customModifierRewardSettings!;
    scene.getPlayerModifiers(1).push(new LockModifierTiersModifier(modifierTypes.LOCK_CAPSULE()));
    scene.lockModifierTiers = true;
    phase = new PrivateRewardPhase(undefined, 0, false, undefined, settings);
    phase.start();
    await controller.apply(1, { kind: "reroll", revision: 0 });
    expect(phase["sessions"][1].view.options.map(option => option.type.tier))
      .toEqual(settings.guaranteedModifierTiers!.slice(0, 3));
  });

  it("resumes fixed rewards after a shared pause without regenerating offers", async () => {
    const scene = game.scene;
    const settings = classicFixedBattles[195].customModifierRewardSettings!;
    phase = new PrivateRewardPhase(undefined, 0, false, undefined, settings);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    const sessions = phase["sessions"];
    await controller.apply(1, { kind: "pause", revision: 0 });
    const queue = vi.spyOn(scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(scene.uiInputs, "broadcastTwoPlayerSettingsSnapshot").mockReturnValue(false);
    await phase["finish"]();
    const pause = queue.mock.lastCall![0] as PrivatePauseMenuPhase;
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(pause);
    vi.spyOn(pause, "end").mockImplementation(() => {});
    pause.start();
    await pause.resume();
    const resumed = queue.mock.lastCall![0] as PrivateRewardPhase;
    expect(resumed).toBeInstanceOf(PrivateRewardPhase);
    expect(resumed["initialRewardSettings"]).toBe(settings);
    const prepare = vi.spyOn(SelectModifierPhase.prototype, "prepareRewardOptions");
    resumed.start();
    expect(prepare).not.toHaveBeenCalled();
    expect(resumed["sessions"]).toBe(sessions);
  });

  it.each([0, 1, 2] as const)("shows P%i's ball design and stock on rewards and hover details", async owner => {
    const scene = game.scene;
    const designs = ["safari", "moon", "net"] as const;
    const counts = [11, 22, 33];
    for (const player of scene.getActivePlayerIndexes()) {
      scene.getPlayerState(player).ballDesign = designs[player];
      scene.getPlayerPokeballCounts(player)[PokeballType.POKEBALL] = counts[player];
    }
    scene.twoPlayerLocalInputSeat = owner;
    scene.setActivePlayerIndex(owner === 0 ? 1 : 0);
    const active = scene.activePlayerIndex;
    const type = offer(owner, modifierTypes.POKEBALL());
    const sprite = vi.spyOn(scene.add, "sprite");
    const rng = Phaser.Math.RND.state();
    await phase["showRewards"]();
    const menu = scene.ui.handlers[UiMode.MODIFIER_SELECT] as ModifierSelectUiHandler;
    const ballName = getPokeballDisplayName(PokeballType.POKEBALL, designs[owner]);
    const name = i18next.t("modifierType:ModifierType.AddPokeballModifierType.name", {
      modifierCount: 5, pokeballName: ballName,
    });
    const description = i18next.t("modifierType:ModifierType.AddPokeballModifierType.inventory", {
      modifierCount: 5, pokeballName: ballName, pokeballAmount: counts[owner],
    }) + "\n" + getPokeballDescription(PokeballType.POKEBALL, designs[owner]);
    expect(menu.options[0]["itemText"].text).toBe(name);
    expect(sprite).toHaveBeenCalledWith(0, 0, "kurt_ball_icons", `kurt_${designs[owner]}_ball`);
    expect(scene.activePlayerIndex).toBe(active);
    expect(Phaser.Math.RND.state()).toBe(rng);
    const message = scene.ui.getMessageHandler();
    const nameIcon = vi.spyOn(message["nameIcon"], "setTexture");
    menu.setRowCursor(1);
    for (const player of scene.getActivePlayerIndexes()) {
      scene.setActivePlayerIndex(player);
      menu.setCursor(0);
      expect(scene.ui.showText).toHaveBeenLastCalledWith(description);
      expect(message["nameText"].text).toBe(name);
      expect(nameIcon).toHaveBeenLastCalledWith("kurt_ball_icons", `kurt_${designs[owner]}_ball`);
      expect(scene.activePlayerIndex).toBe(player);
    }
    menu["clearShopOptionRows"](true);
    menu["createShopOptionRows"]([new ModifierTypeOption(type, 0, 50)], false, true);
    menu.setRowCursor(menu["getFirstShopRowCursor"]());
    menu.setCursor(0);
    expect(menu.shopOptionsRows[0][0]["itemText"].text).toBe(name);
    expect(scene.ui.showText).toHaveBeenLastCalledWith(description);
    expect(message["nameText"].text).toContain(name);
    expect(nameIcon).toHaveBeenLastCalledWith("kurt_ball_icons", `kurt_${designs[owner]}_ball`);
    const action = { kind: "pick", revision: 0, option: 0 } as const;
    expect(controller.review(owner, action).accepted).toBe(true);
    await controller.apply(owner, action);
    expect(scene.getActivePlayerIndexes().map(player => scene.getPlayerState(player).ballDesign)).toEqual(designs);
    expect(scene.getActivePlayerIndexes().map(player => scene.getPlayerPokeballCounts(player)[PokeballType.POKEBALL]))
      .toEqual(counts.map((count, player) => count + (player === owner ? 5 : 0)));
  });

  it("keeps the EP synchronized without creating an EP reward session or menu", async () => {
    observeRewards();
    expect(canUsePrivateRewards()).toBe(true);
    expect(phase["sessions"].map(s => s.owner)).toEqual([0, 1, 2]);
    controller.ready();
    await phase["showRewards"]();
    expect(phase.locked).toBe(true);
    expect(phase.canEditTeam || phase.canEditParty || phase.canEditForms || phase.canManageItems).toBe(false);
    expect(game.scene.ui.getMode()).toBe(UiMode.MESSAGE);
    expect(game.scene.ui.showText).toHaveBeenLastCalledWith("Waiting for the players to finish their rewards...", 0);
    offer(1, modifierTypes.POKEBALL());
    const before = game.scene.getPlayerPokeballCounts(1)[PokeballType.POKEBALL];
    const action = { kind: "pick", revision: 0, option: 0 } as const;
    expect(controller.review(1, action).accepted).toBe(true);
    const result = await controller.apply(1, action);
    expect(result.terminal).toBe(false);
    controller.result(1, true, false);
    expect(game.scene.getPlayerPokeballCounts(1)[PokeballType.POKEBALL]).toBeGreaterThan(before);
    await phase["showRewards"]();
    expect(phase.locked).toBe(true);
    expect(controller.review(-1, action).accepted).toBe(false);
    expect((await controller.apply(0, { kind: "skip", revision: 0 })).terminal).toBe(false);
    expect((await controller.apply(2, { kind: "skip", revision: 0 })).terminal).toBe(true);
  });

  it("allows the observing EP to pause, without selecting or spending a player's rewards", async () => {
    observeRewards();
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["submit"]({ kind: "skip", revision: 0 });
    expect(submit).not.toHaveBeenCalled();
    expect(game.scene.uiInputs.submitUiButton(Button.MENU)).toBe(true);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ kind: "pause", revision: 0 }));
    expect(controller.review(-1, { kind: "pause", revision: 1 }).accepted).toBe(false);
    expect(controller.review(-1, { kind: "pause", revision: 0 }).accepted).toBe(true);
    expect((await controller.apply(-1, { kind: "pause", revision: 0 })).terminal).toBe(true);
    expect(phase["transitionOwner"]).toBe("ep");
    expect(phase["sessions"].every(s => s.revision === 0 && !s.done)).toBe(true);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerSettingsSnapshot").mockReturnValue(false);
    await phase["finish"]();
    const pause = queue.mock.lastCall![0] as PrivatePauseMenuPhase;
    expect(pause).toBeInstanceOf(PrivatePauseMenuPhase);
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(pause);
    vi.spyOn(pause, "end").mockImplementation(() => {});
    pause.start();
    expect(game.scene.inputOwner).toBe("ep");
    await pause.resume();
    const resumed = queue.mock.lastCall![0] as PrivateRewardPhase;
    expect(resumed).toBeInstanceOf(PrivateRewardPhase);
    expect(resumed["sessions"]).toBe(phase["sessions"]);
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(resumed);
    resumed.start();
    controller.ready();
    await resumed["showRewards"]();
    expect(resumed.locked).toBe(true);
    expect(game.scene.ui.getMode()).toBe(UiMode.MESSAGE);
  });

  it("falls back in EP lobbies until observer support is negotiated", () => {
    game.scene.twoPlayerEnemyPlayerMode = true;
    game.scene.twoPlayerLocalInputSeat = "ep";
    expect(canUsePrivateRewards()).toBe(false);
    vi.spyOn(game.scene.uiInputs, "privateMenuObserversEnabled", "get").mockReturnValue(true);
    expect(canUsePrivateRewards()).toBe(true);
    game.scene.twoPlayerLocalInputSeat = 1;
    expect(canUsePrivateRewards()).toBe(true);
  });

  it.each([undefined, null, "pokeblocks", {}])("ignores a malformed reward override (%s) without crashing", invalid => {
    vi.spyOn(activeOverrides, "ITEM_REWARD_OVERRIDE", "get").mockReturnValue(invalid as unknown as ModifierOverride[]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const type = modifierTypes.POTION();
    const options = [new ModifierTypeOption(type, 0)];
    expect(() => overridePlayerModifierTypeOptions(options, game.scene.getPlayerParty(1))).not.toThrow();
    expect(options[0].type).toBe(type);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("keeping normally generated rewards"), invalid);
    expect(() => new PrivateRewardPhase().start()).not.toThrow();
  });

  it("generates the three Pokeblock preset choices for every private reward seat", () => {
    const names = ["POKEBLOCK_RED", "POKEBLOCK_RED_PLUS", "POKEBLOCK_RAINBOW_PLUS"] as const;
    vi.spyOn(activeOverrides, "ITEM_REWARD_OVERRIDE", "get").mockReturnValue(names.map(name => ({ name })));
    const next = new PrivateRewardPhase();
    expect(() => next.start()).not.toThrow();
    for (const session of next["sessions"]) {
      expect(session.view.options.slice(0, 3).map(option => option.type.id)).toEqual(names);
    }
  });

  function enableTeamEditing() {
    vi.spyOn(game.scene.uiInputs, "privateRewardTeamEditEnabled", "get").mockReturnValue(true);
    phase = new PrivateRewardPhase();
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    phase.locked = false;
  }

  function enableItems() {
    vi.spyOn(game.scene.uiInputs, "privateRewardItemsEnabled", "get").mockReturnValue(true);
    phase = new PrivateRewardPhase();
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    phase.locked = false;
  }

  it.each([0, 1, 2] as const)("reorders and forgets P%i's moves without spending a reward or losing PP data", async owner => {
    vi.spyOn(game.scene.uiInputs, "privateRewardMoveEditEnabled", "get").mockReturnValue(true);
    enableTeamEditing();
    const pokemon = game.scene.getPlayerParty(owner)[0];
    pokemon.moveset = [];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.PROTECT].forEach((id, i) => pokemon.setMove(i, id));
    const original = [...pokemon.moveset];
    original[0]!.ppUsed = 3; original[0]!.ppUp = 2;
    const action = { kind: "swap-moves", revision: 0, pokemonId: pokemon.id, movesKey: moveEditKey(pokemon), from: 0, to: 2 } as const;
    expect(controller.review((owner + 1) % 3, action).accepted).toBe(false);
    const before = controller.review(owner, action).digest;
    expect(controller.review(owner, action).accepted).toBe(true);
    await controller.apply(owner, action);
    expect(pokemon.moveset).toEqual([original[2], original[1], original[0]]);
    expect(pokemon.moveset[2]!.ppUsed).toBe(3);
    expect(pokemon.moveset[2]!.ppUp).toBe(2);
    expect(controller.review(owner, { ...action, revision: 1 }).accepted).toBe(false);
    expect(controller.review(owner, action).digest).not.toBe(before);
    for (const revision of [1, 2]) await controller.apply(owner, { kind: "delete-move", revision,
      pokemonId: pokemon.id, movesKey: moveEditKey(pokemon), from: 0 });
    expect(pokemon.moveset).toEqual([original[0]]);
    expect(controller.review(owner, { kind: "delete-move", revision: 3,
      pokemonId: pokemon.id, movesKey: moveEditKey(pokemon), from: 0 }).accepted).toBe(false);
    expect(phase["sessions"][owner].done).toBe(false);
    expect(game.scene.getPlayerMoney(owner)).toBe(100000);
  });

  it("rejects move edits during progression, after finishing, or without negotiation", () => {
    enableTeamEditing();
    const pokemon = game.scene.getPlayerParty(1)[0];
    pokemon.setMove(0, MoveId.TACKLE); pokemon.setMove(1, MoveId.GROWL);
    const action = { kind: "swap-moves", revision: 0, pokemonId: pokemon.id, movesKey: moveEditKey(pokemon), from: 0, to: 1 } as const;
    expect(controller.review(1, action).accepted).toBe(false);
    vi.spyOn(game.scene.uiInputs, "privateRewardMoveEditEnabled", "get").mockReturnValue(true);
    expect(controller.review(1, action).accepted).toBe(true);
    phase["sessions"][1].progression.push({ kind: "move", pokemonId: pokemon.id, moveId: MoveId.TOXIC });
    expect(controller.review(1, action).accepted).toBe(false);
    phase["sessions"][1].progression = [];
    phase["sessions"][1].done = true;
    expect(controller.review(1, action).accepted).toBe(false);
  });

  it("uses summary move controls, cancels locally, and returns to the moves page after commit", async () => {
    vi.spyOn(game.scene.uiInputs, "privateRewardMoveEditEnabled", "get").mockReturnValue(true);
    enableTeamEditing();
    await phase["showRewards"]();
    await phase["inspectParty"]();
    const pokemon = game.scene.getPlayerParty(1)[0];
    pokemon.setMove(0, MoveId.TACKLE); pokemon.setMove(1, MoveId.GROWL); pokemon.setMove(2, MoveId.PROTECT);
    const original = [...pokemon.moveset];
    const party = game.scene.ui.getHandler() as PartyUiHandler;
    party["processSummaryOption"](pokemon);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.SUMMARY));
    const summary = game.scene.ui.getHandler() as SummaryUiHandler;
    summary.setCursor(2);
    game.scene.tweens.getTweensOf(summary["summaryPageTransitionContainer"]).forEach(t => t.complete());
    summary.showMoveSelect();
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    summary.processInput(Button.ACTION);
    let options = game.scene.ui.getHandler() as BaseOptionSelectUiHandler;
    expect(options["config"]!.options.map(o => o.label)).toEqual(["Swap Move", "Forget Move", "Cancel"]);
    options.setCursor(1); options.processInput(Button.ACTION);
    (game.scene.ui.getHandler() as ConfirmUiHandler).processInput(Button.CANCEL);
    expect(pokemon.moveset).toEqual(original);
    expect(submit).not.toHaveBeenCalled();
    summary.processInput(Button.ACTION);
    options = game.scene.ui.getHandler() as BaseOptionSelectUiHandler;
    options.processInput(Button.ACTION);
    summary.setCursor(1); summary.processInput(Button.ACTION);
    await vi.waitFor(() => expect(submit).toHaveBeenCalled());
    const action = submit.mock.calls[0][0];
    expect(action.kind).toBe("swap-moves");
    expect(pokemon.moveset).toEqual(original);
    await controller.apply(1, action); controller.result(1, true, false);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.SUMMARY));
    expect(summary.getCursor()).toBe(2);
    expect(summary["moveCursor"]).toBe(1);
    expect(pokemon.moveset[1]).toBe(original[0]);
    summary.processInput(Button.ACTION);
    options = game.scene.ui.getHandler() as BaseOptionSelectUiHandler;
    options.setCursor(1); options.processInput(Button.ACTION);
    const confirm = game.scene.ui.getHandler() as ConfirmUiHandler;
    confirm["unblockInput"](); confirm.processInput(Button.ACTION);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    const deletion = submit.mock.calls[1][0];
    expect(deletion.kind).toBe("delete-move");
    await controller.apply(1, deletion); controller.result(1, true, false);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.SUMMARY));
    expect(pokemon.moveset).not.toContain(original[0]);
    expect(phase["sessions"][1].done).toBe(false);
    await game.scene.ui.dismissPrivateDraft();
  });

  it.each([0, 1, 2] as const)("applies Mints, Tera Shards and Pokeblocks only to P%i", async owner => {
    enableItems();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(owner)[0];
    pokemon.setCustomNature(Nature.MODEST);
    const unlock = vi.spyOn(scene.getPlayerGameData(owner), "unlockSpeciesNature");
    const others = [0, 1, 2].filter(p => p !== owner).map(p => {
      const mon = scene.getPlayerParty(p as 0 | 1 | 2)[0];
      return [mon.getNature(), mon.teraType, scene.getPlayerGameData(p as 0 | 1 | 2).getPokemonContestStats(mon)];
    });
    const before = phase["digest"]();
    for (const [revision, type] of [
      new PokemonNatureChangeModifierType(Nature.ADAMANT),
      new TerastallizeModifierType(PokemonType.FIRE), modifierTypes.POKEBLOCK_RED_PLUS(),
    ].entries()) {
      offer(owner, type);
      offer(((owner + 1) % 3) as 0 | 1 | 2, type);
      phase["sessions"][owner].done = false;
      const pick = { kind: "pick", option: 0, revision, pokemonId: pokemon.id } as const;
      expect(controller.review(owner, pick).accepted).toBe(true);
      expect(controller.review((owner + 1) % 3, pick).accepted).toBe(false);
      await controller.apply(owner, pick);
    }
    expect(pokemon.getNature()).toBe(Nature.ADAMANT);
    expect(unlock).toHaveBeenCalledWith(pokemon.species, Nature.ADAMANT);
    expect(pokemon.teraType).toBe(PokemonType.FIRE);
    expect(scene.getPlayerGameData(owner).getPokemonContestStat(pokemon, ContestType.COOL)).toBe(20);
    expect(phase["digest"]()).not.toBe(before);
    expect([0, 1, 2].filter(p => p !== owner).map(p => {
      const mon = scene.getPlayerParty(p as 0 | 1 | 2)[0];
      return [mon.getNature(), mon.teraType, scene.getPlayerGameData(p as 0 | 1 | 2).getPokemonContestStats(mon)];
    })).toEqual(others);
  });

  it("rejects ineffective consumables and keeps the fallback for older lobbies", () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    const types = [new PokemonNatureChangeModifierType(Nature.ADAMANT), new TerastallizeModifierType(PokemonType.FIRE),
      modifierTypes.POKEBLOCK_RED(), modifierTypes.MEMORY_MUSHROOM(), new EvolutionItemModifierType(EvolutionItem.LEAF_STONE)];
    for (const type of types) expect(phase["simple"](phase["makeModifier"](type, pokemon)!)).toBe(false);
    enableItems();
    pokemon.setCustomNature(Nature.ADAMANT);
    offer(1, types[0]);
    const action = { kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(1, action).accepted).toBe(false);
    offer(1, types[2]);
    game.scene.getPlayerGameData(1).addSpeciesDexContestStat(pokemon.species.speciesId, ContestType.COOL, 255);
    expect(controller.review(1, action).accepted).toBe(false);
    offer(1, types[1]);
    const shedinja = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SHEDINJA), 50);
    game.scene.getPlayerParty(1).push(shedinja);
    expect(controller.review(1, { ...action, pokemonId: shedinja.id }).accepted).toBe(false);
  });

  it.each([0, 1, 2] as const)("relearns a selected move privately for P%i without recording a TM", async owner => {
    enableItems();
    const pokemon = game.scene.getPlayerParty(owner)[0];
    pokemon.moveset = [];
    pokemon.setMove(0, MoveId.TACKLE);
    const moveId = pokemon.getLearnableLevelMoves().at(-1)![1];
    offer(owner, modifierTypes.MEMORY_MUSHROOM());
    const pick = { kind: "pick", revision: 0, option: 0, pokemonId: pokemon.id, rememberMoveId: moveId } as const;
    expect(controller.review(owner, pick).accepted).toBe(true);
    expect(controller.review(owner, { ...pick, rememberMoveId: 65535 }).accepted).toBe(false);
    expect(controller.review(owner, { ...pick, bag: true }).accepted).toBe(false);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(owner, pick);
    expect(phase["sessions"][owner].done).toBe(false);
    await controller.apply(owner, { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 1 });
    expect(pokemon.getMoveset()[1].moveId).toBe(moveId);
    expect(pokemon.usedTMs ?? []).not.toContain(moveId);
    expect(phase["sessions"][owner].done).toBe(true);
    expect(queue).not.toHaveBeenCalled();
  });

  it("charges a shop mushroom only after learning and preserves it on cancellation", async () => {
    enableItems();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.SURF, MoveId.FLAMETHROWER].forEach((id, i) => pokemon.setMove(i, id));
    const moveId = pokemon.getLearnableLevelMoves()[0][1];
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.MEMORY_MUSHROOM(), 0, 500)]);
    const buy = { kind: "buy", revision: 0, option: 0, pokemonId: pokemon.id, rememberMoveId: moveId } as const;
    await controller.apply(1, buy);
    expect(scene.getPlayerMoney(1)).toBe(100000);
    await controller.apply(1, { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 4 });
    await controller.apply(1, { kind: "progress", revision: 2, pokemonId: pokemon.id });
    expect(scene.getPlayerMoney(1)).toBe(100000);
    await controller.apply(1, { ...buy, revision: 3 });
    await controller.apply(1, { kind: "learn", revision: 4, pokemonId: pokemon.id, moveIndex: 2 });
    expect(scene.getPlayerMoney(1)).toBe(99500);
    expect(scene.getPlayerMoney(0)).toBe(100000);
    expect(phase["sessions"][1].done).toBe(false);
  });

  it("uses the existing relearn menu and sends the selected move ID, not its list position", async () => {
    enableItems();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.moveset = [];
    pokemon.setMove(0, MoveId.TACKLE);
    const type = offer(1, modifierTypes.MEMORY_MUSHROOM());
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type as PokemonModifierType);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = scene.ui.getHandler() as PartyUiHandler;
    expect(handler["partyUiMode"]).toBe(PartyUiMode.REMEMBER_MOVE_MODIFIER);
    scene.uiInputs["processLocalButtonInput"](Button.ACTION, true);
    scene.uiInputs["processLocalButtonInput"](Button.ACTION, true);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id,
      rememberMoveId: pokemon.getLearnableLevelMoves()[0][1] }));
    expect(phase["transition"]).toBeUndefined();
  });

  it.each([0, 1, 2] as const)("applies an evolution stone to only P%i through private progression", async owner => {
    enableItems();
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 30, 0, 0);
    scene.getPlayerParty(owner).splice(0, 6, pokemon);
    offer(owner, new EvolutionItemModifierType(EvolutionItem.WATER_STONE));
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    const pick = { kind: "pick", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(owner, pick).accepted).toBe(true);
    await controller.apply(owner, pick);
    expect(pokemon.species.speciesId).toBe(SpeciesId.EEVEE);
    expect(phase["sessions"][owner].progression[0].kind).toBe("evolution");
    await controller.apply(owner, { kind: "evolve", revision: 1, pokemonId: pokemon.id, evolve: true, pause: false });
    expect(pokemon.species.speciesId).toBe(SpeciesId.VAPOREON);
    expect(queue).not.toHaveBeenCalled();
  });

  it("preserves mushroom provenance and deferred charges when returning to shared menus", async () => {
    enableItems();
    const pokemon = game.scene.getPlayerParty(1)[0];
    const moveId = pokemon.getLearnableLevelMoves()[0][1];
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.MEMORY_MUSHROOM(), 0, 500)]);
    await controller.apply(1, { kind: "buy", revision: 0, option: 0, pokemonId: pokemon.id, rememberMoveId: moveId });
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    phase["queueFallback"]();
    expect(queue).toHaveBeenCalledWith("LearnMovePhase", 0, moveId, LearnMoveType.MEMORY, 500, 1);
    expect(game.scene.getPlayerMoney(1)).toBe(100000);
  });

  it("returns a free mushroom after declining and ignores a cancelled party selection", async () => {
    enableItems();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.SURF, MoveId.FLAMETHROWER].forEach((id, i) => pokemon.setMove(i, id));
    const type = offer(1, modifierTypes.MEMORY_MUSHROOM());
    const moveId = pokemon.getLearnableLevelMoves()[0][1];
    await controller.apply(1, { kind: "pick", revision: 0, option: 0, pokemonId: pokemon.id, rememberMoveId: moveId });
    await controller.apply(1, { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 4 });
    await controller.apply(1, { kind: "progress", revision: 2, pokemonId: pokemon.id });
    expect(phase["sessions"][1].done).toBe(false);
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const back = vi.spyOn(phase as any, "showRewards").mockResolvedValue(undefined);
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 3 }, type as PokemonModifierType);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    scene.uiInputs["processLocalButtonInput"](Button.CANCEL, true);
    expect(back).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
    scene.ui.handlers[UiMode.PARTY].clear();
  });

  it("cancels an item evolution without changing species and supports fusion donor stones", async () => {
    enableItems();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.fusionSpecies = getPokemonSpecies(SpeciesId.EEVEE);
    pokemon.fusionFormIndex = 0;
    pokemon.fusionAbilityIndex = 0;
    offer(1, new EvolutionItemModifierType(EvolutionItem.WATER_STONE));
    const pick = { kind: "pick", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(1, pick).accepted).toBe(true);
    await controller.apply(1, pick);
    await controller.apply(1, { kind: "evolve", revision: 1, pokemonId: pokemon.id, evolve: false, pause: true });
    expect(pokemon.fusionSpecies.speciesId).toBe(SpeciesId.EEVEE);
    expect(pokemon.pauseEvolutions).toBe(true);
    await controller.apply(1, { kind: "progress", revision: 2, pokemonId: pokemon.id });
    phase["sessions"][1].done = false;
    await controller.apply(1, { ...pick, revision: 3 });
    await controller.apply(1, { kind: "evolve", revision: 4, pokemonId: pokemon.id, evolve: true, pause: false });
    expect(pokemon.species.speciesId).toBe(SpeciesId.BULBASAUR);
    expect(pokemon.fusionSpecies.speciesId).toBe(SpeciesId.VAPOREON);
  });

  it.each([
    0, 1, 2,
  ] as const)("synchronizes P%i's nickname and evolution preference without spending a reward", async owner => {
    enableTeamEditing();
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(owner)[0];
    const before = phase["digest"]();
    const nickname = btoa("Sprout");
    const action = { kind: "rename", revision: 0, pokemonId: pokemon.id, nickname } as const;
    expect(controller.review(owner, action).accepted).toBe(true);
    expect(controller.review((owner + 1) % 3, action).accepted).toBe(false);
    await controller.apply(owner, action);
    expect(pokemon.nickname).toBe(nickname);
    expect(phase["digest"]()).not.toBe(before);
    expect(controller.review(owner, action).accepted).toBe(false);
    await controller.apply(owner, { kind: "set-evolution-paused", revision: 1, pokemonId: pokemon.id, paused: true });
    expect(pokemon.pauseEvolutions).toBe(true);
    await controller.apply(owner, { kind: "set-evolution-paused", revision: 2, pokemonId: pokemon.id, paused: false });
    expect(pokemon.pauseEvolutions).toBe(false);
    await controller.apply(owner, { ...action, revision: 3, nickname: "" });
    expect(pokemon.nickname).toBe("");
    expect(phase["sessions"][owner].done).toBe(false);
    expect(scene.getPlayerMoney(owner)).toBe(100000);
    for (const other of [0, 1, 2] as const) {
      if (other !== owner) expect(scene.getPlayerParty(other)[0].nickname).toBeFalsy();
    }
  });

  it("rejects unsupported, in-progress and finished team edits", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    const rename = { kind: "rename", revision: 0, pokemonId: pokemon.id, nickname: btoa("Sprout") } as const;
    expect(controller.review(1, rename).accepted).toBe(false);
    enableTeamEditing();
    phase["sessions"][1].progression = [{ kind: "move", pokemonId: pokemon.id, moveId: MoveId.SURF }];
    expect(controller.review(1, rename).accepted).toBe(false);
    phase["sessions"][1].progression = [];
    phase["sessions"][1].done = true;
    expect(controller.review(1, rename).accepted).toBe(false);
    phase["sessions"][1].done = false;
    const final = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.VENUSAUR), 50);
    game.scene.getPlayerParty(1).push(final);
    expect(
      controller.review(1, { kind: "set-evolution-paused", revision: 0, pokemonId: final.id, paused: true }).accepted,
    ).toBe(false);
  });

  it("validates the existing nickname encoding and input limit", () => {
    for (const text of ["", "Sprout", "\u00c9clair", "x".repeat(20)]) {
      expect(validRewardNickname(btoa(unescape(encodeURIComponent(text))))).toBe(true);
    }
    for (const text of ["x".repeat(21), " padded ", "bad\nname"]) {
      expect(validRewardNickname(btoa(text))).toBe(false);
    }
    for (const value of ["!!!!", "wA==", "YQ", null, 5]) expect(validRewardNickname(value)).toBe(false);
  });

  it("offers only the supported edits in Check Team, not in item recipient menus", async () => {
    enableTeamEditing();
    await phase["inspectParty"]();
    const handler = game.scene.ui.getHandler() as PartyUiHandler;
    handler.updateOptions();
    expect(handler["options"]).toEqual([
      PartyOption.SUMMARY,
      PartyOption.POKEDEX,
      PartyOption.RENAME,
      PartyOption.UNPAUSE_EVOLUTION,
      PartyOption.CANCEL,
    ]);
    handler["partyUiMode"] = PartyUiMode.TM_MODIFIER;
    handler.updateOptions();
    expect(handler["options"]).not.toContain(PartyOption.RENAME);
    expect(handler["options"]).not.toContain(PartyOption.UNPAUSE_EVOLUTION);
    handler.clear();
  });

  it("commits the pause toggle before updating Check Team and returns to the same Pokemon", async () => {
    enableTeamEditing();
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 5);
    scene.getPlayerParty(1).push(pokemon);
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    await phase["inspectParty"]();
    const handler = scene.ui.getHandler() as PartyUiHandler;
    handler.setCursor(1);
    handler.showOptions();
    handler["optionsCursor"] = handler["options"].indexOf(PartyOption.UNPAUSE_EVOLUTION);
    scene.uiInputs["processLocalButtonInput"](Button.ACTION, true);
    const action = { kind: "set-evolution-paused", revision: 0, pokemonId: pokemon.id, paused: true } as const;
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(action));
    expect(pokemon.pauseEvolutions).toBeFalsy();
    await controller.apply(1, action);
    controller.result(1, true, false);
    await vi.waitFor(() => {
      expect(scene.ui.getMode()).toBe(UiMode.PARTY);
      expect(phase.locked).toBe(false);
    });
    expect(handler.getCursor()).toBe(1);
    expect(pokemon.pauseEvolutions).toBe(true);
    handler.clear();
  });

  it("cancels Rename locally and ignores its stale callback after a shared pause", async () => {
    enableTeamEditing();
    const scene = game.scene;
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const pokemon = scene.getPlayerParty(1)[0];
    const before = phase["digest"]();
    await phase["inspectParty"]();
    const party = scene.ui.getHandler() as PartyUiHandler;
    const rename = scene.ui.handlers[UiMode.RENAME_POKEMON] as RenameFormUiHandler;
    rename["inputs"][0].setFocus = vi.fn();
    const showRename = vi.spyOn(rename, "show");
    party["processRenameOption"](pokemon);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.RENAME_POKEMON));
    const cancelledRename = showRename.mock.calls.at(-1)![0][0].buttonActions[0];
    rename["cancelAction"]!();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    cancelledRename(btoa("Too late"));
    expect(phase["digest"]()).toBe(before);
    expect(submit).not.toHaveBeenCalled();
    party["processRenameOption"](pokemon);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.RENAME_POKEMON));
    rename["inputs"][0].text = "Sprout";
    const formSubmit = vi.spyOn(rename, "processInput").mockReturnValue(true);
    scene.uiInputs["processLocalButtonInput"](Button.SUBMIT, true);
    expect(formSubmit).toHaveBeenCalledWith(Button.SUBMIT);
    const stale = showRename.mock.calls.at(-1)![0][0].buttonActions[0];
    await controller.apply(0, { kind: "pause", revision: 0 });
    await phase["finish"]();
    stale(btoa("Too late"));
    expect(rename.active).toBe(false);
    expect(pokemon.nickname).toBeFalsy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("requires all-human online co-op and the negotiated capability", () => {
    const scene = game.scene;
    expect(canUsePrivateRewards()).toBe(true);
    scene.twoPlayerEnemyPlayerMode = true;
    expect(canUsePrivateRewards()).toBe(false);
    scene.twoPlayerEnemyPlayerMode = false;
    scene.twoPlayerVsMode = true;
    expect(canUsePrivateRewards()).toBe(false);
    scene.twoPlayerVsMode = false;
    vi.spyOn(scene.uiInputs, "privateRewardsEnabled", "get").mockReturnValue(false);
    expect(canUsePrivateRewards()).toBe(false);
  });

  it("generates each owner's offers without changing the shared owner or RNG", () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(2);
    const rng = Phaser.Math.RND.state();
    const waveSeed = scene.waveSeed;
    const next = new PrivateRewardPhase();
    next.start();
    expect(scene.activePlayerIndex).toBe(2);
    expect(Phaser.Math.RND.state()).toBe(rng);
    expect(scene.waveSeed).toBe(waveSeed);
    expect(next["sessions"].map(s => s.view.options.length).every(n => n > 0)).toBe(true);
    expect(new Set(next["sessions"].map(s => s.rng)).size).toBe(3);
  });

  it("applies P2's held item only to P2 and rejects stale picks and foreign recipients", async () => {
    const scene = game.scene;
    offer(1);
    const action = { kind: "pick", revision: 0, option: 0, pokemonId: scene.getPlayerParty(1)[0].id } as const;
    expect(controller.review(1, { ...action, pokemonId: scene.getPlayerParty(0)[0].id }).accepted).toBe(false);
    expect(controller.review(1, action).accepted).toBe(true);
    await controller.apply(1, action);
    expect(scene.getPlayerModifiers(1)).toHaveLength(1);
    expect(scene.getPlayerModifiers(1)[0].getArgs()[0]).toBe(action.pokemonId);
    expect(scene.getPlayerModifiers(0)).toEqual([]);
    expect(scene.getPlayerModifiers(2)).toEqual([]);
    expect(controller.review(1, action).accepted).toBe(false);
    expect(phase["sessions"][1].done).toBe(true);
  });

  it.each([0, 1, 2] as const)("shows full berry-stack feedback for P%i without submitting a reward", async owner => {
    const scene = game.scene;
    scene.twoPlayerLocalInputSeat = owner;
    scene.setActivePlayerIndex(owner === 0 ? 1 : 0);
    const pokemon = scene.getPlayerParty(owner)[0];
    const type = new BerryModifierType(BerryType.PETAYA);
    const berry = type.newModifier(pokemon);
    berry.stackCount = berry.getMaxStackCount();
    scene.addModifier(berry, false, false, false, true, undefined, owner);
    offer(owner, type);
    const action = { kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id } as const;
    const before = phase["digest"]();
    expect(controller.review(owner, action).accepted).toBe(false);
    expect(type.selectFilter!(scene.getPlayerParty(owner === 0 ? 1 : 0)[0])).toBeNull();
    phase["choosePokemon"](action, type);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = scene.ui.getHandler() as PartyUiHandler;
    const text = vi.spyOn(handler, "showText").mockImplementation(() => {});
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward");
    phase.locked = false;
    handler.setCursor(0);
    handler.showOptions();
    handler["processActionButtonForOptions"](PartyOption.APPLY);
    expect(text).toHaveBeenCalledWith(type.selectFilter!(pokemon), undefined, expect.any(Function), undefined, true);
    expect(text.mock.calls.at(-1)?.[0]).toContain("too many");
    expect(submit).not.toHaveBeenCalled();
    expect(phase["digest"]()).toBe(before);
    expect(phase["pending"]).toBe(false);
    handler.clear();
  });

  it("accepts a berry up to the stack limit, then rejects another without consuming the next reward", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    const type = new BerryModifierType(BerryType.PETAYA);
    const berry = type.newModifier(pokemon);
    berry.stackCount = berry.getMaxStackCount() - 1;
    scene.addModifier(berry, false, false, false, true, undefined, 1);
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(type, 0, 50)]);
    const action = { kind: "buy", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(1, action).accepted).toBe(true);
    await controller.apply(1, action);
    expect(berry.stackCount).toBe(berry.getMaxStackCount());
    expect(controller.review(1, { ...action, revision: 1 }).accepted).toBe(false);
    expect(scene.getPlayerMoney(1)).toBe(99950);
    expect(phase["sessions"][1].done).toBe(false);
  });

  it.each([0, 1, 2] as const)("rejects Sacred Ash for P%i unless their own party has a fainted Pokemon", async owner => {
    const scene = game.scene;
    scene.setActivePlayerIndex(owner === 0 ? 1 : 0);
    offer(owner, modifierTypes.SACRED_ASH());
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.SACRED_ASH(), 0, 500)]);
    const action = { kind: "buy", revision: 0, option: 0 } as const;
    expect(controller.review(owner, action).accepted).toBe(false);
    expect(controller.review(owner, { ...action, kind: "pick" }).accepted).toBe(false);
    for (const other of [0, 1, 2] as const) if (other !== owner) scene.getPlayerParty(other)[0].hp = 0;
    expect(controller.review(owner, action).accepted).toBe(false);
    expect(scene.getPlayerMoney(owner)).toBe(100000);
    expect(phase["sessions"][owner].revision).toBe(0);

    const party = scene.getPlayerParty(owner);
    party.push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SQUIRTLE), 50));
    for (const pokemon of party) pokemon.hp = 0;
    expect(controller.review(owner, action).accepted).toBe(true);
    await controller.apply(owner, action);
    expect(party.every(p => p.hp === p.getMaxHp())).toBe(true);
    for (const other of [0, 1, 2] as const) if (other !== owner) expect(scene.getPlayerParty(other)[0].hp).toBe(0);
    expect(scene.getPlayerMoney(owner)).toBe(99500);
    expect(phase["sessions"][owner].done).toBe(false);
    expect(controller.review(owner, { ...action, revision: 1 }).accepted).toBe(false);
  });

  it("gives local no-effect feedback for Sacred Ash without submitting or switching to shared menus", async () => {
    const scene = game.scene;
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.SACRED_ASH(), 0, 500)]);
    const send = vi.spyOn(scene.uiInputs, "submitPrivateReward");
    const handoff = vi.spyOn(phase as any, "handoff");
    controller.ready();
    await vi.waitFor(() => expect(phase.locked).toBe(false));
    const before = phase["digest"]();
    vi.mocked(scene.ui.showText).mockClear();
    phase["select"](2, 0);
    await vi.waitFor(() => expect(scene.ui.showText).toHaveBeenCalledWith(
      i18next.t("partyUiHandler:anyEffect"), 0, expect.any(Function), undefined, true));
    expect(send).not.toHaveBeenCalled();
    expect(handoff).not.toHaveBeenCalled();
    expect(phase["pending"]).toBe(false);
    expect(phase["digest"]()).toBe(before);
    const acknowledge = vi.mocked(scene.ui.showText).mock.calls.at(-1)![2] as () => void;
    acknowledge();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
    expect(phase.locked).toBe(false);
  });

  it("replaces the confirming message with feedback after a rejected transaction and allows another choice", async () => {
    const scene = game.scene;
    offer(1, new BerryModifierType(BerryType.PETAYA));
    const send = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["submit"]({ kind: "pick", revision: 0, option: 0, pokemonId: scene.getPlayerParty(1)[0].id });
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(scene.ui.showText).toHaveBeenCalledWith("Confirming reward choice...", 0);
    controller.result(1, false, false);
    await vi.waitFor(() => expect(scene.ui.showText).toHaveBeenCalledWith(
      i18next.t("partyUiHandler:anyEffect"), 0, expect.any(Function), undefined, true));
    const acknowledge = vi.mocked(scene.ui.showText).mock.calls.at(-1)![2] as () => void;
    const clear = vi.spyOn(scene.ui, "clearText");
    acknowledge();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
    expect(clear).toHaveBeenCalled();
    expect(phase["pending"]).toBe(false);
    expect(phase["sessions"][1].revision).toBe(0);
    expect(phase["sessions"][1].done).toBe(false);
    offer(1, modifierTypes.POKEBALL());
    await controller.apply(1, { kind: "pick", option: 0, revision: 0 });
    expect(phase["sessions"][1].done).toBe(true);
  });

  it.each([0, 1, 2] as const)("applies Shiny Badge privately to P%i without changing another player's Pokemon", async owner => {
    const scene = game.scene;
    scene.setActivePlayerIndex(owner === 0 ? 1 : 0);
    for (const player of [0, 1, 2] as const) {
      const pokemon = scene.getPlayerParty(player)[0];
      pokemon.shiny = false;
      pokemon.variant = 0;
    }
    const pokemon = scene.getPlayerParty(owner)[0];
    const type = offer(owner, modifierTypes.SHINY_BADGE()) as PokemonModifierType;
    const action = { kind: "pick", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    expect(controller.review(owner, { ...action, pokemonId: scene.getPlayerParty(owner === 0 ? 1 : 0)[0].id }).accepted).toBe(false);
    expect(controller.review(owner, action).accepted).toBe(true);
    await controller.apply(owner, action);
    expect(pokemon.shiny).toBe(true);
    expect(pokemon.variant).toBe(0);
    const badges = scene.getPlayerModifiers(owner).filter(m => m instanceof ShinyBadgeModifier);
    expect(badges).toHaveLength(1);
    expect(badges[0]).toMatchObject({ pokemonId: pokemon.id, stackCount: 1, isTransferable: false });
    expect(phase["sessions"][owner].done).toBe(true);
    expect(phase["sessions"][owner].progression).toEqual([]);
    expect(scene.getPlayerMoney(owner)).toBe(100000);
    expect(queue).not.toHaveBeenCalled();
    for (const other of [0, 1, 2] as const) {
      if (other === owner) continue;
      expect(scene.getPlayerParty(other)[0].shiny).toBe(false);
      expect(scene.getPlayerModifiers(other)).toEqual([]);
      expect(phase["sessions"][other].done).toBe(false);
    }
    expect(type.selectFilter!(pokemon)).toContain("too many");
  });

  it.each([0, 1, 2] as const)("keeps an existing shiny variant %i when buying a badge and rejects duplicate purchases", async variant => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.shiny = true;
    pokemon.variant = variant;
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.SHINY_BADGE(), 0, 500)]);
    const action = { kind: "buy", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(1, action).accepted).toBe(true);
    await controller.apply(1, action);
    expect(pokemon.shiny).toBe(true);
    expect(pokemon.variant).toBe(variant);
    expect(scene.getPlayerMoney(1)).toBe(99500);
    expect(phase["sessions"][1].done).toBe(false);
    expect(controller.review(1, { ...action, revision: 1 }).accepted).toBe(false);
    expect(scene.getPlayerModifiers(1).filter(m => m instanceof ShinyBadgeModifier)).toHaveLength(1);
  });

  it("opens the badge's private recipient menu instead of asking for shared menus", async () => {
    const scene = game.scene;
    const type = offer(1, modifierTypes.SHINY_BADGE()) as PokemonModifierType;
    const handoff = vi.spyOn(phase as any, "handoff").mockImplementation(() => {});
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    phase.locked = false;
    phase["select"](1, 0);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = scene.ui.getHandler() as PartyUiHandler;
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    expect(handler["selectFilter"]).toBe(type.selectFilter);
    handler["selectCallback"]!(0, PartyOption.APPLY);
    expect(submit).toHaveBeenCalledWith({ kind: "pick", option: 0, revision: 0, pokemonId: scene.getPlayerParty(1)[0].id });
    expect(handoff).not.toHaveBeenCalled();
    handler.clear();
  });

  it("includes shiny status and variant in reward synchronization independently of held items", () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    pokemon.shiny = false;
    pokemon.variant = 0;
    const normal = phase["digest"]();
    pokemon.shiny = true;
    const shiny = phase["digest"]();
    expect(shiny).not.toBe(normal);
    pokemon.variant = 2;
    expect(phase["digest"]()).not.toBe(shiny);
    pokemon.shiny = false;
    pokemon.variant = 0;
    expect(phase["digest"]()).toBe(normal);
  });

  it("commits the badge state while its on-field sprite reload finishes asynchronously", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.shiny = false;
    offer(1, modifierTypes.SHINY_BADGE());
    vi.spyOn(pokemon, "isOnField").mockReturnValue(true);
    let finishLoading!: () => void;
    const load = vi.spyOn(pokemon, "loadAssets").mockImplementation(() => new Promise<void>(resolve => { finishLoading = resolve; }));
    const animation = vi.spyOn(pokemon, "playAnim").mockImplementation(() => {});
    vi.spyOn(pokemon, "updateInfo").mockResolvedValue();
    await controller.apply(1, { kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id });
    expect(load).toHaveBeenCalledWith(false);
    expect(pokemon.shiny).toBe(true);
    expect(phase["sessions"][1].done).toBe(true);
    expect(animation).not.toHaveBeenCalled();
    const committed = phase["digest"]();
    finishLoading();
    await Promise.resolve();
    expect(animation).toHaveBeenCalledOnce();
    expect(phase["digest"]()).toBe(committed);
  });

  it("banks purchases, charges only the buyer, and respects the two-medicine cap", async () => {
    const scene = game.scene;
    const cost = phase["shop"](1)[0].cost;
    for (let revision = 0; revision < 2; revision++) {
      const action = { kind: "buy", revision, option: 0, bag: true } as const;
      expect(controller.review(1, action).accepted).toBe(true);
      await controller.apply(1, action);
    }
    expect(scene.getPlayerMoney(1)).toBe(100000 - cost * 2);
    expect(scene.getPlayerMoney(0)).toBe(100000);
    expect(scene.getPlayerBagMedicines(1)[0].quantity).toBe(2);
    expect(phase["sessions"][1].done).toBe(false);
    expect(controller.review(1, { kind: "buy", revision: 2, option: 0, bag: true }).accepted).toBe(false);
  });

  it("heals only the chosen owner's Pokemon without spending their bag", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.hp = 1;
    const action = { kind: "buy", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(1, action).accepted).toBe(true);
    await controller.apply(1, action);
    expect(pokemon.hp).toBeGreaterThan(1);
    expect(scene.getPlayerBagMedicines(1)).toEqual([]);
  });

  it("keeps the shared reward digest unchanged while P2 opens a potion's recipient menu", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.hp = 1;
    const before = phase["digest"]();
    controller.ready();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
    expect(phase["digest"]()).toBe(before);
    const action = { kind: "buy", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    phase["choosePokemon"](action, phase["shop"](1)[0].type as PokemonModifierType);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    expect(controller.review(1, action)).toEqual({ accepted: true, digest: before });
    await controller.apply(1, action);
    expect(pokemon.hp).toBeGreaterThan(1);
    scene.ui.handlers[UiMode.PARTY].clear();
    scene.ui.handlers[UiMode.MODIFIER_SELECT].clear();
  });

  it("rejects unaffordable purchases before applying or charging", () => {
    game.scene.setPlayerMoney(0, 1);
    expect(controller.review(1, { kind: "buy", option: 0, revision: 0, bag: true }).accepted).toBe(false);
    expect(game.scene.getPlayerBagMedicines(1)).toEqual([]);
  });

  it("rerolls only its owner's offers, money and RNG", async () => {
    const before = phase["sessions"].map(s => ({ rng: s.rng, options: s.view.options }));
    const rng = Phaser.Math.RND.state();
    const cost = phase["sessions"][1].phase.getRerollCost(false);
    await controller.apply(1, { kind: "reroll", revision: 0 });
    expect(game.scene.getPlayerMoney(1)).toBe(100000 - cost);
    expect(phase["sessions"][1].rerolls).toBe(1);
    for (const owner of [0, 2]) {
      expect(phase["sessions"][owner].rng).toBe(before[owner].rng);
      expect(phase["sessions"][owner].view.options).toBe(before[owner].options);
    }
    expect(Phaser.Math.RND.state()).toBe(rng);
  });

  it("finishes only once all seats have picked or skipped", async () => {
    expect((await controller.apply(1, { kind: "skip", revision: 0 })).terminal).toBe(false);
    expect((await controller.apply(0, { kind: "skip", revision: 0 })).terminal).toBe(false);
    expect((await controller.apply(2, { kind: "skip", revision: 0 })).terminal).toBe(true);
  });

  it("hands off only unfinished players, preserving offers and reroll context", async () => {
    await controller.apply(0, { kind: "skip", revision: 0 });
    await controller.apply(1, { kind: "reroll", revision: 0 });
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    phase["queueFallback"]();
    expect(queue).toHaveBeenCalledTimes(2);
    const copied = queue.mock.calls[0][0] as SelectModifierPhase;
    expect(copied["playerIndex"]).toBe(1);
    expect(copied["rerollCount"]).toBe(1);
    expect(copied["resumeContext"]?.rng).toBe(phase["sessions"][1].rng);
    expect(copied["customModifierSettings"]?.guaranteedModifierTypeOptions).toBe(phase["sessions"][1].view.options);
  });

  it("uses local ownership for item selection even when P1 is the shared active player", async () => {
    const scene = game.scene;
    scene.setActivePlayerIndex(0);
    const type = offer(1) as PokemonModifierType;
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    handler["selectCallback"]!(0, PartyOption.APPLY);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ pokemonId: scene.getPlayerParty(1)[0].id }));
    handler.clear();
  });

  it.each([0, 1, 2] as const)("shows TM compatibility and Teach for P%i's own party", async owner => {
    const scene = game.scene;
    scene.twoPlayerLocalInputSeat = owner;
    scene.setActivePlayerIndex(owner === 0 ? 1 : 0);
    const party = scene.getPlayerParty(owner);
    party.splice(
      0,
      party.length,
      scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SQUIRTLE), 50),
      scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 50),
      scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.WARTORTLE), 50),
    );
    party[2].setMove(0, MoveId.SURF);
    const type = new TmModifierType(MoveId.SURF);
    offer(owner, type);
    const digest = phase["digest"]();
    const activeOwner = scene.activePlayerIndex;
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = scene.ui.getHandler() as PartyUiHandler;
    expect(handler["getParty"]()).toBe(party);
    expect(handler["partyUiMode"]).toBe(PartyUiMode.TM_MODIFIER);
    expect(handler["tmMoveId"]).toBe(MoveId.SURF);
    expect(handler["partySlots"].map(slot => slot.slotDescriptionLabel.text)).toEqual([
      i18next.t("partyUiHandler:able"),
      i18next.t("partyUiHandler:notAble"),
      i18next.t("partyUiHandler:learned"),
    ]);
    handler.showOptions();
    expect(handler["options"]).toContain(PartyOption.TEACH);
    expect(handler["options"]).not.toContain(PartyOption.APPLY);
    expect(handler["selectFilter"]).toBe(type.selectFilter);
    expect(type.selectFilter!(party[0])).toBeNull();
    expect(type.selectFilter!(party[1])).toBeTruthy();
    expect(type.selectFilter!(party[2])).toBeTruthy();
    expect(handler["storeBagCallback"]).toBeTypeOf("function");
    expect(scene.activePlayerIndex).toBe(activeOwner);
    expect(phase["digest"]()).toBe(digest);
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    handler["storeBagCallback"]!();
    expect(submit).toHaveBeenCalledWith({ kind: "pick", option: 0, revision: 0, bag: true });
    handler.clear();
  });

  it("cancels the TM party menu without selecting a reward or requesting a handoff", async () => {
    const scene = game.scene;
    const type = new TmModifierType(MoveId.SURF);
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    const handoff = vi.spyOn(phase as any, "handoff").mockImplementation(() => {});
    const back = vi.spyOn(phase as any, "showRewards").mockResolvedValue(undefined);
    phase.locked = false;
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    expect(scene.uiInputs["processLocalButtonInput"](Button.CANCEL, true)).toBe(true);
    expect(back).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
    expect(handoff).not.toHaveBeenCalled();
    scene.ui.handlers[UiMode.PARTY].clear();
  });

  it.each([
    0, 1, 2,
  ] as const)("teaches a reward TM privately to P%i and records it only after learning", async owner => {
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SQUIRTLE), 5);
    scene.getPlayerParty(owner).splice(0, 6, pokemon);
    pokemon.moveset = [];
    pokemon.setMove(0, MoveId.TACKLE);
    offer(owner, new TmModifierType(MoveId.SURF));
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    const pick = { kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(owner, pick).accepted).toBe(true);
    expect(
      controller.review(owner, { ...pick, pokemonId: scene.getPlayerParty(((owner + 1) % 3) as 0 | 1 | 2)[0].id })
        .accepted,
    ).toBe(false);
    await controller.apply(owner, pick);
    expect(phase["sessions"][owner].done).toBe(false);
    expect(pokemon.usedTMs ?? []).not.toContain(MoveId.SURF);
    expect(pokemon.getMoveset().map(m => m.moveId)).toEqual([MoveId.TACKLE]);
    expect(queue.mock.calls.some(([name]) => name === "LearnMovePhase")).toBe(false);
    await controller.apply(owner, { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 1 });
    expect(pokemon.getMoveset().map(m => m.moveId)).toEqual([MoveId.TACKLE, MoveId.SURF]);
    expect(pokemon.usedTMs).toContain(MoveId.SURF);
    expect(phase["sessions"][owner].done).toBe(true);
    expect(scene.getPlayerBagTms(owner)).toEqual([]);
    expect(controller.review(owner, pick).accepted).toBe(false);
  });

  it("clicks Teach into private replacement Summary instead of the shared-menu fallback", async () => {
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SQUIRTLE), 5);
    scene.getPlayerParty(1).splice(0, 6, pokemon);
    [MoveId.TACKLE, MoveId.GROWL, MoveId.WATER_GUN, MoveId.TAIL_WHIP].forEach((move, index) =>
      pokemon.setMove(index, move),
    );
    const type = new TmModifierType(MoveId.SURF);
    offer(1, type);
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    vi.spyOn(scene.ui, "showTextPromise").mockResolvedValue();
    phase.locked = false;
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const press = (button: Button) => scene.uiInputs["processLocalButtonInput"](button, true);
    press(Button.ACTION);
    press(Button.ACTION);
    const pick = { kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id } as const;
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(pick));
    expect(scene.ui.handlers[UiMode.PARTY].active).toBe(false);
    await controller.apply(1, pick);
    controller.result(1, true, false);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.CONFIRM));
    press(Button.ACTION);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.SUMMARY));
    const summary = scene.ui.getHandler() as SummaryUiHandler;
    summary["moveSelectFunction"]!(2);
    const learn = { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 2 } as const;
    await vi.waitFor(() => expect(submit).toHaveBeenLastCalledWith(learn));
    await controller.apply(1, learn);
    expect(pokemon.getMoveset()[2].moveId).toBe(MoveId.SURF);
    expect(pokemon.usedTMs).toContain(MoveId.SURF);
    expect(phase["transition"]).toBeUndefined();
  });

  it("returns an unconsumed TM reward after declining to replace a move", async () => {
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SQUIRTLE), 50);
    scene.getPlayerParty(1).splice(0, 6, pokemon);
    [MoveId.TACKLE, MoveId.GROWL, MoveId.WATER_GUN, MoveId.TAIL_WHIP].forEach((move, index) =>
      pokemon.setMove(index, move),
    );
    offer(1, new TmModifierType(MoveId.SURF));
    await controller.apply(1, { kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id });
    await controller.apply(1, { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 4 });
    await controller.apply(1, { kind: "progress", revision: 2, pokemonId: pokemon.id });
    expect(phase["sessions"][1].done).toBe(false);
    expect(pokemon.usedTMs ?? []).not.toContain(MoveId.SURF);
    expect(pokemon.getMoveset().some(m => m.moveId === MoveId.SURF)).toBe(false);
    expect(controller.review(1, { kind: "pick", option: 0, revision: 3, bag: true }).accepted).toBe(true);
  });

  it("repeatedly cancels a fallback from Teach without leaving Party or Confirm underneath rewards", async () => {
    const scene = game.scene;
    vi.spyOn(scene.uiInputs, "privateRewardProgressionEnabled", "get").mockReturnValue(false);
    phase = new PrivateRewardPhase();
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    phase.start();
    scene.getPlayerParty(1).splice(0, 6, scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.SQUIRTLE), 5));
    const type = new TmModifierType(MoveId.SURF);
    offer(1, type);
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const press = (button: Button) => scene.uiInputs["processLocalButtonInput"](button, true);
    for (let i = 0; i < 4; i++) {
      phase.locked = false;
      phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type);
      await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
      press(Button.ACTION);
      press(Button.ACTION);
      await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.CONFIRM));
      expect(scene.ui.handlers[UiMode.PARTY].active).toBe(false);
      expect(scene.ui.showText).toHaveBeenCalledWith(expect.stringContaining("Continue rewards in shared menus?"), 0);
      if (i % 2) {
        press(Button.DOWN);
        press(Button.ACTION);
      } else press(Button.CANCEL);
      await vi.waitFor(() => {
        expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT);
        expect(phase.locked).toBe(false);
      });
      expect(scene.ui.handlers[UiMode.PARTY].active).toBe(false);
      expect(scene.ui.handlers[UiMode.CONFIRM].active).toBe(false);
    }
    expect(submit).not.toHaveBeenCalled();
    expect(phase["sessions"][1].revision).toBe(0);
  });

  it.each(["ETHER", "PP_UP", "PP_MAX"] as const)("retains move selection, PP display and filters for %s", async key => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.setMove(0, MoveId.TACKLE);
    pokemon.moveset[0]!.ppUsed = 2;
    const type = modifierTypes[key]();
    phase["choosePokemon"]({ kind: "pick", option: 0, revision: 0 }, type);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = scene.ui.getHandler() as PartyUiHandler;
    expect(handler["partyUiMode"]).toBe(PartyUiMode.MOVE_MODIFIER);
    expect(handler["showMovePp"]).toBe(true);
    expect(handler["moveSelectFilter"]).toBe(type.moveSelectFilter);
    expect(handler["tmMoveId"]).toBe(MoveId.NONE);
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    handler["selectCallback"]!(0, PartyOption.MOVE_1);
    expect(submit).toHaveBeenCalledWith({ kind: "pick", option: 0, revision: 0, pokemonId: pokemon.id, moveIndex: 0 });
    handler.clear();
  });

  it("keeps private inspection read-only but offers Summary and Pokedex", () => {
    const handler = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    handler.show([
      PartyUiMode.CHECK,
      -1,
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { playerIndex: 1 },
    ]);
    handler.updateOptions();
    expect(handler["options"]).toEqual([PartyOption.SUMMARY, PartyOption.POKEDEX, PartyOption.CANCEL]);
    handler.clear();
  });

  it("allows a finished player to request a synchronized pause", async () => {
    await controller.apply(1, { kind: "skip", revision: 0 });
    expect(controller.review(1, { kind: "pause", revision: 1 }).accepted).toBe(true);
    expect((await controller.apply(1, { kind: "pause", revision: 1 })).terminal).toBe(true);
    expect(phase["transitionOwner"]).toBe(1);
  });

  it("isolates rarity locking to one player's session", async () => {
    const scene = game.scene;
    scene.addModifier(modifierTypes.LOCK_CAPSULE().newModifier(), false, false, false, true, undefined, 1);
    const previous = scene.lockModifierTiers;
    await controller.apply(1, { kind: "lock", revision: 0 });
    expect(phase["sessions"][1].locked).toBe(!previous);
    expect(phase["sessions"][0].locked).toBe(previous);
    expect(scene.lockModifierTiers).toBe(previous);
    expect(controller.review(0, { kind: "lock", revision: 0 }).accepted).toBe(false);
  });

  it.each(["DNA_SPLICERS", "PARTNER_REVIVE"] as const)("hands off complex %s rewards without spending them", key => {
    offer(1, modifierTypes[key]());
    phase.locked = false;
    const handoff = vi.spyOn(phase as any, "handoff").mockImplementation(() => {});
    phase["select"](1, 0);
    expect(handoff).toHaveBeenCalledOnce();
    expect(phase["sessions"][1].done).toBe(false);
    expect(phase["sessions"][1].revision).toBe(0);
  });

  it("keeps Rare Candy on shared menus when the relay or any peer lacks progression support", () => {
    vi.spyOn(game.scene.uiInputs, "privateRewardProgressionEnabled", "get").mockReturnValue(false);
    phase = new PrivateRewardPhase();
    phase.start();
    offer(1, modifierTypes.RARE_CANDY());
    phase.locked = false;
    const handoff = vi.spyOn(phase as any, "handoff").mockImplementation(() => {});
    phase["select"](1, 0);
    expect(handoff).toHaveBeenCalledOnce();
    expect(phase["snapshot"]()[1]).not.toHaveProperty("growth");
  });

  async function candy(owner: 0 | 1 | 2) {
    const pokemon = game.scene.getPlayerParty(owner)[0];
    offer(owner, modifierTypes.RARE_CANDY());
    const action = { kind: "pick", revision: 0, option: 0, pokemonId: pokemon.id } as const;
    expect(controller.review(owner, action).accepted).toBe(true);
    await controller.apply(owner, action);
    return pokemon;
  }

  async function acknowledge(owner: 0 | 1 | 2) {
    const session = phase["sessions"][owner];
    const step = session.progression[0];
    const action = { kind: "progress", revision: session.revision, pokemonId: step.pokemonId } as const;
    expect(controller.review(owner, action).accepted).toBe(true);
    return controller.apply(owner, action);
  }

  it("levels only the selected owner, queues no shared phases, and keeps other seats shopping", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([[51, MoveId.SURF, LearnableMoveSource.LEVEL]]);
    vi.spyOn(pokemon, "getEvolution").mockReturnValue(null);
    const shared = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    const rng = Phaser.Math.RND.state();
    const active = game.scene.activePlayerIndex;
    await candy(1);
    expect(shared).not.toHaveBeenCalled();
    expect(pokemon.level).toBe(51);
    expect(game.scene.getPlayerParty(0)[0].level).toBe(50);
    expect(game.scene.getPlayerParty(2)[0].level).toBe(50);
    expect(Phaser.Math.RND.state()).toBe(rng);
    expect(game.scene.activePlayerIndex).toBe(active);
    expect(phase["sessions"][1].progression.map(s => s.kind)).toEqual(["level", "move"]);
    expect(controller.review(1, { kind: "skip", revision: 1 }).accepted).toBe(false);
    const buy = { kind: "buy", option: 0, bag: true, revision: 0 } as const;
    expect(controller.review(0, buy).accepted).toBe(true);
    await controller.apply(0, buy);
    expect(game.scene.getPlayerBagMedicines(0)[0].quantity).toBe(1);
    expect(phase["sessions"][1].progression).toHaveLength(2);
  });

  it("validates owner, pending step and revision before replacing a move", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.VINE_WHIP, MoveId.SOLAR_BEAM].forEach((move, index) =>
      pokemon.setMove(index, move),
    );
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([[51, MoveId.SURF, LearnableMoveSource.LEVEL]]);
    vi.spyOn(pokemon, "getEvolution").mockReturnValue(null);
    await candy(1);
    const action = { kind: "learn", revision: 1, pokemonId: pokemon.id, moveIndex: 0 } as const;
    expect(controller.review(1, action).accepted).toBe(false);
    await acknowledge(1);
    const valid = { ...action, revision: 2 };
    expect(controller.review(1, { ...valid, pokemonId: game.scene.getPlayerParty(0)[0].id }).accepted).toBe(false);
    expect(controller.review(1, { ...valid, moveIndex: -1 }).accepted).toBe(false);
    expect(controller.review(1, valid).accepted).toBe(true);
    await controller.apply(1, valid);
    expect(pokemon.getMoveset()[0].moveId).toBe(MoveId.SURF);
    expect(
      game.scene
        .getPlayerParty(0)[0]
        .getMoveset()
        .some(m => m.moveId === MoveId.SURF),
    ).toBe(false);
    expect(controller.review(1, valid).accepted).toBe(false);
    expect(phase["sessions"][1].progression[0].kind).toBe("message");
  });

  it("does not finish when all rewards are picked but a move choice or message remains", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.VINE_WHIP, MoveId.SOLAR_BEAM].forEach((move, index) =>
      pokemon.setMove(index, move),
    );
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([[51, MoveId.SURF, LearnableMoveSource.LEVEL]]);
    vi.spyOn(pokemon, "getEvolution").mockReturnValue(null);
    await candy(1);
    await controller.apply(0, { kind: "skip", revision: 0 });
    expect((await controller.apply(2, { kind: "skip", revision: 0 })).terminal).toBe(false);
    await acknowledge(1);
    const moves = pokemon.getMoveset().map(m => m.moveId);
    expect(
      (await controller.apply(1, { kind: "learn", revision: 2, pokemonId: pokemon.id, moveIndex: 4 })).terminal,
    ).toBe(false);
    expect(pokemon.getMoveset().map(m => m.moveId)).toEqual(moves);
    expect((await acknowledge(1)).terminal).toBe(true);
  });

  it.each([0, 1, 2] as const)("evolves only P%i's Pokemon and queues evolution moves privately", async owner => {
    const party = game.scene.getPlayerParty(owner);
    party[0] = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 15);
    const pokemon = party[0];
    vi.spyOn(pokemon, "getLevelMoves")
      .mockReturnValueOnce([])
      .mockReturnValue([[EVOLVE_MOVE, MoveId.SURF, LearnableMoveSource.EVOLUTION]]);
    await candy(owner);
    await acknowledge(owner);
    expect(phase["sessions"][owner].progression[0].kind).toBe("evolution");
    const shared = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(owner, { kind: "evolve", revision: 2, pokemonId: pokemon.id, evolve: true, pause: false });
    expect(pokemon.species.speciesId).toBe(SpeciesId.IVYSAUR);
    for (const other of [0, 1, 2] as const) {
      if (other !== owner) expect(game.scene.getPlayerParty(other)[0].species.speciesId).toBe(SpeciesId.BULBASAUR);
    }
    expect(shared).not.toHaveBeenCalled();
    expect(phase["sessions"][owner].progression[0].kind).toBe("message");
    expect(phase["sessions"][owner].progression[1]).toMatchObject({ kind: "move", moveId: MoveId.SURF });
  });

  it("can cancel evolution and pause only that Pokemon's future evolutions", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([]);
    await candy(1);
    await acknowledge(1);
    const action = { kind: "evolve", revision: 2, pokemonId: pokemon.id, evolve: false, pause: true } as const;
    expect(controller.review(1, { ...action, evolve: true }).accepted).toBe(false);
    await controller.apply(1, action);
    expect(pokemon.pauseEvolutions).toBe(true);
    expect(pokemon.species.speciesId).toBe(SpeciesId.BULBASAUR);
    expect(game.scene.getPlayerParty(0)[0].pauseEvolutions).toBeFalsy();
  });

  it("preserves pending follow-ups through a pause and a shared-menu handoff", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([[51, MoveId.SURF, LearnableMoveSource.LEVEL]]);
    await candy(1);
    await acknowledge(1);
    const sessions = phase["sessions"];
    await controller.apply(0, { kind: "pause", revision: 0 });
    const resumed = new PrivateRewardPhase(sessions, 1);
    resumed.start();
    expect(resumed["sessions"][1].progression.map(s => s.kind)).toEqual(["move", "evolution"]);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    resumed["queueFallback"]();
    expect(queue).toHaveBeenCalledWith("LearnMovePhase", 0, MoveId.SURF, undefined, -1, 1);
    expect(queue.mock.calls.some(call => call[0] === "EvolutionPhase")).toBe(true);
    expect(pokemon.level).toBe(51);
  });

  it("supports Rarer Candy for the whole owning party and Candy Jar's level boost", async () => {
    const scene = game.scene;
    scene.getPlayerParty(1).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 5));
    scene.addModifier(modifierTypes.CANDY_JAR().newModifier(), false, false, false, true, undefined, 1);
    offer(1, modifierTypes.RARER_CANDY());
    await controller.apply(1, { kind: "pick", revision: 0, option: 0 });
    expect(scene.getPlayerParty(1).map(p => p.level)).toEqual([52, 7]);
    expect(scene.getPlayerParty(0)[0].level).toBe(50);
    expect(phase["sessions"][1].progression.filter(s => s.kind === "level")).toHaveLength(2);
  });

  it("finishes Nincada's extra evolution before hashing and puts Shedinja in the correct party", async () => {
    const scene = game.scene;
    const party = scene.getPlayerParty(1);
    party[0] = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.NINCADA), 19);
    scene.getPlayerPokeballCounts(1)[PokeballType.POKEBALL] = 1;
    scene.getPlayerPokeballCounts(0)[PokeballType.POKEBALL] = 0;
    vi.spyOn(party[0], "getLevelMoves").mockReturnValue([]);
    await candy(1);
    await acknowledge(1);
    const rng = Phaser.Math.RND.state();
    await controller.apply(1, { kind: "evolve", revision: 2, pokemonId: party[0].id, evolve: true, pause: false });
    expect(party.map(p => p.species.speciesId)).toEqual([SpeciesId.NINJASK, SpeciesId.SHEDINJA]);
    expect(party[1].stats[0]).toBe(1);
    expect(scene.getPlayerParty(0)).toHaveLength(1);
    expect(scene.getPlayerParty(2)).toHaveLength(1);
    expect(Phaser.Math.RND.state()).toBe(rng);
  });

  it("skips already-known moves without changing their PP, and rejects invalid empty move slots", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    pokemon.setMove(0, MoveId.SURF);
    pokemon.getMoveset()[0].ppUsed = 2;
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([
      [51, MoveId.SURF, LearnableMoveSource.LEVEL],
      [51, MoveId.TACKLE, LearnableMoveSource.LEVEL],
    ]);
    vi.spyOn(pokemon, "getEvolution").mockReturnValue(null);
    await candy(1);
    await acknowledge(1);
    expect(controller.review(1, { kind: "learn", revision: 2, pokemonId: pokemon.id, moveIndex: 1 }).accepted).toBe(
      false,
    );
    await acknowledge(1);
    expect(pokemon.getMoveset()[0].ppUsed).toBe(2);
    expect(controller.review(1, { kind: "learn", revision: 3, pokemonId: pokemon.id, moveIndex: 3 }).accepted).toBe(
      false,
    );
    await controller.apply(1, { kind: "learn", revision: 3, pokemonId: pokemon.id, moveIndex: 1 });
    expect(pokemon.getMoveset().map(m => m.moveId)).toEqual([MoveId.SURF, MoveId.TACKLE]);
  });

  it("keeps ordinary sequential Rare Candy's LevelUpPhase behavior", () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    modifierTypes.RARE_CANDY().newModifier(pokemon)!.apply(pokemon);
    expect(queue).toHaveBeenCalledWith("LevelUpPhase", 0, 50, 51, 1);
  });

  it("applies a learned-move form change privately without queuing a shared form phase", async () => {
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.KELDEO), 50);
    scene.getPlayerParty(1)[0] = pokemon;
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([[51, MoveId.SECRET_SWORD, LearnableMoveSource.LEVEL]]);
    vi.spyOn(pokemon, "getEvolution").mockReturnValue(null);
    await candy(1);
    await acknowledge(1);
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    await controller.apply(1, { kind: "learn", revision: 2, pokemonId: pokemon.id, moveIndex: 0 });
    expect(pokemon.formIndex).toBe(1);
    expect(queue).not.toHaveBeenCalled();
    expect(phase["sessions"][1].progression.map(s => s.kind)).toEqual(["message", "message"]);
  });

  it("evolves a fusion donor without replacing the base species", async () => {
    const scene = game.scene;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 13);
    pokemon.fusionSpecies = getPokemonSpecies(SpeciesId.CYNDAQUIL);
    pokemon.fusionFormIndex = 0;
    pokemon.fusionAbilityIndex = 0;
    scene.getPlayerParty(1)[0] = pokemon;
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([]);
    await candy(1);
    await acknowledge(1);
    await controller.apply(1, { kind: "evolve", revision: 2, pokemonId: pokemon.id, evolve: true, pause: false });
    expect(pokemon.species.speciesId).toBe(SpeciesId.BULBASAUR);
    expect(pokemon.fusionSpecies.speciesId).toBe(SpeciesId.QUILAVA);
  });

  it("opens the actual move-learning Summary locally and discards callbacks after a pause", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.VINE_WHIP, MoveId.SOLAR_BEAM].forEach((move, index) =>
      pokemon.setMove(index, move),
    );
    phase["sessions"][1].done = true;
    phase["sessions"][1].progression = [{ kind: "move", pokemonId: pokemon.id, moveId: MoveId.SURF }];
    vi.spyOn(scene.ui, "showTextPromise").mockResolvedValue();
    const submit = vi.spyOn(scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const owner = scene.activePlayerIndex;
    const rng = Phaser.Math.RND.state();
    const digest = phase["digest"]();
    await phase["showRewards"]();
    expect(scene.ui.getMode()).toBe(UiMode.CONFIRM);
    (scene.ui.getHandler() as ConfirmUiHandler)["config"]!.options[0].handler();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.SUMMARY));
    const callback = (scene.ui.getHandler() as SummaryUiHandler)["moveSelectFunction"]!;
    expect(phase["digest"]()).toBe(digest);
    expect(scene.activePlayerIndex).toBe(owner);
    expect(Phaser.Math.RND.state()).toBe(rng);
    expect(phase.locked).toBe(false);
    await controller.apply(0, { kind: "pause", revision: 0 });
    await phase["finish"]();
    callback(0);
    expect(submit).not.toHaveBeenCalled();
    expect(pokemon.getMoveset()[0].moveId).toBe(MoveId.TACKLE);
  });

  it("clears an evolution preview even when a confirmation is above it", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    vi.spyOn(pokemon, "getLevelMoves").mockReturnValue([]);
    await candy(1);
    await acknowledge(1);
    vi.spyOn(scene.ui, "showTextPromise").mockResolvedValue();
    await phase["showRewards"]();
    expect(scene.ui.getMode()).toBe(UiMode.CONFIRM);
    const evolution = scene.ui.handlers[UiMode.EVOLUTION_SCENE] as EvolutionSceneUiHandler;
    expect(evolution.evolutionContainer.list.length).toBeGreaterThan(0);
    await controller.apply(0, { kind: "pause", revision: 0 });
    await phase["finish"]();
    expect(evolution.evolutionContainer.list.length).toBe(0);
  });

  it("routes held C/V locally and clears them on leaving rewards", async () => {
    const scene = game.scene;
    phase.locked = false;
    const mode = scene.ui.getMode();
    scene.ui["mode"] = UiMode.MODIFIER_SELECT;
    const stats = vi.spyOn(scene.uiInputs, "buttonStats").mockImplementation(() => {});
    const info = vi.spyOn(scene.uiInputs, "buttonInfo").mockImplementation(() => {});
    for (const button of [Button.STATS, Button.CYCLE_TERA])
      expect(scene.uiInputs["processLocalButtonInput"](button, true)).toBe(true);
    scene.uiInputs.dismissPrivateBattleInfo(UiMode.PARTY);
    for (const button of [Button.STATS, Button.CYCLE_TERA])
      expect(scene.uiInputs["processLocalButtonInput"](button, false)).toBe(true);
    expect(stats.mock.calls).toEqual([[true], [false]]);
    expect(info.mock.calls).toEqual([[true], [false]]);
    scene.ui["mode"] = mode;
  });
});
