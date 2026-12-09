import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { GameManager } from "#test/framework/game-manager";
import { EnemyBattleInfo } from "#ui/battle-info/enemy-battle-info";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { readFileSync } from "node:fs";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

describe("Boss caught-icon layout", () => {
  let phaser: Phaser.Game;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });

  it("moves all three player icons together when entering and leaving boss layout", async () => {
    const game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.newBattle();
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MAGIKARP), 5, TrainerSlot.NONE);
    const info = new EnemyBattleInfo();
    const icons = [info["ownedIcon"], info["guestOwnedIcon"], info["guest2OwnedIcon"]];
    // Sprite setters are mocked in headless tests; seed coordinates directly for the layout transition.
    icons.forEach((icon, index) => { icon.x = -124 + index * 8; });
    const initial = icons.map(icon => icon.x);
    enemy.bossSegments = 3;
    info.updateBossSegments(enemy);
    expect(icons.map(icon => icon.x)).toEqual(initial.map(x => x - 48));
    expect(icons[2].x - icons[0].x).toBe(16);
    info.updateBossSegments(enemy);
    expect(icons.map(icon => icon.x)).toEqual(initial.map(x => x - 48));
    enemy.bossSegments = 0;
    info.updateBossSegments(enemy);
    expect(icons.map(icon => icon.x)).toEqual(initial);
    info.destroy();
  });
});

describe("Summary touch control visibility", () => {
  it.each(["SUMMARY", "COMMAND", "FIGHT", "BAG", "MODIFIER_SELECT", "PARTY"])(
    "shows C in supported screens and hides it in Party (%s)", mode => {
      const style = document.createElement("style");
      style.textContent = readFileSync("index.css", "utf8");
      document.head.append(style);
      // Use the actual CSS selector against an isolated touch-control element.
      const rules = [...style.sheet!.cssRules] as CSSStyleRule[];
      const hideRule = rules.find(rule => rule.selectorText?.endsWith("#apadStats") && rule.style.display === "none")!;
      const controls = document.createElement("div");
      controls.id = "touchControls";
      controls.dataset.uiMode = mode;
      const button = document.createElement("div");
      button.id = "apadStats";
      controls.append(button);
      try {
        expect(hideRule).toBeDefined();
        expect(button.matches(hideRule.selectorText)).toBe(mode === "PARTY");
      } finally {
        style.remove();
      }
    },
  );
});
