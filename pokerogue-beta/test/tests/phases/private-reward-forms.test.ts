import { modifierTypes } from "#data/data-lists";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Button } from "#enums/buttons";
import { ZCrystal } from "#enums/z-crystal";
import { Pokemon, type PlayerPokemon } from "#field/pokemon";
import { ZCrystalModifier } from "#modifiers/modifier";
import { FormChangeItemModifierType, ModifierTypeOption, ZCrystalModifierType, type ModifierType } from "#modifiers/modifier-type";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { GameManager } from "#test/framework/game-manager";
import { PartyOption, type PartyUiHandler } from "#ui/party-ui-handler";
import type { BaseOptionSelectUiHandler } from "#ui/base-option-select-ui-handler";
import type { PrivateRewardController } from "#utils/private-rewards";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Private reward forms", () => {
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
    for (const key of ["privateRewardsEnabled", "privateRewardProgressionEnabled", "privateRewardFormsEnabled"] as const) {
      vi.spyOn(scene.uiInputs, key, "get").mockReturnValue(true);
    }
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation((_key, c) => { controller = c; });
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    for (const owner of [0, 1, 2] as const) {
      addPokemon(owner, SpeciesId.BULBASAUR);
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
  function addPokemon(owner: 0 | 1 | 2, species: SpeciesId, key?: string) {
    const data = getPokemonSpecies(species);
    const formIndex = key === undefined ? 0 : data.forms.findIndex(f => f.formKey === key);
    expect(formIndex).toBeGreaterThanOrEqual(0);
    const pokemon = game.scene.addPlayerPokemon(data, 50, 0, formIndex);
    game.scene.getPlayerParty(owner).push(pokemon);
    return pokemon;
  }
  function offer(owner: 0 | 1 | 2, type: ModifierType) {
    const option = new ModifierTypeOption(type, 0);
    phase["sessions"][owner].view.options = [option];
    phase["sessions"][owner].phase["typeOptions"] = [option];
  }
  function equip(pokemon: PlayerPokemon, item: FormChangeItem) {
    const modifier = new FormChangeItemModifierType(item).newModifier(pokemon);
    if (!modifier?.is("PokemonFormChangeItemModifier")) throw new Error("Expected a form item");
    game.scene.getPlayerModifiers(game.scene.getPlayerIndexForPokemon(pokemon)!).push(modifier);
    return modifier;
  }
  async function drain(owner: 0 | 1 | 2) {
    const session = phase["sessions"][owner];
    let limit = 20;
    while (session.progression.length && limit-- > 0) {
      const step = session.progression[0];
      const action = step.kind === "move"
        ? { kind: "learn" as const, revision: session.revision, pokemonId: step.pokemonId,
            moveIndex: Math.min(3, game.scene.getPlayerParty(owner).find(p => p.id === step.pokemonId)!.getMoveset().length) }
        : { kind: "progress" as const, revision: session.revision, pokemonId: step.pokemonId };
      expect(controller.review(owner, action).accepted).toBe(true);
      await controller.apply(owner, action);
    }
    expect(session.progression).toHaveLength(0);
  }

  it.each([
    [SpeciesId.CHARIZARD, FormChangeItem.CHARIZARDITE_X, "mega-x"],
    [SpeciesId.VENUSAUR, FormChangeItem.MAX_MUSHROOMS, "gigantamax"],
    [SpeciesId.PIKACHU, FormChangeItem.PARTNER_CAP, "partner-cap"],
    [SpeciesId.ARCEUS, FormChangeItem.LEGEND_PLATE, "legend"],
  ] as const)("applies species %i form item %i without shared phases", async (species, item, expected) => {
    const p = addPokemon(1, species);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    offer(1, item === FormChangeItem.PARTNER_CAP ? modifierTypes.PARTNER_CAP() : new FormChangeItemModifierType(item));
    const action = { kind: "pick", revision: 0, option: 0, pokemonId: p.id } as const;
    expect(controller.review(1, action).accepted).toBe(true);
    await controller.apply(1, action);
    expect(p.getFormKey()).not.toBe(expected);
    expect(phase["sessions"][1].progression[0]?.kind).toBe("form");
    await drain(1);
    expect(p.getFormKey()).toBe(expected);
    expect(game.scene.getPlayerMoney(1)).toBe(10000);
    expect(queue).not.toHaveBeenCalled();
  });

  it.each([0, 1, 2] as const)("toggles only P%i's Partner Cap and restores its original form", async owner => {
    const p = addPokemon(owner, SpeciesId.PIKACHU, "partner");
    const cap = equip(p, FormChangeItem.PARTNER_CAP);
    cap.active = false;
    const action = { kind: "set-form-item", revision: 0, pokemonId: p.id, item: FormChangeItem.PARTNER_CAP, active: true } as const;
    expect(controller.review((owner + 1) % 3, action).accepted).toBe(false);
    await controller.apply(owner, action);
    expect(controller.review(owner, action).accepted).toBe(false);
    await drain(owner);
    expect(p.getFormKey()).toBe("partner-cap");
    await controller.apply(owner, { ...action, revision: phase["sessions"][owner].revision, active: false });
    await drain(owner);
    expect(p.getFormKey()).toBe("partner");
    expect(cap.active).toBe(false);
    expect(phase["sessions"][owner].done).toBe(false);
    expect(game.scene.getPlayerMoney(owner)).toBe(10000);
  });

  it.each(([
    [SpeciesId.PIKACHU, "partner", FormChangeItem.MAX_MUSHROOMS, "gigantamax"],
    [SpeciesId.EEVEE, "partner", FormChangeItem.MAX_MUSHROOMS, "gigantamax"],
    [SpeciesId.ALCREMIE, "rainbow-swirl", FormChangeItem.MAX_MUSHROOMS, "gigantamax"],
    [SpeciesId.ZYGARDE, "10-complete", FormChangeItem.ZYGARDITE, "mega"],
  ] as const).flatMap(row => ([0, 1, 2] as const).map(owner => [owner, ...row] as const)))(
    "restores P%i species %i form %s after private toggles of item %i (%s)", async (owner, species, original, item, transformed) => {
    const p = addPokemon(owner, species, original);
    const modifier = equip(p, item);
    modifier.active = false;
    for (const active of [true, false, true, false]) {
      const action = { kind: "set-form-item", revision: phase["sessions"][owner].revision,
        pokemonId: p.id, item, active } as const;
      expect(controller.review(owner, action).accepted).toBe(true);
      await controller.apply(owner, action);
      await drain(owner);
      expect(p.getFormKey()).toBe(active ? transformed : original);
      expect(modifier.active).toBe(active);
    }
  });

  it.each([
    [SpeciesId.FURFROU, FormChangeItem.FASHION_CASE, 0, 2],
    [SpeciesId.DEOXYS, FormChangeItem.BIG_METEOR, 0, 2],
    [SpeciesId.ORICORIO, FormChangeItem.NECTAR_CASE, 0, 2],
    [SpeciesId.ROTOM, FormChangeItem.ROTOM_CATALOGUE, 0, 2],
    [SpeciesId.PIKACHU, FormChangeItem.PROP_CASE, "cosplay", "cute-cosplay"],
  ] as const)("selects species %i forms using its reusable item", async (species, item, from, to) => {
    const p = addPokemon(1, species, typeof from === "string" ? from : undefined);
    const index = typeof to === "string" ? p.species.forms.findIndex(f => f.formKey === to) : to;
    const action = { kind: "select-form", revision: 0, pokemonId: p.id, item, formIndex: index } as const;
    expect(controller.review(1, action).accepted).toBe(false);
    equip(p, item);
    expect(controller.review(1, { ...action, formIndex: p.formIndex }).accepted).toBe(false);
    expect(controller.review(1, { ...action, formIndex: 255 }).accepted).toBe(false);
    expect(controller.review(0, action).accepted).toBe(false);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(1, action);
    await drain(1);
    expect(p.formIndex).toBe(index);
    expect(phase["sessions"][1].done).toBe(false);
    expect(queue).not.toHaveBeenCalled();
  });

  it("keeps Rotom's move-replacement decision private while another owner purchases", async () => {
    const p = addPokemon(1, SpeciesId.ROTOM);
    equip(p, FormChangeItem.ROTOM_CATALOGUE);
    p.moveset = [];
    [MoveId.TACKLE, MoveId.GROWL, MoveId.SURF, MoveId.PROTECT].forEach((move, i) => p.setMove(i, move));
    await controller.apply(1, { kind: "select-form", revision: 0, pokemonId: p.id, item: FormChangeItem.ROTOM_CATALOGUE, formIndex: 2 });
    await controller.apply(1, { kind: "progress", revision: 1, pokemonId: p.id });
    await controller.apply(1, { kind: "progress", revision: 2, pokemonId: p.id });
    expect(phase["sessions"][1].progression[0]).toMatchObject({ kind: "move", moveId: MoveId.HYDRO_PUMP });
    const other = game.scene.getPlayerParty(2)[0];
    other.hp = 1;
    const buy = { kind: "buy", revision: 0, option: 0, pokemonId: other.id } as const;
    expect(controller.review(2, buy).accepted).toBe(true);
    await controller.apply(2, buy);
    expect(other.hp).toBeGreaterThan(1);
    await drain(1);
    expect(p.getMoveset()[3].moveId).toBe(MoveId.HYDRO_PUMP);
  });

  it("edits the fusion donor for form selectors", async () => {
    const p = game.scene.getPlayerParty(1)[0];
    p.fusionSpecies = getPokemonSpecies(SpeciesId.FURFROU);
    p.fusionFormIndex = 0;
    equip(p, FormChangeItem.FASHION_CASE);
    await controller.apply(1, { kind: "select-form", revision: 0, pokemonId: p.id, item: FormChangeItem.FASHION_CASE, formIndex: 3 });
    await drain(1);
    expect(p.formIndex).toBe(0);
    expect(p.fusionFormIndex).toBe(3);
  });

  it("does not mutate Z-Crystals when browsing, then commits the selected crystal", async () => {
    const p = game.scene.getPlayerParty(1)[0];
    const crystals = [ZCrystal.NORMALIUM_Z, ZCrystal.GRASSIUM_Z].map(id =>
      new ZCrystalModifier(new ZCrystalModifierType(id, id), p.id, id, true));
    game.scene.getPlayerModifiers(1).push(...crystals);
    await phase["inspectParty"]();
    const party = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const before = phase["digest"]();
    expect(party.getZCrystalModifiers(p)).toHaveLength(2);
    expect(phase["digest"]()).toBe(before);
    const action = { kind: "select-z-crystal", revision: 0, pokemonId: p.id, crystal: ZCrystal.GRASSIUM_Z } as const;
    expect(controller.review(0, action).accepted).toBe(false);
    expect(controller.review(1, { ...action, crystal: ZCrystal.FIRIUM_Z }).accepted).toBe(false);
    await controller.apply(1, action);
    expect(crystals.map(c => c.active)).toEqual([false, true]);
    expect(phase["digest"]()).not.toBe(before);
    expect(phase["sessions"][1].done).toBe(false);
  });

  it("shows the existing form selector and cancels without mutation", async () => {
    const p = addPokemon(1, SpeciesId.FURFROU);
    equip(p, FormChangeItem.FASHION_CASE);
    const ui = game.scene.ui;
    await phase["inspectParty"]();
    const party = ui.handlers[UiMode.PARTY] as PartyUiHandler;
    // Private reward menus bind the local owner independently of activePlayerIndex.
    party.setCursor(game.scene.getPlayerParty(1).indexOf(p));
    party.showOptions();
    expect(party["options"]).toContain(PartyOption.CHANGE_TRIM);
    const before = phase["digest"]();
    expect(party["processActionButtonForOptions"](PartyOption.CHANGE_TRIM)).toBe(true);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.OPTION_SELECT));
    const options = ui.handlers[UiMode.OPTION_SELECT] as BaseOptionSelectUiHandler;
    options.processInput(Button.CANCEL);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.PARTY));
    expect(phase["digest"]()).toBe(before);
  });

  it("retains the shared fallback when the lobby lacks the forms capability", () => {
    vi.spyOn(game.scene.uiInputs, "privateRewardFormsEnabled", "get").mockReturnValue(false);
    start();
    const p = addPokemon(1, SpeciesId.FURFROU);
    equip(p, FormChangeItem.FASHION_CASE);
    expect(phase.canEditForms).toBe(false);
    expect(controller.review(1, { kind: "select-form", revision: 0, pokemonId: p.id, item: FormChangeItem.FASHION_CASE, formIndex: 1 }).accepted).toBe(false);
    const type = new FormChangeItemModifierType(FormChangeItem.CHARIZARDITE_X);
    expect(phase["simple"](type.newModifier(addPokemon(1, SpeciesId.CHARIZARD))!)).toBe(false);
  });

  it("commits reversible pen-pal species swaps only for the owner and offers YES only once", async () => {
    vi.spyOn(game.scene.uiInputs, "privateRewardPenPalFormsEnabled", "get").mockReturnValue(true);
    const p = addPokemon(1, SpeciesId.RIOLU);
    p.penPal = { student: "Mia", hiddenMew: true };
    p.friendship = 255;
    const action = { kind: "pen-pal-form", revision: 0, pokemonId: p.id, reveal: true } as const;
    expect(controller.review(0, action).accepted).toBe(false);
    expect(controller.review(1, action).accepted).toBe(true);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(1, action);
    expect(p.species.speciesId).toBe(SpeciesId.RIOLU);
    expect(controller.review(1, action).accepted).toBe(false);
    expect(phase["sessions"][1].progression[0]?.kind).toBe("pen-pal");
    await controller.apply(1, { kind: "progress", revision: 1, pokemonId: p.id });
    expect(p.species.speciesId).toBe(SpeciesId.MEW);
    expect(phase["sessions"][1].progression[0]).toMatchObject({ kind: "move", moveId: MoveId.YES });
    await drain(1);
    await controller.apply(1, { ...action, revision: phase["sessions"][1].revision, reveal: false });
    await drain(1);
    expect(p.species.speciesId).toBe(SpeciesId.RIOLU);
    p.friendship = 150;
    await controller.apply(1, { ...action, revision: phase["sessions"][1].revision });
    await controller.apply(1, { kind: "progress", revision: phase["sessions"][1].revision, pokemonId: p.id });
    expect(p.species.speciesId).toBe(SpeciesId.MEW);
    expect(phase["sessions"][1].progression).toHaveLength(0);
    expect(queue).not.toHaveBeenCalled();
  });

  it("hides pen-pal controls without relay support, then keeps Reveal alongside Mega activation", async () => {
    const p = addPokemon(1, SpeciesId.LUCARIO);
    p.penPal = { student: "Mia", hiddenMew: true };
    p.friendship = 255;
    const stone = equip(p, FormChangeItem.LUCARIONITE);
    stone.active = false;
    await phase["inspectParty"]();
    const party = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    party.setCursor(game.scene.getPlayerParty(1).indexOf(p));
    party.showOptions();
    expect(party["options"]).not.toContain(PartyOption.REVEAL);
    expect(controller.review(1, { kind: "pen-pal-form", revision: 0, pokemonId: p.id, reveal: true }).accepted).toBe(false);
    vi.spyOn(game.scene.uiInputs, "privateRewardPenPalFormsEnabled", "get").mockReturnValue(true);
    party.clearOptions();
    party.showOptions();
    expect(party["options"]).toContain(PartyOption.REVEAL);
    expect(party["options"].some(option => option >= PartyOption.FORM_CHANGE_ITEM && option < PartyOption.Z_CRYSTAL)).toBe(true);
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    expect(party["processActionButtonForOptions"](PartyOption.REVEAL)).toBe(true);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ kind: "pen-pal-form", pokemonId: p.id, reveal: true })));
  });

  it("returns from Mew as ordinary Lucario with the stone ready to reactivate", async () => {
    const p = addPokemon(1, SpeciesId.LUCARIO, "mega");
    p.penPal = { student: "Mia", hiddenMew: true };
    p.friendship = 255;
    const stone = equip(p, FormChangeItem.LUCARIONITE);
    stone.active = true;
    await p.revealPenPalMew();
    expect(stone.active).toBe(false);
    await p.changePenPalForm(false);
    expect(p.species.speciesId).toBe(SpeciesId.LUCARIO);
    expect(p.formIndex).toBe(0);
    expect(p.getHeldItems()).toContain(stone);
    await controller.apply(1, { kind: "set-form-item", revision: 0, pokemonId: p.id, item: FormChangeItem.LUCARIONITE, active: true });
    await drain(1);
    expect(p.getFormKey()).toBe("mega");
  });

  it("resets Terastallization when Mega Evolving", async () => {
    const p = addPokemon(1, SpeciesId.CHARIZARD);
    p.isTerastallized = true;
    const item = equip(p, FormChangeItem.CHARIZARDITE_X);
    item.active = false;
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(1, { kind: "set-form-item", revision: 0, pokemonId: p.id, item: FormChangeItem.CHARIZARDITE_X, active: true });
    await drain(1);
    expect(p.isTerastallized).toBe(false);
    expect(p.getFormKey()).toBe("mega-x");
    expect(queue).not.toHaveBeenCalled();
  });

  it("keeps a fusion donor's Tera reversion in the private progression queue", async () => {
    const p = addPokemon(1, SpeciesId.CHARIZARD);
    p.fusionSpecies = getPokemonSpecies(SpeciesId.OGERPON);
    p.fusionFormIndex = p.fusionSpecies.forms.findIndex(f => f.formKey === "teal-mask-tera");
    expect(p.fusionFormIndex).toBeGreaterThanOrEqual(0);
    p.isTerastallized = true;
    const item = equip(p, FormChangeItem.CHARIZARDITE_X);
    item.active = false;
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await controller.apply(1, { kind: "set-form-item", revision: 0, pokemonId: p.id, item: FormChangeItem.CHARIZARDITE_X, active: true });
    await drain(1);
    expect(p.isTerastallized).toBe(false);
    expect(p.getFusionFormKey()).toBe("teal-mask");
    expect(queue).not.toHaveBeenCalled();
  });

  it("ignores a form-selector callback after a private-menu interruption", async () => {
    const p = addPokemon(1, SpeciesId.FURFROU);
    equip(p, FormChangeItem.FASHION_CASE);
    await phase["inspectParty"]();
    const party = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    party.setCursor(1);
    party.showOptions();
    party["processActionButtonForOptions"](PartyOption.CHANGE_TRIM);
    await vi.waitFor(() => expect(game.scene.ui.getMode()).toBe(UiMode.OPTION_SELECT));
    const menu = game.scene.ui.handlers[UiMode.OPTION_SELECT] as BaseOptionSelectUiHandler;
    const handler = menu["config"]!.options[1].handler;
    const submit = vi.spyOn(game.scene.uiInputs, "submitPrivateReward").mockImplementation(() => {});
    const revert = vi.spyOn(game.scene.ui, "revertMode");
    phase.locked = true;
    handler();
    expect(submit).not.toHaveBeenCalled();
    expect(revert).not.toHaveBeenCalled();
    expect(p.formIndex).toBe(0);
  });
});
