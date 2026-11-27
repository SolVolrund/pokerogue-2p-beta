import { PostTurnRestoreBerryAbAttr } from "#abilities/ab-attrs";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { BerryModifier, BerryPotModifier, PreserveBerryModifier } from "#modifiers/modifier";
import { BerryModifierType } from "#modifiers/modifier-type";
import { GameManager } from "#test/framework/game-manager";
import { getConsumedHeldItems, getRecycleItemIndex, restoreConsumedHeldItem } from "#utils/battle-held-items";
import { consumeBerryModifier, tryEatBerries } from "#utils/berry-use-utils";
import { getEnumValues } from "#utils/enums";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Items - Pen-pal berries", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .startingLevel(100)
      .enemyLevel(100)
      .criticalHits(false)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .moveset(MoveId.SPLASH)
      .enemyMoveset(MoveId.SPLASH);
  });

  async function addBerry(berryType: BerryType, penPalGift?: string, count = 1): Promise<BerryModifier> {
    const player = game.field.getPlayerPokemon();
    const berry = new BerryModifier(new BerryModifierType(berryType), player.id, berryType, count);
    berry.penPalGift = penPalGift;
    if (penPalGift) {
      berry.isTransferable = false;
    }
    await game.scene.addModifier(berry);
    expect(player.getHeldItems()).toContain(berry);
    return berry;
  }

  it.each([
    { trigger: "damage" as const, giftFirst: true },
    { trigger: "damage" as const, giftFirst: false },
    { trigger: "turn-end" as const, giftFirst: true },
    { trigger: "turn-end" as const, giftFirst: false },
  ])("uses one split Sitrus per $trigger trigger, gift first: $giftFirst", async ({ trigger, giftFirst }) => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const first = await addBerry(BerryType.SITRUS, giftFirst ? "student-a" : undefined);
    const second = await addBerry(BerryType.SITRUS, giftFirst ? undefined : "student-a");
    player.hp = 1;
    const queuePhase = vi.spyOn(game.scene.phaseManager, "unshiftNew");

    expect(tryEatBerries(player, { trigger })).toBe(true);
    expect(queuePhase.mock.calls.filter(([phase]) => phase === "PokemonHealPhase")).toHaveLength(1);
    expect(player.hp).toBe(1);
    expect(first.stackCount).toBe(0);
    expect(second.stackCount).toBe(1);
    expect(player.getHeldItems()).toEqual([second]);
    expect(player.turnData.berriesEaten).toEqual([BerryType.SITRUS]);
    expect(getConsumedHeldItems(player)).toEqual([
      expect.objectContaining({ penPalGift: first.penPalGift, stackCount: 1 }),
    ]);

    if (trigger === "damage") {
      expect(tryEatBerries(player, { trigger: "turn-end" })).toBe(false);
    }
    expect(tryEatBerries(player, { trigger })).toBe(true);
    expect(second.stackCount).toBe(0);
    expect(getConsumedHeldItems(player)).toHaveLength(2);
  });

  it("does not trigger both split stacks when Berry Pouch preserves the first", async () => {
    game.override.startingModifier([{ name: "BERRY_POUCH", count: 1 }]);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const gift = await addBerry(BerryType.SITRUS, "student-a");
    const ordinary = await addBerry(BerryType.SITRUS);
    vi.spyOn(PreserveBerryModifier.prototype, "apply").mockImplementation((_pokemon, preserve) => {
      preserve.value = true;
      return true;
    });
    player.hp = 1;
    const queuePhase = vi.spyOn(game.scene.phaseManager, "unshiftNew");

    expect(tryEatBerries(player, { trigger: "damage" })).toBe(true);
    expect(queuePhase.mock.calls.filter(([phase]) => phase === "PokemonHealPhase")).toHaveLength(1);
    expect(player.getHeldItems()).toEqual([gift, ordinary]);
    expect([gift.stackCount, ordinary.stackCount]).toEqual([1, 1]);
    expect(player.turnData.berriesEaten).toEqual([BerryType.SITRUS]);
    expect(getConsumedHeldItems(player)).toEqual([]);
  });

  it("still consumes one unit of an ordinary stack and other eligible berry types", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const ordinary = await addBerry(BerryType.SITRUS, undefined, 2);
    const gift = await addBerry(BerryType.LIECHI, "student-a");
    const other = await addBerry(BerryType.GANLON);
    player.hp = 1;

    expect(tryEatBerries(player, { trigger: "damage" })).toBe(true);
    expect(ordinary.stackCount).toBe(1);
    expect(gift.stackCount).toBe(0);
    expect(other.stackCount).toBe(0);
    expect(player.turnData.berriesEaten).toEqual([BerryType.SITRUS, BerryType.LIECHI, BerryType.GANLON]);
  });

  it.each(["triggered", "resistance"])("preserves %s gift provenance through Recycle", async path => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const berryType = path === "triggered" ? BerryType.SITRUS : BerryType.CHILAN;
    const gift = await addBerry(berryType, "student-a");
    const ordinary = await addBerry(berryType);
    player.hp = 1;

    expect(
      path === "triggered"
        ? tryEatBerries(player, { trigger: "damage" })
        : consumeBerryModifier(player, gift, { trigger: "damage" }),
    ).toBe(true);
    expect(getConsumedHeldItems(player)).toEqual([expect.objectContaining({ penPalGift: "student-a", stackCount: 1 })]);

    const restored = restoreConsumedHeldItem(player, getRecycleItemIndex(player));
    expect(restored).toMatchObject({ penPalGift: "student-a", isTransferable: false, stackCount: 1 });
    expect(player.getHeldItems()).toEqual([ordinary, restored]);
    expect(ordinary).toMatchObject({ penPalGift: undefined, isTransferable: true, stackCount: 1 });
    expect(getConsumedHeldItems(player)).toEqual([]);
    expect(getRecycleItemIndex(player)).toBe(-1);
  });

  it("Harvest restores the gift separately from ordinary copies without exceeding their shared cap", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const gift = await addBerry(BerryType.SITRUS, "student-a");
    const ordinary = await addBerry(BerryType.SITRUS);
    expect(consumeBerryModifier(player, gift, { trigger: "damage" })).toBe(true);
    const harvest = new PostTurnRestoreBerryAbAttr(() => 1);

    expect(harvest.canApply({ pokemon: player })).toBe(true);
    harvest.apply({ pokemon: player, simulated: false });
    expect(player.getHeldItems()).toEqual([
      ordinary,
      expect.objectContaining({ penPalGift: "student-a", isTransferable: false, stackCount: 1 }),
    ]);
    expect(ordinary.getMaxStackCount()).toBe(1);
    expect(harvest.canApply({ pokemon: player })).toBe(false);
    expect(getRecycleItemIndex(player)).toBe(-1);
  });

  it("does not record a preserved resistance gift as consumed", async () => {
    game.override.startingModifier([{ name: "BERRY_POUCH", count: 1 }]);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const gift = await addBerry(BerryType.CHILAN, "student-a");
    vi.spyOn(PreserveBerryModifier.prototype, "apply").mockImplementation((_pokemon, preserve) => {
      preserve.value = true;
      return true;
    });

    expect(consumeBerryModifier(player, gift, { trigger: "damage" })).toBe(true);
    expect(gift).toMatchObject({ penPalGift: "student-a", isTransferable: false, stackCount: 1 });
    expect(player.turnData.berriesEaten).toEqual([BerryType.CHILAN]);
    expect(getConsumedHeldItems(player)).toEqual([]);
  });

  it("keeps a consumed gift pending while ordinary copies fill the shared cap", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const gift = await addBerry(BerryType.SITRUS, "student-a");
    const ordinary = await addBerry(BerryType.SITRUS);
    expect(consumeBerryModifier(player, gift, { trigger: "damage" })).toBe(true);
    expect(ordinary.incrementStack(1, false)).toBe(true);
    const harvest = new PostTurnRestoreBerryAbAttr(() => 1);

    expect(getRecycleItemIndex(player)).toBe(-1);
    expect(harvest.canApply({ pokemon: player })).toBe(false);
    expect(restoreConsumedHeldItem(player, 0)).toBeUndefined();
    expect(getConsumedHeldItems(player)).toEqual([expect.objectContaining({ penPalGift: "student-a" })]);

    expect(player.loseHeldItem(ordinary)).toBe(true);
    expect(restoreConsumedHeldItem(player, getRecycleItemIndex(player))).toMatchObject({
      penPalGift: "student-a",
      isTransferable: false,
      stackCount: 1,
    });
    expect(player.getHeldItems().reduce((count, item) => count + item.stackCount, 0)).toBe(2);
  });

  it("retains consumed gift provenance and a separate ordinary stack across session reloads", async () => {
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const gift = await addBerry(BerryType.SITRUS, "student-a");
    await addBerry(BerryType.SITRUS);
    expect(consumeBerryModifier(player, gift, { trigger: "damage" })).toBe(true);

    const snapshot = JSON.stringify(game.scene.gameData.getSessionSaveData());
    await game.scene.gameData.loadSessionSnapshot(snapshot);
    const loaded = game.scene.getPlayerParty()[0];
    expect(getConsumedHeldItems(loaded)).toEqual([expect.objectContaining({ penPalGift: "student-a" })]);
    expect(restoreConsumedHeldItem(loaded, getRecycleItemIndex(loaded))).toMatchObject({
      penPalGift: "student-a",
      isTransferable: false,
      stackCount: 1,
    });
    expect(loaded.getHeldItems()).toHaveLength(2);
    expect(loaded.getHeldItems().find(item => !item.penPalGift)).toMatchObject({
      isTransferable: true,
      stackCount: 1,
    });
  });

  it.each([MoveId.STUFF_CHEEKS, MoveId.TEATIME])("preserves gift provenance when eaten by move %s", async move => {
    game.override.moveset(move);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const gift = await addBerry(BerryType.SITRUS, "student-a");

    game.move.select(move);
    await game.toNextTurn();

    expect(gift.stackCount).toBe(0);
    expect(getConsumedHeldItems(player)).toEqual([expect.objectContaining({ penPalGift: "student-a", stackCount: 1 })]);
    expect(restoreConsumedHeldItem(player, getRecycleItemIndex(player))).toMatchObject({
      penPalGift: "student-a",
      isTransferable: false,
      stackCount: 1,
    });
  });

  it.each([
    { move: MoveId.BUG_BITE, withOrdinary: false },
    { move: MoveId.BUG_BITE, withOrdinary: true },
    { move: MoveId.PLUCK, withOrdinary: false },
    { move: MoveId.PLUCK, withOrdinary: true },
  ])("move $move cannot steal a gift berry, ordinary present: $withOrdinary", async ({ move, withOrdinary }) => {
    game.override.enemyMoveset(move).enemyLevel(1);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const enemy = game.field.getEnemyPokemon();
    const gift = await addBerry(BerryType.SITRUS, "student-a");
    const ordinary = withOrdinary ? await addBerry(BerryType.SITRUS) : undefined;
    vi.spyOn(enemy, "randBattleSeedInt").mockReturnValue(0);

    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();

    expect(gift).toMatchObject({ penPalGift: "student-a", isTransferable: false, stackCount: 1 });
    expect(player.getHeldItems()).toEqual([gift]);
    expect(ordinary?.stackCount ?? 0).toBe(0);
    expect(enemy.battleData.hasEatenBerry).toBe(withOrdinary);
    expect(getConsumedHeldItems(player)).toEqual([]);
    expect(getConsumedHeldItems(enemy)).toEqual([]);
  });

  it.each([
    { berryType: BerryType.SITRUS, ordinaryCount: 0 },
    { berryType: BerryType.LIECHI, ordinaryCount: 1 },
  ])("grows ordinary berry $berryType beside a gift without exceeding their cap", async ({
    berryType,
    ordinaryCount,
  }) => {
    game.override.ability(AbilityId.SYMBIOSIS).startingHeldItems([
      { name: "BERRY_POT", count: 5 },
      ...getEnumValues(BerryType)
        .filter(type => type !== berryType)
        .map(type => ({ name: "BERRY" as const, type })),
    ]);
    await game.classicMode.startBattle(SpeciesId.FEEBAS);
    const player = game.field.getPlayerPokemon();
    const berryPot = player.getHeldItems().find(item => item instanceof BerryPotModifier) as BerryPotModifier;
    for (const item of player.getHeldItems()) {
      if (item instanceof BerryModifier) {
        item.stackCount = item.getMaxHeldItemCount(player);
      }
    }
    const gift = await addBerry(berryType, "student-a");
    const existingOrdinary = ordinaryCount ? await addBerry(berryType, undefined, ordinaryCount) : undefined;

    expect(berryPot.tryGrowBerry(player)).toBe(true);

    const berries = player.getHeldItems().filter(item => item instanceof BerryModifier && item.berryType === berryType);
    const ordinary = berries.find(item => !item.penPalGift);
    expect(berries).toHaveLength(2);
    expect(gift).toMatchObject({ penPalGift: "student-a", isTransferable: false, stackCount: 1 });
    expect(ordinary).toMatchObject({
      type: expect.objectContaining({ id: "BERRY" }),
      penPalGift: undefined,
      isTransferable: true,
      stackCount: ordinaryCount + 1,
    });
    if (existingOrdinary) {
      expect(ordinary).toBe(existingOrdinary);
    }
    expect(berries.reduce((count, berry) => count + berry.stackCount, 0)).toBe(gift.getMaxHeldItemCount(player));
    expect(berryPot.tryGrowBerry(player)).toBe(false);
    expect([gift.stackCount, ordinary?.stackCount]).toEqual([1, ordinaryCount + 1]);
  });
});
