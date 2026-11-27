import type { PokeballCounts } from "#app/battle-scene";
import { EvolutionItem } from "#balance/pokemon-evolutions";
import { Gender } from "#data/gender";
import { TerrainType } from "#data/terrain";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BerryType } from "#enums/berry-type";
import { BiomeId } from "#enums/biome-id";
import { BiomePoolTier } from "#enums/biome-pool-tier";
import { Challenges } from "#enums/challenges";
import { EggTier } from "#enums/egg-type";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TimeOfDay } from "#enums/time-of-day";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { Unlockables } from "#enums/unlockables";
import { VariantTier } from "#enums/variant-tier";
import { WeatherType } from "#enums/weather-type";
import type { ModifierOverride } from "#modifiers/modifier-type";
import { Variant } from "#sprites/variant";
import type { CustomDailyRunConfig } from "#types/daily-run";
import type { IntClosedRange, TupleOf } from "type-fest";

/**
 * This comment block exists to prevent IDEs from automatically removing unused imports
 * {@linkcode BerryType}, {@linkcode EvolutionItem}, {@linkcode FormChangeItem}
 * {@linkcode Stat}, {@linkcode PokemonType} {@linkcode Challenges} {@linkcode BiomePoolTier}
 */

/**
 * Overrides can be added to this object to aid in testing different in-game situations.
 *
 * Any override added here will be used instead of the value in {@linkcode DefaultOverrides}.
 *
 * If an override name starts with "STARTING", it will only apply when a new run begins.
 *
 * @example
 * ```
 * const overrides = {
 *   ABILITY_OVERRIDE: AbilityId.PROTEAN,
 *   PASSIVE_ABILITY_OVERRIDE: AbilityId.PIXILATE,
 * }
 * ```
 */
//const overrides = {} satisfies Partial<InstanceType<OverridesType>>;

// Private reward item testing: change this group, then refresh every client.
// "off" restores normal rolls. These presets do not apply to packaged builds.
type RewardTestGroup = "off" | "utility" | "pokeblocks" | "evolution" | "fusion";
const REWARD_TEST_GROUP: RewardTestGroup = "off";
// Gives every player a Gold Linking Cord on new development runs. Disable after trade testing.
const TRADE_TEST_ENABLED = false;
// Temporary Field Trip test: Player 1's first offer is Mew; all babies start at 250 friendship.
// Set false after testing. This does not apply to packaged builds or automated tests.
const FIELD_TRIP_TEST_ENABLED = false;
const REWARD_TEST_PRESETS: Record<RewardTestGroup, ModifierOverride[]> = {
  off: [],
  fusion: [
    { name: "DNA_SPLICERS" },
    { name: "POKEBALL" },
    { name: "RARE_CANDY" },
  ],
  utility: [
    { name: "MEMORY_MUSHROOM" },
    { name: "MINT", type: Nature.MODEST },
    { name: "TERA_SHARD", type: PokemonType.FIRE },
  ],
  pokeblocks: [
    { name: "POKEBLOCK_RED" },
    { name: "POKEBLOCK_RED_PLUS" },
    { name: "POKEBLOCK_RAINBOW_PLUS" },
  ],
  evolution: [
    { name: "EVOLUTION_ITEM", type: EvolutionItem.WATER_STONE },
    { name: "EVOLUTION_ITEM", type: EvolutionItem.THUNDER_STONE },
    { name: "EVOLUTION_ITEM", type: EvolutionItem.LEAF_STONE },
  ],
};
const rewardTestPreset = REWARD_TEST_PRESETS[REWARD_TEST_GROUP];
if (import.meta.env.DEV && !Array.isArray(rewardTestPreset)) {
  console.warn(`[Reward test] Unknown preset "${REWARD_TEST_GROUP}". Using normal rewards. Valid groups: ${Object.keys(REWARD_TEST_PRESETS).join(", ")}`);
}

