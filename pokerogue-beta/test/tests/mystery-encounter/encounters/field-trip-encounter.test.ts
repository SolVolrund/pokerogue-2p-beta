import type { BattleScene, PlayerIndex } from "#app/battle-scene";
import { activeOverrides } from "#app/overrides";
import { BiomeId } from "#enums/biome-id";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { type PlayerPokemon, Pokemon } from "#field/pokemon";
import { PenPalLetterModifier } from "#modifiers/modifier";
import * as Dialogue from "#mystery-encounters/encounter-dialogue-utils";
import * as Phases from "#mystery-encounters/encounter-phase-utils";
import * as Players from "#mystery-encounters/encounter-player-utils";
import * as Capture from "#mystery-encounters/encounter-pokemon-utils";
import { canReserveEncounter } from "#mystery-encounters/encounter-reservation";
import { FieldTripEncounter } from "#mystery-encounters/field-trip-encounter";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import {
  getMysteryEncounterCompatibilityAllowlist,
  getMysteryEncounterVsVariantForType,
} from "#mystery-encounters/mystery-encounter-compatibility";
import { SeenEncounterData } from "#mystery-encounters/mystery-encounter-save-data";
import { mysteryEncountersByBiome, NON_EXTREME_ENCOUNTER_BIOMES } from "#mystery-encounters/mystery-encounters";
import { MysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import type { PrivateRegistrationPhase } from "#phases/private-registration-phase";
import * as EventSettings from "#system/settings-events";
import { GameManager } from "#test/framework/game-manager";
import * as Common from "#utils/common";
import * as Computer from "#utils/computer-partner-profile";
import * as PenPal from "#utils/pen-pal";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TYPE = MysteryEncounterType.FIELD_TRIP;
const BABIES = [
  SpeciesId.PICHU,
  SpeciesId.CLEFFA,
  SpeciesId.IGGLYBUFF,
  SpeciesId.TOGEPI,
  SpeciesId.AZURILL,
  SpeciesId.BUDEW,
  SpeciesId.CHINGLING,
  SpeciesId.MUNCHLAX,
  SpeciesId.RIOLU,
];
const STUDENTS = ["Oliver", "Leo", "Sophie", "Mia", "Elliot", "Nora", "Emma", "Danny", "Aaron"];
interface Offer {
  pokemon: PlayerPokemon;
  student: string;
  hiddenMew: boolean;
}

describe("Field Trip adoption", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let scene: BattleScene;

  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaser);
    scene = game.scene;
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    scene.configureTwoPlayerMode(false);
    scene.newBattle();
    scene.newArena(BiomeId.PLAINS);
    scene.currentBattle.waveIndex = 45;
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(Dialogue, "showEncounterText").mockResolvedValue();
    vi.spyOn(Dialogue, "showEncounterDialogue").mockResolvedValue();
    vi.spyOn(Phases, "leaveEncounterWithoutBattle").mockImplementation(() => {});
    vi.spyOn(PenPal, "attachPenPal").mockResolvedValue();
  });

  function setup(count: 1 | 2 | 3 = 1, limit: 3 | 6 = 6) {
    scene.configureTwoPlayerMode(count > 1, limit, false, count);
    const event = (scene.currentBattle.mysteryEncounter = new MysteryEncounter(FieldTripEncounter));
    event.onInit!();
    return event;
  }

  function offers(event: MysteryEncounter, owner?: PlayerIndex): Offer[] {
    return owner === undefined ? (Object.values(event.misc.offers).flat() as Offer[]) : event.misc.offers[owner];
  }

  function fillParty(owner: PlayerIndex, length: number) {
    for (let i = 0; i < length; i++) {
      scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 5));
    }
  }

  function captureToParty() {
    return vi
      .spyOn(Capture, "catchPokemon")
      .mockImplementation(async (pokemon, _ball, ballType, _message, _obtain, owner) => {
        expect(pokemon.penPal).toBeUndefined();
        if (scene.twoPlayerMode && !scene.isComputerPartnerPlayer(owner!)) {
          expect(scene.inputOwner).toBe(owner);
        }
        pokemon.addToParty(ballType, undefined, owner);
      });
  }

  function automateCaptureMessages(owner: PlayerIndex) {
    vi.spyOn(scene.pokemonInfoContainer, "show").mockResolvedValue();
    vi.spyOn(scene.pokemonInfoContainer, "hide").mockResolvedValue();
    vi.spyOn(scene.pokemonInfoContainer, "makeRoomForConfirmUi").mockResolvedValue();
    vi.spyOn(Pokemon.prototype, "hideInfo").mockResolvedValue();
    vi.spyOn(Pokemon.prototype, "leaveField").mockImplementation(() => {});
    vi.spyOn(scene, "savePlayerSystemSave").mockResolvedValue(true);
    vi.spyOn(scene.getPlayerGameData(owner), "setPokemonCaught").mockResolvedValue(true);
    vi.mocked(scene.ui.showText).mockImplementation((_text, _delay, callback) => {
      callback?.();
    });
  }

  it("keeps common rarity, the 10-100 window, original artwork and one visit per run", () => {
    expect(FieldTripEncounter.encounterTier).toBe(MysteryEncounterTier.COMMON);
    expect(FieldTripEncounter.maxAllowedEncounters).toBe(1);
    expect(FieldTripEncounter.options).toHaveLength(4);
    expect(FieldTripEncounter.spriteConfigs.map(sprite => sprite.spriteKey)).toEqual([
      "preschooler_m",
      "field_trip_teacher",
      "preschooler_f",
    ]);
    for (const wave of [10, 45, 100]) {
      expect(FieldTripEncounter.meetsRequirements(wave)).toBe(true);
    }
    for (const wave of [9, 101]) {
      expect(FieldTripEncounter.meetsRequirements(wave)).toBe(false);
    }
  });

  it("enables natural non-extreme spawns, reservations and owner-scoped VS", () => {
    for (const biome of NON_EXTREME_ENCOUNTER_BIOMES) {
      expect(mysteryEncountersByBiome.get(biome)).toContain(TYPE);
    }
    for (const biome of [BiomeId.SEA, BiomeId.VOLCANO, BiomeId.ABYSS]) {
      expect(mysteryEncountersByBiome.get(biome)).not.toContain(TYPE);
    }
    expect(canReserveEncounter(TYPE)).toBe(true);
    expect(getMysteryEncounterVsVariantForType(TYPE)).toBe("owner-scoped-non-battle");
    for (const count of [2, 3] as const) {
      for (const limit of [3, 6] as const) {
        for (const vs of [false, true]) {
          expect(
            getMysteryEncounterCompatibilityAllowlist({
              twoPlayerMode: true,
              twoPlayerVsMode: vs,
              multiplayerPlayerCount: count,
              twoPlayerPartySize: limit,
            }),
          ).toContain(TYPE);
        }
      }
    }
  });

  it("can roll naturally only once even after another event intervenes", () => {
    vi.spyOn(EventSettings, "isMysteryEncounterEnabledBySettings").mockImplementation(type => type === TYPE);
    vi.spyOn(activeOverrides, "MYSTERY_ENCOUNTER_TIER_OVERRIDE", "get").mockReturnValue(MysteryEncounterTier.COMMON);
    expect(scene["rollMysteryEncounterType"](32)).toBe(TYPE);
    scene.mysteryEncounterSaveData.encounteredEvents.push(
      new SeenEncounterData(TYPE, MysteryEncounterTier.COMMON, 32),
      new SeenEncounterData(MysteryEncounterType.MINING, MysteryEncounterTier.COMMON, 38),
    );
    expect(scene["rollMysteryEncounterType"](45)).toBeUndefined();
  });

  it.each([1, 2, 3] as const)("deals three globally unique babies and students per player in %ip", count => {
    const shuffle = vi.spyOn(Common, "randSeedShuffle");
    const event = setup(count);
    const all = offers(event);
    expect(all).toHaveLength(count * 3);
    for (const seat of scene.getActivePlayerIndexes()) {
      expect(offers(event, seat)).toHaveLength(3);
    }
    expect(new Set(all.map(offer => offer.pokemon.species.speciesId)).size).toBe(count * 3);
    expect(new Set(all.map(offer => offer.student)).size).toBe(count * 3);
    expect(shuffle.mock.calls[0][0]).toEqual(expect.arrayContaining(BABIES));
    expect(shuffle.mock.calls[1][0]).toEqual(expect.arrayContaining(STUDENTS));
    for (const offer of all) {
      expect(BABIES).toContain(offer.pokemon.species.speciesId);
      expect(STUDENTS).toContain(offer.student);
      expect(offer.pokemon.penPal).toBeUndefined();
      expect(offer.pokemon.moveset.length).toBeGreaterThan(0);
    }
  });

  it("shuffles student assignments independently of the species order", () => {
    const shuffle = vi.spyOn(Common, "randSeedShuffle");
    shuffle.mockImplementationOnce(items => items).mockImplementationOnce(items => items.reverse());
    const event = setup(3);
    expect(offers(event).map(offer => offer.pokemon.species.speciesId)).toEqual(BABIES);
    expect(offers(event).map(offer => offer.student)).toEqual(STUDENTS.toReversed());
  });

  it.each(
    ([1, 2, 3] as const).flatMap(count => [0, 49, 50, 99].map(roll => ({ count, roll }))),
  )("uses the one 50% event roll and only an actually offered slot: $count players, roll $roll", ({ count, roll }) => {
    const rng = vi.spyOn(Common, "randSeedInt").mockReturnValueOnce(roll);
    if (roll < 50) {
      rng.mockReturnValueOnce(count * 3 - 1);
    }
    const event = setup(count);
    const all = offers(event);
    expect(rng.mock.calls[0]).toEqual([100]);
    if (roll < 50) {
      expect(rng.mock.calls[1]).toEqual([count * 3]);
      expect(all.filter(offer => offer.hiddenMew)).toEqual([all.at(-1)]);
    } else {
      expect(all.some(offer => offer.hiddenMew)).toBe(false);
    }
    expect(all.every(offer => offer.pokemon.species.speciesId !== SpeciesId.MEW)).toBe(true);
  });

  it.each([
    { wave: 45, effective: 45 },
    { wave: 100, effective: 83 },
    { wave: 1000, effective: 20 },
  ])("uses minimum normal wild level and capped wave friendship: $wave/$effective", ({ wave, effective }) => {
    scene.currentBattle.waveIndex = wave;
    vi.spyOn(scene.seasonalEncounters, "getTowerDifficultyWave").mockReturnValue(effective);
    const difficulty = vi.spyOn(scene.gameMode, "getWaveForDifficulty").mockImplementation(wave => wave + 7);
    const event = setup();
    expect(difficulty).toHaveBeenCalledWith(effective);
    for (const offer of offers(event)) {
      expect(offer.pokemon.level).toBe(Math.round(1 + (effective + 7) / 2 + ((effective + 7) / 25) ** 2));
      expect(offer.pokemon.friendship).toBe(Math.min(255, 50 + Math.floor(wave / 2)));
    }
  });

  it("forces just the requested Mew slot and friendship without changing the offer rolls", () => {
    const state = Phaser.Math.RND.state();
    const snapshot = (event: MysteryEncounter) => offers(event).map(({ pokemon, student }) => ({
      id: pokemon.id,
      species: pokemon.species.speciesId,
      ivs: [...pokemon.ivs],
      student,
    }));
    const normal = snapshot(setup(2));
    Phaser.Math.RND.state(state);
    vi.spyOn(activeOverrides, "FIELD_TRIP_MEW_SLOT_OVERRIDE", "get").mockReturnValue(0);
    vi.spyOn(activeOverrides, "FIELD_TRIP_FRIENDSHIP_OVERRIDE", "get").mockReturnValue(250);
    const forced = setup(2);
    expect(snapshot(forced)).toEqual(normal);
    expect(offers(forced).filter(offer => offer.hiddenMew)).toEqual([offers(forced, 0)[0]]);
    expect(offers(forced).every(offer => offer.pokemon.friendship === 250)).toBe(true);
  });

  it("ignores a forced Mew slot that has no participating player", () => {
    vi.spyOn(activeOverrides, "FIELD_TRIP_MEW_SLOT_OVERRIDE", "get").mockReturnValue(8);
    vi.spyOn(Common, "randSeedInt").mockReturnValueOnce(99);
    expect(offers(setup()).some(offer => offer.hiddenMew)).toBe(false);
  });

  it("reproduces the same offers and hidden slot from the same seed", () => {
    const snapshot = (event: MysteryEncounter) =>
      offers(event).map(({ pokemon, student, hiddenMew }) => ({
        species: pokemon.species.speciesId,
        id: pokemon.id,
        student,
        hiddenMew,
        level: pokemon.level,
        friendship: pokemon.friendship,
        ivs: [...pokemon.ivs],
        nature: pokemon.nature,
        ability: pokemon.abilityIndex,
        gender: pokemon.gender,
        form: pokemon.formIndex,
        shiny: pokemon.shiny,
        variant: pokemon.variant,
        moves: pokemon.getMoveset().map(move => move.moveId),
      }));
    const seed = Phaser.Math.RND.state();
    const first = snapshot(setup(3));
    Phaser.Math.RND.state(seed);
    expect(snapshot(setup(3))).toEqual(first);
  });

  it("resolves each private menu to its owner's offers without RNG or shared-state mutations", () => {
    const event = setup(3);
    const ballot = event.privateOpeningBallot!;
    const tokens = { ...event.dialogueTokens };
    const seed = Phaser.Math.RND.state();
    scene.setActivePlayerIndex(2);
    const labels: string[] = [];
    for (const seat of [1, 0, 2] as const) {
      const menu = ballot.menu!(seat);
      const options = menu.overrideOptions!;
      expect(options).toHaveLength(4);
      offers(event, seat).forEach((offer, index) => {
        expect(options[index].dialogue!.buttonLabel).toBe(`${offer.student}'s ${offer.pokemon.getNameToRender()}`);
        expect(options[index].dialogue!.buttonTooltip).toBe(
          `Take ${offer.student}'s ${offer.pokemon.getNameToRender()} along on your journey.`,
        );
        labels.push(options[index].dialogue!.buttonLabel!);
      });
      expect(JSON.stringify(menu)).not.toMatch(/hiddenMew|Mew/);
      expect(ballot.partySelection!.legal(seat)).toEqual([0, 1, 2, 3]);
    }
    expect(new Set(labels).size).toBe(9);
    expect(Phaser.Math.RND.state()).toBe(seed);
    expect(event.dialogueTokens).toEqual(tokens);
    expect(event.misc.choices).toEqual([]);
    expect(scene.activePlayerIndex).toBe(2);
    expect(PenPal.attachPenPal).not.toHaveBeenCalled();
  });

  it.each([2, 3] as const)("commits %ip private registration without replaying sequential prompts", async count => {
    const event = setup(count);
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 1;
    Object.defineProperties(scene.uiInputs, {
      privateContestSeats: { configurable: true, value: count },
      privateEventVotesEnabled: { configurable: true, value: true },
      privateEventVotesV2Enabled: { configurable: true, value: true },
    });
    scene.uiInputs.beginPrivateDraft = vi.fn();
    const picks = count === 2 ? [0, 3] : [0, 3, 2];
    scene.uiInputs.submitPrivateContest = vi.fn(async (_key, _value, review) => {
      expect(review(picks)).toBe(true);
      expect(review(picks.map(() => 99))).toBe(false);
      return picks;
    });
    vi.spyOn(scene.phaseManager, "pushPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "unshiftPhase").mockImplementation(() => {});
    vi.spyOn(scene.phaseManager, "shiftPhase").mockImplementation(() => {});
    const menu = new MysteryEncounterPhase();
    const current = vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(menu);
    const proceed = vi.spyOn(menu, "continueEncounter").mockImplementation(() => {});
    const pre = vi.spyOn(
      event.options[0] as {
        onPreOptionPhase: NonNullable<(typeof event.options)[number]["onPreOptionPhase"]>;
      },
      "onPreOptionPhase",
    );
    menu.start();
    const registration = vi.mocked(scene.phaseManager.pushPhase).mock.lastCall![0] as PrivateRegistrationPhase;
    expect(registration.phaseName).toBe("PrivateRegistrationPhase");
    current.mockReturnValue(registration);
    registration.start();
    registration.handleOptionSelect(event.options[3], 3);
    await vi.waitFor(() => expect(scene.phaseManager.unshiftPhase).toHaveBeenCalledWith(menu));
    current.mockReturnValue(menu);
    menu.start();
    await vi.waitFor(() => expect(proceed).toHaveBeenCalledOnce());
    expect(pre).not.toHaveBeenCalled();
    expect(event.misc.choices).toEqual(picks.map((option, playerIndex) => ({ playerIndex, optionIndex: option + 1 })));
  });

  it("collects sequential fallback decisions privately for all three players", async () => {
    const event = setup(3);
    const menus = vi.spyOn(Players, "showMysteryEncounterPlayerMenu").mockResolvedValue(undefined);
    expect(await event.options[0].onPreOptionPhase!()).toBe(false);
    const second = menus.mock.lastCall![0];
    expect(second).toMatchObject({ playerIndex: 1, privateOwnerPlayerIndex: 1 });
    expect(await second.overrideOptions![3].onPreOptionPhase!()).toBe(false);
    const third = menus.mock.lastCall![0];
    expect(third).toMatchObject({ playerIndex: 2, privateOwnerPlayerIndex: 2 });
    expect(await third.overrideOptions![1].onPreOptionPhase!()).toBe(true);
    expect(event.misc.choices).toEqual([
      { playerIndex: 0, optionIndex: 1 },
      { playerIndex: 1, optionIndex: 4 },
      { playerIndex: 2, optionIndex: 2 },
    ]);
    expect(scene.activePlayerIndex).toBe(0);
  });

  it.each([3, 6] as const)("uses CPU profile scoring and the %i-slot party limit", async limit => {
    const event = setup(2, limit);
    vi.spyOn(scene, "isComputerPartnerPlayer").mockImplementation(seat => seat === 1);
    vi.spyOn(scene, "getComputerPartnerKey").mockReturnValue("cheryl");
    const score = vi.spyOn(Computer, "getBestComputerPartnerReplacementSlot").mockReturnValue(undefined);
    await event.options[3].onPreOptionPhase!();
    expect(score).toHaveBeenCalledTimes(3);
    for (const call of score.mock.calls) {
      expect(call[3]).toBe(limit);
    }
    expect(event.misc.choices).toEqual([
      { playerIndex: 0, optionIndex: 4 },
      { playerIndex: 1, optionIndex: 4 },
    ]);
  });

  it("recruits only each player's selected baby and attaches to the captured clone", async () => {
    const event = setup(3);
    const catchSpy = captureToParty();
    const wait = vi.spyOn(scene, "waitForPlayerSideProgressionInput");
    event.privateOpeningBallot!.accept([0, 3, 2], [0, 1, 2]);
    await event.options[0].onOptionPhase();
    expect(catchSpy.mock.calls.map(call => call[5])).toEqual([0, 2]);
    expect(scene.getPlayerParty(1)).toHaveLength(0);
    for (const [owner, index] of [
      [0, 0],
      [2, 2],
    ] as const) {
      const offer = offers(event, owner)[index];
      const recruited = scene.getPlayerParty(owner)[0];
      expect(recruited.id).toBe(offer.pokemon.id);
      expect(recruited).not.toBe(offer.pokemon);
      expect(recruited.friendship).toBe(72);
      expect(PenPal.attachPenPal).toHaveBeenCalledWith(recruited, offer.student, offer.hiddenMew);
      expect(catchSpy.mock.calls.find(call => call[5] === owner)?.slice(1)).toEqual([
        null,
        PokeballType.POKEBALL,
        true,
        true,
        owner,
      ]);
    }
    expect(wait.mock.calls.map(call => call[0])).toEqual([0, 1, 2, 0]);
    expect(scene.activePlayerIndex).toBe(0);
    expect(Phases.leaveEncounterWithoutBattle).toHaveBeenCalledWith(true);
  });

  it("declines without catching, letters, money changes or rewards", async () => {
    const event = setup();
    const capture = vi.spyOn(Capture, "catchPokemon");
    const money = scene.money;
    await event.options[3].onPreOptionPhase!();
    await event.options[3].onOptionPhase();
    expect(capture).not.toHaveBeenCalled();
    expect(PenPal.attachPenPal).not.toHaveBeenCalled();
    expect(scene.money).toBe(money);
    expect(offers(event).every(offer => !offer.pokemon.scene)).toBe(true);
    expect(Phases.leaveEncounterWithoutBattle).toHaveBeenCalledWith(true);
  });

  it("attaches the real letter and persistent identity to a successfully recruited baby", async () => {
    const event = setup();
    automateCaptureMessages(0);
    vi.mocked(PenPal.attachPenPal).mockRestore();
    await event.options[1].onPreOptionPhase!();
    await event.options[1].onOptionPhase();
    const offer = offers(event, 0)[1];
    const recruited = scene.getPlayerParty()[0];
    expect(recruited.penPal).toEqual({ student: offer.student, hiddenMew: offer.hiddenMew });
    expect(recruited.getHeldItems().some(item => item instanceof PenPalLetterModifier)).toBe(true);
  });

  it("releases the off-field capture preview's UI and update listener, preserving the recruited clone", async () => {
    const event = setup();
    const originalField = scene.field;
    const originalFieldUI = scene.fieldUI;
    // MockContainer destroys nonmembers too; Phaser's real Container.remove does not.
    const field = new Phaser.GameObjects.Container(scene);
    const fieldUI = new Phaser.GameObjects.Container(scene);
    scene.field = field;
    scene.fieldUI = fieldUI;
    try {
      vi.spyOn(scene, "updateMoneyText").mockImplementation(() => {});
      automateCaptureMessages(0);
      vi.mocked(Pokemon.prototype.leaveField).mockRestore();
      const capture = vi.spyOn(Capture, "catchPokemon");
      const listenerCount = scene.events.listenerCount(Phaser.Scenes.Events.POST_UPDATE);
      const infoCount = scene.fieldUI.length;
      await event.options[0].onPreOptionPhase!();
      await event.options[0].onOptionPhase();
      const candidate = capture.mock.calls[0][0];
      const recruited = scene.getPlayerParty()[0];
      expect(!!candidate.scene).toBe(false);
      expect(candidate.getBattleInfo().scene).toBeUndefined();
      expect(scene.getEnemyParty()).not.toContain(candidate);
      expect(recruited.scene).toBe(scene);
      expect(recruited.id).toBe(candidate.id);
      expect(scene.events.listenerCount(Phaser.Scenes.Events.POST_UPDATE)).toBe(listenerCount + 1);
      expect(scene.fieldUI.length).toBe(infoCount + 1);
      expect(offers(event).every(offer => !offer.pokemon.scene)).toBe(true);
    } finally {
      scene.field = originalField;
      scene.fieldUI = originalFieldUI;
      field.destroy();
      fieldUI.destroy();
    }
  });

  it.each([3, 6] as const)("lets the CPU adopt its best offer and replace within a full %i-slot party", async limit => {
    const event = setup(2, limit);
    fillParty(1, limit);
    const oldIds = scene.getPlayerParty(1).map(pokemon => pokemon.id);
    vi.spyOn(scene, "isComputerPartnerPlayer").mockImplementation(seat => seat === 1);
    vi.spyOn(scene, "getComputerPartnerKey").mockReturnValue("cheryl");
    const candidate = offers(event, 1)[1];
    // Exercise adoption and replacement, not the shared scorer's factorial role search.
    const score: Computer.ComputerPartnerSlotScore = {
      slotIndex: 1,
      role: "balanced",
      currentScore: 10,
      candidateScore: 30,
      improvementRatio: 3,
      canReplace: true,
      replacedPokemon: scene.getPlayerParty(1)[1],
      replacedPokemonIndex: 1,
      currentTeamScore: 10,
      candidateTeamScore: 30,
    };
    const scoring = vi
      .spyOn(Computer, "getBestComputerPartnerReplacementSlot")
      .mockImplementation((_profile, _party, pokemon) => {
        const index = offers(event, 1).findIndex(offer => "id" in pokemon && offer.pokemon.id === pokemon.id);
        return index < 0 ? undefined : { ...score, candidateTeamScore: [20, 30, 25][index] };
      });
    automateCaptureMessages(1);
    await event.options[3].onPreOptionPhase!();
    expect(event.misc.choices).toEqual([
      { playerIndex: 0, optionIndex: 4 },
      { playerIndex: 1, optionIndex: 2 },
    ]);
    await event.options[3].onOptionPhase();
    expect(scoring).toHaveBeenCalledTimes(4);
    expect(scoring.mock.calls.every(call => call[3] === limit)).toBe(true);
    const party = scene.getPlayerParty(1);
    expect(party).toHaveLength(limit);
    expect(party.filter(pokemon => oldIds.includes(pokemon.id))).toHaveLength(limit - 1);
    const recruited = party.find(pokemon => pokemon.id === candidate.pokemon.id)!;
    expect(recruited).toBeDefined();
    expect(PenPal.attachPenPal).toHaveBeenCalledWith(recruited, candidate.student, candidate.hiddenMew);
    expect(scene.inputOwner).toBe(0);
  });

  it.each([
    3, 6,
  ] as const)("keeps a full %i-slot party unchanged when the actual capture prompt is declined", async limit => {
    const event = setup(2, limit);
    fillParty(1, limit);
    const ids = scene.getPlayerParty(1).map(pokemon => pokemon.id);
    automateCaptureMessages(1);
    event.privateOpeningBallot!.accept([3, 0], [0, 1]);
    const outcome = event.options[3].onOptionPhase();
    await vi.waitFor(() =>
      expect(vi.mocked(scene.ui.setMode).mock.calls.some(call => call[0] === UiMode.CONFIRM)).toBe(true),
    );
    const confirm = vi.mocked(scene.ui.setMode).mock.calls.findLast(call => call[0] === UiMode.CONFIRM)!;
    expect(scene.activePlayerIndex).toBe(1);
    expect(scene.inputOwner).toBe(1);
    (confirm[4] as () => void)();
    await outcome;
    expect(scene.getPlayerParty(1).map(pokemon => pokemon.id)).toEqual(ids);
    expect(PenPal.attachPenPal).not.toHaveBeenCalled();
    expect(scene.activePlayerIndex).toBe(0);
  });
});
