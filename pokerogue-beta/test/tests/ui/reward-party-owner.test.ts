import { modifierTypes } from "#data/data-lists";
import { selectOptionThenPokemon, selectPokemonForOption } from "#data/mystery-encounters/utils/encounter-phase-utils";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import type { PartnerPokemonReviveModifierType, PokemonModifierType } from "#modifiers/modifier-type";
import { PokemonHeldItemModifier } from "#modifiers/modifier";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { GameCornerRewardPhase } from "#phases/game-corner-reward-phase";
import { MiningPhase } from "#phases/mining-phase";
import { RevivalBlessingPhase } from "#phases/revival-blessing-phase";
import type { BaseOptionSelectUiHandler } from "#ui/base-option-select-ui-handler";
import { GameManager } from "#test/framework/game-manager";
import { PartyOption, PartyUiMode, type PartyUiHandler } from "#ui/party-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("UI - Reward party ownership", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let phase: SelectModifierPhase;
  let handler: PartyUiHandler;

  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    const scene = game.scene;
    scene.configureTwoPlayerMode(true, 6, false, 3);
    scene.newBattle();
    for (const owner of [0, 1, 2] as const) {
      scene.getPlayerParty(owner).push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 50));
    }
    // P1 and P3 skipped; P2 alone occupies the first battle position.
    scene.setMysteryEncounterBattlePlayerFieldOwners([1]);
    phase = new SelectModifierPhase(0, undefined, undefined, false, 1);
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue(phase);
    handler = scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    await scene.ui.setMode(UiMode.OPTION_SELECT, { options: [{ label: "Cancel", handler: () => true }] });
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    const delayedCall = scene.time.delayedCall.bind(scene.time);
    vi.spyOn(scene.time, "delayedCall").mockImplementation((delay, cb, args, scope) => {
      if (delay !== 100) return delayedCall(delay, cb, args, scope);
      cb.apply(scope, args ?? []);
      return {} as Phaser.Time.TimerEvent;
    });
  });
  afterEach(() => {
    handler.clear();
    game.scene.configureTwoPlayerMode(false);
  });

  it.each([false, true])("keeps P2's recipient and input when battle mapping resets: %s", async resetMapping => {
    const scene = game.scene;
    if (resetMapping) {
      vi.spyOn(phase as any, "getFieldSlotForPlayer").mockImplementation(() => {
        scene.clearMysteryEncounterBattlePlayerFieldOwners();
        return 0;
      });
    }
    const type = modifierTypes.LEFTOVERS() as PokemonModifierType;
    const apply = vi.spyOn(phase as any, "applyModifier");
    vi.spyOn(phase as any, "finishModifierSelection").mockImplementation(() => {});
    phase["openModifierMenu"](type, -1, vi.fn());
    await Promise.resolve();
    expect(scene.ui.getMode()).toBe(UiMode.PARTY);
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    expect(scene.inputOwner).toBe(1);
    scene.clearMysteryEncounterBattlePlayerFieldOwners();
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    handler["selectCallback"]!(0, PartyOption.APPLY);
    await vi.waitFor(() => expect(apply).toHaveBeenCalled());
    expect((apply.mock.calls[0][0] as { pokemonId: number }).pokemonId).toBe(scene.getPlayerParty(1)[0].id);
    expect(scene.getPlayerModifiers(1).some(modifier => modifier instanceof PokemonHeldItemModifier
      && modifier.pokemonId === scene.getPlayerParty(1)[0].id)).toBe(true);
    expect(scene.getPlayerModifiers(0)).toEqual([]);
  });

  it("returns cancellation to P2's reward screen", async () => {
    const scene = game.scene;
    const callback = vi.fn();
    const reset = vi.spyOn(phase as any, "resetModifierSelect");
    phase["openModifierMenu"](modifierTypes.LEFTOVERS() as PokemonModifierType, -1, callback);
    await Promise.resolve();
    scene.clearMysteryEncounterBattlePlayerFieldOwners();
    handler["selectCallback"]!(6, PartyOption.CANCEL);
    await Promise.resolve();
    expect(reset).toHaveBeenCalledWith(callback);
    expect(scene.ui.getMode()).toBe(UiMode.MODIFIER_SELECT);
    expect(scene.inputOwner).toBe(1);
  });

  it("keeps the viewed party separate from the player controlling Check Team", async () => {
    phase["openCheckTeamParty"](2, vi.fn(), 1);
    await Promise.resolve();
    expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(2));
    expect(game.scene.inputOwner).toBe(1);
  });

  it("keeps item transfers tied to P2 after the battle mapping clears", async () => {
    phase["openModifierTransferScreen"](vi.fn());
    await Promise.resolve();
    game.scene.clearMysteryEncounterBattlePlayerFieldOwners();
    expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(1));
    expect(game.scene.inputOwner).toBe(1);
  });

  it("shows the revive target's party while P2 retains control", async () => {
    phase["openPartnerReviveParty"](
      modifierTypes.PARTNER_REVIVE() as PartnerPokemonReviveModifierType, -1, 2, vi.fn(),
    );
    await Promise.resolve();
    expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(2));
    expect(game.scene.inputOwner).toBe(1);
  });

  it("keeps P2 in control when a trade advances to the other player's party", async () => {
    phase["openTradeScreenWithTarget"](1, 2, vi.fn());
    await Promise.resolve();
    expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(1));
    handler["selectCallback"]!(0, PartyOption.SELECT);
    await vi.waitFor(() => {
      expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(2));
      expect(game.scene.inputOwner).toBe(1);
    });
  });

  it("does not retain reward ownership when reopening a normal battle party", () => {
    handler.show([PartyUiMode.CHECK, 0, vi.fn(), undefined, undefined, undefined, undefined, undefined, { playerIndex: 1 }]);
    handler.clear();
    game.scene.clearMysteryEncounterBattlePlayerFieldOwners();
    handler.show([PartyUiMode.CHECK, 0, vi.fn()]);
    expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(0));
    expect(game.scene.inputOwner).toBe(0);
  });

  it("pins Game Corner's item recipient to the prize owner", async () => {
    const corner = new GameCornerRewardPhase(100, 1, false);
    vi.spyOn(corner as any, "getFieldSlotForPlayer").mockImplementation(() => {
      game.scene.clearMysteryEncounterBattlePlayerFieldOwners();
      return 0;
    });
    corner["openModifierMenu"](modifierTypes.LEFTOVERS() as PokemonModifierType, 0);
    await Promise.resolve();
    expect(handler["getParty"]()).toBe(game.scene.getPlayerParty(1));
    expect(game.scene.inputOwner).toBe(1);
  });

  it.each(["game corner", "mining"])("releases only P2's Pokemon for a %s replacement", async source => {
    const scene = game.scene;
    const p1 = scene.getPlayerParty(0)[0];
    const p2 = scene.getPlayerParty(1)[0];
    const replaced = vi.fn(async () => {});
    vi.spyOn(scene.ui, "showText").mockImplementation((_text, _delay, callback) => { callback?.(); });
    const modes = vi.spyOn(scene.ui, "setMode");
    const result = source === "game corner"
      ? new GameCornerRewardPhase(100, 1, false)["promptReleaseForShadowPokemon"]("Reward", async () => {
        await replaced();
        return p2;
      })
      : new MiningPhase(1, false)["promptReleaseForRewardPokemon"]("Reward", replaced, vi.fn());
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.CONFIRM));
    const confirm = modes.mock.calls.find(call => call[0] === UiMode.CONFIRM)!;
    (confirm[1] as () => void)();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.PARTY));
    scene.clearMysteryEncounterBattlePlayerFieldOwners();
    scene.setActivePlayerIndex(0);
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    vi.spyOn(handler, "showText").mockImplementation((_text, _delay, callback) => { callback?.(); });
    handler.doRelease(0);
    await result;
    expect(replaced).toHaveBeenCalledOnce();
    expect(scene.getPlayerParty(0)).toEqual([p1]);
    expect(scene.getPlayerParty(1)).toEqual([]);
  });

  it("pins Revival Blessing to the move user's team", async () => {
    const scene = game.scene;
    const user = scene.getPlayerParty(1)[0];
    const target = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 50);
    target.hp = 0;
    scene.getPlayerParty(1).push(target);
    vi.spyOn(user, "getFieldIndex").mockReturnValue(0);
    const revival = new RevivalBlessingPhase(user);
    vi.spyOn(revival, "end").mockImplementation(() => {});
    revival.start();
    scene.clearMysteryEncounterBattlePlayerFieldOwners();
    scene.setActivePlayerIndex(0);
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    handler["selectCallback"]!(1, PartyOption.APPLY);
    await Promise.resolve();
    expect(target.hp).toBeGreaterThan(0);
    await vi.waitFor(() => expect(revival.end).toHaveBeenCalled());
  });

  it.each([false, true])("pins event selection and its return owner (cancel: %s)", async cancel => {
    const scene = game.scene;
    scene.currentBattle.mysteryEncounter = { setDialogueToken: vi.fn() } as any;
    const selected = vi.fn();
    const result = selectPokemonForOption(selected, undefined, undefined, 1);
    scene.setActivePlayerIndex(0);
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    handler["selectCallback"]!(cancel ? 6 : 0, cancel ? PartyOption.CANCEL : PartyOption.SELECT);
    expect(await result).toBe(!cancel);
    if (cancel) expect(selected).not.toHaveBeenCalled();
    else expect(selected).toHaveBeenCalledWith(scene.getPlayerParty(1)[0]);
    expect(scene.activePlayerIndex).toBe(1);
    expect(scene.inputOwner).toBe(1);
  });

  it("keeps a two-step event choice tied to its original player", async () => {
    const scene = game.scene;
    const result = selectOptionThenPokemon([{ label: "Choose", handler: () => true }], "", undefined, undefined, 1);
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.OPTION_SELECT));
    const options = scene.ui.getHandler<BaseOptionSelectUiHandler>();
    scene.setActivePlayerIndex(0);
    options["config"]!.options[0].handler();
    expect(handler["getParty"]()).toBe(scene.getPlayerParty(1));
    handler["selectCallback"]!(0, PartyOption.SELECT);
    expect(await result).toEqual({ selectedPokemonIndex: 0, selectedOptionIndex: 0 });
    expect(scene.inputOwner).toBe(1);
  });
});