const overrides: Partial<InstanceType<OverridesType>> = {
  ...(import.meta.env.DEV && import.meta.env.MODE !== "test" ? {
    ITEM_REWARD_OVERRIDE: Array.isArray(rewardTestPreset) ? rewardTestPreset : [],
    STARTING_MODIFIER_OVERRIDE: TRADE_TEST_ENABLED ? [{ name: "LINKING_CORD_GOLD" }] : [],
    FIELD_TRIP_MEW_SLOT_OVERRIDE: FIELD_TRIP_TEST_ENABLED ? 0 : null,
    FIELD_TRIP_FRIENDSHIP_OVERRIDE: FIELD_TRIP_TEST_ENABLED ? 250 : null,
  } : {}),
  ...(import.meta.env.DEV && import.meta.env.VITE_TEST_ASH === "1" ? {
    STARTING_WAVE_OVERRIDE: 2,
    MYSTERY_ENCOUNTER_OVERRIDE: MysteryEncounterType.PALLET_EXHIBITION,
  } : {}),
  // ...(import.meta.env.DEV && import.meta.env.VITE_TEST_SHINY_BADGE === "1" ? {
  //   STARTING_WAVE_OVERRIDE: 2,
  //   MYSTERY_ENCOUNTER_OVERRIDE: MysteryEncounterType.SHINY_BADGE,
  // } : {}),
  ...(import.meta.env.DEV && import.meta.env.VITE_TEST_CONTEST_HALL === "1" ? {
    STARTING_WAVE_OVERRIDE: 2,
    MYSTERY_ENCOUNTER_OVERRIDE: MysteryEncounterType.CONTEST_HALL,
    BATTLE_TYPE_OVERRIDE: BattleType.WILD,
  } : import.meta.env.DEV && import.meta.env.VITE_TEST_WILD_DOUBLE === "1" ? {
    STARTING_WAVE_OVERRIDE: 2,
    MYSTERY_ENCOUNTER_OVERRIDE: null,
    BATTLE_TYPE_OVERRIDE: BattleType.WILD,
    BATTLE_STYLE_OVERRIDE: "double" as const,
  } : {}),
  // Temporary Fashion Case testing: first encounter and first reward only.
  // FIRST_WILD_ENCOUNTER_SPECIES_OVERRIDE: SpeciesId.FURFROU,
  // WAVE_ITEM_REWARD_OVERRIDE: {
  //   1: [{ name: "FORM_CHANGE_ITEM", type: FormChangeItem.FASHION_CASE }],
  // },
  // Temporary Safari participation/lane testing.
  // STARTING_WAVE_OVERRIDE: 22,
  // STARTING_BIOME_OVERRIDE: BiomeId.FOREST,
  // STARTING_MONEY_OVERRIDE: 10000,
  // MYSTERY_ENCOUNTER_OVERRIDE: MysteryEncounterType.SAFARI_ZONE,
  // DISABLE_STANDARD_TRAINERS_OVERRIDE: true,
  //ENEMY_LEVEL_OVERRIDE: 5,
  //STARTING_WAVE_OVERRIDE: 21,
  //HORDE_ENCOUNTER_CHANCE_OVERRIDE: 100,
};

/**
 * If you need to add Overrides values for local testing do that inside {@linkcode overrides}
 * ---
 * Defaults for Overrides that are used when testing different in game situations
 *
 * If an override name starts with "STARTING", it will only apply when a new run begins.
 */
