import { speciesDataRegistry } from "#app/global-species-data-registry";
import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { GameManager } from "#test/framework/game-manager";
import type { PokedexPageUiHandler } from "#ui/pokedex-page-ui-handler";
import type { PokedexUiHandler } from "#ui/pokedex-ui-handler";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("UI - Pokedex encounter-only species", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  it.each(["title", "battle"])("opens and resets filters from %s without encounter-only starter data", async entry => {
    if (entry === "battle") {
      await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    } else {
      await game.runToTitle();
    }

    const gameData = game.scene.gameData;
    const progressBefore = structuredClone(gameData.starterData);
    for (const id of [SpeciesId.MISSFIT_TOY, SpeciesId.MECHA_TYRANITAR]) {
      expect(speciesDataRegistry.getSpecies(id)).toBeDefined();
      expect(gameData.starterData[id]).toBeUndefined();
    }

    await game.scene.ui.setOverlayMode(UiMode.POKEDEX);
    const dex = game.scene.ui.getHandler<PokedexUiHandler>();
    dex.resetFilters();
    const ids = dex["filteredPokemonData"].map(data => data.species.speciesId);
    expect(ids).toContain(SpeciesId.BULBASAUR);
    expect(ids).toContain(SpeciesId.VENUSAUR);
    expect(ids).not.toContain(SpeciesId.MISSFIT_TOY);
    expect(ids).not.toContain(SpeciesId.MECHA_TYRANITAR);
    expect(dex["filteredPokemonData"].every(data => Number.isFinite(data.cost))).toBe(true);
    expect(gameData.starterData).toEqual(progressBefore);
  });

  it.each([Button.LEFT, Button.RIGHT])("skips encounter-only species when page navigation wraps (%s)", async button => {
    await game.runToTitle();
    const species = speciesDataRegistry
      .getAllSpecies()
      .filter(candidate => ![SpeciesId.MISSFIT_TOY, SpeciesId.MECHA_TYRANITAR].includes(candidate.speciesId));
    const first = species[0];
    const last = species.at(-1)!;
    const current = button === Button.LEFT ? first : last;
    const expected = button === Button.LEFT ? last : first;
    await game.scene.ui.setOverlayMode(UiMode.POKEDEX_PAGE, current, {});
    const page = game.scene.ui.getHandler<PokedexPageUiHandler>();
    const transition = vi.spyOn(game.scene.ui, "setModeForceTransition").mockResolvedValue();
    page.processInput(button);
    await vi.waitFor(() => {
      expect(transition).toHaveBeenCalledWith(UiMode.POKEDEX_PAGE, expected, expect.any(Object), null);
    });
  });
});
