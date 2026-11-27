import { modifierTypes } from "#data/data-lists";
import { FusionOptions } from "#data/fusion-options";
import { Button } from "#enums/buttons";
import { Challenges } from "#enums/challenges";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import { PartyOption, type PartyUiHandler } from "#ui/party-ui-handler";
import type { ConfirmUiHandler } from "#ui/confirm-ui-handler";
import type { PrivateRewardController } from "#utils/private-rewards";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private reward unsplice and release", () => {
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
    for (const key of ["privateRewardsEnabled", "privateRewardProgressionEnabled", "privateRewardPartyActionsEnabled"] as const)
      vi.spyOn(scene.uiInputs, key, "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    for (const owner of [0, 1, 2] as const) {
      for (const id of [SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE]) {
        const p = scene.addPlayerPokemon(getPokemonSpecies(id), 50, 0, 0);
        scene.getPlayerParty(owner).push(p);
      }
      scene.setPlayerMoney(10000, owner);
    }
    start();
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });
  function start() {
    phase = new PrivateRewardPhase();
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    phase.locked = false;
  }
  function action(kind: "unsplice" | "release", owner: 0 | 1 | 2 = 1, index = 1) {
    return { kind, revision: phase["sessions"][owner].revision, pokemonId: game.scene.getPlayerParty(owner)[index].id };
  }
  function fuse(owner: 0 | 1 | 2) {
    const [body, donor] = game.scene.getPlayerParty(owner);
    body.fuse(donor, new FusionOptions({ moves: [MoveId.EMBER, MoveId.TACKLE] }));
    return body;
  }
  async function menu(index = 1) {
    await phase["inspectParty"]();
    const handler = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    handler.setCursor(index);
    handler.showOptions();
    return handler;
  }
  async function confirm(kind: "unsplice" | "release", index = 1) {
    const handler = await menu(index);
    // Avoid typewriter timers in headless tests; browser tests exercise the actual prompt.
    vi.spyOn(handler, "showText").mockImplementation((_text, _delay, callback) => { callback?.(); });
    handler["processActionButtonForOptions"](kind === "unsplice" ? PartyOption.UNSPLICE : PartyOption.RELEASE);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.CONFIRM));
    return handler;
  }

  it.each([0, 1, 2] as const)("unsplices only P%i's Pokemon, preserving learned moves and held items", async owner => {
    const scene = game.scene;
    const pokemon = fuse(owner);
    const item = modifierTypes.LEFTOVERS().newModifier(pokemon)!;
    scene.addModifier(item, true, false, false, true, undefined, owner);
    const partyIds = scene.getPlayerParty(owner).map(p => p.id);
    const others = [0, 1, 2].filter(i => i !== owner).map(i => scene.getPlayerParty(i as 0 | 1 | 2).map(p => p.id));
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    const choice = action("unsplice", owner, 0);
    expect(controller.review(owner, choice).accepted).toBe(true);
    expect(controller.review((owner + 1) % 3, choice).accepted).toBe(false);
    await controller.apply(owner, choice);
    expect(pokemon.isFusion()).toBe(false);
    expect(pokemon.fusionOptions).toBeNull();
    expect(pokemon.fusionCustomPokemonData).toBeNull();
    expect(pokemon.getMoveset().map(m => m.moveId)).toEqual([MoveId.EMBER, MoveId.TACKLE]);
    expect(pokemon.getHeldItems()).toContain(item);
    expect(scene.getPlayerParty(owner).map(p => p.id)).toEqual(partyIds);
    expect(phase["sessions"][owner].done).toBe(false);
    expect(scene.getPlayerMoney(owner)).toBe(10000);
    expect(queue).not.toHaveBeenCalled();
    expect(controller.review(owner, choice).accepted).toBe(false);
    expect([0, 1, 2].filter(i => i !== owner).map(i => scene.getPlayerParty(i as 0 | 1 | 2).map(p => p.id))).toEqual(others);
  });

  it.each([0, 1, 2] as const)("releases P%i's reserve and rescues held items to the correct bag once", async owner => {
    const scene = game.scene;
    const [lead, pokemon, spare] = scene.getPlayerParty(owner);
    const item = modifierTypes.LEFTOVERS().newModifier(pokemon)!;
    scene.addModifier(item, true, false, false, true, undefined, owner);
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    const choice = action("release", owner);
    expect(controller.review(owner, choice).accepted).toBe(true);
    await controller.apply(owner, choice);
    expect(scene.getPlayerParty(owner)).toEqual([lead, spare]);
    expect(scene.getPlayerBag(owner).some(m => m.type.id === item.type.id && m.stackCount === 1)).toBe(true);
    expect(scene.getPlayerModifiers(owner)).not.toContain(item);
    for (const other of [0, 1, 2] as const) if (other !== owner) {
      expect(scene.getPlayerParty(other)).toHaveLength(3);
      expect(scene.getPlayerBag(other)).toHaveLength(0);
    }
    expect(phase["sessions"][owner].done).toBe(false);
    expect(queue).not.toHaveBeenCalled();
    await expect(controller.apply(owner, choice)).rejects.toThrow("eligibility changed");
    expect(scene.getPlayerBag(owner)[0].stackCount).toBe(1);
  });

  it("rejects active healthy releases, foreign IDs, unfused targets, stale and finished actions", () => {
    expect(controller.review(1, action("release", 1, 0)).accepted).toBe(false);
    expect(controller.review(1, action("release", 0)).accepted).toBe(false);
    expect(controller.review(1, action("unsplice")).accepted).toBe(false);
    expect(controller.review(1, { ...action("release"), revision: 4 }).accepted).toBe(false);
    expect(controller.review(1, { ...action("release"), pokemonId: -1 }).accepted).toBe(false);
    const session = phase["sessions"][1];
    session.done = true;
    expect(controller.review(1, action("release")).accepted).toBe(false);
    session.done = false;
    session.progression.push({ kind: "move", pokemonId: action("release").pokemonId, moveId: MoveId.EMBER });
    expect(controller.review(1, action("release")).accepted).toBe(false);
  });

  it("uses the same release allowance for fainted active Pokemon", async () => {
    const pokemon = game.scene.getPlayerParty(1)[0];
    pokemon.hp = 0;
    const choice = action("release", 1, 0);
    expect(controller.review(1, choice).accepted).toBe(true);
    await controller.apply(1, choice);
    expect(game.scene.getPlayerParty(1)).not.toContain(pokemon);
  });

  it("offers Hardcore release in Check Team only when party actions are negotiated", async () => {
    vi.spyOn(game.scene.gameMode, "hasChallenge").mockImplementation(challenge => challenge === Challenges.HARDCORE);
    game.scene.getPlayerParty(1)[1].hp = 0;
    const handler = await menu();
    expect(handler["options"]).toContain(PartyOption.RELEASE);
    expect(handler["options"]).toContain(PartyOption.SUMMARY);
    expect(handler["options"]).not.toContain(PartyOption.UNSPLICE);
    vi.spyOn(game.scene.uiInputs, "privateRewardPartyActionsEnabled", "get").mockReturnValue(false);
    start();
    expect((await menu())["options"]).not.toContain(PartyOption.RELEASE);
  });

  it.each(["unsplice", "release"] as const)("cancels %s with No or X without mutation", async kind => {
    if (kind === "unsplice") fuse(1);
    const index = kind === "unsplice" ? 0 : 1;
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const before = phase["digest"]();
    const rng = Phaser.Math.RND.state();
    for (const button of [Button.ACTION, Button.CANCEL]) {
      await confirm(kind, index);
      const dialog = game.scene.ui.handlers[UiMode.CONFIRM] as ConfirmUiHandler;
      dialog.setCursor(1);
      dialog.processInput(button);
      await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.PARTY));
      expect(phase["digest"]()).toBe(before);
      expect(Phaser.Math.RND.state()).toBe(rng);
    }
    expect(submit).not.toHaveBeenCalled();
  });

  it.each(["unsplice", "release"] as const)("confirms %s only on commit and returns to the owner's party", async kind => {
    if (kind === "unsplice") fuse(1);
    const index = kind === "unsplice" ? 0 : 1;
    const choice = action(kind, 1, index);
    const before = phase["digest"]();
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    await confirm(kind, index);
    (game.scene.ui.handlers[UiMode.CONFIRM] as ConfirmUiHandler).processInput(Button.ACTION);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(choice));
    expect(phase["digest"]()).toBe(before);
    const other = game.scene.getPlayerParty(2)[0];
    other.hp = 1;
    await controller.apply(2, { kind: "buy", revision: 0, option: 0, pokemonId: other.id });
    expect(other.hp).toBeGreaterThan(1);
    await controller.apply(1, choice);
    controller.result(1, true, false);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.PARTY));
    const handler = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    expect(handler["getPlayerIndex"]()).toBe(1);
    expect(handler.getCursor()).toBe(index);
    expect(phase["sessions"][1].done).toBe(false);
  });

  it("ignores a confirmation after its local menu was dismissed", async () => {
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    await confirm("release");
    const dialog = game.scene.ui.handlers[UiMode.CONFIRM] as ConfirmUiHandler;
    const yes = dialog["config"]!.options[0].handler;
    await phase["showRewards"]();
    yes();
    expect(submit).not.toHaveBeenCalled();
    expect(game.scene.getPlayerParty(1)).toHaveLength(3);
  });

  it("hides unsupported actions in mixed-version rooms", async () => {
    fuse(1);
    vi.spyOn(game.scene.uiInputs, "privateRewardPartyActionsEnabled", "get").mockReturnValue(false);
    start();
    const handler = await menu(0);
    expect(handler["options"]).not.toContain(PartyOption.UNSPLICE);
    expect(handler["options"]).not.toContain(PartyOption.RELEASE);
    expect(controller.review(1, action("unsplice", 1, 0)).accepted).toBe(false);
    expect(controller.review(1, action("release")).accepted).toBe(false);
  });
});