class DefaultOverrides {
  // -----------------
  // OVERALL OVERRIDES
  // -----------------
  /** a specific seed (default: a random string of 24 characters) */
  readonly SEED_OVERRIDE: string = "";
  /**
   * A {@linkcode CustomDailyRunConfig} or a stringified version thereof
   * used to customize the daily run (such as to use custom starters or final boss).
   */
  readonly DAILY_RUN_SEED_OVERRIDE: CustomDailyRunConfig | string | null = null;
  readonly WEATHER_OVERRIDE: WeatherType = WeatherType.NONE;
  /**
   * If set, will override the in-game terrain at the start of each biome transition.
   *
   * Lasts until cleared or replaced by another effect, and is refreshed at the start of each new biome.
   */
  readonly STARTING_TERRAIN_OVERRIDE: TerrainType = TerrainType.NONE;
  /**
   * If `null`, ignore this override.
   *
   * If `"single"`, set every non-trainer battle to be a single battle.
   *
   * If `"double"`, set every battle (_including trainer battles that are normally singles-only_)
   * to be a double battle.
   *
   * If `"triple"`, force solo wild battles to use three slots. Pair with
   * {@linkcode BATTLE_TYPE_OVERRIDE} set to WILD for repeated local testing.
   * Fixed trainer encounters retain their normal setup.
   *
   * If `"even-doubles"`, follow the `"double"` rule on even wave numbers,
   * and the `"single"` rule on odd wave numbers.
   *
   * If `"odd-doubles"`, follow the `"double"` rule on odd wave numbers,
   * and the `"single"` rule on even wave numbers.
   * @defaultValue `null`
   * @privateRemarks
   * Prefer using {@linkcode RANDOM_TRAINER_OVERRIDE} to override trainer battles.
   * This override's ability to force doubles trainer battles is deprecated due to not altering the spawned trainer's variant,
   * and may be removed in a future PR.
   */
  readonly BATTLE_STYLE_OVERRIDE: BattleStyleOverride | null = null;
  /** 0-100 chance on eligible wild waves; retains the minimum wave and all horde exclusions. */
  readonly HORDE_ENCOUNTER_CHANCE_OVERRIDE: number | null = null;
  /**
   * If present and non-`null`, will override the starting wave # when starting a new run.
   * Should never be set to a negative value.
   * @defaultValue `null`
   */
  readonly STARTING_WAVE_OVERRIDE: number | null = null;
  readonly STARTING_BIOME_OVERRIDE: BiomeId | null = null;
  /**
   * Overrides the Time of Day for the given biome.
   * Set to `null` to disable.
   * @remarks
   * Will also influence field sprite tint coloration.
   */
  readonly TIME_OF_DAY_OVERRIDE: Exclude<TimeOfDay, TimeOfDay.ALL> | null = null;
  /** Multiplies XP gained by this value including 0. Set to null to ignore the override. */
  readonly XP_MULTIPLIER_OVERRIDE: number | null = null;
  /** If greater than `0`, adds candies on every instance of friendship gain. */
  readonly IMMEDIATE_ADD_CANDY_OVERRIDE: number = 0;
  /**
   * Sets the level cap to this number during experience gain calculations.
   *
   * Set to `0` to disable override & use normal wave-based level caps,
   * or any negative number to disable level caps entirely.
   */
  readonly LEVEL_CAP_OVERRIDE: number = 0;
  /**
   * If defined, overrides random critical hit rolls to always or never succeed.
   * Ignored if the move is guaranteed to always/never crit.
   */
  readonly CRITICAL_HIT_OVERRIDE: boolean | null = null;
  /** @defaultValue `1000` */
  // TODO: Make default value something other than `0`
  readonly STARTING_MONEY_OVERRIDE: number = 0;
  /** Sets all shop item prices to 0 */
  readonly WAIVE_SHOP_FEES_OVERRIDE: boolean = false;
  /** Sets reroll price to 0 */
  readonly WAIVE_ROLL_FEE_OVERRIDE: boolean = false;
  readonly FREE_CANDY_UPGRADE_OVERRIDE: boolean = false;
  readonly POKEBALL_OVERRIDE: { active: boolean; pokeballs: PokeballCounts } = {
    active: false,
    pokeballs: {
      [PokeballType.POKEBALL]: 5,
      [PokeballType.GREAT_BALL]: 0,
      [PokeballType.ULTRA_BALL]: 0,
      [PokeballType.ROGUE_BALL]: 0,
      [PokeballType.MASTER_BALL]: 0,
      [PokeballType.CLONE_BALL]: 0,
    },
  };
  /** Forces an item to be UNLOCKED */
  readonly ITEM_UNLOCK_OVERRIDE: Unlockables[] = [];
  /** If `true`, fills every finite Alph tile to its max count whenever the tile inventory is read. */
  readonly ALPH_TILE_STOCKPILE_OVERRIDE: boolean = false;
  /** Set to `true` to show all tutorials */
  readonly BYPASS_TUTORIAL_SKIP_OVERRIDE: boolean = false;
  /** Set to `true` to be able to re-earn already unlocked achievements */
  readonly ACHIEVEMENTS_REUNLOCK_OVERRIDE: boolean = false;
  /**
   * Set to `true` to force Paralysis and Freeze to always activate,
   * or `false` to force them to not activate (or clear for freeze).
   */
  readonly STATUS_ACTIVATION_OVERRIDE: boolean | null = null;
  /**
   * Set to `true` to force confusion to always trigger,
   * or `false` to force it to never trigger.
   */
  readonly CONFUSION_ACTIVATION_OVERRIDE: boolean | null = null;
  /**
   * If non-null, will override random flee attempts to always or never succeed by forcing {@linkcode calculateEscapeChance} to return 100% or 0%.
   * Set to `null` to disable.
   *
   * Is overridden if either player Pokemon has {@linkcode AbilityId.RUN_AWAY | Run Away}.
   */
  readonly RUN_SUCCESS_OVERRIDE: boolean | null = null;
  // ----------------
  // PLAYER OVERRIDES
  // ----------------
  /**
   * Set the form index of any starter in the party whose {@linkcode SpeciesId} is inside this override
   * @see `src/data/pokemon-species.ts` for form indexes
   * @example
   * ```
   * const STARTER_FORM_OVERRIDES = {
   *   [SpeciesId.DARMANITAN]: 1
   * }
   * ```
   */
  readonly STARTER_FORM_OVERRIDES: Partial<Record<SpeciesId, number>> = {};

