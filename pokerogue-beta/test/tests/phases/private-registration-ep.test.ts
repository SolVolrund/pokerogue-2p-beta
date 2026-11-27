import type { PlayerIndex } from "#app/battle-scene";
import { SpeciesId } from "#enums/species-id";
import { PartyUiMode } from "#enums/party-ui-mode";
import { UiMode } from "#enums/ui-mode";
import * as dialogue from "#mystery-encounters/encounter-dialogue-utils";
import * as encounterPhases from "#mystery-encounters/encounter-phase-utils";
import { ContestHallEncounter } from "#mystery-encounters/encounters/contest-hall-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import type { MysteryEncounterOption } from "#mystery-encounters/mystery-encounter-option";
import { MysteryEncounterOptionSelectedPhase, MysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import { PrivatePauseMenuPhase } from "#phases/private-fight-phase";
import { PrivateRegistrationPhase, type RegistrationStep } from "#phases/private-registration-phase";
import { GameManager } from "#test/framework/game-manager";
import type { MysteryEncounterUiHandler } from "#ui/mystery-encounter-ui-handler";
import type { PartyUiHandler } from "#ui/party-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private registration EP observer", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.twoPlayerEnemyPlayerMode = true;
    scene.twoPlayerLocalInputSeat = "ep";
    scene.privateTurnSelection = true;
    scene.newBattle();
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "dismissPrivateDraft").mockResolvedValue();
    vi.spyOn(scene.phaseManager, "pushPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    scene.uiInputs ??= {} as typeof scene.uiInputs;
    Object.defineProperties(scene.uiInputs, {
      privateContestSeats: { configurable: true, value: 3 },
      privateEventVotesEnabled: { configurable: true, value: true },
      privateEventVotesV2Enabled: { configurable: true, value: true },
      privateMenuObserversEnabled: { configurable: true, value: true },
    });
    scene.uiInputs.beginPrivateDraft = vi.fn();
    scene.uiInputs.broadcastTwoPlayerSettingsSnapshot = vi.fn();
    scene.uiInputs.submitPrivateContest = vi.fn(() => new Promise<number[] | null>(() => {}));
  });

  function step(): RegistrationStep & { queueCommit: (choices: number[]) => void } {
    return {
      name: "observer-test",
      menu: vi.fn(() => ({})),
      legal: vi.fn((seat: PlayerIndex) => [seat + 10]),
      legalOptions: vi.fn(() => [0, 1]),
      selectOption: vi.fn(),
      veto: vi.fn(),
      queueSequential: vi.fn(),
      queueCommit: vi.fn(),
    };
  }

  function start(registration: RegistrationStep) {
    const phase = new PrivateRegistrationPhase(registration);
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    phase.start();
    return phase;
  }

  it.each([1, 2, 3] as const)("reviews and applies only %i player choices without opening a local menu", async count => {
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, count);
    scene.twoPlayerEnemyPlayerMode = true;
    const registration = step();
    const picks = scene.getActivePlayerIndexes().map(seat => seat + 10);
    scene.uiInputs.submitPrivateContest = vi.fn(async (_key, pick, review) => {
      expect(pick).toBe(-1);
      expect(review(picks)).toBe(true);
      expect(review([...picks, -1])).toBe(false);
      expect(review(picks.slice(1))).toBe(false);
      expect(review(picks.map(() => 99))).toBe(false);
      return picks;
    });
    const party = vi.spyOn(scene, "getPlayerParty");
    const phase = start(registration);
    expect(phase.observer).toBe(true);
    expect(phase.locked).toBe(true);
    expect(phase.canCancelParty).toBe(false);
    expect(phase.handleOptionSelect({} as MysteryEncounterOption, 1)).toBe(false);
    await phase["choose"](10);
    await vi.waitFor(() => expect(registration.queueCommit).toHaveBeenCalledWith(picks));
    expect(scene.uiInputs.submitPrivateContest).toHaveBeenCalledOnce();
    expect(scene.ui.setMode).toHaveBeenCalledExactlyOnceWith(UiMode.MESSAGE);
    expect(scene.ui.showText).toHaveBeenCalledWith("Waiting for the players to choose...", 0);
    expect(registration.menu).not.toHaveBeenCalled();
    expect(registration.legalOptions).not.toHaveBeenCalled();
    expect(registration.selectOption).not.toHaveBeenCalled();
    expect(registration.veto).not.toHaveBeenCalled();
    expect(party).not.toHaveBeenCalled();
    expect(vi.mocked(registration.legal).mock.calls.every(([seat]) => typeof seat === "number")).toBe(true);
  });

  it("does not open a party selector for EP on a party-only step", async () => {
    const registration = step();
    delete registration.menu;
    delete registration.selectOption;
    start(registration);
    await vi.waitFor(() => expect(game.scene.uiInputs.submitPrivateContest).toHaveBeenCalledOnce());
    expect(registration.legal).not.toHaveBeenCalled();
    expect(game.scene.ui.setMode).toHaveBeenCalledExactlyOnceWith(UiMode.MESSAGE);
  });

  it("rejects stale View Party and direct party display on the observer", () => {
    const scene = game.scene;
    start(step());
    vi.mocked(scene.ui.setMode).mockClear();
    const menu = scene.ui.handlers[UiMode.MYSTERY_ENCOUNTER] as MysteryEncounterUiHandler;
    expect(menu["selectEncounterOption"](menu["viewPartyIndex"])).toBe(false);
    expect(scene.ui.setMode).not.toHaveBeenCalled();
    const party = scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const getParty = vi.spyOn(scene, "getPlayerParty");
    expect(party.show([PartyUiMode.SELECT, -1, vi.fn()])).toBe(false);
    expect(getParty).not.toHaveBeenCalled();
    expect(party["getPlayerIndex"]()).toBe(scene.activePlayerIndex);
  });

  it("retains the regular player's View Party owner in an EP lobby", () => {
    const scene = game.scene;
    scene.twoPlayerLocalInputSeat = 2;
    start(step());
    vi.mocked(scene.ui.setMode).mockClear();
    const menu = scene.ui.handlers[UiMode.MYSTERY_ENCOUNTER] as MysteryEncounterUiHandler;
    expect(menu["selectEncounterOption"](menu["viewPartyIndex"])).toBe(true);
    expect(vi.mocked(scene.ui.setMode).mock.lastCall![0]).toBe(UiMode.PARTY);
    expect(vi.mocked(scene.ui.setMode).mock.lastCall!.at(-1)).toEqual({ playerIndex: 2 });
    const party = scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    expect(party["getPlayerIndex"]()).toBe(2);
  });

  it("preserves a regular player's option and compound party selection in an EP lobby", async () => {
    const scene = game.scene;
    scene.twoPlayerLocalInputSeat = 1;
    const registration = step();
    const phase = start(registration);
    expect(phase.observer).toBe(false);
    expect(phase.canCancelParty).toBe(true);
    expect(registration.menu).toHaveBeenCalledWith(1);
    expect(phase.handleOptionSelect({} as MysteryEncounterOption, 0)).toBe(true);
    const controls = vi.mocked(registration.selectOption!).mock.lastCall![2];
    controls.submit(11);
    await vi.waitFor(() => expect(scene.uiInputs.submitPrivateContest).toHaveBeenCalledWith(expect.any(String), 11, expect.any(Function)));
    expect(phase.locked).toBe(true);
  });

  it("falls back to the existing sequential outcome after a rejected shared review", async () => {
    game.scene.uiInputs.submitPrivateContest = vi.fn(async () => null);
    const registration = step();
    start(registration);
    await vi.waitFor(() => expect(registration.queueSequential).toHaveBeenCalledOnce());
    expect(registration.queueCommit).not.toHaveBeenCalled();
    expect(game.scene.activePlayerIndex).toBe(0);
  });

  it("keeps EP waiting when synchronization is interrupted", async () => {
    game.scene.uiInputs.submitPrivateContest = vi.fn(async () => { throw new Error("disconnected"); });
    const registration = step();
    const phase = start(registration);
    await vi.waitFor(() => expect(game.scene.ui.showText).toHaveBeenCalledWith("Choice sync interrupted. Leave the lobby and resume together.", 0));
    expect(phase.locked).toBe(true);
    expect(registration.queueSequential).not.toHaveBeenCalled();
    expect(registration.queueCommit).not.toHaveBeenCalled();
  });

  it("applies a player's shared veto and ignores a stale commit", async () => {
    const scene = game.scene;
    let finish!: (picks: number[]) => void;
    scene.uiInputs.submitPrivateContest = vi.fn(() => new Promise<number[]>(resolve => { finish = resolve; }));
    const registration = step();
    const phase = start(registration);
    await vi.waitFor(() => expect(scene.uiInputs.submitPrivateContest).toHaveBeenCalledOnce());
    const veto = vi.mocked(scene.uiInputs.beginPrivateDraft).mock.lastCall![2]!;
    await veto();
    expect(registration.veto).toHaveBeenCalledOnce();
    expect(phase.pausing).toBe(true);
    const review = vi.mocked(scene.uiInputs.submitPrivateContest).mock.lastCall![2];
    expect(review([10, 11, 12])).toBe(false);
    finish([10, 11, 12]);
    await Promise.resolve();
    expect(registration.queueCommit).not.toHaveBeenCalled();
  });

  it.each([true, false])("resumes a shared EP-owned pause with private selection %s", async privateSelection => {
    const scene = game.scene;
    const registration = step();
    start(registration);
    await vi.mocked(scene.uiInputs.beginPrivateDraft).mock.lastCall![1]("ep", 123);
    const pause = vi.mocked(scene.phaseManager.unshiftPhase).mock.lastCall![0] as PrivatePauseMenuPhase;
    expect(pause).toBeInstanceOf(PrivatePauseMenuPhase);
    vi.mocked(scene.phaseManager.getCurrentPhase).mockReturnValue(pause);
    pause.start();
    expect(scene.inputOwner).toBe("ep");
    scene.privateTurnSelection = privateSelection;
    await pause.resume();
    if (privateSelection) {
      const retry = vi.mocked(scene.phaseManager.unshiftPhase).mock.lastCall![0] as PrivateRegistrationPhase;
      expect(retry).toBeInstanceOf(PrivateRegistrationPhase);
      expect(retry.observer).toBe(true);
      expect(registration.queueSequential).not.toHaveBeenCalled();
    } else expect(registration.queueSequential).toHaveBeenCalledOnce();
  });

  it.each([true, false])("gates contest registration on observer capability %s", enabled => {
    const scene = game.scene;
    Object.defineProperty(scene.uiInputs, "privateMenuObserversEnabled", { value: enabled });
    const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(ContestHallEncounter);
    event.queuePrivateRegistration = vi.fn();
    new MysteryEncounterPhase().start();
    expect(event.queuePrivateRegistration).toHaveBeenCalledTimes(enabled ? 1 : 0);
    if (!enabled) expect(scene.ui.setMode).toHaveBeenCalledWith(UiMode.MYSTERY_ENCOUNTER, undefined);
  });

  it("keeps direct EP registration sequential without observer capability", () => {
    Object.defineProperty(game.scene.uiInputs, "privateMenuObserversEnabled", { value: false });
    const registration = step();
    start(registration);
    expect(registration.queueSequential).toHaveBeenCalledOnce();
    expect(registration.menu).not.toHaveBeenCalled();
    expect(game.scene.uiInputs.submitPrivateContest).not.toHaveBeenCalled();
  });

  it.each([{ picks: [0, 0, 0] }, { picks: [0, 1, 0] }])("observes a shared event ballot $picks through the existing resume path", async ({ picks }) => {
    const scene = game.scene;
    const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(ContestHallEncounter);
    delete event.queuePrivateRegistration;
    event.twoPlayerSharedDecision = "unanimousHumanYes";
    delete event.acceptPrivateChoices;
    delete event.privateOpeningBallot;
    for (const option of event.options) option.onPreOptionPhase = vi.fn(async () => true);
    scene.uiInputs.submitPrivateContest = vi.fn(async (_key, pick, review) => {
      expect(pick).toBe(-1);
      expect(review(picks)).toBe(true);
      return picks;
    });
    const menu = new MysteryEncounterPhase();
    const proceed = vi.spyOn(menu, "continueEncounter").mockImplementation(() => {});
    menu.start();
    const phase = vi.mocked(scene.phaseManager.pushPhase).mock.lastCall![0] as PrivateRegistrationPhase;
    expect(phase).toBeInstanceOf(PrivateRegistrationPhase);
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    phase.start();
    expect(phase.handleOptionSelect(event.options[1], 1)).toBe(false);
    await vi.waitFor(() => expect(scene.phaseManager.unshiftPhase).toHaveBeenCalledWith(menu));
    vi.mocked(scene.phaseManager.getCurrentPhase).mockReturnValue(menu);
    menu.start();
    await vi.waitFor(() => expect(proceed).toHaveBeenCalledOnce());
    expect(event.selectedOption).toBe(event.options[picks.includes(1) ? 1 : 0]);
  });

  it("observes contest entry, category, and entrants through the existing committed outcomes", async () => {
    const scene = game.scene;
    const event = scene.currentBattle.mysteryEncounter = new MysteryEncounter(ContestHallEncounter);
    const ids = scene.getActivePlayerIndexes().map(seat => {
      const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 10);
      scene.getPlayerParty(seat).push(pokemon);
      return pokemon.id;
    });
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(encounterPhases, "transitionMysteryEncounterIntroVisuals").mockResolvedValue(true);
    vi.spyOn(dialogue, "showEncounterText").mockResolvedValue();
    let picks = [0, 0, 0];
    scene.uiInputs.submitPrivateContest = vi.fn(async (_key, pick, review) => {
      expect(pick).toBe(-1);
      expect(review(picks)).toBe(true);
      return picks;
    });
    new MysteryEncounterPhase().start();
    for (const choices of [[0, 0, 0], [4, 4, 4], ids]) {
      picks = choices;
      const phase = vi.mocked(scene.phaseManager.pushPhase).mock.lastCall![0] as PrivateRegistrationPhase;
      expect(phase).toBeInstanceOf(PrivateRegistrationPhase);
      vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
      vi.mocked(scene.phaseManager.unshiftPhase).mockClear();
      vi.mocked(scene.ui.setMode).mockClear();
      phase.start();
      await vi.waitFor(() => expect(scene.phaseManager.unshiftPhase).toHaveBeenCalledOnce());
      expect(scene.ui.setMode).toHaveBeenCalledExactlyOnceWith(UiMode.MESSAGE);
      const outcome = vi.mocked(scene.phaseManager.unshiftPhase).mock.lastCall![0] as MysteryEncounterOptionSelectedPhase;
      expect(outcome).toBeInstanceOf(MysteryEncounterOptionSelectedPhase);
      vi.mocked(scene.phaseManager.getCurrentPhase).mockReturnValue(outcome);
      await outcome.onOptionSelect();
    }
    expect(event.dialogueTokens.contestType).toBe("Beauty");
    expect(event.misc.playerContestants.map((entry: { pokemon: { id: number } }) => entry.pokemon.id)).toEqual(ids);
    expect(vi.mocked(scene.phaseManager.pushPhase).mock.lastCall![0].phaseName).toBe("ContestStartPhase");
  });
});
