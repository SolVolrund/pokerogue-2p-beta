import { BattleScene } from "#app/battle-scene";
import { SpeciesId } from "#enums/species-id";
import { variantColorCache, variantData } from "#sprites/variant";
import { SettingKeys } from "#system/settings";
import { GameManager } from "#test/framework/game-manager";
import { getAppRootDir } from "#test/utils/sprite-utils";
import { SummaryUiHandler } from "#ui/summary-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import fs from "node:fs";
import path from "node:path";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("Synchronized sprite settings", () => {
  let game: GameManager;

  beforeAll(async () => {
    game = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
    await game.runToTitle();
    game.scene.experimentalSprites = false;
    await game.scene.initVariantData();
    game.scene.twoPlayerMode = true;
    game.scene.twoPlayerLocalInputSeat = 1;
  });

  it.each([true, false, true, false])("immediately resolves Floette assets after syncing experimental=%s", experimental => {
    const scene = game.scene;
    variantColorCache.staleTestPalette = {};
    expect(scene.applyTwoPlayerSettingsSnapshot({ settings: { [SettingKeys.Sprite_Set]: Number(experimental) } })).toBe(true);
    expect(variantColorCache.staleTestPalette).toBeUndefined();
    expect(variantData["670-red"]).toEqual(experimental ? [0, 1, 1] : [0, 2, 2]);

    const species = getPokemonSpecies(SpeciesId.FLOETTE);
    for (let form = 0; form < 5; form++) {
      for (const variant of [1, 2]) {
        for (const back of [false, true]) {
          const key = species.getSpriteKey(true, form, true, variant, back);
          const atlasPath = species.getSpriteAtlasPath(true, form, true, variant, back);
          const atlas = vi.fn();
          BattleScene.prototype.loadPokemonAtlas.call(
            { experimentalSprites: experimental, load: { atlas } } as unknown as BattleScene,
            key, atlasPath,
          );
          const [, imagePath, jsonPath] = atlas.mock.calls[0];
          for (const file of [imagePath, jsonPath]) {
            expect(fs.existsSync(path.join(getAppRootDir(), "assets", file)), file).toBe(true);
          }
        }
      }
    }
  });

  it.each(["missing", "empty", "valid"])("does not show a stale summary sprite when the requested animation is %s", async state => {
    const key = `summary-sprite-regression-${state}`;
    if (state === "empty") {
      game.scene.anims.create({
        key,
        frames: [],
        frameRate: 10,
      });
    }
    // The headless harness does not load sprite textures, so supply a loaded animation here.
    const getAnimation = state === "valid"
      ? vi.spyOn(game.scene.anims, "get").mockReturnValue({ frames: [{}] } as Phaser.Animations.Animation)
      : undefined;
    const pokemon = {
      getSpriteKey: () => key,
      canGenerateCustomFrontSpriteKey: () => false,
      loadAssets: vi.fn().mockResolvedValue(undefined),
    };
    const sprite = { stop: vi.fn(), setVisible: vi.fn(), setPipelineData: vi.fn(), play: vi.fn() };
    const handler = { pokemon, summaryContainer: { visible: true }, pokemonSprite: sprite };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const playSummary = (SummaryUiHandler.prototype as unknown as {
      playSummaryPokemonSprite(pokemon: unknown): void;
    }).playSummaryPokemonSprite;
    try {
      playSummary.call(handler, pokemon);
      await Promise.resolve();
      if (state === "valid") {
        expect(sprite.play).toHaveBeenCalledWith(key);
        expect(sprite.setVisible).toHaveBeenLastCalledWith(true);
        expect(pokemon.loadAssets).not.toHaveBeenCalled();
      } else {
        expect(pokemon.loadAssets).toHaveBeenCalledOnce();
        expect(sprite.play).not.toHaveBeenCalled();
        expect(sprite.setVisible).toHaveBeenLastCalledWith(false);
        expect(warn).toHaveBeenCalledWith(`Missing or empty summary animation for ${key}`);
        expect(game.scene.anims.exists(key)).toBe(false);
      }
    } finally {
      warn.mockRestore();
      getAnimation?.mockRestore();
      game.scene.anims.remove(key);
    }
  });
});
