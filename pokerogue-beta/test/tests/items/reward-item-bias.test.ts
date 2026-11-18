import { modifierTypes } from "#data/data-lists";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { applyThreadMatchPreference, DestinyKnotModifierType, getPlayerModifierTypeOptions,
  type ModifierTypeGenerator, regenerateModifierPoolThresholds, TmModifierType, WeightedModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import * as common from "#utils/common";
import { storeRewardInBag } from "#utils/item-bag";
import { getModifierPoolForType } from "#utils/modifier-utils";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { getUnmatchedThreadColors } from "#utils/soul-bond";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Inventory-aware reward generation", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  const party = (owner: 0 | 1 | 2 = 0) => game.scene.getPlayerParty(owner);
  const thread = (color: "red" | "blue") => {
    const type = new DestinyKnotModifierType(color);
    type.id = "DESTINY_KNOT";
    type.setTier(ModifierTier.GREAT);
    return type;
  };

  beforeAll(() => { phaserGame = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.newBattle();
    for (const owner of [0, 1, 2] as const) {
      party(owner).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 50));
    }
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  it.each([0, 1])("biases a rolled thread toward a teammate's unmatched bag thread only on coin flip %i", roll => {
    expect(storeRewardInBag(1, thread("red"))).toBe(true);
    const original = thread("blue");
    const rng = vi.spyOn(common, "randSeedInt").mockReturnValue(roll);
    const result = applyThreadMatchPreference(party(2), original) as DestinyKnotModifierType;
    expect(result.color).toBe(roll === 0 ? "red" : "blue");
    expect(result.id).toBe(original.id);
    expect(result.tier).toBe(original.tier);
    expect(rng).toHaveBeenCalledWith(2);
  });

  it("includes equipped threads, excludes completed pairs, and keeps opposing teams separate", () => {
    const equipped = thread("red").newModifier(party(1)[0]);
    game.scene.getPlayerModifiers(1).push(equipped);
    expect(getUnmatchedThreadColors(party(2))).toEqual(["red"]);
    expect(storeRewardInBag(0, thread("red"))).toBe(true);
    expect(getUnmatchedThreadColors(party(2))).toEqual([]);
    expect(storeRewardInBag(1, thread("blue"))).toBe(true);
    party(1).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 50));
    game.scene.twoPlayerVsMode = true;
    expect(getUnmatchedThreadColors(party(2))).toEqual([]);
    expect(getUnmatchedThreadColors(party(1))).toEqual(["red", "blue"]);
  });

  it("does not roll a matching coin without an eligible match or alter restored thread colours", () => {
    const original = thread("blue");
    const rng = vi.spyOn(common, "randSeedInt");
    expect(applyThreadMatchPreference(party(), original)).toBe(original);
    expect(rng).not.toHaveBeenCalled();
    expect(storeRewardInBag(1, thread("red"))).toBe(true);
    const generator = modifierTypes.DESTINY_KNOT() as ModifierTypeGenerator;
    expect((generator.generateType(party(), ["blue"]) as DestinyKnotModifierType).color).toBe("blue");
    expect(rng).not.toHaveBeenCalled();
  });

  it("applies matching to actual reward rolls without changing rarity", () => {
    expect(storeRewardInBag(1, thread("red"))).toBe(true);
    const pool = getModifierPoolForType(ModifierPoolType.PLAYER);
    const previous = pool[ModifierTier.GREAT];
    const entry = new WeightedModifierType(modifierTypes.DESTINY_KNOT, 1);
    entry.setTier(ModifierTier.GREAT);
    pool[ModifierTier.GREAT] = [entry];
    try {
      regenerateModifierPoolThresholds(party(), ModifierPoolType.PLAYER, 0, 0);
      vi.spyOn(common, "randSeedInt").mockReturnValue(0);
      const choices = getPlayerModifierTypeOptions(1, party(), undefined, {
        forcedModifierTier: ModifierTier.GREAT, fillRemaining: true, allowLuckUpgrades: false, allowBonusRewards: false,
      });
      expect(choices[0].type).toMatchObject({ id: "DESTINY_KNOT", color: "red", tier: ModifierTier.GREAT });
    } finally {
      pool[ModifierTier.GREAT] = previous;
    }
  });

  it("excludes only the reward owner's stored TMs and restores eligibility after consumption", () => {
    for (const owner of [0, 1, 2] as const) {
      vi.spyOn(party(owner)[0], "getCompatibleTms").mockReturnValue([MoveId.SWORDS_DANCE]);
    }
    const generator = modifierTypes.TM_GREAT() as ModifierTypeGenerator;
    expect(storeRewardInBag(1, new TmModifierType(MoveId.SWORDS_DANCE))).toBe(true);
    expect(generator.generateType(party(1))).toBeNull();
    expect(generator.generateType(party(0))).toMatchObject({ moveId: MoveId.SWORDS_DANCE });
    expect(generator.generateType(party(2))).toMatchObject({ moveId: MoveId.SWORDS_DANCE });
    expect(generator.generateType(party(1), [MoveId.SWORDS_DANCE])).toMatchObject({ moveId: MoveId.SWORDS_DANCE });
    game.scene.getPlayerBagTms(1)[0].quantity = 0;
    expect(generator.generateType(party(1))).toMatchObject({ moveId: MoveId.SWORDS_DANCE });
  });
});