  /** @defaultValue `20` for Daily and `5` for all other modes */
  readonly STARTING_LEVEL_OVERRIDE: number = 0;
  /** Will override the species of your pokemon when starting a new run */
  readonly STARTER_SPECIES_OVERRIDE: SpeciesId | null = null;
  /** This will force your starter to be a random fusion */
  readonly STARTER_FUSION_OVERRIDE: boolean = false;
  /**
   * This will override the species of the fusion.
   * Requires {@linkcode STARTER_FUSION_OVERRIDE} to be set to `true`.
   */
  readonly STARTER_FUSION_SPECIES_OVERRIDE: SpeciesId | null = null;
  readonly ABILITY_OVERRIDE: AbilityId = AbilityId.NONE;
  readonly PASSIVE_ABILITY_OVERRIDE: AbilityId = AbilityId.NONE;
  readonly HAS_PASSIVE_ABILITY_OVERRIDE: boolean | null = null;
  readonly STATUS_OVERRIDE: StatusEffect = StatusEffect.NONE;
  readonly GENDER_OVERRIDE: Gender | null = null;
  /**
   * If set and non-empty, will override the moveset of every Pokemon in the player's party.
   * @defaultValue `[]`
   */
  // TODO: Make the zero value something like `null` instead of an empty array
  readonly MOVESET_OVERRIDE: MoveId | MoveId[] = [];
  readonly SHINY_OVERRIDE: boolean | null = null;
  readonly VARIANT_OVERRIDE: Variant | null = null;
  /**
   * Overrides the IVs of player pokemon. Values must never be outside the range `0` to `31`!
   * - If set to a number between `0` and `31`, set all IVs of all player pokemon to that number.
   * - If set to an array, set the IVs of all player pokemon to that array. Array length must be exactly `6`!
   * - If set to `null`, disable the override.
   */
  readonly IVS_OVERRIDE: IntClosedRange<0, 31> | TupleOf<6, IntClosedRange<0, 31>> | null = null;
  /** Override the nature of all player pokemon to the specified nature. Disabled if `null`. */
  readonly NATURE_OVERRIDE: Nature | null = null;

  // --------------------------
  // OPPONENT / ENEMY OVERRIDES
  // --------------------------
  readonly ENEMY_SPECIES_OVERRIDE: SpeciesId | null = null;
  /** This will make all enemies fused Pokemon */
  readonly ENEMY_FUSION_OVERRIDE: boolean = false;
  /** This will override the species of the fusion only when the enemy is already a fusion */
  readonly ENEMY_FUSION_SPECIES_OVERRIDE: SpeciesId | null = null;
  readonly ENEMY_LEVEL_OVERRIDE: number = 0;
  readonly ENEMY_ABILITY_OVERRIDE: AbilityId = AbilityId.NONE;
  readonly ENEMY_PASSIVE_ABILITY_OVERRIDE: AbilityId = AbilityId.NONE;
  readonly ENEMY_HAS_PASSIVE_ABILITY_OVERRIDE: boolean | null = null;
  readonly ENEMY_STATUS_OVERRIDE: StatusEffect = StatusEffect.NONE;
  readonly ENEMY_GENDER_OVERRIDE: Gender | null = null;
  readonly ENEMY_MOVESET_OVERRIDE: MoveId | MoveId[] = [];
  readonly ENEMY_SHINY_OVERRIDE: boolean | null = null;
  readonly ENEMY_VARIANT_OVERRIDE: Variant | null = null;
  /** Temporarily crystalizes spawned enemy Pokemon for visual testing. */
  readonly ENEMY_CRYSTALIZATION_OVERRIDE: boolean = false;
  /** Optional RGB override for ENEMY_CRYSTALIZATION_OVERRIDE. Defaults to the standard crystal blue. */
  readonly ENEMY_CRYSTALIZATION_COLOR_OVERRIDE: [number, number, number] | null = null;

