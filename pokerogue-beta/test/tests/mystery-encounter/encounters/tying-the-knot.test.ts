import { Battle } from "#app/battle";
import { activeOverrides } from "#app/overrides";
import { modifierTypes } from "#data/data-lists";
import { BattleType } from "#enums/battle-type";
import { BiomeId } from "#enums/biome-id";
import { Challenges } from "#enums/challenges";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesId } from "#enums/species-id";
import type { DestinyKnotModifierType } from "#modifiers/modifier-type";
import * as dialogue from "#mystery-encounters/encounter-dialogue-utils";
import * as phases from "#mystery-encounters/encounter-phase-utils";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { getMysteryEncounterCompatibilityAllowlist } from "#mystery-encounters/mystery-encounter-compatibility";
import { SeenEncounterData } from "#mystery-encounters/mystery-encounter-save-data";
import { HUMAN_TRANSITABLE_BIOMES, mysteryEncountersByBiome } from "#mystery-encounters/mystery-encounters";
import { TyingTheKnotEncounter } from "#mystery-encounters/tying-the-knot-encounter";
import { MysteryEncounterPhase } from "#phases/mystery-encounter-phases";
import { ModifierData } from "#system/modifier-data";
import { SettingKeys } from "#system/settings";
import * as eventSettings from "#system/settings-events";
import { GameManager } from "#test/framework/game-manager";
import { restoreBagItems, storeRewardInBag, withdrawBagItem } from "#utils/item-bag";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { getSoulBondPartner, isDestinyKnot, THREAD_COLORS, type ThreadColor } from "#utils/soul-bond";
import i18next from "i18next";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const id = MysteryEncounterType.TYING_THE_KNOT;

