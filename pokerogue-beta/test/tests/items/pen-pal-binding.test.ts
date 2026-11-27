import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { BaseStatModifier, PenPalLetterModifier, PokemonHeldItemModifier, TurnHealModifier } from "#modifiers/modifier";
import type { ModifierTypeGenerator } from "#modifiers/modifier-type";
import { ModifierData } from "#system/modifier-data";
import { GameManager } from "#test/framework/game-manager";
import { depositBagItem } from "#utils/item-bag";
import { getModifierType } from "#utils/modifier-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pen-pal gift binding", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SHUCKLE)
      .enemyMoveset(MoveId.SPLASH)
      .moveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.RIOLU, SpeciesId.PICHU);
  });

  function leftovers(gift = false, count = 1, slot = 0) {
    const pokemon = game.scene.getPlayerParty()[slot];
    const type = modifierTypes.LEFTOVERS().withIdFromFunc(modifierTypes.LEFTOVERS);
    const item = type.newModifier(pokemon) as TurnHealModifier;
    item.stackCount = count;
    if (gift) {
      item.penPalGift = "Oliver";
      item.isTransferable = false;
    }
    return item;
  }

  it("keeps gifts separate and shares the normal holder cap", () => {
    const normal = leftovers(false, 2);
    const gift = leftovers(true);
    const items = game.scene.getPlayerModifiers();
    expect(normal.add(items, false)).toBe(true);
    expect(gift.add(items, false)).toBe(true);
    expect(normal.match(gift)).toBe(false);
    expect(normal.isTransferable).toBe(true);
    expect(gift.getMaxStackCount()).toBe(2);
    expect(gift.incrementStack(1, false)).toBe(true);
    expect(normal.incrementStack(1, false)).toBe(false);
    expect(leftovers().add(items, false)).toBe(false);
    expect(items.filter(m => m instanceof TurnHealModifier)).toHaveLength(2);
  });

  it("rejects oversized new gift stacks", () => {
    const normal = leftovers(false, 3);
    normal.add(game.scene.getPlayerModifiers(), false);
    expect(leftovers(true, 2).add(game.scene.getPlayerModifiers(), false)).toBe(false);
  });

  it("restores bound gifts without changing ordinary copies", () => {
    const gift = leftovers(true);
    const restored = new ModifierData(JSON.parse(JSON.stringify(new ModifierData(gift, true))), true).toModifier(
      TurnHealModifier,
    ) as TurnHealModifier;
    expect(restored.penPalGift).toBe("Oliver");
    expect(restored.isTransferable).toBe(false);
    expect(restored.match(leftovers())).toBe(false);
  });

  it("blocks bagging, discarding, and theft of a gift", () => {
    const gift = leftovers(true);
    gift.add(game.scene.getPlayerModifiers(), false);
    const pokemon = game.scene.getPlayerParty()[0];
    expect(depositBagItem(0, pokemon, gift, 1)).toBe(false);
    expect(game.scene.tryDiscardHeldItemModifier(gift)).toBe(false);
    expect(game.scene.tryTransferHeldItemModifier(gift, game.field.getEnemyPokemon(), false)).toBe(false);
    expect(gift.stackCount).toBe(1);
  });

  it("can transfer an ordinary copy onto a recipient with a gift without unlocking the gift", () => {
    const gift = leftovers(true);
    const normal = leftovers(false, 1, 1);
    gift.add(game.scene.getPlayerModifiers(), false);
    normal.add(game.scene.getPlayerModifiers(), false);
    const pokemon = game.scene.getPlayerParty()[0];
    expect(game.scene.canTransferHeldItemModifier(normal, pokemon)).toBe(true);
    expect(game.scene.tryTransferHeldItemModifier(normal, pokemon, false, 1, true)).toBe(true);
    expect(pokemon.getHeldItems().filter(m => m instanceof TurnHealModifier)).toHaveLength(2);
    expect(gift.isTransferable).toBe(false);
    const ordinary = pokemon.getHeldItems().find(m => m instanceof TurnHealModifier && !m.penPalGift)!;
    expect(ordinary.isTransferable).toBe(true);
  });

  it("applies mixed vitamin stacks once with the combined count", () => {
    const pokemon = game.scene.getPlayerParty()[0];
    pokemon.ivs[Stat.ATK] = 31;
    const type = modifierTypes.BASE_STAT_BOOSTER().generateType([pokemon], [Stat.ATK])!;
    const ordinary = type.newModifier(pokemon) as BaseStatModifier;
    const gift = type.newModifier(pokemon) as BaseStatModifier;
    gift.penPalGift = "Leo";
    ordinary.stackCount = 3;
    gift.stackCount = 2;
    ordinary.add(game.scene.getPlayerModifiers(), false);
    gift.add(game.scene.getPlayerModifiers(), false);
    const stats = [100, 100, 100, 100, 100, 100];
    game.scene.applyModifiersForPokemon(BaseStatModifier, pokemon, pokemon, stats);
    expect(stats[Stat.ATK]).toBe(150);
    expect(ordinary.stackCount).toBe(3);
    expect(gift.stackCount).toBe(2);
  });

  it("queues only one heal for ordinary and gifted Leftovers", () => {
    const ordinary = leftovers(false, 2);
    const gift = leftovers(true, 1);
    ordinary.add(game.scene.getPlayerModifiers(), false);
    gift.add(game.scene.getPlayerModifiers(), false);
    const pokemon = game.scene.getPlayerParty()[0];
    pokemon.hp = 1;
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    game.scene.applyModifiersForPokemon(TurnHealModifier, pokemon, pokemon);
    expect(queue.mock.calls.filter(call => call[0] === "PokemonHealPhase")).toHaveLength(1);
  });

  it("persists a student's letter and pending delivery without sharing state", () => {
    const pokemon = game.scene.getPlayerParty()[0];
    const type = (getModifierType(modifierTypes.PEN_PAL_LETTER) as ModifierTypeGenerator).generateType(
      [pokemon],
      ["Sophie"],
    )!;
    const letter = type.newModifier(pokemon) as PenPalLetterModifier;
    letter.delivery = { category: "premium", typeId: "LEFTOVERS", victories: 17 };
    const saved = new ModifierData(letter, true);
    const restored = new ModifierData(JSON.parse(JSON.stringify(saved)), true).toModifier(PenPalLetterModifier)!;
    expect(restored).toBeInstanceOf(PenPalLetterModifier);
    expect(restored).toMatchObject({
      student: "Sophie",
      isTransferable: false,
      type: { iconImage: "pen_sophie_letter", id: "PEN_PAL_LETTER" },
    });
    expect(restored.type.name).toBe("Pen Pal: Sophie");
    expect(restored).toBeInstanceOf(PokemonHeldItemModifier);
    expect((restored as PenPalLetterModifier).delivery).toEqual(letter.delivery);
    letter.delivery.victories = 18;
    expect((restored as PenPalLetterModifier).delivery?.victories).toBe(17);
  });
});
