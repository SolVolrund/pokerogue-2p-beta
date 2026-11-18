import {
  getPokemonAccessories,
  getPokemonAccessoryFrameSize,
  getPokemonAccessorySlots,
  loadPokemonAccessoryAnchors,
  type PokemonAccessoryOutfitItem,
} from "#data/pokemon-accessory-anchors";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import type { StarterAttributes } from "#types/save-data";
import type { OptionSelectConfig } from "#ui/base-option-select-ui-handler";
import { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Accessory mirroring", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  const speciesId = SpeciesId.CHARMANDER;
  const makeOutfit = (): PokemonAccessoryOutfitItem => ({
    accessoryId: getPokemonAccessories()[0].id,
    slot: getPokemonAccessorySlots(speciesId, "front")[0].id,
    speciesId,
    side: "front",
    layer: "front",
    scaleX: 1.25,
    scaleY: 0.8,
    offsetX: 3,
    offsetY: -2,
    rotation: 15,
  });

  beforeAll(async () => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    await loadPokemonAccessoryAnchors();
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
  });

  it.each(["front", "back"] as const)("mirrors the %s preview and battle sprite without moving its anchor", side => {
    const item = { ...makeOutfit(), side, slot: getPokemonAccessorySlots(speciesId, side)[0].id };
    const sprite = {
      setTexture: vi.fn().mockReturnThis(), setCrop: vi.fn().mockReturnThis(),
      setScale: vi.fn().mockReturnThis(), setOrigin: vi.fn().mockReturnThis(),
      setPosition: vi.fn().mockReturnThis(), setRotation: vi.fn().mockReturnThis(),
      setVisible: vi.fn().mockReturnThis(),
    };
    const sprites = [sprite as unknown as Phaser.GameObjects.Image];
    const preview = Object.create(StarterSelectUiHandler.prototype) as StarterSelectUiHandler;
    preview["pokemonSprite"] = { x: 100, y: 80, frame: { name: "0001.png" } } as Phaser.GameObjects.Sprite;
    vi.spyOn(preview as any, "ensureAccessoryTextureFrame").mockReturnValue("test-accessory");
    const pokemon = Object.create(Pokemon.prototype) as Pokemon;
    vi.spyOn(pokemon as any, "ensureAccessoryTextureFrame").mockReturnValue("test-accessory");
    const renderers = [
      (outfit: PokemonAccessoryOutfitItem) => preview["updateAccessoryPreviewLayer"](sprites, [outfit], speciesId, side),
      (outfit: PokemonAccessoryOutfitItem) => pokemon["updateAccessoryOutfitLayer"](
        sprites, [outfit], speciesId, side, undefined, "0001.png", getPokemonAccessoryFrameSize(speciesId)!,
      ),
    ];
    for (const render of renderers) {
      render(item);
      expect(sprite.setScale).toHaveBeenLastCalledWith(1.25, 0.8);
      const position = sprite.setPosition.mock.lastCall;
      const origin = sprite.setOrigin.mock.lastCall;
      const rotation = sprite.setRotation.mock.lastCall;
      render({ ...item, flipX: true });
      expect(sprite.setScale).toHaveBeenLastCalledWith(-1.25, 0.8);
      expect(sprite.setPosition.mock.lastCall).toEqual(position);
      expect(sprite.setOrigin.mock.lastCall).toEqual(origin);
      expect(sprite.setRotation.mock.lastCall).toEqual(rotation);
      render({ ...item, flipX: false });
      expect(sprite.setScale).toHaveBeenLastCalledWith(1.25, 0.8);
    }
  });

  it("toggles and saves only the selected accessory without changing its adjustments", async () => {
    const scene = game.scene;
    const handler = scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    handler["lastSpecies"] = getPokemonSpecies(speciesId);
    const item = makeOutfit();
    const backItem = { ...item, side: "back" as const };
    const attributes = { accessoryOutfit: [item, backItem] } as StarterAttributes;
    const original = { ...attributes };
    handler["originalStarterPreferences"] = { [speciesId]: original };
    const save = vi.spyOn(scene, "savePlayerStarterPreferences").mockImplementation(() => {});
    const refresh = vi.spyOn(handler as any, "updateAccessoryPreview").mockImplementation(() => {});
    vi.spyOn(scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(scene.ui, "showText").mockImplementation((_text, _delay, callback) => { callback?.(); });
    const menu = vi.spyOn(scene.ui, "setModeWithoutClear").mockResolvedValue();
    handler["showAceDressAdjustOptions"](item.slot, attributes, original, { speciesId, formIndex: 0, label: "Charmander" }, "front");
    await Promise.resolve();
    let options = menu.mock.lastCall![1] as OptionSelectConfig;
    expect(options.options[6].label).toBe("Mirror: Off");
    options.options[6].handler();
    await Promise.resolve();
    expect(original.accessoryOutfit).toContainEqual({ ...item, flipX: true });
    expect(original.accessoryOutfit).toContainEqual(backItem);
    expect(save).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    options = menu.mock.lastCall![1] as OptionSelectConfig;
    expect(options.initialCursor).toBe(6);
    expect(options.options[6].label).toBe("Mirror: On");
    options.options[6].handler();
    await Promise.resolve();
    expect(original.accessoryOutfit).toContainEqual({ ...item, flipX: false });
  });

  it("preserves mirroring through Pokemon save data and restoration", () => {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(speciesId), 5);
    pokemon.accessoryOutfit = [{ ...makeOutfit(), flipX: true }];
    const saved = new PokemonData(pokemon);
    const restoredData = new PokemonData(JSON.parse(JSON.stringify(saved)));
    const restored = restoredData.toPokemon();
    expect(restored.accessoryOutfit).toEqual(pokemon.accessoryOutfit);
    expect(restored.accessoryOutfit[0]).not.toBe(pokemon.accessoryOutfit[0]);
  });
});
