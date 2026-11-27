import { modifierTypes } from "#data/data-lists";
import { UiInputs } from "#app/ui-inputs";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PartyUiMode } from "#enums/party-ui-mode";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { BugTypeSuperfanEncounter } from "#mystery-encounters/bug-type-superfan-encounter";
import { DancingLessonsEncounter } from "#mystery-encounters/dancing-lessons-encounter";
import { FightOrFlightEncounter } from "#mystery-encounters/fight-or-flight-encounter";
import { FieryFalloutEncounter } from "#mystery-encounters/fiery-fallout-encounter";
import { LostAtSeaEncounter } from "#mystery-encounters/lost-at-sea-encounter";
import { SlumberingSnorlaxEncounter } from "#mystery-encounters/slumbering-snorlax-encounter";
import { TrainingSessionEncounter } from "#mystery-encounters/training-session-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import { PrivateRegistrationPhase } from "#phases/private-registration-phase";
import { GameManager } from "#test/framework/game-manager";
import type { OptionSelectConfig } from "#ui/abstract-option-select-ui-handler";
import type { PartyUiHandler } from "#ui/party-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private party-dependent encounters", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.twoPlayerLocalInputSeat = 1;
    scene.privateTurnSelection = true;
    scene.newBattle();
    for (const seat of [0, 1, 2] as const) {
      const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 50);
      pokemon.moveset = [new PokemonMove(MoveId.SPLASH)];
      scene.getPlayerParty(seat).push(pokemon);
    }
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "pushPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    scene.uiInputs ??= {} as typeof scene.uiInputs;
    Object.defineProperties(scene.uiInputs, {
      privateContestSeats: { configurable: true, value: 3 },
      privateEventVotesEnabled: { configurable: true, value: true },
      privateEventVotesV2Enabled: { configurable: true, value: true },
    });
    scene.uiInputs.beginPrivateDraft = vi.fn();
  });

  function encounter(template: MysteryEncounter) {
    const scene = game.scene;
    const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(template);
    event.misc = {
      choices: [], trainingChoices: [],
      offers: scene.getActivePlayerIndexes().map(playerIndex => ({
        playerIndex, bossName: `Boss ${playerIndex}`, reward: { item: { type: { name: `Prize ${playerIndex}` } } },
      })),
    };
    return event;
  }

  function start(event: MysteryEncounter) {
    const scene = game.scene;
    const menu = new MysteryEncounterPhase();
    const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(menu);
    const proceed = vi.spyOn(menu, "continueEncounter").mockImplementation(() => {});
    menu.start();
    const phase = vi.mocked(scene.phaseManager.pushPhase).mock.lastCall![0] as PrivateRegistrationPhase;
    expect(phase.phaseName).toBe("PrivateRegistrationPhase");
    current.mockReturnValue(phase);
    phase.start();
    return { phase, menu, current, proceed, event };
  }

  function partyCallback(): (slot: number) => Promise<void> {
    const call = vi.mocked(game.scene.ui.setMode).mock.calls.findLast(call => call[0] === UiMode.PARTY)!;
    expect(call.at(-1)).toEqual({ playerIndex: 1 });
    return call[3] as (slot: number) => Promise<void>;
  }

  function details() {
    return vi.mocked(game.scene.ui.setModeWithoutClear).mock.lastCall![1] as OptionSelectConfig;
  }

  const templates = [DancingLessonsEncounter, FightOrFlightEncounter, LostAtSeaEncounter, FieryFalloutEncounter,
    BugTypeSuperfanEncounter, SlumberingSnorlaxEncounter, TrainingSessionEncounter];

  it.each(templates.flatMap(template => ([2, 3] as const).map(count => ({ template, count }))))(
    "collects $template.encounterType privately for $count players without replaying pre-selection", async ({ template, count }) => {
      const scene = game.scene;
      scene.configureTwoPlayerMode(true, 6, false, count);
      Object.defineProperty(scene.uiInputs, "privateContestSeats", { configurable: true, value: count });
      const event = encounter(template);
      const ballot = event.privateOpeningBallot!;
      const option = template === TrainingSessionEncounter ? 3 : template === BugTypeSuperfanEncounter ? 1
        : template === LostAtSeaEncounter ? 2 : 0;
      let localPick: number | undefined;
      ballot.partySelection!.selectOption!(1, option, { submit: value => { localPick = value; }, back: vi.fn(), current: () => true });
      expect(localPick).toBeTypeOf("number");
      const picks = scene.getActivePlayerIndexes().map(() => localPick!);
      scene.uiInputs.submitPrivateContest = vi.fn(async (_key, value, review) => {
        expect(value).toBe(localPick);
        expect(review(picks)).toBe(true);
        expect(review(picks.map(() => 99999))).toBe(false);
        return picks;
      });
      const pre = event.options[0].onPreOptionPhase = vi.fn(async () => true);
      const { phase, menu, current, proceed } = start(event);
      const history = scene.mysteryEncounterSaveData.encounteredEvents.length;
      expect(phase.handleOptionSelect(event.options[option], option)).toBe(true);
      await vi.waitFor(() => expect(scene.phaseManager.unshiftPhase).toHaveBeenCalledWith(menu));
      current.mockReturnValue(menu);
      menu.start();
      await vi.waitFor(() => expect(proceed).toHaveBeenCalledOnce());
      expect(pre).not.toHaveBeenCalled();
      const stored = template === TrainingSessionEncounter ? event.misc.trainingChoices : event.misc.choices;
      expect(stored.map(choice => [choice.playerIndex, choice.optionIndex]))
        .toEqual(scene.getActivePlayerIndexes().map(seat => [seat, option + 1]));
      expect(scene.mysteryEncounterSaveData.encounteredEvents).toHaveLength(history);
      expect(scene.mysteryEncounterSaveData.encounteredEvents.at(-1)?.selectedOption).toBe(option);
    },
  );

  it.each([
    [DancingLessonsEncounter, MoveId.SWORDS_DANCE, 2],
    [FightOrFlightEncounter, MoveId.PLUCK, 1],
    [SlumberingSnorlaxEncounter, MoveId.PLUCK, 2],
  ] as const)("checks only the owner's moves for $0.encounterType", (template, move, option) => {
    game.scene.getPlayerParty(1)[0].moveset = [new PokemonMove(move)];
    const event = encounter(template);
    const ballot = event.privateOpeningBallot!;
    const tokens = event.dialogueTokens;
    const rng = Phaser.Math.RND.state();
    for (const seat of [0, 1, 2] as const) {
      expect(ballot.partySelection!.legalOptions!(seat).includes(option)).toBe(seat === 1);
      const menu = ballot.menu!(seat);
      expect(menu.overrideOptions![option].meetsRequirements()).toBe(seat === 1);
      if (seat === 1) expect(menu.overrideOptions![option].dialogue?.buttonLabel).not.toContain("{{");
    }
    expect(event.misc.choices).toEqual([]);
    expect(event.dialogueTokens).toBe(tokens);
    expect(Phaser.Math.RND.state()).toBe(rng);
  });

  it("keeps Fight or Flight's offer text local", () => {
    const event = encounter(FightOrFlightEncounter);
    event.dialogue = { ...event.dialogue, encounterOptionsDialogue: {
      ...event.dialogue.encounterOptionsDialogue, description: "{{enemyPokemon}} guards {{itemName}}",
    } };
    const old = { ...event.dialogueTokens };
    expect(event.privateOpeningBallot!.menu!(1).overrideDescription).toContain("Boss 1");
    expect(event.privateOpeningBallot!.menu!(2).overrideDescription).toContain("Boss 2");
    expect(event.dialogueTokens).toEqual(old);
  });

  it("allows only the fire-resistant player's helper option", () => {
    const scene = game.scene;
    scene.getPlayerParty(2).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 50));
    const event = encounter(FieryFalloutEncounter);
    const selection = event.privateOpeningBallot!.partySelection!;
    expect(selection.legalOptions!(0)).toEqual([0, 1]);
    expect(selection.legalOptions!(1)).toEqual([0, 1]);
    expect(selection.legalOptions!(2)).toEqual([0, 1, 2]);
    event.privateOpeningBallot!.accept([0, 1, 2], [0, 1, 2]);
    expect(event.misc.choices[2].helperPokemon).toBe(scene.getPlayerParty(2)[1]);
  });

  it("keeps Altomare's extra option specific to the player with a guide", () => {
    const scene = game.scene;
    scene.getPlayerParty(2)[0].moveset.push(new PokemonMove(MoveId.AQUA_JET));
    const event = encounter(LostAtSeaEncounter);
    const ballot = event.privateOpeningBallot!;
    expect(ballot.menu!(0).overrideOptions).toHaveLength(3);
    expect(ballot.menu!(2).overrideOptions).toHaveLength(4);
    expect(ballot.partySelection!.legalOptions!(0)).not.toContain(3);
    expect(ballot.partySelection!.legalOptions!(2)).toContain(3);
  });

  it("collects Swords Dance privately, supports backtracking, and ignores callbacks after pause", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.moveset = [new PokemonMove(MoveId.SWORDS_DANCE)];
    const event = encounter(DancingLessonsEncounter);
    scene.uiInputs.submitPrivateContest = vi.fn(() => new Promise<number[] | null>(() => {}));
    const { phase } = start(event);
    phase.handleOptionSelect(event.options[2], 2);
    const handler = scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    handler["partyUiMode"] = PartyUiMode.SELECT;
    expect(handler["allowCancel"]()).toBe(true);
    await partyCallback()(0);
    const oldDetails = details();
    expect(oldDetails.options).toHaveLength(2);
    oldDetails.options.at(-1)!.handler();
    await partyCallback()(6);
    expect(vi.mocked(scene.ui.setMode).mock.lastCall![0]).toBe(UiMode.MYSTERY_ENCOUNTER);
    oldDetails.options[0].handler();
    expect(scene.uiInputs.submitPrivateContest).not.toHaveBeenCalled();
    phase.handleOptionSelect(event.options[2], 2);
    await partyCallback()(0);
    phase.pausing = true;
    details().options[0].handler();
    expect(scene.uiInputs.submitPrivateContest).not.toHaveBeenCalled();
    expect(event.misc.choices).toEqual([]);
  });

  it("commits the selected dance and Pokemon to P2 only", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.moveset = [new PokemonMove(MoveId.SWORDS_DANCE)];
    const event = encounter(DancingLessonsEncounter);
    scene.uiInputs.submitPrivateContest = vi.fn(async (_key, value, review) => {
      const picks = [0, value, 0];
      expect(review(picks)).toBe(true);
      expect(review([value, 0, 0])).toBe(false);
      return picks;
    });
    const { phase, menu, current, proceed } = start(event);
    phase.handleOptionSelect(event.options[2], 2);
    await partyCallback()(0);
    details().options[0].handler();
    await vi.waitFor(() => expect(scene.phaseManager.unshiftPhase).toHaveBeenCalledWith(menu));
    current.mockReturnValue(menu);
    menu.start();
    await vi.waitFor(() => expect(proceed).toHaveBeenCalledOnce());
    expect(event.misc.choices[1].playerIndex).toBe(1);
    expect(event.misc.choices[1].optionIndex).toBe(3);
    expect(event.misc.choices[1].selectedPokemon === pokemon).toBe(true);
    expect(event.misc.choices[1].selectedMove === pokemon.moveset[0]).toBe(true);
    expect(event.misc.choices[0].selectedPokemon).toBeUndefined();
  });

  it("collects Training Session natures and abilities without changing Pokemon while browsing", async () => {
    const event = encounter(TrainingSessionEncounter);
    const pokemon = game.scene.getPlayerParty(1)[0];
    const nature = pokemon.nature;
    const ability = pokemon.abilityIndex;
    const ballot = event.privateOpeningBallot!;
    const submit = vi.fn();
    const controls = { submit, back: vi.fn(), current: () => true };
    ballot.partySelection!.selectOption!(1, 1, controls);
    await partyCallback()(0);
    expect(details().options).toHaveLength(26);
    details().options[Nature.ADAMANT].handler();
    ballot.accept([submit.mock.lastCall![0]], [1]);
    expect(event.misc.trainingChoices[0].playerIndex).toBe(1);
    expect(event.misc.trainingChoices[0].playerPokemon === pokemon).toBe(true);
    expect(event.misc.trainingChoices[0].chosenNature).toBe(Nature.ADAMANT);
    ballot.partySelection!.selectOption!(1, 2, controls);
    await partyCallback()(0);
    details().options[0].handler();
    ballot.accept([submit.mock.lastCall![0]], [1]);
    expect(event.misc.trainingChoices[0].playerIndex).toBe(1);
    expect(event.misc.trainingChoices[0].playerPokemon === pokemon).toBe(true);
    expect(event.misc.trainingChoices[0].abilityIndex).toBe(0);
    expect(pokemon.nature).toBe(nature);
    expect(pokemon.abilityIndex).toBe(ability);
  });

  it("routes private detail-menu navigation locally and blocks it after locking", () => {
    const scene = game.scene;
    const { phase } = start(encounter(TrainingSessionEncounter));
    const inputs: UiInputs = Object.create(UiInputs.prototype);
    vi.spyOn(scene.ui, "getMode").mockReturnValue(UiMode.OPTION_SELECT);
    const navigate = vi.spyOn(scene.ui, "processInput").mockReturnValue(true);
    for (const button of [Button.ACTION, Button.CANCEL, Button.DOWN, Button.UP, Button.SUBMIT]) {
      expect(inputs["processLocalButtonInput"](button, true)).toBe(true);
      expect(navigate).toHaveBeenLastCalledWith(button === Button.SUBMIT ? Button.ACTION : button);
    }
    phase.locked = true;
    expect(inputs["processLocalButtonInput"](Button.ACTION, true)).toBe(false);
    expect(navigate).toHaveBeenCalledTimes(5);
  });

  it("keeps submitted Pokemon and move identities stable across party or moveset order changes", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    pokemon.moveset = [new PokemonMove(MoveId.SWORDS_DANCE), new PokemonMove(MoveId.FEATHER_DANCE)];
    const second = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 50);
    scene.getPlayerParty(1).push(second);
    const event = encounter(DancingLessonsEncounter);
    const ballot = event.privateOpeningBallot!;
    const submit = vi.fn();
    ballot.partySelection!.selectOption!(1, 2, { submit, back: vi.fn(), current: () => true });
    await partyCallback()(0);
    details().options[0].handler();
    const pick = submit.mock.lastCall![0];
    expect(Number.isSafeInteger(pick)).toBe(true);
    scene.getPlayerParty(1).reverse();
    pokemon.moveset.reverse();
    expect(ballot.partySelection!.legal(1).includes(pick)).toBe(true);
    ballot.accept([pick], [1]);
    expect(event.misc.choices[0].selectedPokemon === pokemon).toBe(true);
    expect(event.misc.choices[0].selectedMove.moveId).toBe(MoveId.SWORDS_DANCE);
    pokemon.moveset = [new PokemonMove(MoveId.SPLASH)];
    expect(ballot.partySelection!.legal(1).includes(pick)).toBe(false);
  });

  it("does not reinterpret a stealing choice as Leave when eligibility differs", () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    pokemon.moveset = [new PokemonMove(MoveId.PLUCK)];
    const ballot = encounter(FightOrFlightEncounter).privateOpeningBallot!;
    const submit = vi.fn();
    ballot.partySelection!.selectOption!(1, 1, { submit, back: vi.fn(), current: () => true });
    const pick = submit.mock.lastCall![0];
    pokemon.moveset = [new PokemonMove(MoveId.SPLASH)];
    expect(ballot.partySelection!.legal(1).includes(pick)).toBe(false);
    expect(() => ballot.accept([pick], [1])).toThrow("no longer legal");
  });

  it("selects only P2's transferable Bug Superfan item without consuming it", async () => {
    const scene = game.scene;
    const pokemon = scene.getPlayerParty(1)[0];
    const item = modifierTypes.QUICK_CLAW().newModifier(pokemon);
    await scene.addModifier(item, false, false, false, true, undefined, 1);
    const event = encounter(BugTypeSuperfanEncounter);
    const ballot = event.privateOpeningBallot!;
    expect(ballot.partySelection!.legalOptions!(0)).not.toContain(2);
    expect(ballot.partySelection!.legalOptions!(1)).toContain(2);
    const submit = vi.fn();
    ballot.partySelection!.selectOption!(1, 2, { submit, back: vi.fn(), current: () => true });
    await partyCallback()(0);
    details().options[0].handler();
    ballot.accept([submit.mock.lastCall![0]], [1]);
    expect(event.misc.choices[0].playerIndex).toBe(1);
    expect(event.misc.choices[0].chosenPokemon === pokemon).toBe(true);
    expect(event.misc.choices[0].chosenModifier === item).toBe(true);
    expect(pokemon.getHeldItems().includes(item as any)).toBe(true);
  });
});
