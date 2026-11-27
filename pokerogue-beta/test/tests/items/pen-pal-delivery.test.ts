import { modifierTypes } from "#data/data-lists";
import {
  getPenPalStudentWeights,
  PEN_PAL_CATEGORIES,
  PEN_PAL_DELIVERY_VICTORIES,
  PEN_PAL_EQUIPMENT,
  PEN_PAL_PREMIUM,
  PEN_PAL_STUDENT_WEIGHTS,
  type PenPalCategory,
  type PenPalDelivery,
  type PenPalGift,
} from "#data/pen-pal";
import { AbilityId } from "#enums/ability-id";
import { BerryType } from "#enums/berry-type";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { PERMANENT_STATS, Stat } from "#enums/stat";
import type { PlayerPokemon } from "#field/pokemon";
import { PenPalLetterModifier, type PokemonHeldItemModifier } from "#modifiers/modifier";
import { ModifierTypeGenerator } from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import { BattleEndPhase } from "#phases/battle-end-phase";
import { ModifierData } from "#system/modifier-data";
import { GameManager } from "#test/framework/game-manager";
import { getEnumValues } from "#utils/enums";
import { getModifierType } from "#utils/modifier-utils";
import { advancePenPalDelivery, attachPenPal, getEligiblePenPalGifts, rollPenPalDelivery } from "#utils/pen-pal";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pen-pal delivery data", () => {
  it.each([
    ["Oliver", [50, 20, 20, 10]],
    ["Leo", [20, 50, 20, 10]],
    ["Sophie", [20, 20, 50, 10]],
    ["Mia", [10, 40, 40, 10]],
    ["Elliot", [40, 10, 40, 10]],
    ["Nora", [40, 40, 10, 10]],
    ["Emma", [30, 30, 30, 10]],
    ["Danny", [30, 30, 30, 10]],
    ["Aaron", [30, 30, 30, 10]],
  ] as const)("uses the exact category weights for %s", (student, weights) => {
    expect(PEN_PAL_CATEGORIES).toEqual(["berry", "vitamin", "equipment", "premium"]);
    expect(getPenPalStudentWeights(student)).toEqual(weights);
  });

  it("measures each category delay in victories", () => {
    expect(PEN_PAL_DELIVERY_VICTORIES).toEqual({ berry: 4, vitamin: 12, equipment: 20, premium: 28 });
  });
});

