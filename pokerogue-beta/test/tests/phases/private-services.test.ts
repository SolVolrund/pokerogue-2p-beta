import type { PlayerIndex } from "#app/battle-scene";
import { modifierTypes } from "#data/data-lists";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { DepartmentStoreSaleEncounter } from "#mystery-encounters/department-store-sale-encounter";
import { GlobalTradeSystemEncounter } from "#mystery-encounters/global-trade-system-encounter";
import { ShadyVitaminDealerEncounter } from "#mystery-encounters/shady-vitamin-dealer-encounter";
import { ThePokemonSalesmanEncounter } from "#mystery-encounters/the-pokemon-salesman-encounter";
import { TheExpertPokemonBreederEncounter } from "#mystery-encounters/the-expert-pokemon-breeder-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { setEncounterRewards } from "#mystery-encounters/encounter-phase-utils";
import { ModifierTypeOption } from "#modifiers/modifier-type";
import { PokemonHeldItemModifier } from "#modifiers/modifier";
import { PrivateRewardPhase, canUsePrivateRewards } from "#phases/private-reward-phase";
import { PrivatePauseMenuPhase } from "#phases/private-fight-phase";
import { MysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import type { PrivateRegistrationPhase } from "#phases/private-registration-phase";
import { GameManager } from "#test/framework/game-manager";
import type { OptionSelectConfig } from "#ui/abstract-option-select-ui-handler";
import { rewardItemKey } from "#utils/private-reward-inventory";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import type { PrivateRewardController } from "#utils/private-rewards";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private shops, trades and services", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 1;
    scene.newBattle();
    for (const owner of [0, 1, 2] as const) {
      for (const species of [SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE])
        scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(species), 50));
      scene.setPlayerMoney(100000, owner);
    }
    Object.defineProperties(scene.uiInputs, {
      privateContestSeats: { configurable: true, value: 3 },
      privateEventVotesEnabled: { configurable: true, value: true },
      privateEventVotesV2Enabled: { configurable: true, value: true },
    });
    vi.spyOn(scene.uiInputs, "privateRewardsEnabled", "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "privateRewardProgressionEnabled", "get").mockReturnValue(true);
    scene.uiInputs.beginPrivateDraft = vi.fn();
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "pushPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
  });

  function setup(template: MysteryEncounter) {
    const scene = game.scene;
    const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(template);
    event.misc = { choices: [], offers: scene.getActivePlayerIndexes().map(owner => ({
      price: 100 * (owner + 1), pokemon: scene.getPlayerParty(owner)[owner], shinyDescription: owner === 1,
    })), candidatesByPlayer: Object.fromEntries(scene.getActivePlayerIndexes().map(owner => [owner,
      scene.getPlayerParty(owner).map((pokemon, i) => ({ pokemon, commonEggs: i + 1, rareEggs: 0, tooltip: `Seat ${owner}, offer ${i}` })),
    ])), privateItemKeys: [], tradeOptionsByPlayer: {}, tradeOptionsMap: new Map(), bgmKey: "bgm/menu" };
    return event;
  }

  function partyCallback(owner: PlayerIndex = 1) {
    const call = vi.mocked(game.scene.ui.setMode).mock.calls.findLast(call => call[0] === UiMode.PARTY)!;
    expect(call.at(-1)).toEqual({ playerIndex: owner });
    return call[3] as (slot: number) => Promise<void>;
  }
  function details() { return vi.mocked(game.scene.ui.setModeWithoutClear).mock.lastCall![1] as OptionSelectConfig; }

  it.each([ShadyVitaminDealerEncounter, ThePokemonSalesmanEncounter, TheExpertPokemonBreederEncounter,
    DepartmentStoreSaleEncounter, GlobalTradeSystemEncounter])("routes encounter $encounterType through a private ballot", template => {
    setup(template);
    const menu = new MysteryEncounterPhase();
    const current = vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(menu);
    menu.start();
    const phase = vi.mocked(game.scene.phaseManager.pushPhase).mock.lastCall![0] as PrivateRegistrationPhase;
    expect(phase.phaseName).toBe("PrivateRegistrationPhase");
    current.mockReturnValue(phase);
    phase.start();
    expect(vi.mocked(game.scene.ui.setMode).mock.lastCall![0]).toBe(UiMode.MYSTERY_ENCOUNTER);
  });

  it("keeps each Salesman's price, offer and shiny description local without charging on browse", () => {
    const scene = game.scene;
    const event = setup(ThePokemonSalesmanEncounter);
    const originalDialogue = event.dialogue;
    const originalTokens = { ...event.dialogueTokens };
    const ballot = event.privateOpeningBallot!;
    scene.setPlayerMoney(150, 1);
    expect(ballot.partySelection!.legalOptions!(0)).toEqual([0, 1]);
    expect(ballot.partySelection!.legalOptions!(1)).toEqual([1]);
    const p1 = ballot.menu!(0);
    const p2 = ballot.menu!(1);
    expect(p1.overrideDescription).not.toBe(p2.overrideDescription);
    expect(event.dialogue === originalDialogue).toBe(true);
    expect(event.dialogueTokens).toEqual(originalTokens);
    expect(scene.getPlayerMoney(1)).toBe(150);
    expect(event.misc.choices).toEqual([]);
    ballot.accept([0, 1, 0], [0, 1, 2]);
    expect(event.misc.choices).toEqual([{ playerIndex: 0, optionIndex: 1 }, { playerIndex: 1, optionIndex: 2 }, { playerIndex: 2, optionIndex: 1 }]);
    expect(scene.getPlayerMoney(0)).toBe(100000);
  });

  it("validates the Vitamin Dealer buyer, HP, money and selected Pokemon before rolling vitamins", async () => {
    const scene = game.scene;
    const event = setup(ShadyVitaminDealerEncounter);
    const ballot = event.privateOpeningBallot!;
    scene.setPlayerMoney(0, 0);
    scene.getPlayerParty(1)[1].hp = 1;
    expect(ballot.partySelection!.legalOptions!(0)).toEqual([2]);
    const rng = Phaser.Math.RND.state();
    const submit = vi.fn();
    ballot.partySelection!.selectOption!(1, 0, { submit, back: vi.fn(), current: () => true });
    await partyCallback()(0);
    const pick = submit.mock.lastCall![0];
    expect(ballot.partySelection!.legal(0).includes(pick)).toBe(false);
    expect(Phaser.Math.RND.state()).toBe(rng);
    expect(event.misc.choices).toEqual([]);
    const pokemon = scene.getPlayerParty(1)[0];
    const hp = pokemon.hp;
    scene.setActivePlayerIndex(2);
    ballot.accept([2, pick, 2], [0, 1, 2]);
    expect(event.misc.choices[1].chosenPokemon === pokemon).toBe(true);
    expect(event.misc.choices[1].modifiers).toHaveLength(2);
    expect(event.misc.choices[0].modifiers).toBeUndefined();
    expect(scene.activePlayerIndex).toBe(2);
    expect(pokemon.hp).toBe(hp);
    expect(scene.getPlayerMoney(1)).toBe(100000);
    scene.setPlayerMoney(0, 1);
    expect(ballot.partySelection!.legal(1).includes(pick)).toBe(false);
  });

  it.each([2, 3] as const)("keeps breeder candidates and department stock per owner (%i seats)", count => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, count);
    const owners = scene.getActivePlayerIndexes();
    const breeder = setup(TheExpertPokemonBreederEncounter);
    const rng = Phaser.Math.RND.state();
    owners.forEach(owner => breeder.privateOpeningBallot!.menu!(owner));
    expect(Phaser.Math.RND.state()).toBe(rng);
    breeder.privateOpeningBallot!.accept(owners, owners);
    for (const owner of owners) expect(breeder.misc.choices[owner].pokemon === scene.getPlayerParty(owner)[owner]).toBe(true);
    const store = setup(DepartmentStoreSaleEncounter);
    store.privateOpeningBallot!.accept(owners, owners);
    expect(store.misc.choices.map(choice => choice.rewardOptions.length)).toEqual(count === 2 ? [5, 3] : [5, 3, 5]);
    expect(store.misc.choices.map(choice => choice.playerIndex)).toEqual(owners);
  });

  it("locks GTS trades to the selected owner's Pokemon and existing offer", async () => {
    const scene = game.scene;
    const event = setup(GlobalTradeSystemEncounter);
    const pokemon = scene.getPlayerParty(1)[0];
    const offered = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.EEVEE), 50, TrainerSlot.NONE);
    event.misc.tradeOptionsByPlayer[1] = new Map([[pokemon.id, [offered]]]);
    const rng = Phaser.Math.RND.state();
    const ballot = event.privateOpeningBallot!;
    const submit = vi.fn();
    const back = vi.fn();
    ballot.partySelection!.selectOption!(1, 0, { submit, back, current: () => true });
    await partyCallback()(0);
    expect(details().options[0].label).toBe(offered.getNameToRender());
    details().options[0].handler();
    const pick = submit.mock.lastCall![0];
    expect(ballot.partySelection!.legal(0).includes(pick)).toBe(false);
    expect(Phaser.Math.RND.state()).toBe(rng);
    ballot.accept([3, pick, 3], [0, 1, 2]);
    expect(event.misc.choices[1].tradedPokemon === pokemon).toBe(true);
    expect(event.misc.choices[1].receivedPokemon === offered).toBe(true);
    expect(scene.getPlayerParty(1).includes(pokemon)).toBe(true);
  });

  it("does not generate a Wonder Trade until choices are committed", async () => {
    const event = setup(GlobalTradeSystemEncounter);
    const ballot = event.privateOpeningBallot!;
    const before = Phaser.Math.RND.state();
    const submit = vi.fn();
    ballot.partySelection!.selectOption!(1, 1, { submit, back: vi.fn(), current: () => true });
    await partyCallback()(0);
    expect(Phaser.Math.RND.state()).toBe(before);
    expect(event.misc.choices).toEqual([]);
    ballot.accept([3, submit.mock.lastCall![0], 3], [0, 1, 2]);
    expect(event.misc.choices[1].receivedPokemon?.species.speciesId).toBeTypeOf("number");
    expect(event.misc.choices[0].receivedPokemon).toBeUndefined();
  });

  it("validates GTS held-item identity, including quantity, without consuming it while browsing", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    vi.spyOn(pokemon, "isAllowedInBattle").mockReturnValue(false);
    const item = modifierTypes.LEFTOVERS().newModifier(pokemon) as PokemonHeldItemModifier;
    await scene.addModifier(item, false, false, false, true, undefined, 1);
    const event = setup(GlobalTradeSystemEncounter);
    event.misc.privateItemKeys = [rewardItemKey(item)];
    const ballot = event.privateOpeningBallot!;
    expect(ballot.partySelection!.legalOptions!(0)).not.toContain(2);
    expect(ballot.partySelection!.legalOptions!(1)).toContain(2);
    const submit = vi.fn();
    ballot.partySelection!.selectOption!(1, 2, { submit, back: vi.fn(), current: () => true });
    await partyCallback()(0);
    details().options[0].handler();
    const pick = submit.mock.lastCall![0];
    ballot.accept([3, pick, 3], [0, 1, 2]);
    expect(event.misc.choices[1].chosenModifier === item).toBe(true);
    expect(pokemon.getHeldItems().includes(item)).toBe(true);
    item.stackCount++;
    expect(ballot.partySelection!.legal(1).includes(pick)).toBe(false);
  });

  function queueRewards(participants: PlayerIndex[], privateSelection = true) {
    const event = setup(DepartmentStoreSaleEncounter);
    for (const owner of participants) setEncounterRewards({
      guaranteedModifierTypeOptions: [new ModifierTypeOption(modifierTypes.POKEBALL(), 0)],
      fillRemaining: false, allowBonusRewards: false,
    }, undefined, undefined, owner, privateSelection);
    event.doEncounterRewards!();
    return vi.mocked(game.scene.phaseManager.unshiftPhase).mock.lastCall![0] as PrivateRewardPhase;
  }

  it.each([{ participants: [0, 1, 2] }, { participants: [1] }] as { participants: PlayerIndex[] }[])("batches opted-in rewards and marks other seats finished: $participants", async ({ participants }) => {
    const scene = game.scene;
    let controller!: PrivateRewardController;
    const open = vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    const phase = queueRewards(participants);
    expect(phase.phaseName).toBe("PrivateRewardPhase");
    expect(canUsePrivateRewards()).toBe(false);
    expect(canUsePrivateRewards(true)).toBe(true);
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    phase.start();
    expect(open.mock.lastCall![0]).toContain("event:");
    for (const owner of [0, 1, 2] as const) {
      expect(phase["sessions"][owner].done).toBe(!participants.includes(owner));
      expect(controller.review(owner, { kind: "pick", revision: 0, option: 0 }).accepted).toBe(participants.includes(owner));
    }
    for (const owner of participants) await controller.apply(owner, { kind: "pick", revision: 0, option: 0 });
    expect(phase["sessions"].every(s => s.done)).toBe(true);
  });

  it("retains custom event rewards and paid rerolls through pause and shared handoff", async () => {
    const scene = game.scene;
    let controller!: PrivateRewardController;
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    const phase = queueRewards([0, 1, 2]);
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    const money = scene.getPlayerMoney(1);
    expect(controller.review(1, { kind: "reroll", revision: 0 }).accepted).toBe(true);
    await controller.apply(1, { kind: "reroll", revision: 0 });
    expect(scene.getPlayerMoney(1)).toBeLessThan(money);
    expect(phase["sessions"][1].view.options.map(o => o.type.iconImage)).toEqual(["pb"]);
    phase["transition"] = "pause";
    vi.spyOn(scene.ui, "dismissPrivateDraft").mockResolvedValue();
    await phase["finish"]();
    const pause = vi.mocked(scene.phaseManager.unshiftPhase).mock.lastCall![0] as PrivatePauseMenuPhase;
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(pause);
    pause.start();
    await pause.resume();
    const resumed = vi.mocked(scene.phaseManager.unshiftPhase).mock.lastCall![0] as PrivateRewardPhase;
    expect(resumed["encounterRewards"]).toBe(phase["encounterRewards"]);
    resumed["queueFallback"]();
    const shared = vi.mocked(scene.phaseManager.unshiftPhase).mock.lastCall![0];
    expect(shared.phaseName).toBe("SelectModifierPhase");
  });

  it.each(["not-opted-in", "sequential", "cpu", "ep"])("keeps unaudited or unsupported rewards shared (%s)", reason => {
    const scene = game.scene;
    if (reason === "sequential") scene.privateTurnSelection = false;
    if (reason === "cpu") vi.spyOn(scene, "isComputerPartnerPlayer").mockImplementation(owner => owner === 1);
    if (reason === "ep") scene.twoPlayerEnemyPlayerMode = true;
    expect(queueRewards([0, 1], reason !== "not-opted-in").phaseName).toBe("SelectModifierPhase");
  });
});