  /**
   * Overrides the IVs of enemy pokemon. Values must never be outside the range `0` to `31`!
   * - If set to a number between `0` and `31`, set all IVs of all enemy pokemon to that number.
   * - If set to an array, set the IVs of all enemy pokemon to that array. Array length must be exactly `6`!
   * - If set to `null`, disable the override.
   */
  readonly ENEMY_IVS_OVERRIDE: IntClosedRange<0, 31> | TupleOf<6, IntClosedRange<0, 31>> | null = null;
  /** Override the nature of all enemy pokemon to the specified nature. Disabled if `null`. */
  readonly ENEMY_NATURE_OVERRIDE: Nature | null = null;
  readonly ENEMY_FORM_OVERRIDES: Partial<Record<SpeciesId, number>> = {};
  /**
   * Override to give the enemy Pokemon a given amount of health segments
   *
   * - `0` (default): the health segments will be handled normally based on wave, level and species
   * - `1`: the Pokemon will have a single health segment and therefore will not be a boss
   * - `2+`: the Pokemon will be a boss with the given number of health segments
   */
  readonly ENEMY_HEALTH_SEGMENTS_OVERRIDE: number = 0;

  // -------------
  // EGG OVERRIDES
  // -------------
  readonly EGG_IMMEDIATE_HATCH_OVERRIDE: boolean = false;
  readonly EGG_TIER_OVERRIDE: EggTier | null = null;
  readonly EGG_SHINY_OVERRIDE: boolean = false;
  readonly EGG_VARIANT_OVERRIDE: VariantTier | null = null;
  readonly EGG_FREE_GACHA_PULLS_OVERRIDE: boolean = false;
  readonly EGG_GACHA_PULL_COUNT_OVERRIDE: number = 0;
  readonly UNLIMITED_EGG_COUNT_OVERRIDE: boolean = false;

  // -------------------------
  // MYSTERY ENCOUNTER OVERRIDES
  // -------------------------

  /**
   * `1` (almost never) to `256` (always), set to `null` to disable the override
   *
   * Note: Random MEs still require legal ME waves, but an explicit `MYSTERY_ENCOUNTER_OVERRIDE`
   * can be forced on early non-boss wild waves for local testing.
   */
  readonly MYSTERY_ENCOUNTER_RATE_OVERRIDE: number | null = null;
  readonly MYSTERY_ENCOUNTER_TIER_OVERRIDE: MysteryEncounterTier | null = null;
  readonly MYSTERY_ENCOUNTER_OVERRIDE: MysteryEncounterType | null = null;
  /** Zero-based offer across players (0 = Player 1's first choice); null uses the normal Mew roll. */
  readonly FIELD_TRIP_MEW_SLOT_OVERRIDE: IntClosedRange<0, 8> | null = null;
  /** Starting friendship of Field Trip offers; null uses the normal wave-based value. */
  readonly FIELD_TRIP_FRIENDSHIP_OVERRIDE: IntClosedRange<0, 255> | null = null;

  // -------------------------
  // MODIFIER / ITEM OVERRIDES
  // -------------------------
  /**
   * Overrides labeled `MODIFIER` deal with any modifier so long as it doesn't require a party
   * member to hold it (typically this is, extends, or generates a {@linkcode ModifierType}),
   * like `EXP_SHARE`, `CANDY_JAR`, etc.
   *
   * Overrides labeled `HELD_ITEM` specifically pertain to any entry in {@linkcode modifierTypes} that
   * extends, or generates a {@linkcode PokemonHeldItemModifierType}, like `SOUL_DEW`, `TOXIC_ORB`, etc.
   *
   * Note that, if count is not provided, it will default to 1.
   *
   * Additionally, note that some held items and modifiers are grouped together via
   * a {@linkcode ModifierTypeGenerator} and require pre-generation arguments to get
   * a specific item from that group. If a type is not set, the generator will either
   * use the party to weight item choice or randomly pick an item.
   *
   * @example
   * ```
   * // Will have a quantity of 2 in-game
   * STARTING_MODIFIER_OVERRIDE = [{name: "EXP_SHARE", count: 2}]
   * // Will have a quantity of 1 in-game
   * STARTING_HELD_ITEMS_OVERRIDE = [{name: "LUCKY_EGG"}]
   * // Type must be given to get a specific berry
   * STARTING_HELD_ITEMS_OVERRIDE = [{name: "BERRY", type: BerryType.SITRUS}]
   * // A random berry will be generated at runtime
   * STARTING_HELD_ITEMS_OVERRIDE = [{name: "BERRY"}]
   * ```
   */
  readonly STARTING_MODIFIER_OVERRIDE: ModifierOverride[] = [];
  /**
   * Override array of {@linkcode ModifierOverride}s used to provide modifiers to enemies.
   *
   * Note that any previous modifiers are cleared.
   */
  readonly ENEMY_MODIFIER_OVERRIDE: ModifierOverride[] = [];

