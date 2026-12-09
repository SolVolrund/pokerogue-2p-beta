import { timedEventManager } from "#app/global-event-manager";
import { globalManifest, initializeManifest } from "#app/global-manifest";
import { SceneBase } from "#app/scene-base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("Scene asset paths", () => {
  let scene: SceneBase;
  let load: { image: ReturnType<typeof vi.fn>; spritesheet: ReturnType<typeof vi.fn>; atlas: ReturnType<typeof vi.fn> };
  let previousManifest: typeof globalManifest;

  beforeEach(() => {
    previousManifest = globalManifest;
    initializeManifest(undefined);
    vi.spyOn(timedEventManager, "getEventImageReplacement").mockReturnValue(null);
    scene = new SceneBase();
    load = { image: vi.fn(), spritesheet: vi.fn(), atlas: vi.fn() };
    Object.assign(scene, { load });
  });

  afterEach(() => {
    initializeManifest(previousManifest);
  });

  it.each(["logo", "logo_fake", "snow"])("loads %s without a doubled slash or cache manifest", key => {
    expect(scene.loadImage(key, "")).toBe(scene);
    expect(load.image).toHaveBeenCalledExactlyOnceWith(key, `images/${key}.png`);
  });

  it("uses the canonical root path for cache manifest lookups", () => {
    initializeManifest({ "/images/logo.png": "123" });
    scene.loadImage("logo", "");
    expect(load.image).toHaveBeenCalledExactlyOnceWith("logo", "images/logo.png?t=123");
  });

  it("preserves custom filenames and nested directories", () => {
    scene.loadImage("custom", "", "custom-name.png");
    scene.loadImage("trainer", "trainer/back", "trainer-name.png");
    expect(load.image.mock.calls).toEqual([
      ["custom", "images/custom-name.png"],
      ["trainer", "images/trainer/back/trainer-name.png"],
    ]);
  });

  it("preserves UI legacy loading and its opt-out", () => {
    scene.loadImage("cursor", "ui");
    scene.loadImage("icon", "ui", "icon.png", { legacy: false });
    expect(load.image.mock.calls).toEqual([
      ["cursor", "images/ui/cursor.png"],
      ["cursor_legacy", "images/ui/legacy/cursor.png"],
      ["icon", "images/ui/icon.png"],
    ]);
  });

  it("keeps seasonal image replacements under their original texture key", () => {
    vi.mocked(timedEventManager.getEventImageReplacement).mockReturnValue("seasonal-logo");
    scene.loadImage("logo", "");
    expect(load.image).toHaveBeenCalledExactlyOnceWith("logo", "images/events/seasonal-logo.png");
  });

  it("loads root spritesheets without a doubled slash", () => {
    scene.loadSpritesheet("animation", "", 16);
    expect(load.spritesheet).toHaveBeenCalledExactlyOnceWith("animation", "images/animation.png", {
      frameWidth: 16, frameHeight: 16,
    });
  });

  it("preserves UI spritesheet paths and frame dimensions", () => {
    scene.loadSpritesheet("animation", "ui", 16, "frames.png");
    expect(load.spritesheet.mock.calls).toEqual([
      ["animation", "images/ui/frames.png", { frameWidth: 16, frameHeight: 16 }],
      ["animation_legacy", "images/ui/legacy/frames.png", { frameWidth: 16, frameHeight: 16 }],
    ]);
  });

  it("retains the existing root atlas paths", () => {
    scene.loadAtlas("atlas", "");
    expect(load.atlas).toHaveBeenCalledExactlyOnceWith("atlas", "images/atlas.png", "images/atlas.json");
  });
});