describe("Pen-pal delivery engine", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  let pokemon: PlayerPokemon;

  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaser);
    game.scene.configureTwoPlayerMode(false);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SHUCKLE)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.TACKLE, MoveId.WATER_GUN, MoveId.REFLECT, MoveId.ROCK_BLAST])
      .startingHeldItems([])
      .enemyHeldItems([]);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR, SpeciesId.SQUIRTLE);
    pokemon = game.scene.getPlayerParty()[0];
    pokemon.ivs = [31, 31, 31, 31, 31, 31];
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  function makeGift(choice: PenPalGift, recipient = pokemon): PokemonHeldItemModifier {
    const base = getModifierType(modifierTypes[choice.typeId as keyof typeof modifierTypes]);
    const type = base instanceof ModifierTypeGenerator ? base.generateType([recipient], choice.pregenArgs)! : base;
    return type.newModifier(recipient) as PokemonHeldItemModifier;
  }

  function hold(choice: PenPalGift, count = 1, student?: string): PokemonHeldItemModifier {
    const gift = makeGift(choice);
    gift.stackCount = count;
    gift.penPalGift = student;
    if (student) {
      gift.isTransferable = false;
    }
    game.scene.getPlayerModifiers().push(gift);
    return gift;
  }

  function capCategory(category: PenPalCategory): void {
    for (const choice of getEligiblePenPalGifts(pokemon, category)) {
      const gift = makeGift(choice);
      hold(choice, gift.getMaxHeldItemCount(pokemon));
    }
  }

  async function letterWith(delivery: PenPalDelivery, recipient = pokemon): Promise<PenPalLetterModifier> {
    await attachPenPal(recipient, "Oliver", false);
    const letter = recipient.getHeldItems().find(item => item instanceof PenPalLetterModifier) as PenPalLetterModifier;
    letter.delivery = structuredClone(delivery);
    return letter;
  }

  function delivered(): PokemonHeldItemModifier[] {
    return pokemon.getHeldItems().filter(item => item.penPalGift !== undefined);
  }

  it("rolls an initial choice without delivering immediately and does not duplicate letters", async () => {
    vi.spyOn(pokemon, "randBattleSeedInt").mockReturnValue(0);
    await attachPenPal(pokemon, "Oliver", true);
    const letter = pokemon.getHeldItems().find(item => item instanceof PenPalLetterModifier) as PenPalLetterModifier;
    expect(pokemon.penPal).toEqual({ student: "Oliver", hiddenMew: true });
    expect(letter.delivery).toMatchObject({ category: "berry", typeId: "BERRY", victories: 0 });
    expect(letter.type.name).toBe("Pen Pal: Oliver");
    expect(letter.type.iconImage).toBe("pen_oliver_letter");
    expect(delivered()).toEqual([]);
    await attachPenPal(pokemon, "Oliver", true);
    expect(pokemon.getHeldItems().filter(item => item instanceof PenPalLetterModifier)).toHaveLength(1);
  });

  it.each([
    ["berry", "BERRY", [BerryType.SITRUS]],
    ["vitamin", "BASE_STAT_BOOSTER", [Stat.ATK]],
    ["equipment", "LUCKY_EGG", undefined],
    ["premium", "LEFTOVERS", undefined],
  ] as const)("waits the full first and recurring %s interval", async (category, typeId, args) => {
    const letter = await letterWith({ category, typeId, ...(args ? { pregenArgs: [...args] } : {}), victories: 0 });
    const choice = structuredClone(letter.delivery);
    for (let i = 1; i < PEN_PAL_DELIVERY_VICTORIES[category]; i++) {
      advancePenPalDelivery(letter);
      expect(delivered()).toHaveLength(0);
      expect(letter.delivery).toEqual({ ...choice, victories: i });
    }
    advancePenPalDelivery(letter);
    expect(delivered()).toHaveLength(1);
    expect(delivered()[0]).toMatchObject({ penPalGift: "Oliver", isTransferable: false, type: { id: typeId } });
    expect(letter.delivery?.victories).toBe(0);
    const nextDelay = PEN_PAL_DELIVERY_VICTORIES[letter.delivery!.category];
    for (let i = 1; i < nextDelay; i++) {
      advancePenPalDelivery(letter);
    }
    expect(delivered().reduce((sum, item) => sum + item.stackCount, 0)).toBe(1);
    advancePenPalDelivery(letter);
    expect(delivered().reduce((sum, item) => sum + item.stackCount, 0)).toBe(2);
  });

  it("uses the exact category roll boundaries for every student", () => {
    const random = vi.spyOn(pokemon, "randBattleSeedInt").mockReturnValue(0);
    for (const [student, weights] of Object.entries(PEN_PAL_STUDENT_WEIGHTS)) {
      let offset = 0;
      weights.forEach((weight, index) => {
        for (const boundary of [offset, offset + weight - 1]) {
          random.mockReturnValueOnce(boundary);
          expect(rollPenPalDelivery(pokemon, student)?.category).toBe(PEN_PAL_CATEGORIES[index]);
        }
        offset += weight;
      });
    }
  });

  it("allows all supported berries without checking current HP or berry triggers", () => {
    expect(pokemon.hp).toBe(pokemon.getMaxHp());
    expect(getEligiblePenPalGifts(pokemon, "berry").map(gift => gift.pregenArgs![0])).toEqual(getEnumValues(BerryType));
  });

  it("offers all six vitamins and only the recipient's damaging move types", () => {
    const gifts = getEligiblePenPalGifts(pokemon, "vitamin");
    expect(gifts.filter(gift => gift.typeId === "BASE_STAT_BOOSTER").map(gift => gift.pregenArgs![0])).toEqual(
      PERMANENT_STATS,
    );
    expect(gifts.filter(gift => gift.typeId === "ATTACK_TYPE_BOOSTER").map(gift => gift.pregenArgs![0])).toEqual([
      PokemonType.NORMAL,
      PokemonType.WATER,
      PokemonType.ROCK,
    ]);
    expect(
      gifts.some(gift => gift.pregenArgs?.[0] === PokemonType.PSYCHIC && gift.typeId === "ATTACK_TYPE_BOOSTER"),
    ).toBe(false);
  });

  it("splits vitamins and boosters 50/50 when both are eligible", () => {
    const random = vi.spyOn(pokemon, "randBattleSeedInt").mockReturnValue(0);
    random.mockReturnValueOnce(50).mockReturnValueOnce(0);
    expect(rollPenPalDelivery(pokemon, "Oliver")?.typeId).toBe("BASE_STAT_BOOSTER");
    random.mockReturnValueOnce(50).mockReturnValueOnce(1);
    expect(rollPenPalDelivery(pokemon, "Oliver")?.typeId).toBe("ATTACK_TYPE_BOOSTER");
    expect(random.mock.calls.filter(([range]) => range === 2)).toHaveLength(2);
  });

  it("falls back to the eligible half without discarding the vitamin category", () => {
    pokemon.ivs = [0, 0, 0, 0, 0, 0];
    const random = vi.spyOn(pokemon, "randBattleSeedInt").mockReturnValue(0);
    random.mockReturnValueOnce(50);
    expect(rollPenPalDelivery(pokemon, "Oliver")).toMatchObject({ category: "vitamin", typeId: "ATTACK_TYPE_BOOSTER" });
    expect(random.mock.calls[1][0]).toBe(3);
    random.mockClear();
    pokemon.ivs = [31, 31, 31, 31, 31, 31];
    vi.spyOn(pokemon, "getMoveset").mockReturnValue([]);
    random.mockReturnValueOnce(50);
    expect(rollPenPalDelivery(pokemon, "Oliver")).toMatchObject({ category: "vitamin", typeId: "BASE_STAT_BOOSTER" });
    expect(random.mock.calls[1][0]).toBe(6);
  });

  it("respects utility predicates and never introduces cooldown items or type gems", () => {
    const equipment = getEligiblePenPalGifts(pokemon, "equipment").map(gift => gift.typeId);
    expect(equipment).toContain("LIGHT_CLAY");
    expect(equipment).toContain("LOADED_DICE");
    expect(equipment).not.toContain("MYSTICAL_ROCK");
    expect(equipment).not.toContain("BUDDY_BALL");
    vi.spyOn(pokemon, "getMoveset").mockReturnValue([]);
    expect(getEligiblePenPalGifts(pokemon, "equipment").map(gift => gift.typeId)).toEqual([
      "LUCKY_EGG",
      "SOOTHE_BELL",
      "FOCUS_BAND",
      "QUICK_CLAW",
    ]);
    const allowed = new Set([
      "BERRY",
      "BASE_STAT_BOOSTER",
      "ATTACK_TYPE_BOOSTER",
      ...PEN_PAL_EQUIPMENT,
      ...PEN_PAL_PREMIUM,
    ]);
    for (const category of PEN_PAL_CATEGORIES) {
      expect(getEligiblePenPalGifts(pokemon, category).every(gift => allowed.has(gift.typeId))).toBe(true);
    }
  });

  it("offers Buddy Ball for another player's ally with a spread attack", () => {
    const ally = game.scene.getPlayerParty()[1];
    vi.spyOn(ally, "getMoveset").mockReturnValue([new PokemonMove(MoveId.EARTHQUAKE)]);
    vi.spyOn(game.scene, "getActivePlayerIndexes").mockReturnValue([0, 1]);
    vi.spyOn(game.scene, "getPlayerParty").mockImplementation(owner => (owner === 1 ? [ally] : [pokemon]));
    expect(getEligiblePenPalGifts(pokemon, "equipment").map(gift => gift.typeId)).toContain("BUDDY_BALL");
  });

  it("rolls premium gifts equally among the eligible four", () => {
    const random = vi.spyOn(pokemon, "randBattleSeedInt").mockReturnValue(0);
    for (let index = 0; index < 4; index++) {
      random.mockReturnValueOnce(90).mockReturnValueOnce(index);
      expect(rollPenPalDelivery(pokemon, "Oliver")?.typeId).toBe(PEN_PAL_PREMIUM[index]);
    }
    const leftovers = makeGift({ typeId: "LEFTOVERS" });
    hold({ typeId: "LEFTOVERS" }, leftovers.getMaxHeldItemCount(pokemon));
    expect(getEligiblePenPalGifts(pokemon, "premium").map(gift => gift.typeId)).toEqual(PEN_PAL_PREMIUM.slice(1));
  });

  it("combines bound and ordinary stacks without double-subtracting capacity", () => {
    const gift = { typeId: "LEFTOVERS" };
    const max = makeGift(gift).getMaxHeldItemCount(pokemon);
    hold(gift, max - 2);
    const bound = hold(gift, 1, "Oliver");
    expect(getEligiblePenPalGifts(pokemon, "premium")).toContainEqual(gift);
    bound.stackCount++;
    expect(getEligiblePenPalGifts(pokemon, "premium")).not.toContainEqual(gift);
  });

  it("accounts for temporarily reserved held-item capacity", () => {
    const max = makeGift({ typeId: "LEFTOVERS" }).getMaxHeldItemCount(pokemon);
    vi.spyOn(pokemon, "getReservedHeldItemCount").mockImplementation(gift => (gift.type.id === "LEFTOVERS" ? max : 0));
    expect(getEligiblePenPalGifts(pokemon, "premium")).not.toContainEqual({ typeId: "LEFTOVERS" });
  });

  it("keeps an entirely capped gift category ready, then delivers when space opens", async () => {
    const letter = await letterWith({
      category: "berry",
      typeId: "BERRY",
      pregenArgs: [BerryType.SITRUS],
      victories: 3,
    });
    capCategory("berry");
    const before = structuredClone(letter.delivery);
    for (let i = 0; i < 5; i++) {
      advancePenPalDelivery(letter);
    }
    expect(letter.delivery).toEqual({ ...before, victories: 4 });
    expect(delivered()).toEqual([]);
    const sitrus = pokemon
      .getHeldItems()
      .find(item => item.type.id === "BERRY" && item.getArgs()[1] === BerryType.SITRUS)!;
    sitrus.stackCount--;
    advancePenPalDelivery(letter);
    expect(delivered()).toHaveLength(1);
    expect(delivered()[0].getArgs()[1]).toBe(BerryType.SITRUS);
    expect(letter.delivery?.victories).toBe(0);
  });

  it("rechecks caps without delivering a premium item on the berry timer", async () => {
    const letter = await letterWith({
      category: "berry",
      typeId: "BERRY",
      pregenArgs: [BerryType.SITRUS],
      victories: 3,
    });
    hold({ typeId: "BERRY", pregenArgs: [BerryType.SITRUS] }, 2);
    advancePenPalDelivery(letter);
    expect(delivered()).toHaveLength(1);
    expect(delivered()[0].type.id).toBe("BERRY");
    expect(delivered()[0].getArgs()[1]).not.toBe(BerryType.SITRUS);
  });

  it("replaces a forgotten move's booster inside the original category", async () => {
    const letter = await letterWith({
      category: "vitamin",
      typeId: "ATTACK_TYPE_BOOSTER",
      pregenArgs: [PokemonType.WATER],
      victories: 11,
    });
    vi.spyOn(pokemon, "getMoveset").mockReturnValue([]);
    advancePenPalDelivery(letter);
    expect(delivered()).toHaveLength(1);
    expect(delivered()[0].type.id).toBe("BASE_STAT_BOOSTER");
  });

  it("removes empty categories before rolling and starts a new wait when all caps reopen", async () => {
    const letter = await letterWith({
      category: "berry",
      typeId: "BERRY",
      pregenArgs: [BerryType.SITRUS],
      victories: 0,
    });
    capCategory("berry");
    const random = vi.spyOn(pokemon, "randBattleSeedInt").mockReturnValue(0);
    expect(rollPenPalDelivery(pokemon, "Oliver")?.category).toBe("vitamin");
    expect(random.mock.calls[0][0]).toBe(50);
    capCategory("vitamin");
    capCategory("equipment");
    capCategory("premium");
    expect(rollPenPalDelivery(pokemon, "Oliver")).toBeUndefined();
    letter.delivery = undefined;
    advancePenPalDelivery(letter);
    expect(letter.delivery).toBeUndefined();
    const berry = pokemon.getHeldItems().find(item => item.type.id === "BERRY")!;
    berry.stackCount--;
    advancePenPalDelivery(letter);
    expect(letter.delivery).toMatchObject({ category: "berry", victories: 0 });
    expect(delivered()).toHaveLength(0);
  });

  it("restores the exact pending choice and progress from serialized modifier data", async () => {
    const letter = await letterWith({ category: "premium", typeId: "SHELL_BELL", victories: 27 });
    const restored = new ModifierData(JSON.parse(JSON.stringify(new ModifierData(letter, true))), true).toModifier(
      PenPalLetterModifier,
    ) as PenPalLetterModifier;
    expect(restored.delivery).toEqual(letter.delivery);
    expect(restored.delivery).not.toBe(letter.delivery);
    advancePenPalDelivery(restored);
    expect(delivered()[0].type.id).toBe("SHELL_BELL");
    expect(letter.delivery?.victories).toBe(27);
  });

  it("uses the current display name and student in the localized delivery message", async () => {
    const letter = await letterWith({ category: "premium", typeId: "LEFTOVERS", victories: 27 });
    vi.spyOn(pokemon, "getNameToRender").mockReturnValue("New Nickname");
    const message = vi.spyOn(game.scene.phaseManager, "queueMessage");
    advancePenPalDelivery(letter);
    expect(message).toHaveBeenCalledWith("Oliver sent you Leftovers for New Nickname!");
  });

  it("retains the ready choice when insertion fails", async () => {
    const letter = await letterWith({ category: "premium", typeId: "LEFTOVERS", victories: 27 });
    vi.spyOn(game.scene, "addModifier").mockReturnValue(false);
    advancePenPalDelivery(letter);
    expect(letter.delivery).toEqual({ category: "premium", typeId: "LEFTOVERS", victories: 28 });
    expect(delivered()).toHaveLength(0);
  });

  it("replays delivery choices from the battle seed without disturbing the global RNG", () => {
    const battle = game.scene.currentBattle;
    const state = Phaser.Math.RND.state();
    battle.battleSeed = "pen-pal-delivery-seed";
    battle.turn = 0;
    battle.incrementTurn();
    const choices = Array.from({ length: 12 }, () => rollPenPalDelivery(pokemon, "Sophie"));
    battle.turn = 0;
    battle.incrementTurn();
    expect(Array.from({ length: 12 }, () => rollPenPalDelivery(pokemon, "Sophie"))).toEqual(choices);
    expect(Phaser.Math.RND.state()).toBe(state);
  });

  it.each([false, true])("advances once at battle-end only for victories (victory=%s)", async victory => {
    const letter = await letterWith({ category: "premium", typeId: "LEFTOVERS", victories: 0 });
    game.scene.currentBattle.enemyFaints = 4;
    const phase = new BattleEndPhase(victory);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(letter.delivery?.victories).toBe(victory ? 1 : 0);
  });

  it("does not advance a nonparticipating player's letter", async () => {
    const letter = await letterWith({ category: "premium", typeId: "LEFTOVERS", victories: 0 });
    game.scene.configureTwoPlayerMode(true);
    vi.spyOn(game.scene, "getBattleParticipantPlayerIndexes").mockReturnValue([1]);
    const phase = new BattleEndPhase(true);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    expect(letter.delivery?.victories).toBe(0);
  });
});
