import { FieldSpritePipeline } from "#app/pipelines/field-sprite";
import { SpritePipeline } from "#app/pipelines/sprite";
import { modifierTypes } from "#data/data-lists";
import { getTypeRgb } from "#data/type";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { JingleBellModifier } from "#modifiers/modifier";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Jolly Pokemon rendering", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let pipeline: SpritePipeline;
  const tera = {};
  const snow = {};
  const ice = getTypeRgb(PokemonType.ICE).map(c => c / 255);

  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    game.scene.newBattle();
    vi.spyOn(FieldSpritePipeline.prototype, "onBind").mockImplementation(() => {});
    pipeline = Object.create(SpritePipeline.prototype);
    Object.assign(pipeline, {
      game: { getTime: () => 0, textures: { get: (key: string) => ({ source: [{ glTexture: key === "snow" ? snow : tera }] }) } },
      set1f: vi.fn().mockReturnThis(), set2f: vi.fn().mockReturnThis(),
      set3fv: vi.fn().mockReturnThis(), set4fv: vi.fn().mockReturnThis(),
      set4iv: vi.fn().mockReturnThis(), setBoolean: vi.fn().mockReturnThis(),
      bindTexture: vi.fn(),
    });
  });

  function pokemon() {
    const p = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    game.scene.getPlayerParty(0).push(p);
    return p;
  }

  function bind(parent?: Pokemon, data = {}) {
    pipeline.onBind({
      parentContainer: parent ?? { x: 0, y: 0, scale: 1 },
      pipelineData: { tone: [0, 0, 0, 0], ignoreFieldPos: true, ...data },
      width: 16, height: 16, originY: 1, x: 0, y: 0,
      frame: { width: 16, height: 16, x: 0, u0: 0, v0: 0 },
      texture: { source: [{ width: 16, height: 16 }] },
    } as unknown as Phaser.GameObjects.Sprite);
    return vi.mocked(pipeline.set3fv).mock.calls.findLast(call => call[0] === "jollyColor")![1];
  }

  it("uses the Ice Tera color and a separate snow sampler", () => {
    const p = pokemon();
    p.jolly = true;
    expect(bind(p)).toEqual(ice);
    expect(pipeline.bindTexture).toHaveBeenCalledWith(tera, 1);
    expect(pipeline.bindTexture).toHaveBeenCalledWith(snow, 2);
  });

  it("tracks a Jingle Bell being equipped and removed without stale pipeline data", () => {
    const p = pokemon();
    const bell = new JingleBellModifier(modifierTypes.JINGLE_BELL(), p.id);
    expect(bind(p)).toEqual([0, 0, 0]);
    game.scene.getPlayerModifiers(0).push(bell);
    expect(bind(p)).toEqual(ice);
    game.scene.getPlayerModifiers(0).splice(game.scene.getPlayerModifiers(0).indexOf(bell), 1);
    expect(bind(p)).toEqual([0, 0, 0]);
  });

  it("respects Haunted priority and does not leak into ordinary or UI sprites", () => {
    const p = pokemon();
    p.jolly = true;
    expect(bind(p)).toEqual(ice);
    expect(bind()).toEqual([0, 0, 0]);
    p.haunted = true;
    expect(bind(p)).toEqual([0, 0, 0]);
    p.haunted = false;
    p.jolly = false;
    expect(bind(p)).toEqual([0, 0, 0]);
  });

  it("preserves crystal and Tera uniforms when also Jolly", () => {
    const p = pokemon();
    p.jolly = true;
    p.crystalized = true;
    const fire = getTypeRgb(PokemonType.FIRE);
    expect(bind(p, { isTerastallized: true, teraColor: fire })).toEqual(ice);
    expect(pipeline.set3fv).toHaveBeenCalledWith("teraColor", fire.map(c => c / 255));
    expect(pipeline.set3fv).toHaveBeenCalledWith("crystalColor", p.getCrystalColor().map(c => c / 255));
  });

  it("clears the Jolly uniform at the start of a frame", () => {
    pipeline.onPreRender();
    expect(pipeline.set3fv).toHaveBeenCalledWith("jollyColor", [0, 0, 0]);
  });
});
