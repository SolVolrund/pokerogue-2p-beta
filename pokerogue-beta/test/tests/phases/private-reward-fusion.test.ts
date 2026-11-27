import { modifierTypes } from "#data/data-lists";
import { FusionOptions } from "#data/fusion-options";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Button } from "#enums/buttons";
import { Nature } from "#enums/nature";
import { Pokemon } from "#field/pokemon";
import { ModifierTypeOption } from "#modifiers/modifier-type";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import type { FusionSummaryUiHandler } from "#ui/fusion-summary-ui-handler";
import type { ConfirmUiHandler } from "#ui/confirm-ui-handler";
import { rewardFusionChoices } from "#utils/private-reward-fusion";
import type { PrivateRewardAction, PrivateRewardController } from "#utils/private-rewards";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private reward DNA Splicers", () => {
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
    for (const key of ["privateRewardsEnabled", "privateRewardProgressionEnabled", "privateRewardFusionEnabled"] as const)
      vi.spyOn(scene.uiInputs, key, "get").mockReturnValue(true);
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    // Headless display objects lack Phaser's data manager; rendering is covered by the browser smoke test.
    vi.spyOn(scene.ui.handlers[UiMode.FUSION_SUMMARY] as any, "renderPage").mockImplementation(() => {});
    for (const owner of [0, 1, 2] as const) {
      for (const id of [SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE]) {
        const p = scene.addPlayerPokemon(getPokemonSpecies(id), 50, 0, 0);
        p.moveset = [];
        p.setMove(0, id === SpeciesId.BULBASAUR ? MoveId.VINE_WHIP : MoveId.EMBER);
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
    for (const session of phase["sessions"]) {
      const option = new ModifierTypeOption(modifierTypes.DNA_SPLICERS(), 0);
      session.view.options = [option];
      session.phase["typeOptions"] = [option];
    }
  }
  function choice(owner: 0 | 1 | 2 = 1) {
    const party = game.scene.getPlayerParty(owner);
    return { kind: "pick" as const, revision: phase["sessions"][owner].revision, option: 0, pokemonId: party[0].id,
      fusion: { donorId: party[1].id, choices: rewardFusionChoices(new FusionOptions({ moves: [MoveId.EMBER, MoveId.VINE_WHIP] })) } };
  }
  async function drain(owner: 0 | 1 | 2) {
    const session = phase["sessions"][owner];
    let limit = 20;
    while (session.progression.length && limit-- > 0) {
      const step = session.progression[0];
      const pokemon = game.scene.getPlayerParty(owner).find(p => p.id === step.pokemonId)!;
      const action: PrivateRewardAction = step.kind === "move" && !pokemon.getMoveset().some(m => m.moveId === step.moveId)
        ? { kind: "learn", revision: session.revision, pokemonId: pokemon.id, moveIndex: Math.min(3, pokemon.getMoveset().length) }
        : { kind: "progress", revision: session.revision, pokemonId: pokemon.id };
      expect(controller.review(owner, action).accepted).toBe(true);
      await controller.apply(owner, action);
    }
    expect(session.progression).toHaveLength(0);
  }

  it.each([0, 1, 2] as const)("fuses only P%i's chosen pair and preserves customization and held items", async owner => {
    const scene = game.scene;
    const [body, donor, spare] = scene.getPlayerParty(owner);
    const action = choice(owner);
    action.fusion.choices.natureMode = "donor";
    action.fusion.choices.statPrimary = "donor";
    action.fusion.choices.passiveSource = "donor";
    donor.setCustomNature(Nature.MODEST);
    donor.passive = true;
    donor.pauseEvolutions = true;
    const item = modifierTypes.LEFTOVERS().newModifier(donor)!;
    scene.addModifier(item, true, false, false, true, undefined, owner);
    const others = [0, 1, 2].filter(p => p !== owner).map(p => scene.getPlayerParty(p as 0 | 1 | 2).map(mon => mon.id));
    const queue = vi.spyOn(scene.phaseManager, "unshiftNew");
    expect(controller.review(owner, action).accepted).toBe(true);
    expect(controller.review((owner + 1) % 3, action).accepted).toBe(false);
    await controller.apply(owner, action);
    expect(scene.getPlayerParty(owner)).toEqual([body, spare]);
    expect(body.fusionSpecies?.speciesId).toBe(SpeciesId.CHARMANDER);
    expect(body.getNature()).toBe(Nature.MODEST);
    expect(body.fusionOptions).toMatchObject({ statPrimary: "donor", donorNature: Nature.MODEST, donorPassive: true });
    expect(body.pauseEvolutions).toBe(true);
    expect(body.getMoveset().map(m => m.moveId)).toEqual([MoveId.EMBER, MoveId.VINE_WHIP]);
    expect(body.getHeldItems().some(m => m.type.id === item.type.id)).toBe(true);
    expect(scene.getPlayerModifiers(owner).some(m => m.is("PokemonHeldItemModifier") && m.pokemonId === donor.id)).toBe(false);
    expect(scene.getPlayerMoney(owner)).toBe(10000);
    expect(phase["sessions"][owner].done).toBe(true);
    expect(queue).not.toHaveBeenCalled();
    expect([0, 1, 2].filter(p => p !== owner).map(p => scene.getPlayerParty(p as 0 | 1 | 2).map(mon => mon.id))).toEqual(others);
    expect(controller.review(owner, action).accepted).toBe(false);
  });

  it("validates both recipients and rejects forged traits, moves and typeless choices", () => {
    const action = choice();
    const invalid = [
      { ...action, pokemonId: action.fusion.donorId },
      { ...action, fusion: { ...action.fusion, donorId: game.scene.getPlayerParty(0)[0].id } },
      { ...action, fusion: { ...action.fusion, donorId: -1 } },
      { ...action, bag: true }, { ...action, moveIndex: 0 }, { ...action, rememberMoveId: MoveId.EMBER },
      { ...action, fusion: { ...action.fusion, choices: { ...action.fusion.choices, moves: [MoveId.FISSURE] } } },
      { ...action, fusion: { ...action.fusion, choices: { ...action.fusion.choices, donorPassive: true } } },
      { ...action, fusion: { ...action.fusion, choices: { ...action.fusion.choices, statPrimary: "enemy" } } },
    ];
    for (const pick of invalid) expect(controller.review(1, pick as PrivateRewardAction).accepted).toBe(false);
    const [body, donor] = game.scene.getPlayerParty(1);
    donor.fusionSpecies = getPokemonSpecies(SpeciesId.EEVEE);
    expect(controller.review(1, action).accepted).toBe(false);
    donor.fusionSpecies = null;
    const spare = game.scene.getPlayerParty(1)[2];
    expect(controller.review(1, { ...action, pokemonId: donor.id, fusion: { donorId: spare.id,
      choices: { ...action.fusion.choices, bodyTypeSlot: 1, donorTypeSlot: 1, moves: [MoveId.EMBER] } } }).accepted).toBe(false);
    body.fusionSpecies = getPokemonSpecies(SpeciesId.EEVEE);
    expect(controller.review(1, action).accepted).toBe(false);
  });

  it("charges a shop fusion once without spending the free reward", async () => {
    vi.spyOn(phase as any, "shop").mockReturnValue([new ModifierTypeOption(modifierTypes.DNA_SPLICERS(), 0, 500)]);
    const action = { ...choice(), kind: "buy" as const };
    await controller.apply(1, action);
    expect(game.scene.getPlayerMoney(1)).toBe(9500);
    expect(phase["sessions"][1].done).toBe(false);
    expect(controller.review(1, action).accepted).toBe(false);
    expect(game.scene.getPlayerMoney(0)).toBe(10000);
  });

  it("keeps fallback donor move-learning private while another player buys a potion", async () => {
    const action = choice();
    action.fusion.choices.moves = [null, null, null, null];
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(1, action);
    expect(phase["sessions"][1].progression[0]).toMatchObject({ kind: "move", moveId: MoveId.EMBER });
    const other = game.scene.getPlayerParty(2)[0];
    other.hp = 1;
    await controller.apply(2, { kind: "buy", revision: 0, option: 0, pokemonId: other.id });
    expect(other.hp).toBeGreaterThan(1);
    await drain(1);
    expect(game.scene.getPlayerParty(1)[0].getMoveset().some(m => m.moveId === MoveId.EMBER)).toBe(true);
    expect(queue).not.toHaveBeenCalled();
  });

  it("uses the existing fusion menu locally and cancelling leaves state and RNG untouched", async () => {
    const ui = game.scene.ui;
    const before = phase["digest"]();
    const rng = Phaser.Math.RND.state();
    const checkpoint = vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerCheckpoint").mockReturnValue(false);
    phase["select"](1, 0);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.FUSION_SUMMARY));
    const menu = ui.handlers[UiMode.FUSION_SUMMARY] as FusionSummaryUiHandler;
    expect(menu["party"].map(p => p.id)).toEqual(game.scene.getPlayerParty(1).map(p => p.id));
    menu["createFusionPreviewPokemon"](game.scene.getPlayerParty(1)[0], game.scene.getPlayerParty(1)[1]).destroy();
    menu.processInput(Button.CYCLE_ABILITY);
    menu.processInput(Button.UP);
    expect(phase["digest"]()).toBe(before);
    expect(Phaser.Math.RND.state()).toBe(rng);
    expect(checkpoint.mock.calls.some(([reason]) => reason?.startsWith("fusion-summary"))).toBe(false);
    menu.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.CONFIRM));
    (ui.handlers[UiMode.CONFIRM] as ConfirmUiHandler).processInput(Button.ACTION);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.MODIFIER_SELECT));
    expect(phase["digest"]()).toBe(before);
  });

  it("submits the selected IDs and choices, without applying anything before commit", async () => {
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["select"](1, 0);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.FUSION_SUMMARY));
    const menu = game.scene.ui.handlers[UiMode.FUSION_SUMMARY] as FusionSummaryUiHandler;
    menu.processInput(Button.UP);
    menu.processInput(Button.ACTION);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.CONFIRM));
    (game.scene.ui.handlers[UiMode.CONFIRM] as ConfirmUiHandler).processInput(Button.ACTION);
    await vi.waitFor(() => expect(submit).toHaveBeenCalled());
    const party = game.scene.getPlayerParty(1);
    expect(submit.mock.calls[0][0]).toMatchObject({ kind: "pick", pokemonId: party[1].id, fusion: { donorId: party[0].id } });
    expect(party).toHaveLength(3);
    expect(party.every(p => !p.isFusion())).toBe(true);
  });

  it("discards stale fusion confirmations after the private menu is dismissed", async () => {
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    phase["select"](1, 0);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.FUSION_SUMMARY));
    const menu = game.scene.ui.handlers[UiMode.FUSION_SUMMARY] as FusionSummaryUiHandler;
    const oldCallback = menu["selectCallback"]!;
    await game.scene.ui.dismissPrivateDraft();
    phase["clearLocalSubmenus"]();
    phase.locked = true;
    oldCallback(0, 1, new FusionOptions());
    expect(submit).not.toHaveBeenCalled();
    expect(menu.active).toBe(false);
    expect(menu["selectCallback"]).toBeNull();
  });

  it("falls back for older lobbies and rejects fusion fields on another item", () => {
    const action = choice();
    phase["sessions"][1].view.options = [new ModifierTypeOption(modifierTypes.POTION(), 0)];
    expect(controller.review(1, action).accepted).toBe(false);
    vi.spyOn(game.scene.uiInputs, "privateRewardFusionEnabled", "get").mockReturnValue(false);
    start();
    expect(controller.review(1, choice()).accepted).toBe(false);
  });
});
