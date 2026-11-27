import { EvolutionItem } from "#balance/pokemon-evolutions";
import { ALPH_TILE_CHARACTERS, normalizeAlphTileCharacter, type AlphTileCharacter } from "#data/alph/alph-tiles";
import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { DowsingMachineModifier, LegendaryHelperModifier, UnownBoxModifier } from "#modifiers/modifier";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import type { AlphWallUiHandler } from "#ui/alph-wall-ui-handler";
import type { BaseOptionSelectUiHandler } from "#ui/base-option-select-ui-handler";
import type { PrivateRewardAction, PrivateRewardController } from "#utils/private-rewards";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private reward Alph and Dowsing", () => {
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
    for (const key of ["privateRewardsEnabled", "privateRewardProgressionEnabled", "privateRewardAlphDowsingEnabled"] as const)
      vi.spyOn(scene.uiInputs, key, "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    for (const owner of [0, 1, 2] as const) {
      for (const id of [SpeciesId.UNOWN, SpeciesId.EEVEE]) {
        const p = scene.addPlayerPokemon(getPokemonSpecies(id), 50, 0, 0);
        p.moveset = [];
        [MoveId.TACKLE, MoveId.GROWL, MoveId.PROTECT, MoveId.REST].forEach((move, i) => p.setMove(i, move));
        scene.getPlayerParty(owner).push(p);
      }
      const box = modifierTypes.UNOWN_BOX;
      scene.addModifier(box().withIdFromFunc(box).newModifier(mon(owner)), true, false, false, true, undefined, owner);
      const dowsing = modifierTypes.DOWSING_MACHINE;
      scene.addModifier(dowsing().withIdFromFunc(dowsing).newModifier(), true, false, false, true, undefined, owner);
      for (const c of ALPH_TILE_CHARACTERS) scene.getPlayerAlphTiles(owner)[c] = 4;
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
  }
  function mon(owner: 0 | 1 | 2 = 1) { return game.scene.getPlayerParty(owner)[0]; }
  function machine(owner: 0 | 1 | 2 = 1) {
    return game.scene.getPlayerModifiers(owner).find(m => m instanceof DowsingMachineModifier) as DowsingMachineModifier;
  }
  function spell(word: string, owner: 0 | 1 | 2 = 1, passive?: boolean): PrivateRewardAction {
    return { kind: "alph-spell", revision: phase["sessions"][owner].revision,
      characters: [...word].map(normalizeAlphTileCharacter), ...(passive === undefined ? {} : { passive }) };
  }
  async function commit(owner: 0 | 1 | 2, action: PrivateRewardAction) {
    expect(controller.review(owner, action).accepted).toBe(true);
    return controller.apply(owner, action);
  }
  async function drain(owner: 0 | 1 | 2 = 1) {
    const s = phase["sessions"][owner];
    while (s.progression.length) await commit(owner, { kind: "progress", revision: s.revision, pokemonId: s.progression[0].pokemonId });
  }

  it.each([0, 1, 2] as const)("collects one bonus tile for P%i without spending the reward or restoring it on handoff", async owner => {
    const s = phase["sessions"][owner];
    const tile = s.view.alph[0].character;
    await commit(owner, { kind: "alph-tile", revision: s.revision, option: 0 });
    expect(game.scene.getPlayerAlphTiles(owner)[tile]).toBe(5);
    expect(s.view.alph).toEqual([]);
    expect(s.phase.copy()["alphTileOptions"]).toEqual([]);
    expect(s.done).toBe(false);
    expect(game.scene.getPlayerMoney(owner)).toBe(10000);
    await drain(owner);
    expect(controller.review(owner, { kind: "alph-tile", revision: s.revision, option: 0 }).accepted).toBe(false);
    for (const other of [0, 1, 2] as const) if (other !== owner) expect(game.scene.getPlayerAlphTiles(other)[tile]).toBe(4);
  });

  it("rejects capped tiles, unknown spells, missing tiles, foreign boxes and forbidden abilities without mutation", () => {
    const before = phase["digest"]();
    for (const word of ["NOTASPELL", "NONE", "WONDER-GUARD"]) expect(controller.review(1, spell(word)).accepted).toBe(false);
    expect(controller.review(1, { ...spell("HEALTH"), passive: true } as PrivateRewardAction).accepted).toBe(false);
    expect(phase["digest"]()).toBe(before);
    game.scene.getPlayerAlphTiles(1).H = 0;
    expect(controller.review(1, spell("HEALTH")).accepted).toBe(false);
    game.scene.getPlayerAlphTiles(1).H = 4;
    const box = game.scene.getPlayerModifiers(1).find(m => m instanceof UnownBoxModifier) as UnownBoxModifier;
    box.pokemonId = mon(0).id;
    expect(controller.review(1, spell("HEALTH")).accepted).toBe(false);
    const s = phase["sessions"][1];
    game.scene.getPlayerAlphTiles(1)[s.view.alph[0].character] = 5;
    expect(controller.review(1, { kind: "alph-tile", revision: 0, option: 0 }).accepted).toBe(false);
  });

  it("applies repeatable stat spells to only the box holder and consumes exact letters", async () => {
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await commit(1, spell("HEALTH"));
    expect(mon().customPokemonData.alphBaseStatBoosts?.[Stat.HP]).toBe(10);
    expect(game.scene.getPlayerAlphTiles(1).H).toBe(2);
    expect(mon(0).customPokemonData.alphBaseStatBoosts?.[Stat.HP]).toBeUndefined();
    await drain();
    await commit(1, spell("HEALTH"));
    expect(mon().customPokemonData.alphBaseStatBoosts?.[Stat.HP]).toBe(20);
    expect(phase["sessions"][1].done).toBe(false);
    expect(queue).not.toHaveBeenCalled();
  });

  it.each([false, true])("changes an ability slot (passive=%s) privately and rejects duplicate application", async passive => {
    await commit(1, spell("INTIMIDATE", 1, passive));
    expect((passive ? mon().getPassiveAbility() : mon().getAbility()).id).toBe(AbilityId.INTIMIDATE);
    await drain();
    expect(controller.review(1, spell("INTIMIDATE", 1, passive)).accepted).toBe(false);
  });

  it("gives a helper once per owner and keeps other owners eligible", async () => {
    await commit(1, spell("PAPA!?"));
    expect(game.scene.hasUsedAlphLegendaryHelper("papa", 1)).toBe(true);
    expect(game.scene.getPlayerModifiers(1).some(m => m instanceof LegendaryHelperModifier)).toBe(true);
    await drain();
    expect(controller.review(1, spell("PAPA!?")).accepted).toBe(false);
    expect(controller.review(0, spell("PAPA!?", 0)).accepted).toBe(true);
  });

  it("teaches moves through private follow-ups and retains sequential tile consumption on cancellation", async () => {
    await commit(1, spell("TOXIC"));
    const s = phase["sessions"][1];
    expect(s.progression[0]).toMatchObject({ kind: "move", moveId: MoveId.TOXIC });
    await commit(1, { kind: "learn", revision: s.revision, pokemonId: mon().id, moveIndex: 4 });
    await drain();
    expect(game.scene.getPlayerAlphTiles(1).T).toBe(3);
    expect(mon().getMoveset().some(m => m.moveId === MoveId.TOXIC)).toBe(false);
    await commit(1, spell("TOXIC"));
    await commit(1, { kind: "learn", revision: s.revision, pokemonId: mon().id, moveIndex: 0 });
    await drain();
    expect(mon().getMoveset()[0].moveId).toBe(MoveId.TOXIC);
    expect(s.done).toBe(false);
  });

  it("queues schooling through private form progression, not the shared phase queue", async () => {
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await commit(1, spell("DEUS-EX-ARCA"));
    expect(phase["sessions"][1].progression[0]).toMatchObject({ kind: "form" });
    await drain();
    expect(mon().getFormKey()).toBe("schooling");
    expect(queue).not.toHaveBeenCalled();
  });

  it("sets and clears only the owner's Dowsing preference without regenerating offers", async () => {
    const s = phase["sessions"][1];
    const offers = s.view;
    const rng = s.rng;
    const before = phase["digest"]();
    await commit(1, { kind: "dowsing", revision: s.revision, group: "EVOLUTION_ITEM", item: EvolutionItem.THUNDER_STONE });
    expect(machine().preferences.EVOLUTION_ITEM).toBe(EvolutionItem.THUNDER_STONE);
    expect(machine(0).preferences).toEqual({});
    expect(phase["digest"]()).not.toBe(before);
    expect(s.view).toBe(offers);
    expect(s.rng).toBe(rng);
    expect(s.done).toBe(false);
    await commit(1, { kind: "dowsing", revision: s.revision, group: "EVOLUTION_ITEM" });
    expect(machine().preferences).toEqual({});
  });

  it("rejects unavailable items, missing machines and stale revisions", () => {
    const action = { kind: "dowsing", revision: 0, group: "EVOLUTION_ITEM", item: EvolutionItem.LINKING_CORD } as const;
    expect(controller.review(1, action).accepted).toBe(false);
    expect(controller.review(1, { ...action, item: EvolutionItem.THUNDER_STONE, revision: 1 }).accepted).toBe(false);
    const mods = game.scene.getPlayerModifiers(1);
    mods.splice(mods.indexOf(machine()), 1);
    expect(controller.review(1, { ...action, item: EvolutionItem.THUNDER_STONE }).accepted).toBe(false);
  });

  it("uses the real Dowsing menu locally and submits only confirmed selections", async () => {
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    phase["select"](0, 6);
    await Promise.resolve();
    const handler = game.scene.ui.handlers[UiMode.OPTION_SELECT] as BaseOptionSelectUiHandler;
    handler.processInput(Button.ACTION);
    const option = handler["config"]!.options.find(o => o.item === "thunder_stone")!;
    option.handler();
    expect(submit).toHaveBeenCalledWith({ kind: "dowsing", revision: 0, group: "EVOLUTION_ITEM", item: EvolutionItem.THUNDER_STONE });
    expect(machine().preferences).toEqual({});
    phase["presentation"]++;
    expect(option.handler()).toBe(false);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("does not spend draft wall tiles, and rejects a wall callback after closing", async () => {
    const wall = game.scene.ui.handlers[UiMode.ALPH_WALL] as AlphWallUiHandler;
    // The headless Image stub lacks setDisplaySize; browser coverage exercises the rendered wall.
    vi.spyOn(wall as any, "renderWall").mockImplementation(() => {});
    vi.spyOn(wall as any, "updateCursor").mockImplementation(() => {});
    await phase["openAlphWall"]();
    const config = wall["config"]!;
    wall["inputCharacters"] = [..."HEALTH"].map(normalizeAlphTileCharacter);
    const submit = vi.spyOn(phase as any, "submit").mockImplementation(() => {});
    const before = phase["digest"]();
    wall["proceed"]();
    expect(submit).toHaveBeenCalledWith(spell("HEALTH"));
    expect(phase["digest"]()).toBe(before);
    phase["returnToAlph"] = false;
    phase["presentation"]++;
    wall.clear();
    expect(config.onSpell!(["A"] as AlphTileCharacter[])).toBe(false);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("uses shared fallback in mixed-capability rooms", async () => {
    vi.spyOn(game.scene.uiInputs, "privateRewardAlphDowsingEnabled", "get").mockReturnValue(false);
    start();
    const handoff = vi.spyOn(phase as any, "handoff").mockImplementation(() => {});
    for (const cursor of [5, 6]) phase["select"](0, cursor);
    phase["select"](2, 0);
    expect(handoff).toHaveBeenCalledTimes(3);
    expect(controller.review(1, spell("HEALTH")).accepted).toBe(false);
  });
});
