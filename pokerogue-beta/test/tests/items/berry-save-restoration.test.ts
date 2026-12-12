import { Battle } from "#app/battle";
import { modifierTypes } from "#data/data-lists";
import { isDamageReductionBerryType } from "#data/berry";
import { BerryType } from "#enums/berry-type";
import { BattleType } from "#enums/battle-type";
import { SpeciesId } from "#enums/species-id";
import { BerryModifier, TypeGemModifier } from "#modifiers/modifier";
import { ModifierTypeGenerator } from "#modifiers/modifier-type";
import { generateModifierType } from "#mystery-encounters/encounter-phase-utils";
import { ModifierData } from "#system/modifier-data";
import { SettingKeys, isSettingEnabled } from "#system/settings";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Saved berries with resist-berry drops disabled", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let originalSettings: string | null;

  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    originalSettings = localStorage.getItem("settings");
    game = new GameManager(phaser);
    await game.runToTitle();
    localStorage.setItem("settings", JSON.stringify({ [SettingKeys.Item_Set_Resist_Berries]: 0 }));
    Object.defineProperty(localStorage, "settings", { value: true, configurable: true });
    expect(isSettingEnabled(SettingKeys.Item_Set_Resist_Berries)).toBe(false);
    const holder = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.WIGGLYTUFF), 50);
    vi.spyOn(game.scene, "getPokemonById").mockReturnValue(holder);
  });
  afterEach(() => {
    Reflect.deleteProperty(localStorage, "settings");
    if (originalSettings === null) localStorage.removeItem("settings");
    else localStorage.setItem("settings", originalSettings);
  });

  const savedBerry = (berryType: BerryType, player = false) => new ModifierData({
    typeId: "BERRY", typePregenArgs: [berryType], args: [123, berryType],
    stackCount: 1, className: "BerryModifier",
  }, player);

  const resistBerries = Object.values(BerryType).filter(
    (berry): berry is BerryType => typeof berry === "number" && isDamageReductionBerryType(berry),
  );
  it.each(resistBerries)("restores held and bag berry %s without enabling new drops", berryType => {
    for (const player of [false, true]) {
      const data = savedBerry(berryType, player);
      const restored = data.toModifier(BerryModifier)!;
      expect(restored).toBeInstanceOf(BerryModifier);
      expect(restored.type?.id).toBe("BERRY");
      expect(restored.getArgs()).toEqual(data.args);
      expect(restored.stackCount).toBe(1);
      const bagData = new ModifierData({ ...data, args: [-1, berryType] }, player);
      expect(bagData.toModifier(BerryModifier)?.type?.id).toBe("BERRY");
    }
    expect(generateModifierType(modifierTypes.BERRY, [berryType])).toBeNull();
  });

  it("restores the reported wave-82 enemy inventory and builds its multiplayer checkpoint", () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.currentBattle = new Battle(game.scene.gameMode, { waveIndex: 82, battleType: BattleType.WILD, double: true });
    // Only item identities from the report are needed to reproduce the failed checkpoint.
    const berries = [BerryType.LEPPA, BerryType.LEPPA, BerryType.BABIRI, BerryType.LANSAT, BerryType.LUM];
    game.scene.enemyModifiers = berries.map(berry => savedBerry(berry).toModifier(BerryModifier)!);
    const gem = new ModifierData({ typeId: "TYPE_GEM", typePregenArgs: [12], args: [456, 12, 30],
      stackCount: 1, className: "TypeGemModifier" }, false).toModifier(TypeGemModifier)!;
    game.scene.enemyModifiers.splice(1, 0, gem);
    const checkpoint = game.scene.getTwoPlayerDebugStateCheckpoint();
    expect(checkpoint?.summary.enemyModifiers).toHaveLength(6);
    expect(game.scene.enemyModifiers.every(modifier => modifier.type != null)).toBe(true);
  });

  it("does not construct an invalid modifier when its type cannot be reconstructed", () => {
    vi.spyOn(ModifierTypeGenerator.prototype, "generateType").mockReturnValue(null);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(savedBerry(BerryType.BABIRI).toModifier(BerryModifier)).toBeNull();
    expect(warning).toHaveBeenCalled();
  });
});
