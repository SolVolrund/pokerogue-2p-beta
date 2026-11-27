import { modifierTypes } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { LinkingCordGoldModifier, type PokemonHeldItemModifier } from "#modifiers/modifier";
import { ModifierTypeOption } from "#modifiers/modifier-type";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import type { BaseOptionSelectUiHandler } from "#ui/base-option-select-ui-handler";
import { PartyOption } from "#ui/party-ui-handler";
import { rewardTradePokemonKey } from "#utils/private-reward-trade";
import type { PrivateRewardAction, PrivateRewardController } from "#utils/private-rewards";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private reward trades", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let phase: PrivateRewardPhase;
  let controller: PrivateRewardController;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 1;
    for (const key of ["privateRewardsEnabled", "privateRewardProgressionEnabled", "privateRewardTradeEnabled", "privateRewardTeamEditEnabled"] as const)
      vi.spyOn(scene.uiInputs, key, "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    for (const owner of [0, 1, 2] as const) {
      for (const id of [SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE]) {
        const p = scene.addPlayerPokemon(getPokemonSpecies(id), 50, 0, 0);
        p.moveset = [];
        [MoveId.TACKLE, MoveId.GROWL, MoveId.PROTECT, MoveId.REST].forEach((move, i) => p.setMove(i, move));
        scene.getPlayerParty(owner).push(p);
      }
      const factory = modifierTypes.LINKING_CORD_GOLD;
      scene.addModifier(factory().withIdFromFunc(factory).newModifier(), true, false, false, true, undefined, owner);
      scene.setPlayerMoney(10000, owner);
    }
    start();
    await phase["showRewards"]();
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });
  function start() {
    phase = new PrivateRewardPhase();
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    phase.locked = false;
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.POTION(), 0, 100)]);
  }
  function mon(owner: 0 | 1 | 2, index = 1) { return game.scene.getPlayerParty(owner)[index]; }
  function session(owner: 0 | 1 | 2) { return phase["sessions"][owner]; }
  function offer(source: 0 | 1 | 2 = 0, target: 0 | 1 | 2 = 1): Extract<PrivateRewardAction, { kind: "trade-offer" }> {
    return { kind: "trade-offer", revision: session(source).revision, targetOwner: target,
      pokemonId: mon(source).id, targetId: mon(target).id,
      pokemonKey: rewardTradePokemonKey(source, mon(source).id)!, targetKey: rewardTradePokemonKey(target, mon(target).id)! };
  }
  function answer(accept = true, source: 0 | 1 | 2 = 0): PrivateRewardAction {
    const trade = session(source).trade!;
    return { kind: "trade-answer", revision: session(trade.target).revision, offerId: trade.id, accept };
  }
  async function commit(owner: 0 | 1 | 2, action: PrivateRewardAction) {
    expect(controller.review(owner, action).accepted).toBe(true);
    return controller.apply(owner, action);
  }
  function item(key: "LEFTOVERS" | "WHITE_HERB", owner: 0 | 1 | 2, index = 1) {
    const factory = modifierTypes[key];
    const modifier = factory().withIdFromFunc(factory).newModifier(mon(owner, index)) as PokemonHeldItemModifier;
    game.scene.addModifier(modifier, true, false, false, true, undefined, owner);
    return modifier;
  }

  it.each([1, "ep"] as const)("reuses player trades in EP lobbies when viewed by %s", async localSeat => {
    game.scene.twoPlayerEnemyPlayerMode = true;
    game.scene.twoPlayerLocalInputSeat = localSeat;
    vi.spyOn(game.scene.uiInputs, "privateMenuObserversEnabled", "get").mockReturnValue(true);
    start();
    await phase["showRewards"]();
    const first = mon(0), second = mon(1);
    const request = offer();
    await commit(0, request);
    controller.result(0, true, false);
    expect(controller.review(-1, answer()).accepted).toBe(false);
    await commit(1, answer());
    controller.result(1, true, false);
    expect(mon(0)).toBe(second);
    expect(mon(1)).toBe(first);
    expect(phase["sessions"]).toHaveLength(3);
    await phase["showRewards"]();
    expect(game.scene.ui.getMode()).toBe(localSeat === "ep" ? UiMode.MESSAGE : UiMode.MODIFIER_SELECT);
  });

  it("requires the recipient's acceptance and moves the exact IDs after both parties reorder", async () => {
    const first = mon(0), second = mon(1);
    const held = item("LEFTOVERS", 0);
    second.gtsMalfunctionOriginalPlayerIndex = 0;
    const request = offer();
    await commit(0, request);
    expect(mon(0)).toBe(first);
    expect(mon(1)).toBe(second);
    expect(controller.review(0, { ...answer(), revision: session(0).revision }).accepted).toBe(false);
    expect(controller.review(2, answer()).accepted).toBe(false);
    const firstParty = game.scene.getPlayerParty(0), secondParty = game.scene.getPlayerParty(1);
    [firstParty[1], firstParty[2]] = [firstParty[2], firstParty[1]];
    [secondParty[0], secondParty[1]] = [secondParty[1], secondParty[0]];
    expect(rewardTradePokemonKey(0, first.id)).toBe(request.pokemonKey);
    const accepted = answer();
    await commit(1, accepted);
    expect(firstParty[2]).toBe(second);
    expect(secondParty[0]).toBe(first);
    expect(game.scene.getPlayerModifiers(1)).toContain(held);
    expect(game.scene.getPlayerModifiers(0)).not.toContain(held);
    expect(second.gtsMalfunctionOriginalPlayerIndex).toBeUndefined();
    expect(controller.review(1, accepted).accepted).toBe(false);
    expect(session(0).trade).toBeUndefined();
    for (const owner of [0, 1, 2] as const) {
      expect(session(owner).done).toBe(false);
      expect(game.scene.getPlayerMoney(owner)).toBe(10000);
    }
  });

  it.each(["decline", "withdraw"])("%s leaves both parties and items unchanged", async kind => {
    const before = [mon(0), mon(1)];
    await commit(0, offer());
    const trade = session(0).trade!;
    if (kind === "decline") await commit(1, answer(false));
    else await commit(0, { kind: "trade-cancel", revision: session(0).revision, offerId: trade.id });
    expect([mon(0), mon(1)]).toEqual(before);
    expect(session(0).trade).toBeUndefined();
  });

  it("locks the proposer, rejects competing offers, and leaves the third player's shopping independent", async () => {
    await commit(0, offer());
    expect(controller.review(0, { kind: "skip", revision: session(0).revision }).accepted).toBe(false);
    expect(controller.review(1, offer(1, 2)).accepted).toBe(false);
    expect(controller.review(2, offer(2, 1)).accepted).toBe(false);
    mon(2).hp = 1;
    await commit(2, { kind: "buy", revision: 0, option: 0, pokemonId: mon(2).id });
    expect(mon(2).hp).toBeGreaterThan(1);
    expect(session(0).trade).toBeDefined();
  });

  it("defers incoming offers until the recipient leaves Party, including a pending learning prompt", async () => {
    await phase["inspectParty"]();
    const show = vi.spyOn(phase as any, "showRewards");
    await commit(0, offer());
    controller.result(0, true, false);
    expect(show).not.toHaveBeenCalled();
    expect(game.scene.ui.getMode()).toBe(UiMode.PARTY);
    session(1).progression.push({ kind: "move", pokemonId: mon(1).id, moveId: MoveId.TOXIC });
    expect(controller.review(1, answer()).accepted).toBe(false);
    session(1).progression = [];
    await phase["showRewards"]();
    expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT);
    expect(phase["tradeViewId"]).toBe(session(0).trade!.id);
    expect(phase.canEditTeam).toBe(false);
  });

  it("allows a player already waiting for others to receive and answer a proposal", async () => {
    await commit(1, { kind: "skip", revision: 0 });
    await commit(2, { kind: "skip", revision: 0 });
    await commit(0, offer());
    await phase["showRewards"]();
    expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT);
    await commit(1, answer());
    expect(session(1).done).toBe(true);
    expect((await commit(0, { kind: "skip", revision: session(0).revision })).terminal).toBe(true);
  });

  it("invalidates the pending offer after an actual healing purchase but preserves unrelated edits", async () => {
    mon(1).hp = 1;
    await commit(0, offer());
    await commit(1, { kind: "rename", revision: 0, pokemonId: mon(1, 2).id, nickname: btoa("Other") });
    expect(session(0).trade).toBeDefined();
    await commit(1, { kind: "buy", revision: 1, option: 0, pokemonId: mon(1).id });
    expect(session(0).trade).toBeUndefined();
    expect(phase["tradeNotice"]).toContain("cancelled");
    expect(game.scene.getPlayerMoney(1)).toBe(9900);
  });

  it.each(["nickname", "move", "item", "release", "fusion", "form"])("rejects and invalidates %s changes to an offered Pokemon", async change => {
    if (change === "form") mon(1).species = getPokemonSpecies(SpeciesId.PIKACHU);
    const held = item("LEFTOVERS", 1);
    await commit(0, offer());
    const accept = answer();
    switch (change) {
      case "nickname": mon(1).nickname = btoa("Changed"); break;
      case "move": mon(1).setMove(0, MoveId.TOXIC); break;
      case "item": held.stackCount++; break;
      case "release": game.scene.getPlayerParty(1).splice(1, 1); break;
      case "fusion": mon(1).fusionSpecies = getPokemonSpecies(SpeciesId.PIKACHU); break;
      case "form": mon(1).formIndex++; break;
    }
    expect(controller.review(1, accept).accepted).toBe(false);
    phase["pruneTrades"]();
    expect(session(0).trade).toBeUndefined();
  });

  it("checks cooldown caps again on acceptance, including newly equipped items on other teammates", async () => {
    item("WHITE_HERB", 0);
    await commit(0, offer());
    item("WHITE_HERB", 1, 2);
    expect(controller.review(1, answer()).accepted).toBe(false);
    phase["pruneTrades"]();
    expect(session(0).trade).toBeUndefined();
  });

  it("rejects absent cords, field Pokemon, forged fingerprints and owners", () => {
    const request = offer();
    expect(controller.review(0, { ...request, pokemonKey: "1:2" }).accepted).toBe(false);
    expect(controller.review(2, request).accepted).toBe(false);
    vi.spyOn(mon(1), "isOnField").mockReturnValue(true);
    expect(controller.review(0, request).accepted).toBe(false);
    vi.mocked(mon(1).isOnField).mockRestore();
    const modifiers = game.scene.getPlayerModifiers(1);
    modifiers.splice(modifiers.findIndex(m => m instanceof LinkingCordGoldModifier), 1);
    expect(controller.review(0, request).accepted).toBe(false);
  });

  it.each(["pause", "handoff"] as const)("clears pending offers on %s without exchanging Pokemon", async kind => {
    const first = mon(0), second = mon(1);
    await commit(0, offer());
    expect((await commit(2, { kind, revision: 0 })).terminal).toBe(true);
    expect(session(0).trade).toBeUndefined();
    expect(mon(0)).toBe(first);
    expect(mon(1)).toBe(second);
  });

  it("keeps recipient inspection read-only and ignores stale accept callbacks after withdrawal", async () => {
    await commit(0, offer());
    await phase["showRewards"]();
    const handler = game.scene.ui.handlers[UiMode.OPTION_SELECT] as BaseOptionSelectUiHandler;
    const accept = handler["config"]!.options[0].handler;
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    expect(phase.canEditParty).toBe(false);
    expect(phase.canEditForms).toBe(false);
    expect(phase.canManageItems).toBe(false);
    await commit(0, { kind: "trade-cancel", revision: session(0).revision, offerId: session(0).trade!.id });
    expect(accept()).toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });

  it("uses IDs captured from the shown party rather than a changed target slot", async () => {
    const menus = vi.spyOn(game.scene.ui, "setModeWithoutClear").mockResolvedValue();
    await phase["chooseTradePokemon"](0);
    const sourceCallback = menus.mock.calls[0][3] as (index: number, option: PartyOption) => void;
    sourceCallback(1, PartyOption.SELECT);
    await vi.waitFor(() => expect(menus).toHaveBeenCalledTimes(2));
    const target = mon(0);
    const party = game.scene.getPlayerParty(0);
    [party[1], party[2]] = [party[2], party[1]];
    (menus.mock.calls[1][3] as (index: number, option: PartyOption) => void)(1, PartyOption.SELECT);
    await vi.waitFor(() => expect(menus).toHaveBeenCalledTimes(3));
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    (menus.mock.calls[2][1] as () => void)();
    expect(submit.mock.calls[0][0]).toMatchObject({ kind: "trade-offer", targetId: target.id });
  });

  it("falls back for mixed-capability rooms", () => {
    vi.spyOn(game.scene.uiInputs, "privateRewardTradeEnabled", "get").mockReturnValue(false);
    start();
    const handoff = vi.spyOn(phase as any, "handoff").mockImplementation(() => {});
    phase["select"](0, 2);
    expect(handoff).toHaveBeenCalledOnce();
    expect(controller.review(0, offer()).accepted).toBe(false);
  });
});