  /** Override array of {@linkcode ModifierOverride}s used to provide held items to first party member when starting a new game. */
  readonly STARTING_HELD_ITEMS_OVERRIDE: ModifierOverride[] = [];
  /** Override array of {@linkcode ModifierOverride}s used to provide held items to enemies on spawn. */
  readonly ENEMY_HELD_ITEMS_OVERRIDE: ModifierOverride[] = [];
  /** Override the species for wild enemies on the first wave only. */
  readonly FIRST_WILD_ENCOUNTER_SPECIES_OVERRIDE: SpeciesId | null = null;
  /** Override enemy held items for wild enemies on the first wave only. */
  readonly FIRST_WILD_ENCOUNTER_HELD_ITEMS_OVERRIDE: ModifierOverride[] = [];

  /**
   * Override array of {@linkcode ModifierOverride}s used to replace the generated item rolls after a wave.
   *
   * If less entries are listed than rolled, only those entries will be used to replace the corresponding items while the rest randomly generated.
   * If more entries are listed than rolled, only the first X entries will be used, where X is the number of items rolled.
   *
   * Note that, for all items in the array, `count` is not used.
   */
  readonly ITEM_REWARD_OVERRIDE: ModifierOverride[] = [];
  /**
   * Override generated item rolls after a specific wave.
   *
   * Uses the same rules as {@linkcode ITEM_REWARD_OVERRIDE}. The key is the wave that was just cleared.
   */
  readonly WAVE_ITEM_REWARD_OVERRIDE: Partial<Record<number, ModifierOverride[]>> = {};

  /** If `true`, disable all non-scripted opponent trainer encounters. */
  // TODO: Merge into `BATTLE_TYPE_OVERRIDE`
  readonly DISABLE_STANDARD_TRAINERS_OVERRIDE: boolean = false;

  /**
   * Set all non-scripted waves to use the selected battle type.
   *
   * Ignored if set to {@linkcode BattleType.TRAINER} and `DISABLE_STANDARD_TRAINERS_OVERRIDE` is `true`.
   */
  readonly BATTLE_TYPE_OVERRIDE: Exclude<BattleType, BattleType.CLEAR> | null = null;

  /** Force a Haunted trainer on the starting non-scripted wave, bypassing seasonal odds and mystery events. */
  readonly STARTING_HAUNTED_TRAINER_OVERRIDE: boolean = false;

  /** 0-100 chance on eligible waves; bypasses season and cooldown, but not Tower completion or protected encounters. */
  readonly HAUNTED_ENCOUNTER_CHANCE_OVERRIDE: number | null = null;

  /** Force all random trainer types to be the provided type. */
  readonly RANDOM_TRAINER_OVERRIDE: RandomTrainerOverride | null = null;
}

export const defaultOverrides = new DefaultOverrides();

export const activeOverrides = { ...defaultOverrides, ...overrides } satisfies InstanceType<OverridesType>;

export type BattleStyleOverride = "double" | "triple" | "single" | "even-doubles" | "odd-doubles";

export type RandomTrainerOverride = {
  /** The Type of trainer to force */
  trainerType: Exclude<TrainerType, TrainerType.UNKNOWN>;
  /**
   * The {@linkcode TrainerVariant} to force.
   * @remarks
   * `TrainerVariant.DOUBLE` cannot be forced on the first wave of a game due to issues with trainer party generation.
   */
  trainerVariant?: TrainerVariant;
};

/** The type of the {@linkcode DefaultOverrides} class */
type OverridesType = typeof DefaultOverrides;