describe("Tying the Knot", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let encounter: MysteryEncounter;
  let originalSettings: string | null;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    originalSettings = localStorage.getItem("settings");
    game = new GameManager(phaser);
    await game.runToTitle();
    localStorage.setItem("settings", "{}");
    Object.defineProperty(localStorage, "settings", { value: true, configurable: true });
    setup(1);
    vi.spyOn(dialogue, "showEncounterText").mockResolvedValue();
    vi.spyOn(dialogue, "showEncounterDialogue").mockResolvedValue();
    vi.spyOn(phases, "leaveEncounterWithoutBattle").mockImplementation(() => {});
    vi.spyOn(game.scene.ui, "setMode").mockResolvedValue();
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
    Reflect.deleteProperty(localStorage, "settings");
    if (originalSettings === null) {
      localStorage.removeItem("settings");
    } else {
      localStorage.setItem("settings", originalSettings);
    }
  });

  function setup(players: 1 | 2 | 3, vs = false) {
    game.scene.configureTwoPlayerMode(players > 1, 6, false, players === 1 ? 2 : players, [], vs);
    game.scene.currentBattle = new Battle(game.scene.gameMode, {
      waveIndex: 61,
      battleType: BattleType.WILD,
      double: false,
    });
    game.scene.newArena(BiomeId.PLAINS, 0, true);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      if (game.scene.getPlayerParty(owner).length === 0) {
        for (let i = 0; i < 2; i++) {
          game.scene.getPlayerParty(owner).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 35));
        }
      }
    }
    encounter = new MysteryEncounter(TyingTheKnotEncounter);
    game.scene.currentBattle.mysteryEncounter = encounter;
  }
  function thread(color: ThreadColor) {
    const generator = modifierTypes.DESTINY_KNOT();
    generator.id = "DESTINY_KNOT";
    return generator.generateType(game.scene.getPlayerParty(0), [color]) as DestinyKnotModifierType;
  }
  function bagCount(owner: 0 | 1 | 2) {
    return game.scene.getPlayerBag(owner).reduce((sum, item) => sum + item.stackCount, 0);
  }
  function begin() {
    const phase = new MysteryEncounterPhase();
    vi.spyOn(phase, "continueEncounter").mockImplementation(() => {});
    phase.start();
    return phase;
  }

  it("registers a once-per-run Rogue event in exactly the human-traversable biomes", () => {
    expect(
      [...mysteryEncountersByBiome]
        .filter(([, pool]) => pool.includes(id))
        .map(([biome]) => biome)
        .sort(),
    ).toEqual([...HUMAN_TRANSITABLE_BIOMES].sort());
    expect(encounter.maxAllowedEncounters).toBe(1);
    expect(encounter.encounterTier).toBe(MysteryEncounterTier.ROGUE);
    expect(encounter.meetsRequirements()).toBe(true);
    expect(encounter.spriteConfigs).toEqual([
      { spriteKey: "gabby_and_ty", fileRoot: "mystery-encounters", hasShadow: true, repeat: true, y: 11, yShadow: 10 },
    ]);
    expect(i18next.t("mysteryEncounters/tyingTheKnot:title")).toBe("Tying the Knot");
    expect(
      eventSettings
        .getMysteryEncounterEventSettings()
        .find(setting => setting.key === eventSettings.getMysteryEncounterSettingKey(id))
        ?.options.map(option => option.value),
    ).toEqual(["Off", "On", "Scheduled"]);
  });

  it.each([1, 2, 3] as const)("distributes 18 Threads fairly into %i bags without equipping them", async players => {
    setup(players);
    const rng = Phaser.Math.RND.state();
    await encounter.options[0].onOptionPhase();
    expect(Phaser.Math.RND.state()).toBe(rng);
    const owners = game.scene.getActivePlayerIndexes();
    expect(owners.map(bagCount)).toEqual(owners.map(() => 18 / players));
    const allItems = owners.flatMap(owner => game.scene.getPlayerBag(owner));
    for (const color of THREAD_COLORS) {
      expect(
        allItems
          .filter(isDestinyKnot)
          .filter(item => item.color === color)
          .reduce((sum, item) => sum + item.stackCount, 0),
      ).toBe(2);
    }
    expect(owners.flatMap(owner => game.scene.getPlayerModifiers(owner)).filter(isDestinyKnot)).toHaveLength(0);
    expect(encounter.meetsRequirements()).toBe(false);
    expect(phases.leaveEncounterWithoutBattle).toHaveBeenCalledOnce();
    expect(dialogue.showEncounterText).toHaveBeenCalledTimes(players + 1);
    await encounter.options[0].onOptionPhase();
    expect(owners.map(bagCount)).toEqual(owners.map(() => 18 / players));
  });

  it("counts held and bagged copies, filling only missing pair slots", async () => {
    setup(3);
    const pokemon = game.scene.getPlayerParty(0)[0];
    expect(game.scene.addModifier(thread("red").newModifier(pokemon), true, false, false, true, undefined, 0)).toBe(
      true,
    );
    expect(storeRewardInBag(1, thread("red"))).toBe(true);
    expect(storeRewardInBag(2, thread("blue"))).toBe(true);
    await encounter.options[0].onOptionPhase();
    expect(game.scene.getActivePlayerIndexes().map(bagCount)).toEqual([5, 6, 6]);
    expect(game.scene.getPlayerModifiers(0).filter(isDestinyKnot)).toHaveLength(1);
    expect(encounter.meetsRequirements()).toBe(false);
  });

  it("reserves temporarily removed Threads instead of duplicating them", async () => {
    const pokemon = game.scene.getPlayerParty(0)[0];
    pokemon.battleData.removedHeldItems.push({
      ...new ModifierData(thread("red").newModifier(pokemon), true),
      waveIndex: game.scene.currentBattle.waveIndex,
    });
    await encounter.options[0].onOptionPhase();
    expect(bagCount(0)).toBe(17);
    expect(
      game.scene
        .getPlayerBag(0)
        .filter(isDestinyKnot)
        .find(item => item.color === "red")?.stackCount,
    ).toBe(1);
    expect(encounter.meetsRequirements()).toBe(false);
  });

  it.each(["setting", "soul-link"])("does not spawn or grant favors when blocked by %s", async reason => {
    if (reason === "setting") {
      game.scene.gameData.saveSetting(SettingKeys.Item_Set_Destiny_Knots, 0);
    } else {
      game.scene.gameMode.setChallengeValue(Challenges.SOUL_LINK, 1);
    }
    expect(encounter.meetsRequirements()).toBe(false);
    await encounter.options[0].onOptionPhase();
    expect(bagCount(0)).toBe(0);
  });

  it("gives VS players independent complete pairs rather than linking opponents", async () => {
    setup(2, true);
    await encounter.options[0].onOptionPhase();
    expect([bagCount(0), bagCount(1)]).toEqual([18, 18]);
    expect(encounter.meetsRequirements()).toBe(false);
  });

  it("restores the rewards from bag save data and permits ordinary Thread equipping", async () => {
    setup(2);
    await encounter.options[0].onOptionPhase();
    for (const owner of game.scene.getActivePlayerIndexes()) {
      const bag = game.scene.getPlayerBag(owner);
      const saved = JSON.parse(JSON.stringify(bag.map(item => new ModifierData(item, true))));
      bag.splice(0, bag.length, ...restoreBagItems(saved));
      const item = bag.find(isDestinyKnot)!;
      expect(item.color).toBe("red");
      expect(withdrawBagItem(owner, game.scene.getPlayerParty(owner)[0], item, 1)).toBe(true);
    }
    expect(getSoulBondPartner(game.scene.getPlayerParty(0)[0])).toBe(game.scene.getPlayerParty(1)[0]);
    expect(encounter.meetsRequirements()).toBe(false);
  });

  it("declines without altering any bag", async () => {
    setup(3);
    await encounter.options[1].onOptionPhase();
    expect(game.scene.getActivePlayerIndexes().map(bagCount)).toEqual([0, 0, 0]);
    expect(dialogue.showEncounterDialogue).toHaveBeenCalledWith(
      "mysteryEncounters/tyingTheKnot:decline.gabby",
      "mysteryEncounters/tyingTheKnot:gabby",
    );
    expect(phases.leaveEncounterWithoutBattle).toHaveBeenCalledOnce();
  });

  it.each([0, 1])("resolves shared human choices with a CPU recipient and final choice %i", async last => {
    setup(3);
    game.scene.configureTwoPlayerMode(true, 6, true, 3, [1]);
    const phase = begin();
    phase.handleOptionSelect(encounter.options[0], 0);
    expect(game.scene.activePlayerIndex).toBe(2);
    expect(phase.continueEncounter).not.toHaveBeenCalled();
    phase.handleOptionSelect(encounter.options[last], last);
    expect(phase.continueEncounter).toHaveBeenCalledOnce();
    await encounter.selectedOption!.onOptionPhase();
    expect(game.scene.getActivePlayerIndexes().map(bagCount)).toEqual(last === 0 ? [6, 6, 6] : [0, 0, 0]);
  });

  it("obeys biome and once-per-run restrictions after a saved decline", async () => {
    vi.spyOn(eventSettings, "isMysteryEncounterEnabledBySettings").mockImplementation(type => type === id);
    vi.spyOn(activeOverrides, "MYSTERY_ENCOUNTER_TIER_OVERRIDE", "get").mockReturnValue(MysteryEncounterTier.ROGUE);
    const scene = game.scene;
    const roll = () => scene["rollMysteryEncounterType"](scene.currentBattle.waveIndex);
    expect(roll()).toBe(id);
    scene.newArena(BiomeId.SEA, 0, true);
    expect(roll()).toBeUndefined();
    scene.newArena(BiomeId.PLAINS, 0, true);
    const phase = begin();
    phase.handleOptionSelect(encounter.options[1], 1);
    await encounter.selectedOption!.onOptionPhase();
    const snapshot = JSON.stringify(scene.gameData.getSessionSaveData(), (_key, value) =>
      typeof value === "bigint" ? String(value) : value,
    );
    await scene.gameData.loadSessionSnapshot(snapshot);
    scene.currentBattle.waveIndex += 20;
    scene.mysteryEncounterSaveData.encounteredEvents.push(
      new SeenEncounterData(MysteryEncounterType.MINING, MysteryEncounterTier.COMMON, 71),
    );
    expect(roll()).toBeUndefined();
  });

  it("is available in all co-op and VS party-size configurations", () => {
    for (const multiplayerPlayerCount of [2, 3] as const) {
      for (const twoPlayerPartySize of [3, 6] as const) {
        expect(
          getMysteryEncounterCompatibilityAllowlist({
            twoPlayerMode: true,
            twoPlayerVsMode: false,
            multiplayerPlayerCount,
            twoPlayerPartySize,
          }),
        ).toContain(id);
      }
    }
    expect(
      getMysteryEncounterCompatibilityAllowlist({
        twoPlayerMode: true,
        twoPlayerVsMode: true,
        multiplayerPlayerCount: 2,
        twoPlayerPartySize: 6,
      }),
    ).toContain(id);
  });
});
