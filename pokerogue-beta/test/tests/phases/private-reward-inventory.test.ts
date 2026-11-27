import { modifierTypes } from "#data/data-lists";
import { Button } from "#enums/buttons";
import { Challenges } from "#enums/challenges";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import type { PokemonHeldItemModifier } from "#modifiers/modifier";
import { ModifierTypeOption, TmModifierType, type PokemonModifierType } from "#modifiers/modifier-type";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import type { BagUiHandler } from "#ui/bag-ui-handler";
import type { ConfirmUiHandler } from "#ui/confirm-ui-handler";
import { PartyOption, PartyUiMode, type PartyUiHandler } from "#ui/party-ui-handler";
import { depositBagItem, storeRewardInBag } from "#utils/item-bag";
import { rewardItemSelection } from "#utils/private-reward-inventory";
import type { PrivateInventoryAction, PrivateRewardAction, PrivateRewardController } from "#utils/private-rewards";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private reward inventory and partner revives", () => {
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
    for (const key of ["privateRewardsEnabled", "privateRewardProgressionEnabled", "privateRewardInventoryEnabled"] as const)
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
    vi.spyOn(phase as any, "shop").mockReturnValue([
      new ModifierTypeOption(modifierTypes.PARTNER_REVIVE(), 0, 500),
      new ModifierTypeOption(modifierTypes.POTION(), 0, 100),
      new ModifierTypeOption(modifierTypes.PARTNER_MAX_REVIVE(), 0, 1000),
    ]);
  }
  function mon(owner: 0 | 1 | 2 = 1, index = 0) { return game.scene.getPlayerParty(owner)[index]; }
  function held(owner: 0 | 1 | 2 = 1, count = 2, index = 0) {
    const f = modifierTypes.LEFTOVERS;
    const item = f().withIdFromFunc(f).newModifier(mon(owner, index)) as PokemonHeldItemModifier;
    item.stackCount = count;
    expect(game.scene.addModifier(item, true, false, false, true, undefined, owner)).toBe(true);
    return item;
  }
  function manage(operation: "transfer" | "discard" | "deposit" | "withdraw", item: PokemonHeldItemModifier,
    quantity = 1, owner: 0 | 1 | 2 = 1): Extract<PrivateInventoryAction, { kind: "manage-item" }> {
    return { kind: "manage-item", operation, revision: phase["sessions"][owner].revision, pokemonId: mon(owner).id,
      ...(operation === "transfer" ? { targetId: mon(owner, 1).id } : {}),
      items: [rewardItemSelection(owner, item, quantity, operation === "withdraw")] };
  }
  async function commit(owner: 0 | 1 | 2, action: PrivateRewardAction) {
    expect(controller.review(owner, action).accepted).toBe(true);
    return controller.apply(owner, action);
  }
  async function drain(owner: 0 | 1 | 2 = 1) {
    const s = phase["sessions"][owner];
    while (s.progression.length) await commit(owner, { kind: "progress", revision: s.revision, pokemonId: s.progression[0].pokemonId });
  }

  it.each([1, "ep"] as const)("reuses item management and partner revives in EP lobbies viewed by %s", async localSeat => {
    game.scene.twoPlayerEnemyPlayerMode = true;
    game.scene.twoPlayerLocalInputSeat = localSeat;
    vi.spyOn(game.scene.uiInputs, "privateMenuObserversEnabled", "get").mockReturnValue(true);
    start();
    await phase["showRewards"]();
    const item = held(1, 2);
    await commit(1, manage("transfer", item));
    expect(mon(1, 1).getHeldItems()[0].stackCount).toBe(1);
    mon(2).hp = 0;
    const action = { kind: "buy", revision: 1, option: 0, targetOwner: 2, pokemonId: mon(2).id } as const;
    expect(controller.review(-1, action).accepted).toBe(false);
    await commit(1, action);
    controller.result(1, true, false);
    expect(mon(2).hp).toBeGreaterThan(0);
    expect(game.scene.getPlayerMoney(1)).toBe(9500);
    expect(game.scene.getPlayerMoney(2)).toBe(10000);
    await phase["showRewards"]();
    expect(game.scene.ui.getMode()).toBe(localSeat === "ep" ? UiMode.MESSAGE : UiMode.MODIFIER_SELECT);
  });

  it.each([0, 1, 2] as const)("transfers, deposits, withdraws and discards only P%i's chosen quantities", async owner => {
    const item = held(owner, 3);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await commit(owner, manage("transfer", item, 1, owner));
    expect(item.stackCount).toBe(2);
    expect(mon(owner, 1).getHeldItems()[0].stackCount).toBe(1);
    await commit(owner, manage("deposit", item, 1, owner));
    expect(item.stackCount).toBe(1);
    const stored = game.scene.getPlayerBag(owner)[0];
    await commit(owner, manage("withdraw", stored, 1, owner));
    expect(mon(owner).getHeldItems()[0].stackCount).toBe(2);
    await commit(owner, manage("discard", mon(owner).getHeldItems()[0], 1, owner));
    expect(mon(owner).getHeldItems()[0].stackCount).toBe(1);
    expect(game.scene.getPlayerBag(owner)).toHaveLength(0);
    expect(game.scene.getPlayerMoney(owner)).toBe(10000);
    expect(phase["sessions"][owner].done).toBe(false);
    for (const other of [0, 1, 2] as const) if (other !== owner) expect(game.scene.getPlayerModifiers(other)).toHaveLength(0);
    expect(queue).not.toHaveBeenCalled();
  });

  it("rejects foreign, stale, duplicate, excessive and nontransferable selections without mutation", () => {
    const item = held();
    const action = manage("transfer", item);
    const before = phase["digest"]();
    for (const invalid of [
      { ...action, pokemonId: mon(0).id }, { ...action, targetId: mon(0).id },
      { ...action, targetId: mon().id }, { ...action, revision: 99 },
      { ...action, items: [...action.items, ...action.items] },
      { ...action, items: [{ ...action.items[0], quantity: 99 }] },
      { ...action, items: [{ ...action.items[0], quantity: -1 }] },
      { ...action, items: [{ ...action.items[0], key: "old" }] },
    ]) expect(controller.review(1, invalid).accepted).toBe(false);
    expect(phase["digest"]()).toBe(before);
    item.isTransferable = false;
    expect(controller.review(1, manage("discard", item)).accepted).toBe(false);
    item.isTransferable = true;
    item.recoverableBattleTransfer = { playerIndex: 0, pokemonId: mon(0).id };
    expect(controller.review(1, manage("deposit", item)).accepted).toBe(false);
  });

  it("resolves an All batch before inventory removals shift later indexes", async () => {
    const one = held(1, 1);
    const f = modifierTypes.SHELL_BELL;
    const two = f().withIdFromFunc(f).newModifier(mon()) as PokemonHeldItemModifier;
    game.scene.addModifier(two, true, false, false, true, undefined, 1);
    const action = manage("transfer", one);
    action.items.push(rewardItemSelection(1, two, 1));
    await commit(1, action);
    expect(mon().getHeldItems()).toHaveLength(0);
    expect(mon(1, 1).getHeldItems()).toHaveLength(2);
  });

  it("uses medicine once, validates Ether move choice, and emits no shared checkpoints", async () => {
    const checkpoint = vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerCheckpoint");
    const potion = modifierTypes.POTION().withIdFromFunc(modifierTypes.POTION) as PokemonModifierType;
    const ether = modifierTypes.ETHER().withIdFromFunc(modifierTypes.ETHER) as PokemonModifierType;
    storeRewardInBag(1, potion); storeRewardInBag(1, ether);
    mon().hp = 1;
    await commit(1, { kind: "bag-medicine", revision: 0, pokemonId: mon().id, typeId: "POTION" });
    expect(mon().hp).toBeGreaterThan(1);
    expect(game.scene.getPlayerBagMedicines(1).some(m => m.typeId === "POTION")).toBe(false);
    mon().moveset[0]!.ppUsed = 5;
    expect(controller.review(1, { kind: "bag-medicine", revision: 1, pokemonId: mon().id, typeId: "ETHER" }).accepted).toBe(false);
    await commit(1, { kind: "bag-medicine", revision: 1, pokemonId: mon().id, typeId: "ETHER", moveIndex: 0 });
    expect(mon().moveset[0]!.ppUsed).toBe(0);
    expect(checkpoint.mock.calls.some(([reason]) => reason === "bag-medicine-used")).toBe(false);
  });

  it("keeps bag TMs on cancellation and spends one only when learning completes", async () => {
    const p = mon();
    vi.spyOn(p, "isTmCompatible").mockReturnValue(true);
    storeRewardInBag(1, new TmModifierType(MoveId.TOXIC));
    const choose = () => ({ kind: "bag-tm" as const, revision: phase.rewardRevision, pokemonId: p.id, moveId: MoveId.TOXIC });
    await commit(1, choose());
    await commit(1, { kind: "learn", revision: phase.rewardRevision, pokemonId: p.id, moveIndex: 4 });
    await drain();
    expect(game.scene.getPlayerBagTms(1)[0].quantity).toBe(1);
    await commit(1, choose());
    await commit(1, { kind: "learn", revision: phase.rewardRevision, pokemonId: p.id, moveIndex: 0 });
    await drain();
    expect(game.scene.getPlayerBagTms(1)).toHaveLength(0);
    expect(p.moveset[0]!.moveId).toBe(MoveId.TOXIC);
    expect(p.usedTMs).toContain(MoveId.TOXIC);
    expect(phase["sessions"][1].done).toBe(false);
  });

  it.each([0, 1, 2] as const)("charges P%i for a partner revive, never the recipient", async owner => {
    const targetOwner = ((owner + 1) % 3) as 0 | 1 | 2;
    const target = mon(targetOwner);
    target.hp = 0;
    const action = { kind: "buy" as const, revision: 0, option: 0, targetOwner, pokemonId: target.id };
    await commit(owner, action);
    expect(target.hp).toBeGreaterThan(0);
    expect(target.hp).toBeLessThan(target.getMaxHp());
    expect(game.scene.getPlayerMoney(owner)).toBe(9500);
    expect(game.scene.getPlayerMoney(targetOwner)).toBe(10000);
    expect(phase["sessions"][owner].done).toBe(false);
    expect(controller.review(owner, { ...action, revision: 1 }).accepted).toBe(false);
  });

  it("rejects the second of two revives on the same target without charging twice", async () => {
    mon(2).hp = 0;
    const action = { kind: "buy" as const, revision: 0, option: 2, targetOwner: 2, pokemonId: mon(2).id };
    expect(controller.review(0, action).accepted).toBe(true);
    expect(controller.review(1, action).accepted).toBe(true);
    await commit(0, action);
    expect(mon(2).hp).toBe(mon(2).getMaxHp());
    expect(controller.review(1, action).accepted).toBe(false);
    await expect(controller.apply(1, action)).rejects.toThrow("eligibility changed");
    expect(game.scene.getPlayerMoney(1)).toBe(10000);
  });

  it("rejects self-revives, wrong party, insufficient funds and targetOwner on ordinary items", () => {
    mon(0).hp = 0; mon(1).hp = 0;
    const action = { kind: "buy" as const, revision: 0, option: 0, targetOwner: 0, pokemonId: mon(0).id };
    expect(controller.review(1, { ...action, targetOwner: 1, pokemonId: mon(1).id }).accepted).toBe(false);
    expect(controller.review(1, { ...action, targetOwner: 2 }).accepted).toBe(false);
    expect(controller.review(1, { ...action, option: 1 }).accepted).toBe(false);
    game.scene.setPlayerMoney(0, 1);
    expect(controller.review(1, action).accepted).toBe(false);
  });

  it.each([false, true])("submits transfers without an early mutation (fainted Hardcore=%s)", async hardcore => {
    if (hardcore) {
      vi.spyOn(game.scene.gameMode, "hasChallenge").mockImplementation(challenge => challenge === Challenges.HARDCORE);
      mon().hp = 0;
    }
    const item = held();
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["select"](0, 1);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.PARTY));
    const menu = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    expect(menu.getPartyUiMode()).toBe(PartyUiMode.MODIFIER_TRANSFER);
    menu.processInput(Button.ACTION); menu.processInput(Button.ACTION);
    menu.setCursor(1); menu.processInput(Button.ACTION); menu.processInput(Button.ACTION);
    await vi.waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0][0]).toMatchObject({ kind: "manage-item", operation: "transfer", pokemonId: mon().id, targetId: mon(1, 1).id });
    expect(item.stackCount).toBe(2);
    expect(mon(1, 1).getHeldItems()).toHaveLength(0);
    await commit(1, submit.mock.calls[0][0]);
    expect(mon(1, 1).getHeldItems()[0].stackCount).toBeGreaterThan(0);
    expect(mon(0).getHeldItems()).toHaveLength(0);
  });

  it.each([false, true])("cancels discard and bag quantities without spending anything (fainted Hardcore=%s)", async hardcore => {
    if (hardcore) {
      vi.spyOn(game.scene.gameMode, "hasChallenge").mockImplementation(challenge => challenge === Challenges.HARDCORE);
      mon().hp = 0;
    }
    const item = held();
    await phase["openManageItems"]({ pokemonId: mon().id, mode: PartyUiMode.DISCARD });
    const menu = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    menu.processInput(Button.ACTION); menu.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.CONFIRM));
    (game.scene.ui.handlers[UiMode.CONFIRM] as ConfirmUiHandler).processInput(Button.CANCEL);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.PARTY));
    expect(item.stackCount).toBe(2);
    depositBagItem(1, mon(), item, 1);
    await game.scene.ui.setOverlayMode(UiMode.BAG, 1, mon(), () => {});
    const bag = game.scene.ui.handlers[UiMode.BAG] as BagUiHandler;
    bag.processInput(Button.ACTION); bag.processInput(Button.CANCEL);
    expect(bag["pending"]).toBeUndefined();
    expect(game.scene.getPlayerBag(1)[0].stackCount).toBe(1);
  });

  it("keeps partner-party browsing locked to the buyer and submits the target ID", async () => {
    mon(0).hp = 0;
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["select"](2, 0);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT));
    game.scene.ui.getHandler().processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.PARTY));
    const menu = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    expect(menu["getPlayerIndex"]()).toBe(0);
    expect(menu["playerContext"]).toMatchObject({ playerIndex: 0, inputPlayerIndex: 1 });
    menu.processInput(Button.ACTION);
    expect(menu["options"]).not.toContain(PartyOption.RENAME);
    menu.processInput(Button.ACTION);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ kind: "buy", revision: 0, option: 0, targetOwner: 0, pokemonId: mon(0).id }));
    expect(mon(0).hp).toBe(0);
  });

  it.each(["reorder", "trade-away"])("keeps an open partner revive tied to its displayed Pokemon after %s", async change => {
    const target = mon(0);
    target.hp = 0;
    mon(0, 1).hp = 0;
    mon(2).hp = 0;
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const modes = vi.spyOn(game.scene.ui, "setModeWithoutClear");
    phase["select"](2, 0);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT));
    game.scene.ui.getHandler().processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.PARTY));
    const callback = modes.mock.calls.find(args => args[0] === UiMode.PARTY)![3] as (index: number, option: PartyOption) => void;
    const party = game.scene.getPlayerParty(0);
    if (change === "reorder") [party[0], party[1]] = [party[1], party[0]];
    else {
      const other = game.scene.getPlayerParty(2);
      [party[0], other[0]] = [other[0], party[0]];
    }
    callback(0, PartyOption.APPLY);
    if (change === "reorder") {
      await vi.waitFor(() => expect(submit).toHaveBeenCalledWith({ kind: "buy", revision: 0, option: 0, targetOwner: 0, pokemonId: target.id }));
    } else {
      await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
      expect(submit).not.toHaveBeenCalled();
    }
    expect(target.hp).toBe(0);
    expect(game.scene.getPlayerMoney(1)).toBe(10000);
  });

  it("rejects inventory actions when the capability was not negotiated", () => {
    const item = held();
    vi.spyOn(game.scene.uiInputs, "privateRewardInventoryEnabled", "get").mockReturnValue(false);
    start();
    expect(controller.review(1, manage("deposit", item)).accepted).toBe(false);
    mon(0).hp = 0;
    expect(controller.review(1, { kind: "buy", revision: 0, option: 0, targetOwner: 0, pokemonId: mon(0).id }).accepted).toBe(false);
  });
});
