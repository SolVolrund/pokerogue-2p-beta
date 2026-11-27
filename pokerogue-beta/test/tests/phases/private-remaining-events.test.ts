import type { PlayerIndex } from "#app/battle-scene";
import { timedEventManager } from "#app/global-event-manager";
import { modifierTypes } from "#data/data-lists";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import type { PokemonHeldItemModifier } from "#modifiers/modifier";
import { PokemonMove } from "#moves/pokemon-move";
import { AbsoluteAvariceEncounter } from "#mystery-encounters/absolute-avarice-encounter";
import { AnOfferYouCantRefuseEncounter } from "#mystery-encounters/an-offer-you-cant-refuse-encounter";
import { DarkDealEncounter } from "#mystery-encounters/dark-deal-encounter";
import { DelibirdyEncounter } from "#mystery-encounters/delibirdy-encounter";
import { FunAndGamesEncounter } from "#mystery-encounters/fun-and-games-encounter";
import { MysteriousChestEncounter } from "#mystery-encounters/mysterious-chest-encounter";
import { PartTimerEncounter } from "#mystery-encounters/part-timer-encounter";
import { TeleportingHijinksEncounter } from "#mystery-encounters/teleporting-hijinks-encounter";
import { UncommonBreedEncounter } from "#mystery-encounters/uncommon-breed-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import * as EncounterDialogue from "#mystery-encounters/encounter-dialogue-utils";
import * as EncounterPhases from "#mystery-encounters/encounter-phase-utils";
import { MysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import type { PrivateRegistrationPhase } from "#phases/private-registration-phase";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import type { OptionSelectConfig } from "#ui/abstract-option-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Remaining private encounter choices", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  const templates = [AbsoluteAvariceEncounter, AnOfferYouCantRefuseEncounter, DarkDealEncounter,
    DelibirdyEncounter, PartTimerEncounter, UncommonBreedEncounter, TeleportingHijinksEncounter, FunAndGamesEncounter];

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
    for (const seat of [0, 1, 2] as const) {
      for (const species of [SpeciesId.MAGIKARP, SpeciesId.PIKACHU, SpeciesId.BULBASAUR]) {
        const pokemon = scene.addPlayerPokemon(getPokemonSpecies(species), 50);
        pokemon.moveset = [new PokemonMove(MoveId.SPLASH)];
        scene.getPlayerParty(seat).push(pokemon);
      }
      scene.setPlayerMoney(100000, seat);
    }
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "pushPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    Object.defineProperties(scene.uiInputs, {
      privateContestSeats: { configurable: true, value: 3 },
      privateEventVotesEnabled: { configurable: true, value: true },
      privateEventVotesV2Enabled: { configurable: true, value: true },
    });
    scene.uiInputs.beginPrivateDraft = vi.fn();
  });

  function setup(template: MysteryEncounter) {
    const scene = game.scene;
    const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(template);
    event.misc = {
      choices: [], price: 123, privateItemKeys: [],
      players: Object.fromEntries(scene.getActivePlayerIndexes().map(seat => [seat, {
        price: 100 * (seat + 1), strongestPokemon: scene.getPlayerParty(seat)[1],
      }])),
      pokemonDataByPlayer: Object.fromEntries(scene.getActivePlayerIndexes().map(seat =>
        [seat, new PokemonData(scene.getPlayerParty(seat)[0])])),
      pokemonNamesByPlayer: { 0: "First offer", 1: "Second offer", 2: "Third offer" },
    };
    return event;
  }

  function partyCallback(seat: PlayerIndex = 1) {
    const call = vi.mocked(game.scene.ui.setMode).mock.calls.findLast(call => call[0] === UiMode.PARTY)!;
    expect(call.at(-1)).toEqual({ playerIndex: seat });
    return call[3] as (slot: number) => Promise<void>;
  }

  function details() { return vi.mocked(game.scene.ui.setModeWithoutClear).mock.lastCall![1] as OptionSelectConfig; }

  async function pick(event: MysteryEncounter, seat: PlayerIndex, option: number, slot?: number, detail?: number) {
    const ballot = event.privateOpeningBallot!;
    if (!ballot.partySelection) return option;
    const submit = vi.fn();
    ballot.partySelection.selectOption!(seat, option, { submit, back: vi.fn(), current: () => true });
    if (slot !== undefined) await partyCallback(seat)(slot);
    if (detail !== undefined) details().options[detail].handler();
    expect(submit).toHaveBeenCalledOnce();
    return submit.mock.lastCall![0] as number;
  }

  it.each(templates.flatMap(template => ([2, 3] as const).map(count => ({ template, count }))))(
    "commits $template.encounterType for $count seats without replaying sequential prompts", async ({ template, count }) => {
      const scene = game.scene;
      scene.configureTwoPlayerMode(true, 6, false, count);
      Object.defineProperty(scene.uiInputs, "privateContestSeats", { configurable: true, value: count });
      const event = setup(template);
      const ballot = event.privateOpeningBallot!;
      const seats = scene.getActivePlayerIndexes();
      const option = template === DarkDealEncounter || template === FunAndGamesEncounter ? 1
        : template === TeleportingHijinksEncounter || template === AnOfferYouCantRefuseEncounter ? 2 : 0;
      const picks = await Promise.all(seats.map(seat => pick(event, seat, option,
        template === PartTimerEncounter ? 0 : undefined)));
      scene.uiInputs.submitPrivateContest = vi.fn(async (_key, value, review) => {
        expect(value).toBe(picks[1]);
        expect(review(picks)).toBe(true);
        expect(review(picks.map(() => 99999))).toBe(false);
        return picks;
      });
      const menu = new MysteryEncounterPhase();
      const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(menu);
      const proceed = vi.spyOn(menu, "continueEncounter").mockImplementation(() => {});
      const pre = event.options[option].onPreOptionPhase = vi.fn(async () => true);
      menu.start();
      const phase = vi.mocked(scene.phaseManager.pushPhase).mock.lastCall![0] as PrivateRegistrationPhase;
      expect(phase.phaseName).toBe("PrivateRegistrationPhase");
      current.mockReturnValue(phase);
      phase.start();
      phase.handleOptionSelect(event.options[option], option);
      if (template === PartTimerEncounter) await partyCallback()(0);
      await vi.waitFor(() => expect(scene.phaseManager.unshiftPhase).toHaveBeenCalledWith(menu));
      current.mockReturnValue(menu);
      menu.start();
      await vi.waitFor(() => expect(proceed).toHaveBeenCalledOnce());
      expect(pre).not.toHaveBeenCalled();
      expect(event.misc.choices.map(choice => choice.playerIndex)).toEqual(seats);
      expect(event.misc.skipSelectedDialogueOnce).toBe(true);
      expect(scene.mysteryEncounterSaveData.encounteredEvents.at(-1)?.selectedOption).toBe(option);
    },
  );

  it("leaves Mysterious Chest's allocation flow untouched", () => {
    expect(MysteriousChestEncounter.privateOpeningBallot).toBeUndefined();
    expect(MysteriousChestEncounter.acceptPrivateChoices).toBeUndefined();
  });

  it.each(templates)("browsing encounter $encounterType does not spend, mutate parties or consume RNG", template => {
    const scene = game.scene;
    const event = setup(template);
    const ballot = event.privateOpeningBallot!;
    const rng = Phaser.Math.RND.state();
    const tokens = { ...event.dialogueTokens };
    const parties = scene.getActivePlayerIndexes().map(seat => scene.getPlayerParty(seat).map(p => [p.id, p.hp, p.moveset[0].ppUsed]));
    scene.setActivePlayerIndex(2);
    for (let i = 0; i < 3; i++) for (const seat of [1, 0, 2] as const) {
      ballot.menu?.(seat);
      ballot.partySelection?.legal(seat);
    }
    expect(Phaser.Math.RND.state()).toBe(rng);
    expect(scene.activePlayerIndex).toBe(2);
    expect(event.dialogueTokens).toEqual(tokens);
    expect(event.misc.choices).toEqual([]);
    expect(scene.getActivePlayerIndexes().map(seat => scene.getPlayerMoney(seat))).toEqual([100000, 100000, 100000]);
    expect(scene.getActivePlayerIndexes().map(seat => scene.getPlayerParty(seat).map(p => [p.id, p.hp, p.moveset[0].ppUsed]))).toEqual(parties);
  });

  it.each([PartTimerEncounter, FunAndGamesEncounter])("uses owned Pokemon IDs and supports backing out: $encounterType", async template => {
    const scene = game.scene;
    const event = setup(template);
    const ballot = event.privateOpeningBallot!;
    const pokemon = scene.getPlayerParty(1)[0];
    const value = await pick(event, 1, 0, 0);
    expect(ballot.partySelection!.legal(0)).not.toContain(value);
    scene.getPlayerParty(1).reverse();
    ballot.accept([value], [1]);
    expect((event.misc.choices[0].pokemon ?? event.misc.choices[0].playerPokemon) === pokemon).toBe(true);
    const submit = vi.fn();
    const back = vi.fn();
    ballot.partySelection!.selectOption!(1, 0, { submit, back, current: () => true });
    await partyCallback()(6);
    expect(back).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
    vi.spyOn(pokemon, "isAllowedInBattle").mockReturnValue(false);
    expect(ballot.partySelection!.legal(1)).not.toContain(value);
  });

  it("keeps Offer sale prices, Pokemon and extortion eligibility per owner", () => {
    const scene = game.scene;
    scene.getPlayerParty(1)[0].moveset = [new PokemonMove(MoveId.MEAN_LOOK)];
    const event = setup(AnOfferYouCantRefuseEncounter);
    event.onInit!();
    const ballot = event.privateOpeningBallot!;
    expect(ballot.partySelection!.legalOptions!(0)).not.toContain(1);
    expect(ballot.partySelection!.legalOptions!(1)).toContain(1);
    const p0 = event.misc.players[0];
    const p1 = event.misc.players[1];
    ballot.accept([0, 1, 2], [0, 1, 2]);
    expect(event.misc.choices[0].pokemon === p0.strongestPokemon).toBe(true);
    expect(event.misc.choices[0].price).toBe(p0.price);
    expect(event.misc.choices[1].pokemon === scene.getPlayerParty(1)[0]).toBe(true);
    expect(event.misc.choices[1].price).toBe(p1.price);
    expect(event.misc.choices[2].pokemon).toBeUndefined();
    expect(scene.getPlayerParty(0).includes(p0.strongestPokemon)).toBe(true);
  });

  it("does not choose or remove Dark Deal sacrifices while collecting votes", () => {
    const scene = game.scene;
    const event = setup(DarkDealEncounter);
    const ballot = event.privateOpeningBallot!;
    scene.getPlayerParty(0).splice(1);
    expect(ballot.partySelection!.legalOptions!(0)).toEqual([1]);
    expect(ballot.partySelection!.legalOptions!(1)).toEqual([0, 1]);
    const rng = Phaser.Math.RND.state();
    const remove = vi.spyOn(scene, "removePokemonFromPlayerParty");
    ballot.accept([1, 0, 1], [0, 1, 2]);
    expect(event.misc.choices.map(c => c.acceptDeal)).toEqual([false, true, false]);
    expect(remove).not.toHaveBeenCalled();
    expect(Phaser.Math.RND.state()).toBe(rng);
  });

  it("checks Teleporting Hijinks money and helper independently, deferring majority resolution", () => {
    const scene = game.scene;
    const event = setup(TeleportingHijinksEncounter);
    scene.setPlayerMoney(0, 1);
    scene.getPlayerParty(0).splice(1, 1);
    const ballot = event.privateOpeningBallot!;
    expect(ballot.partySelection!.legalOptions!(0)).toEqual([0, 2]);
    expect(ballot.partySelection!.legalOptions!(1)).toEqual([1, 2]);
    const tie = vi.spyOn(scene, "resolvePlayerTieBreak");
    ballot.accept([0, 1, 2], [0, 1, 2]);
    expect(event.misc.choices.map(c => c.optionIndex)).toEqual([1, 2, 3]);
    expect(event.misc.choices[1].helperPokemon === scene.getPlayerParty(1)[1]).toBe(true);
    expect(scene.getPlayerMoney(0)).toBe(100000);
    expect(tie).not.toHaveBeenCalled();
  });

  it("uses each player's berries and charming moves for Uncommon Breed without reconstructing Pokemon", async () => {
    const scene = game.scene;
    scene.getPlayerParty(1)[0].moveset = [new PokemonMove(MoveId.CHARM)];
    const berry = modifierTypes.BERRY().generateType(scene.getPlayerParty(2), [BerryType.SITRUS])!.newModifier(scene.getPlayerParty(2)[0]) as PokemonHeldItemModifier;
    berry.stackCount = 4;
    await scene.addModifier(berry, false, false, false, true, undefined, 2);
    const event = setup(UncommonBreedEncounter);
    const ballot = event.privateOpeningBallot!;
    const construct = vi.spyOn(PokemonData.prototype, "toPokemon");
    expect(ballot.partySelection!.legalOptions!(0)).toEqual([0]);
    expect(ballot.partySelection!.legalOptions!(1)).toEqual([0, 2]);
    expect(ballot.partySelection!.legalOptions!(2)).toEqual([0, 1]);
    expect(ballot.menu!(1).overrideDescription).toContain("Second offer");
    expect(construct).not.toHaveBeenCalled();
    ballot.accept([0, 2, 1], [0, 1, 2]);
    expect(event.misc.choices[1].helperPokemon === scene.getPlayerParty(1)[0]).toBe(true);
    expect(berry.stackCount).toBe(4);
  });

  it("binds Delibirdy donations to item identity and quantity without consuming them on selection", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    const item = modifierTypes.LEFTOVERS().newModifier(pokemon) as PokemonHeldItemModifier;
    await scene.addModifier(item, false, false, false, true, undefined, 1);
    scene.setPlayerMoney(0, 1);
    const event = setup(DelibirdyEncounter);
    event.onInit!();
    const ballot = event.privateOpeningBallot!;
    expect(ballot.partySelection!.legalOptions!(0)).toEqual([0]);
    expect(ballot.partySelection!.legalOptions!(1)).toEqual([2]);
    const value = await pick(event, 1, 2, 0, 0);
    expect(ballot.partySelection!.legal(0)).not.toContain(value);
    scene.getPlayerParty(1).reverse();
    ballot.accept([0, value, 0], [0, 1, 2]);
    expect(event.misc.choices[1].chosenPokemon === pokemon).toBe(true);
    expect(event.misc.choices[1].chosenModifier === item).toBe(true);
    expect(pokemon.getHeldItems().includes(item)).toBe(true);
    item.stackCount++;
    expect(ballot.partySelection!.legal(1)).not.toContain(value);
  });

  function skipOutcomePresentation() {
    vi.spyOn(EncounterDialogue, "showEncounterText").mockResolvedValue();
    vi.spyOn(EncounterDialogue, "showEncounterDialogue").mockResolvedValue();
    vi.spyOn(EncounterPhases, "transitionMysteryEncounterIntroVisuals").mockResolvedValue(true);
    vi.spyOn(EncounterPhases, "leaveEncounterWithoutBattle").mockImplementation(() => {});
  }

  it("resolves the committed sale on its owner's party and wallet only", async () => {
    const scene = game.scene;
    const event = setup(AnOfferYouCantRefuseEncounter);
    event.onInit!();
    const sold = event.misc.players[1].strongestPokemon;
    const price = event.misc.players[1].price;
    event.privateOpeningBallot!.accept([2, 0, 2], [0, 1, 2]);
    skipOutcomePresentation();
    scene.setActivePlayerIndex(0);
    await event.options[2].onOptionPhase!();
    expect(scene.getPlayerParty(1).includes(sold)).toBe(false);
    expect(scene.getPlayerParty(1)).toHaveLength(2);
    expect(scene.getPlayerParty(0)).toHaveLength(3);
    expect(scene.getPlayerParty(2)).toHaveLength(3);
    expect([0, 1, 2].map(seat => scene.getPlayerMoney(seat as PlayerIndex))).toEqual([100000, 100000 + price, 100000]);
  });

  it("resolves Delibirdy's money and item payments on the committed owners", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    const item = modifierTypes.LEFTOVERS().newModifier(pokemon) as PokemonHeldItemModifier;
    await scene.addModifier(item, false, false, false, true, undefined, 1);
    const event = setup(DelibirdyEncounter);
    event.onInit!();
    const donation = await pick(event, 1, 2, 0, 0);
    event.privateOpeningBallot!.accept([0, donation, 0], [0, 1, 2]);
    const cost = event.misc.choices[0].cost;
    skipOutcomePresentation();
    vi.spyOn(timedEventManager, "getDelibirdyBuff").mockReturnValue([]);
    await event.options[0].onOptionPhase!();
    expect(pokemon.getHeldItems().includes(item)).toBe(false);
    expect([0, 1, 2].map(seat => scene.getPlayerMoney(seat as PlayerIndex))).toEqual([100000 - cost, 100000, 100000 - cost]);
  });
});
