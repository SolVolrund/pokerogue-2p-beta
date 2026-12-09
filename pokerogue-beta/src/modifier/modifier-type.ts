import { TYPE_BOOST_ITEM_BOOST_PERCENT } from "#app/constants";
import type { PlayerIndex } from "#app/battle-scene";
import { timedEventManager } from "#app/global-event-manager";
import { globalScene } from "#app/global-scene";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { getPokemonNameWithAffix } from "#app/messages";
import { activeOverrides } from "#app/overrides";
import { EvolutionItem } from "#balance/pokemon-evolutions";
import { getTmNumber, tmPoolTiers } from "#balance/tm-pool-tiers";
import { getBerryEffectDescription, getBerryName, getDamageReductionBerryTypeForMoveType } from "#data/berry";
import { CONTEST_TYPES, ContestType, contestTypeData } from "#data/contests/contest-type";
import { CONTEST_STAT_MAX, type PartialContestStats } from "#data/contests/contest-stats";
import { getDailyEventSeedLuck } from "#data/daily-seed/daily-run";
import { allMoves, modifierTypes } from "#data/data-lists";
import type { AlphLegendaryHelperId } from "#data/alph/legendary-helpers";
import type { FusionOptions } from "#data/fusion-options";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import { canReceiveFormSelectionItem, FORM_SELECTION_ITEMS, getReplacementFormItem, isFormSelectionItem } from "#data/form-selection-items";
import { getNatureName, getNatureStatMultiplier } from "#data/nature";
import { getPokeballDescription, getPokeballDisplayName } from "#data/pokeball";
import { SpeciesFormChangeCondition } from "#data/pokemon-forms";
import { AbilityId } from "#enums/ability-id";
import { getStatusEffectDescriptor } from "#data/status-effect";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BerryType } from "#enums/berry-type";
import { ChallengeType } from "#enums/challenge-type";
import { DOWSING_GROUPS, type DowsingGroup } from "#enums/dowsing-group";
import { FormChangeItem } from "#enums/form-change-item";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesFormKey } from "#enums/species-form-key";
import { SpeciesId } from "#enums/species-id";
import type { PermanentStat, TempBattleStat } from "#enums/stat";
import { getStatKey, Stat, TEMP_BATTLE_STATS } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { ZCrystal } from "#enums/z-crystal";
import type { EnemyPokemon, PlayerPokemon, Pokemon } from "#field/pokemon";
import { getCooldownHeldItemId, getTypeGemCooldownId, isCooldownHeldItem } from "#data/cooldown-held-items";
import {
  AddPokeballModifier,
  AddVoucherModifier,
  AttackTypeBoosterModifier,
  BerryPotModifier,
  PenPalLetterModifier,
  BuddyBallModifier,
  CooldownHeldItemModifier,
  BaseStatModifier,
  BerryModifier,
  BerserkGeneModifier,
  SilphScopeModifier,
  BoostBugSpawnModifier,
  BypassSpeedChanceModifier,
  ContactHeldItemTransferChanceModifier,
  CritBoosterModifier,
  CriticalCatchChanceBoosterModifier,
  DamageMoneyRewardModifier,
  DoubleBattleChanceBoosterModifier,
  DowsingMachineModifier,
  DestinyKnotModifier,
  EnemyAttackStatusEffectChanceModifier,
  EnemyDamageBoosterModifier,
  EnemyDamageReducerModifier,
  EnemyEndureChanceModifier,
  EnemyFusionChanceModifier,
  EnemyThiefTokenModifier,
  type EnemyPersistentModifier,
  EnemyStatusEffectHealChanceModifier,
  EnemyTurnHealModifier,
  EvolutionItemModifier,
  EvolutionStatBoosterModifier,
  EonFluteModifier,
  EvoTrackerModifier,
  ExpBalanceModifier,
  ExpBoosterModifier,
  ExpShareModifier,
  ExtraModifierModifier,
  FieldEffectModifier,
  FlinchChanceModifier,
  FusePokemonModifier,
  GammaRayBurstModifier,
  GigantamaxAccessModifier,
  GrandLaurelModifier,
  HealingBoosterModifier,
  HealShopCostModifier,
  HiddenAbilityRateBoosterModifier,
  HitHealModifier,
  IronBallModifier,
  JingleBellModifier,
  IvScannerModifier,
  LaggingTailModifier,
  LevelIncrementBoosterModifier,
  LegendaryHelperModifier,
  LinkingCordGoldModifier,
  LoadedDiceModifier,
  LockModifierTiersModifier,
  MapModifier,
  MirrorHerbModifier,
  OldSeaMapModifier,
  HauntingSkullModifier,
  HauntingSpiritModifier,
  MegaEvolutionAccessModifier,
  type Modifier,
  MoneyInterestModifier,
  MoneyMultiplierModifier,
  MoneyRewardModifier,
  MultipleParticipantExpBonusModifier,
  type PersistentModifier,
  PokemonAllMovePpRestoreModifier,
  PokemonBaseStatFlatModifier,
  PokemonBaseStatTotalModifier,
  PokemonExpBoosterModifier,
  PokemonFormChangeItemModifier,
  PartnerCapModifier,
  PokemonFriendshipBoosterModifier,
  PokemonHeldItemModifier,
  PokemonHpRestoreModifier,
  PokemonIncrementingStatModifier,
  PokemonInstantReviveModifier,
  PokemonLevelIncrementModifier,
  PokemonMoveAccuracyBoosterModifier,
  PokemonMultiHitModifier,
  PokemonNatureChangeModifier,
  PokemonNatureWeightModifier,
  PokemonPpRestoreModifier,
  PokemonPpUpModifier,
  PokeblockKitModifier,
  PokeblockModifier,
  PokemonStatusHealModifier,
  PreserveBerryModifier,
  RememberMoveModifier,
  ResetNegativeStatStageModifier,
  ScreenEffectModifier,
  ShinyRateBoosterModifier,
  ShinyBadgeModifier,
  SpeciesCritBoosterModifier,
  SpeciesStatBoosterModifier,
  StickyBarbModifier,
  SurviveDamageModifier,
  SwitchEffectTransferModifier,
  TempCritBoosterModifier,
  TempExtraModifierModifier,
  TempStatStageBoosterModifier,
  TerastallizeAccessModifier,
  TerastallizeModifier,
  TmModifier,
  TurnHealModifier,
  TurnHeldItemTransferModifier,
  TurnStatusEffectModifier,
  TypeGemModifier,
  UnownBoxModifier,
  ZCrystalModifier,
  ZMoveAccessModifier,
  BoosterEnergyModifier,
} from "#modifiers/modifier";
import type { PokemonMove } from "#moves/pokemon-move";
import { getVoucherTypeIcon, getVoucherTypeName, VoucherType } from "#system/voucher";
import type { ModifierTypeFunc, WeightedModifierTypeWeightFunc } from "#types/modifier-types";
import type { ObjectValues } from "#types/type-helpers";
import type { PokemonMoveSelectFilter, PokemonSelectFilter } from "#ui/party-ui-handler";
import { PartyUiHandler } from "#ui/party-ui-handler";
import { getModifierTierTextTint } from "#ui/text";
import { applyChallenges } from "#utils/challenge-utils";
import { BooleanHolder, formatMoney, NumberHolder, randSeedInt, randSeedItem } from "#utils/common";
import { getEnumKeys, getEnumValues } from "#utils/enums";
import { areResistBerriesEnabled, isModifierAllowedByItemSettings } from "#utils/item-settings-utils";
import { isLoadedDiceBoostedMove } from "#utils/loaded-dice-utils";
import { getModifierPoolForType, getModifierType } from "#utils/modifier-utils";
import { rollRewardTier } from "#utils/reward-tier";
import { toCamelCase } from "#utils/strings";
import { canReceiveThread, getAvailableThreadColors, getUnmatchedThreadColors, isThreadColor, isSoulLinkEnabled, type ThreadColor } from "#utils/soul-bond";
import {
  getReceivableZCrystalsForParty,
  getReceivableZCrystalsForPokemon,
  getZCrystalLocaleKey,
  hasZMoveAccessForParty,
} from "#utils/z-move-utils";
import i18next from "i18next";

const outputModifierData = false;
const useMaxWeightForOutput = false;
const TYPE_GEM_BOOST_PERCENT = 30;

const ARCEUS_LEGEND_PLATE_REQUIRED_ITEMS = [
  FormChangeItem.FIST_PLATE,
  FormChangeItem.SKY_PLATE,
  FormChangeItem.TOXIC_PLATE,
  FormChangeItem.EARTH_PLATE,
  FormChangeItem.STONE_PLATE,
  FormChangeItem.INSECT_PLATE,
  FormChangeItem.SPOOKY_PLATE,
  FormChangeItem.IRON_PLATE,
  FormChangeItem.FLAME_PLATE,
  FormChangeItem.SPLASH_PLATE,
  FormChangeItem.MEADOW_PLATE,
  FormChangeItem.ZAP_PLATE,
  FormChangeItem.MIND_PLATE,
  FormChangeItem.ICICLE_PLATE,
  FormChangeItem.DRACO_PLATE,
  FormChangeItem.DREAD_PLATE,
  FormChangeItem.PIXIE_PLATE,
] as const;

function hasAllArceusLegendPlateRequirements(pokemon: Pokemon): boolean {
  if (!pokemon.hasSpecies(SpeciesId.ARCEUS)) {
    return false;
  }

  const heldFormChangeItems = new Set(
    pokemon
      .getHeldItems()
      .filter(modifier => modifier instanceof PokemonFormChangeItemModifier)
      .map(modifier => (modifier as PokemonFormChangeItemModifier).formChangeItem),
  );

  return ARCEUS_LEGEND_PLATE_REQUIRED_ITEMS.every(item => heldFormChangeItems.has(item));
}

type NewModifierFunc = (type: ModifierType, args: any[]) => Modifier;

export class ModifierType {
  public id: string;
  public localeKey: string;
  public iconImage: string;
  public group: string;
  public soundName: string;
  public tier: ModifierTier;
  protected newModifierFunc: NewModifierFunc | null;

  /**
   * Checks if the modifier type is of a specific type
   * @param modifierType - The type to check against
   * @returns Whether the modifier type is of the specified type
   */
  public is<K extends ModifierTypeString>(modifierType: K): this is ModifierTypeInstanceMap[K] {
    const targetType = ModifierTypeConstructorMap[modifierType];
    if (!targetType) {
      return false;
    }
    return this instanceof targetType;
  }

  constructor(
    localeKey: string | null,
    iconImage: string | null,
    newModifierFunc: NewModifierFunc | null,
    group?: string,
    soundName?: string,
  ) {
    this.localeKey = localeKey!; // TODO: is this bang correct?
    this.iconImage = iconImage!; // TODO: is this bang correct?
    this.group = group!; // TODO: is this bang correct?
    this.soundName = soundName ?? "se/restore";
    this.newModifierFunc = newModifierFunc;
  }

  get name(): string {
    return i18next.t(`${this.localeKey}.name` as any);
  }

  getDescription(): string {
    return i18next.t(`${this.localeKey}.description` as any);
  }

  setTier(tier: ModifierTier): void {
    this.tier = tier;
  }

  getOrInferTier(poolType: ModifierPoolType = ModifierPoolType.PLAYER): ModifierTier | null {
    if (this.tier) {
      return this.tier;
    }
    if (!this.id) {
      return null;
    }
    let poolTypes: ModifierPoolType[];
    switch (poolType) {
      case ModifierPoolType.PLAYER:
        poolTypes = [poolType, ModifierPoolType.TRAINER, ModifierPoolType.WILD];
        break;
      case ModifierPoolType.WILD:
        poolTypes = [poolType, ModifierPoolType.PLAYER, ModifierPoolType.TRAINER];
        break;
      case ModifierPoolType.TRAINER:
        poolTypes = [poolType, ModifierPoolType.PLAYER, ModifierPoolType.WILD];
        break;
      default:
        poolTypes = [poolType];
        break;
    }
    // Try multiple pool types in case of stolen items
    for (const type of poolTypes) {
      const pool = getModifierPoolForType(type);
      for (const tier of getEnumValues(ModifierTier)) {
        if (!Object.hasOwn(pool, tier)) {
          continue;
        }
        if (pool[tier].find(m => (m as WeightedModifierType).modifierType.id === this.id)) {
          return (this.tier = tier);
        }
      }
    }
    return null;
  }

  /**
   * Populates item id for ModifierType instance
   * @param func
   */
  withIdFromFunc(func: ModifierTypeFunc): ModifierType {
    this.id = Object.keys(modifierTypeInitObj).find(k => modifierTypeInitObj[k] === func)!; // TODO: is this bang correct?
    return this;
  }

  /**
   * Populates item tier for ModifierType instance
   * Tier is a necessary field for items that appear in player shop (determines the Pokeball visual they use)
   * To find the tier, this function performs a reverse lookup of the item type in modifier pools
   * It checks the weight of the item and will use the first tier for which the weight is greater than 0
   * This is to allow items to be in multiple item pools depending on the conditions, for example for events
   * If all tiers have a weight of 0 for the item, the first tier where the item was found is used
   * @param poolType Default 'ModifierPoolType.PLAYER'. Which pool to lookup item tier from
   * @param party optional. Needed to check the weight of modifiers with conditional weight (see {@linkcode WeightedModifierTypeWeightFunc})
   *  if not provided or empty, the weight check will be ignored
   * @param rerollCount Default `0`. Used to check the weight of modifiers with conditional weight (see {@linkcode WeightedModifierTypeWeightFunc})
   */
  withTierFromPool(
    poolType: ModifierPoolType = ModifierPoolType.PLAYER,
    party?: PlayerPokemon[],
    rerollCount = 0,
  ): ModifierType {
    let defaultTier: undefined | ModifierTier;
    for (const tier of Object.values(getModifierPoolForType(poolType))) {
      for (const modifier of tier) {
        if (this.id === modifier.modifierType.id) {
          let weight: number;
          if (modifier.weight instanceof Function) {
            weight = party ? modifier.weight(party, rerollCount) : 0;
          } else {
            weight = modifier.weight;
          }
          if (weight > 0) {
            this.tier = modifier.modifierType.tier;
            return this;
          }
          if (defaultTier == null) {
            // If weight is 0, keep track of the first tier where the item was found
            defaultTier = modifier.modifierType.tier;
          }
        }
      }
    }

    // Didn't find a pool with weight > 0, fallback to first tier where the item was found, if any
    if (defaultTier) {
      this.tier = defaultTier;
    }

    return this;
  }

  newModifier(...args: any[]): Modifier | null {
    // biome-ignore lint/complexity/useOptionalChain: Changing to optional would coerce null return into undefined
    return this.newModifierFunc && this.newModifierFunc(this, args);
  }
}

type ModifierTypeGeneratorFunc = (party: readonly Pokemon[], pregenArgs?: any[]) => ModifierType | null;

export class ModifierTypeGenerator extends ModifierType {
  private genTypeFunc: ModifierTypeGeneratorFunc;

  constructor(genTypeFunc: ModifierTypeGeneratorFunc) {
    super(null, null, null);
    this.genTypeFunc = genTypeFunc;
  }

  generateType(party: readonly Pokemon[], pregenArgs?: any[]) {
    const ret = this.genTypeFunc(party, pregenArgs);
    if (ret) {
      ret.id = this.id;
      ret.setTier(this.tier);
    }
    return ret;
  }
}

export interface GeneratedPersistentModifierType {
  getPregenArgs(): any[];
}

function getPregenArgsForItemSettings(modifierType: ModifierType): any[] | undefined {
  const generatedModifierType = modifierType as Partial<GeneratedPersistentModifierType>;
  return typeof generatedModifierType.getPregenArgs === "function" ? generatedModifierType.getPregenArgs() : undefined;
}

function isGeneratedModifierAllowedByItemSettings(modifierType: ModifierType | null): boolean {
  return !modifierType || isModifierAllowedByItemSettings(modifierType.id, getPregenArgsForItemSettings(modifierType));
}

export class AddPokeballModifierType extends ModifierType {
  private pokeballType: PokeballType;
  private count: number;

  constructor(iconImage: string, pokeballType: PokeballType, count: number) {
    super("", iconImage, (_type, _args) => new AddPokeballModifier(this, pokeballType, count), "pb", "se/pb_bounce_1");
    this.pokeballType = pokeballType;
    this.count = count;
  }

  get name(): string {
    return this.getName();
  }

  getName(playerIndex: PlayerIndex = globalScene.activePlayerIndex): string {
    return i18next.t("modifierType:ModifierType.AddPokeballModifierType.name", {
      modifierCount: this.count,
      pokeballName: getPokeballDisplayName(this.pokeballType, globalScene.getPlayerState(playerIndex).ballDesign),
    });
  }

  getDescription(playerIndex: PlayerIndex = globalScene.activePlayerIndex): string {
    const design = globalScene.getPlayerState(playerIndex).ballDesign;
    const inventory = i18next.t("modifierType:ModifierType.AddPokeballModifierType.inventory", {
      modifierCount: this.count,
      pokeballName: getPokeballDisplayName(this.pokeballType, design),
      pokeballAmount: globalScene.getPlayerPokeballCounts(playerIndex)[this.pokeballType] ?? 0,
    });
    return `${inventory}\n${getPokeballDescription(this.pokeballType, design)}`;
  }
}

export class AddVoucherModifierType extends ModifierType {
  private voucherType: VoucherType;
  private count: number;

  constructor(voucherType: VoucherType, count: number) {
    super(
      "",
      getVoucherTypeIcon(voucherType),
      (_type, _args) => new AddVoucherModifier(this, voucherType, count),
      "voucher",
    );
    this.count = count;
    this.voucherType = voucherType;
  }

  get name(): string {
    return i18next.t("modifierType:ModifierType.AddVoucherModifierType.name", {
      modifierCount: this.count,
      voucherTypeName: getVoucherTypeName(this.voucherType),
    });
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.AddVoucherModifierType.description", {
      modifierCount: this.count,
      voucherTypeName: getVoucherTypeName(this.voucherType),
    });
  }
}

export class PokemonModifierType extends ModifierType {
  public selectFilter: PokemonSelectFilter | undefined;

  constructor(
    localeKey: string,
    iconImage: string,
    newModifierFunc: NewModifierFunc,
    selectFilter?: PokemonSelectFilter,
    group?: string,
    soundName?: string,
  ) {
    super(localeKey, iconImage, newModifierFunc, group, soundName);

    this.selectFilter = selectFilter;
  }
}

export class PokemonHeldItemModifierType extends PokemonModifierType {
  constructor(
    localeKey: string,
    iconImage: string,
    newModifierFunc: NewModifierFunc,
    group?: string,
    soundName?: string,
  ) {
    super(
      localeKey,
      iconImage,
      newModifierFunc,
      (pokemon: PlayerPokemon) => {
        const dummyModifier = this.newModifier(pokemon);
        if (isCooldownHeldItem(dummyModifier)) {
          const owner = globalScene.getPlayerIndexForPokemon(pokemon);
          if (owner === undefined || !globalScene.canReceiveCooldownHeldItem(getCooldownHeldItemId(dummyModifier), owner)) {
            return PartyUiHandler.NoEffectMessage;
          }
        }
        const matchingModifier = globalScene.findModifierForPokemon(
          m => m instanceof PokemonHeldItemModifier && m.match(dummyModifier),
          pokemon,
        ) as PokemonHeldItemModifier;
        const maxStackCount = dummyModifier.getMaxStackCount();
        if (!maxStackCount) {
          return i18next.t("modifierType:ModifierType.PokemonHeldItemModifierType.extra.inoperable", {
            pokemonName: getPokemonNameWithAffix(pokemon),
          });
        }
        if (matchingModifier && matchingModifier.stackCount + dummyModifier.stackCount > maxStackCount) {
          return i18next.t("modifierType:ModifierType.PokemonHeldItemModifierType.extra.tooMany", {
            pokemonName: getPokemonNameWithAffix(pokemon),
          });
        }
        return null;
      },
      group,
      soundName,
    );
  }

  newModifier(...args: any[]): PokemonHeldItemModifier {
    return super.newModifier(...args) as PokemonHeldItemModifier;
  }
}

export class PenPalLetterModifierType extends PokemonHeldItemModifierType implements GeneratedPersistentModifierType {
  constructor(public readonly student: string) {
    super(
      "modifierType:ModifierType.PEN_PAL_LETTER",
      `pen_${student.toLowerCase()}_letter`,
      (type, args) => new PenPalLetterModifier(type, (args[0] as Pokemon).id, student),
      "pen_pal",
    );
  }

  get name(): string {
    return i18next.t("modifierType:ModifierType.PEN_PAL_LETTER.name", { student: this.student });
  }

  getPregenArgs(): any[] {
    return [this.student];
  }
}

export class ZCrystalModifierType extends PokemonHeldItemModifierType implements GeneratedPersistentModifierType {
  public readonly zCrystal: ZCrystal;

  constructor(localeKey: string, zCrystal: ZCrystal) {
    super(
      localeKey,
      zCrystal,
      (type, args) => {
        const pokemon = args[0] as Pokemon;
        const existingZCrystals = globalScene.findModifiersForPokemon(
          modifier => modifier instanceof ZCrystalModifier && modifier.pokemonId === pokemon.id,
          pokemon,
        );

        return new ZCrystalModifier(type as ZCrystalModifierType, pokemon.id, zCrystal, existingZCrystals.length === 0);
      },
      "z_crystal",
    );

    this.zCrystal = zCrystal;

    const heldItemSelectFilter = this.selectFilter;
    this.selectFilter = (pokemon: PlayerPokemon) => {
      const heldItemResult = heldItemSelectFilter?.(pokemon);
      if (heldItemResult != null) {
        return heldItemResult;
      }

      return getReceivableZCrystalsForPokemon(pokemon).includes(zCrystal) ? null : PartyUiHandler.NoEffectMessage;
    };
  }

  getPregenArgs(): any[] {
    return [this.zCrystal];
  }
}

export class TerastallizeModifierType extends PokemonModifierType {
  private teraType: PokemonType;

  constructor(teraType: PokemonType) {
    super(
      "",
      `${PokemonType[teraType].toLowerCase()}_tera_shard`,
      (type, args) => new TerastallizeModifier(type as TerastallizeModifierType, (args[0] as Pokemon).id, teraType),
      (pokemon: PlayerPokemon) => {
        if (
          [pokemon.species.speciesId, pokemon.fusionSpecies?.speciesId].filter(
            s => s === SpeciesId.TERAPAGOS || s === SpeciesId.OGERPON || s === SpeciesId.SHEDINJA,
          ).length > 0
        ) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "tera_shard",
    );

    this.teraType = teraType;
  }

  get name(): string {
    return i18next.t("modifierType:ModifierType.TerastallizeModifierType.name", {
      teraType: i18next.t(`pokemonInfo:type.${toCamelCase(PokemonType[this.teraType])}`),
    });
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.TerastallizeModifierType.description", {
      teraType: i18next.t(`pokemonInfo:type.${toCamelCase(PokemonType[this.teraType])}`),
    });
  }

  getPregenArgs(): any[] {
    return [this.teraType];
  }
}

export class PokemonHpRestoreModifierType extends PokemonModifierType {
  protected restorePoints: number;
  protected restorePercent: number;
  protected healStatus: boolean;

  constructor(
    localeKey: string,
    iconImage: string,
    restorePoints: number,
    restorePercent: number,
    healStatus = false,
    newModifierFunc?: NewModifierFunc,
    selectFilter?: PokemonSelectFilter,
    group?: string,
  ) {
    super(
      localeKey,
      iconImage,
      newModifierFunc
        || ((_type, args) =>
          new PokemonHpRestoreModifier(
            this,
            (args[0] as PlayerPokemon).id,
            this.restorePoints,
            this.restorePercent,
            this.healStatus,
            false,
          )),
      selectFilter
        || ((pokemon: PlayerPokemon) => {
          if (
            !pokemon.hp
            || (pokemon.isFullHp()
              && (!this.healStatus || (!pokemon.status && !pokemon.getTag(BattlerTagType.CONFUSED))))
          ) {
            return PartyUiHandler.NoEffectMessage;
          }
          return null;
        }),
      group || "potion",
    );

    this.restorePoints = restorePoints;
    this.restorePercent = restorePercent;
    this.healStatus = healStatus;
  }

  /** Base recovery without player-side healing boosters, capped at the missing HP. */
  getBaseRecovery(maxHp: number, hp: number): number {
    return PokemonHpRestoreModifier.getRecovery(hp, maxHp, this.restorePoints, this.restorePercent);
  }

  getDescription(): string {
    return this.restorePoints
      ? i18next.t("modifierType:ModifierType.PokemonHpRestoreModifierType.description", {
          restorePoints: this.restorePoints,
          restorePercent: this.restorePercent,
        })
      : this.healStatus
        ? i18next.t("modifierType:ModifierType.PokemonHpRestoreModifierType.extra.fullyWithStatus")
        : i18next.t("modifierType:ModifierType.PokemonHpRestoreModifierType.extra.fully");
  }
}

export class PokemonReviveModifierType extends PokemonHpRestoreModifierType {
  constructor(localeKey: string, iconImage: string, restorePercent: number) {
    super(
      localeKey,
      iconImage,
      0,
      restorePercent,
      false,
      (_type, args) =>
        new PokemonHpRestoreModifier(this, (args[0] as PlayerPokemon).id, 0, this.restorePercent, false, true),
      (pokemon: PlayerPokemon) => {
        if (!pokemon.isFainted()) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "revive",
    );

    this.selectFilter = (pokemon: PlayerPokemon) => {
      const selectStatus = new BooleanHolder(pokemon.hp !== 0);
      applyChallenges(ChallengeType.PREVENT_REVIVE, selectStatus);
      if (selectStatus.value) {
        return PartyUiHandler.NoEffectMessage;
      }
      return null;
    };
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonReviveModifierType.description", {
      restorePercent: this.restorePercent,
    });
  }
}

export class PartnerPokemonReviveModifierType extends PokemonReviveModifierType {}

export class PokemonStatusHealModifierType extends PokemonModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      (_type, args) => new PokemonStatusHealModifier(this, (args[0] as PlayerPokemon).id),
      (pokemon: PlayerPokemon) => {
        if (!pokemon.hp || (!pokemon.status && !pokemon.getTag(BattlerTagType.CONFUSED))) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
    );
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonStatusHealModifierType.description");
  }
}

export abstract class PokemonMoveModifierType extends PokemonModifierType {
  public moveSelectFilter: PokemonMoveSelectFilter | undefined;

  constructor(
    localeKey: string,
    iconImage: string,
    newModifierFunc: NewModifierFunc,
    selectFilter?: PokemonSelectFilter,
    moveSelectFilter?: PokemonMoveSelectFilter,
    group?: string,
  ) {
    super(localeKey, iconImage, newModifierFunc, selectFilter, group);

    this.moveSelectFilter = moveSelectFilter;
  }
}

export class PokemonPpRestoreModifierType extends PokemonMoveModifierType {
  protected restorePoints: number;

  constructor(localeKey: string, iconImage: string, restorePoints: number) {
    super(
      localeKey,
      iconImage,
      (_type, args) =>
        new PokemonPpRestoreModifier(this, (args[0] as PlayerPokemon).id, args[1] as number, this.restorePoints),
      (_pokemon: PlayerPokemon) => {
        return null;
      },
      (pokemonMove: PokemonMove) => {
        if (!pokemonMove.ppUsed) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "ether",
    );

    this.restorePoints = restorePoints;
  }

  getDescription(): string {
    return this.restorePoints > -1
      ? i18next.t("modifierType:ModifierType.PokemonPpRestoreModifierType.description", {
          restorePoints: this.restorePoints,
        })
      : i18next.t("modifierType:ModifierType.PokemonPpRestoreModifierType.extra.fully");
  }
}

export class PokemonAllMovePpRestoreModifierType extends PokemonModifierType {
  protected restorePoints: number;

  constructor(localeKey: string, iconImage: string, restorePoints: number) {
    super(
      localeKey,
      iconImage,
      (_type, args) => new PokemonAllMovePpRestoreModifier(this, (args[0] as PlayerPokemon).id, this.restorePoints),
      (pokemon: PlayerPokemon) => {
        if (pokemon.getMovesetForPpRestore().filter(m => m.ppUsed).length === 0) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "elixir",
    );

    this.restorePoints = restorePoints;
  }

  getDescription(): string {
    return this.restorePoints > -1
      ? i18next.t("modifierType:ModifierType.PokemonAllMovePpRestoreModifierType.description", {
          restorePoints: this.restorePoints,
        })
      : i18next.t("modifierType:ModifierType.PokemonAllMovePpRestoreModifierType.extra.fully");
  }
}

export class PokemonPpUpModifierType extends PokemonMoveModifierType {
  protected upPoints: number;

  constructor(localeKey: string, iconImage: string, upPoints: number) {
    super(
      localeKey,
      iconImage,
      (_type, args) => new PokemonPpUpModifier(this, (args[0] as PlayerPokemon).id, args[1] as number, this.upPoints),
      (_pokemon: PlayerPokemon) => {
        return null;
      },
      (pokemonMove: PokemonMove) => {
        if (pokemonMove.getMove().pp < 5 || pokemonMove.ppUp >= 3 || pokemonMove.maxPpOverride) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "ppUp",
    );

    this.upPoints = upPoints;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonPpUpModifierType.description", { upPoints: this.upPoints });
  }
}

export class PokemonNatureChangeModifierType extends PokemonModifierType {
  protected nature: Nature;

  constructor(nature: Nature) {
    super(
      "",
      `mint_${
        getEnumKeys(Stat)
          .find(s => getNatureStatMultiplier(nature, Stat[s]) > 1)
          ?.toLowerCase() || "neutral"
      }`,
      (_type, args) => new PokemonNatureChangeModifier(this, (args[0] as PlayerPokemon).id, this.nature),
      (pokemon: PlayerPokemon) => {
        if (pokemon.getNature() === this.nature) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "mint",
    );

    this.nature = nature;
  }

  get name(): string {
    return i18next.t("modifierType:ModifierType.PokemonNatureChangeModifierType.name", {
      natureName: getNatureName(this.nature),
    });
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonNatureChangeModifierType.description", {
      natureName: getNatureName(this.nature, true, true, true),
    });
  }
}

export class RememberMoveModifierType extends PokemonModifierType {
  constructor(localeKey: string, iconImage: string, group?: string) {
    super(
      localeKey,
      iconImage,
      (type, args) => new RememberMoveModifier(type, (args[0] as PlayerPokemon).id, args[1] as number),
      (pokemon: PlayerPokemon) => {
        if (pokemon.getLearnableLevelMoves().length === 0) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      group,
    );
  }
}

export class PokeblockModifierType extends PokemonModifierType {
  private statGains: PartialContestStats;

  constructor(localeKey: string, iconImage: string, statGains: PartialContestStats) {
    super(
      localeKey,
      iconImage,
      (type, args) => new PokeblockModifier(type, (args[0] as PlayerPokemon).id, this.statGains),
      (pokemon: PlayerPokemon) => {
        const playerIndex = globalScene.getPlayerIndexForPokemon(pokemon) ?? globalScene.activePlayerIndex;
        const contestStats = globalScene.getPlayerGameData(playerIndex).getPokemonContestStats(pokemon);
        const hasRoomForGain = CONTEST_TYPES.some(contestType => {
          const amount = this.statGains[contestType] ?? 0;
          return amount > 0 && contestStats[contestType] < CONTEST_STAT_MAX;
        });

        return hasRoomForGain ? null : PartyUiHandler.NoEffectMessage;
      },
      "pokeblock",
    );

    this.statGains = { ...statGains };
  }

  getDescription(): string {
    const boostedTypes = CONTEST_TYPES.filter(contestType => (this.statGains[contestType] ?? 0) > 0);
    const amount = boostedTypes.length > 0 ? (this.statGains[boostedTypes[0]] ?? 0) : 0;

    if (boostedTypes.length === CONTEST_TYPES.length) {
      return i18next.t("modifierType:ModifierType.PokeblockModifierType.descriptionAll", { amount });
    }

    const contestType = boostedTypes[0] ?? ContestType.COOL;
    return i18next.t("modifierType:ModifierType.PokeblockModifierType.description", {
      amount,
      condition: contestTypeData[contestType].name,
    });
  }
}

export class DoubleBattleChanceBoosterModifierType extends ModifierType {
  private maxBattles: number;

  constructor(localeKey: string, iconImage: string, maxBattles: number) {
    super(localeKey, iconImage, (_type, _args) => new DoubleBattleChanceBoosterModifier(this, maxBattles), "lure");

    this.maxBattles = maxBattles;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.DoubleBattleChanceBoosterModifierType.description", {
      battleCount: this.maxBattles,
    });
  }
}

export class TempStatStageBoosterModifierType extends ModifierType implements GeneratedPersistentModifierType {
  private stat: TempBattleStat;
  private nameKey: string;
  private quantityKey: string;

  constructor(stat: TempBattleStat) {
    const nameKey = TempStatStageBoosterModifierTypeGenerator.items[stat];
    super("", nameKey, (_type, _args) => new TempStatStageBoosterModifier(this, this.stat, 5));

    this.stat = stat;
    this.nameKey = nameKey;
    this.quantityKey = stat === Stat.ACC ? "stage" : "percentage";
  }

  get name(): string {
    return i18next.t(`modifierType:TempStatStageBoosterItem.${this.nameKey}`);
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.TempStatStageBoosterModifierType.description", {
      stat: i18next.t(getStatKey(this.stat)),
      amount: i18next.t(`modifierType:ModifierType.TempStatStageBoosterModifierType.extra.${this.quantityKey}`),
    });
  }

  getPregenArgs(): any[] {
    return [this.stat];
  }
}

export class DestinyKnotModifierType extends PokemonHeldItemModifierType implements GeneratedPersistentModifierType {
  constructor(public color: ThreadColor) {
    super(
      "modifierType:ModifierType.DestinyKnotModifierType",
      `destiny_knot_${color}`,
      (type, args) => new DestinyKnotModifier(type, (args[0] as Pokemon).id, color),
      "destiny_knot",
    );
    this.selectFilter = pokemon =>
      canReceiveThread(pokemon, color)
        ? null
        : i18next.t("modifierType:ModifierType.PokemonHeldItemModifierType.extra.inoperable", {
            pokemonName: getPokemonNameWithAffix(pokemon),
          });
  }

  get name(): string {
    return i18next.t("modifierType:ModifierType.DestinyKnotModifierType.name", {
      color: i18next.t(`modifierType:ModifierType.DestinyKnotModifierType.colors.${this.color}`),
    });
  }

  getPregenArgs(): any[] {
    return [this.color];
  }
}

export class BerryModifierType extends PokemonHeldItemModifierType implements GeneratedPersistentModifierType {
  private berryType: BerryType;

  constructor(berryType: BerryType) {
    super(
      "",
      `${BerryType[berryType].toLowerCase()}_berry`,
      (type, args) => new BerryModifier(type, (args[0] as Pokemon).id, berryType),
      "berry",
    );

    this.berryType = berryType;
    this.id = "BERRY"; // needed to prevent harvest item deletion; remove after modifier rework
  }

  get name(): string {
    return getBerryName(this.berryType);
  }

  getDescription(): string {
    return getBerryEffectDescription(this.berryType);
  }

  getPregenArgs(): any[] {
    return [this.berryType];
  }
}

function getMirrorHerbModifierType(): PokemonHeldItemModifierType {
  const ret = new PokemonHeldItemModifierType(
    "modifierType:ModifierType.MIRROR_HERB",
    "mirror_herb",
    (type, args) => new MirrorHerbModifier(type, (args[0] as Pokemon).id),
    "mirror_herb",
  );
  ret.id = "MIRROR_HERB";
  return ret;
}

const RESTORATIVE_BERRY_TYPES = [BerryType.LUM, BerryType.LEPPA, BerryType.SITRUS] as const;
const STAT_BERRY_TYPES = [
  BerryType.LIECHI,
  BerryType.GANLON,
  BerryType.SALAC,
  BerryType.PETAYA,
  BerryType.APICOT,
  BerryType.LANSAT,
  BerryType.STARF,
] as const;
const REACTIVE_BERRY_TYPES = [
  BerryType.ENIGMA,
  BerryType.ROWAP,
  BerryType.KEE,
  BerryType.MARANGA,
  BerryType.JABOCA,
  BerryType.CUSTAP,
] as const;
const REGULAR_MOVE_TYPES = Array.from(
  { length: PokemonType.FAIRY - PokemonType.NORMAL + 1 },
  (_, offset) => (PokemonType.NORMAL + offset) as PokemonType,
);
const ALL_DAMAGE_REDUCTION_BERRY_TYPES = REGULAR_MOVE_TYPES.map(type =>
  getDamageReductionBerryTypeForMoveType(type),
).filter((berryType): berryType is BerryType => berryType != null);

function getUsefulDamageReductionBerryTypes(pokemon?: Pokemon): BerryType[] {
  if (!pokemon) {
    return ALL_DAMAGE_REDUCTION_BERRY_TYPES;
  }

  return REGULAR_MOVE_TYPES.map(type => {
    if (pokemon.getAttackTypeEffectiveness(type) <= 1) {
      return undefined;
    }
    return getDamageReductionBerryTypeForMoveType(type);
  }).filter((berryType): berryType is BerryType => berryType != null);
}

function getRandomDamageReductionBerryType(pokemon?: Pokemon): BerryModifierType {
  const usefulBerryTypes = getUsefulDamageReductionBerryTypes(pokemon);
  const berryTypes =
    usefulBerryTypes.length > 0 && randSeedInt(10) < 7 ? usefulBerryTypes : ALL_DAMAGE_REDUCTION_BERRY_TYPES;
  return new BerryModifierType(randSeedItem(berryTypes));
}

function getRandomReactiveHeldItemType(): PokemonHeldItemModifierType {
  return new BerryModifierType(randSeedItem(REACTIVE_BERRY_TYPES));
}

interface BerryGroup {
  readonly weight: number;
  readonly generate: () => PokemonHeldItemModifierType;
  readonly enabled: boolean;
}

function getRandomGroupedBerryHeldItemType(pokemon?: Pokemon): PokemonHeldItemModifierType {
  const groups: BerryGroup[] = [
    { weight: 35, generate: () => new BerryModifierType(randSeedItem(RESTORATIVE_BERRY_TYPES)), enabled: true },
    { weight: 20, generate: () => new BerryModifierType(randSeedItem(STAT_BERRY_TYPES)), enabled: true },
    {
      weight: 30,
      generate: () => getRandomDamageReductionBerryType(pokemon),
      enabled: areResistBerriesEnabled() && ALL_DAMAGE_REDUCTION_BERRY_TYPES.length > 0,
    },
    { weight: 15, generate: getRandomReactiveHeldItemType, enabled: true },
  ].filter(group => group.enabled);

  let roll = randSeedInt(groups.reduce((total, group) => total + group.weight, 0));
  for (const group of groups) {
    if (roll < group.weight) {
      return group.generate();
    }
    roll -= group.weight;
  }

  return groups[groups.length - 1].generate();
}

enum AttackTypeBoosterItem {
  SILK_SCARF,
  BLACK_BELT,
  SHARP_BEAK,
  POISON_BARB,
  SOFT_SAND,
  HARD_STONE,
  SILVER_POWDER,
  SPELL_TAG,
  METAL_COAT,
  CHARCOAL,
  MYSTIC_WATER,
  MIRACLE_SEED,
  MAGNET,
  TWISTED_SPOON,
  NEVER_MELT_ICE,
  DRAGON_FANG,
  BLACK_GLASSES,
  FAIRY_FEATHER,
}

enum TypeGemItem {
  NORMAL_GEM,
  FIGHTING_GEM,
  FLYING_GEM,
  POISON_GEM,
  GROUND_GEM,
  ROCK_GEM,
  BUG_GEM,
  GHOST_GEM,
  STEEL_GEM,
  FIRE_GEM,
  WATER_GEM,
  GRASS_GEM,
  ELECTRIC_GEM,
  PSYCHIC_GEM,
  ICE_GEM,
  DRAGON_GEM,
  DARK_GEM,
  FAIRY_GEM,
}

function isRegularItemType(type: PokemonType): boolean {
  return type >= PokemonType.NORMAL && type <= PokemonType.FAIRY;
}

function getAttackMoveItemTypes(pokemon: Pokemon, pokemonMove: PokemonMove): PokemonType[] {
  const move = pokemonMove.getMove();
  if (!move.is("AttackMove")) {
    return [];
  }

  const variableTypeAttr = move.getAttrs("VariableMoveTypeAttr")[0];
  return (variableTypeAttr?.getTypesForItemSpawn(pokemon, move) ?? [move.type]).filter(isRegularItemType);
}

export function getAvailableTypeGemTypes(pokemon: Pokemon): PokemonType[] {
  if (!pokemon.isAllowedInChallenge()) {
    return [];
  }
  return pokemon.getMoveset()
    .flatMap(move => getAttackMoveItemTypes(pokemon, move))
    .filter(type => {
      const itemId = getTypeGemCooldownId(type);
      if (pokemon.isPlayer()) {
        const owner = globalScene.getPlayerIndexForPokemon(pokemon);
        return owner !== undefined && globalScene.canReceiveCooldownHeldItem(itemId, owner);
      }
      return !pokemon.getHeldItems().some(item => isCooldownHeldItem(item) && getCooldownHeldItemId(item) === itemId);
    });
}

export class AttackTypeBoosterModifierType
  extends PokemonHeldItemModifierType
  implements GeneratedPersistentModifierType
{
  public moveType: PokemonType;
  public boostPercent: number;

  constructor(moveType: PokemonType, boostPercent: number) {
    super(
      "",
      `${AttackTypeBoosterItem[moveType]?.toLowerCase()}`,
      (_type, args) => new AttackTypeBoosterModifier(this, (args[0] as Pokemon).id, moveType, boostPercent),
    );

    this.moveType = moveType;
    this.boostPercent = boostPercent;
  }

  get name(): string {
    return i18next.t(`modifierType:AttackTypeBoosterItem.${AttackTypeBoosterItem[this.moveType]?.toLowerCase()}`);
  }

  getDescription(): string {
    // TODO: Need getTypeName?
    return i18next.t("modifierType:ModifierType.AttackTypeBoosterModifierType.description", {
      moveType: i18next.t(`pokemonInfo:type.${toCamelCase(PokemonType[this.moveType])}`),
    });
  }

  getPregenArgs(): any[] {
    return [this.moveType];
  }
}

export type SpeciesStatBoosterItem = keyof typeof SpeciesStatBoosterModifierTypeGenerator.items;

/** Modifier type for {@linkcode SpeciesStatBoosterModifier} */
export class SpeciesStatBoosterModifierType
  extends PokemonHeldItemModifierType
  implements GeneratedPersistentModifierType
{
  public key: SpeciesStatBoosterItem;

  constructor(key: SpeciesStatBoosterItem) {
    const item = SpeciesStatBoosterModifierTypeGenerator.items[key];
    super(
      `modifierType:SpeciesBoosterItem.${key}`,
      key.toLowerCase(),
      (type, args) =>
        new SpeciesStatBoosterModifier(type, (args[0] as Pokemon).id, item.stats, item.multiplier, item.species),
    );

    this.key = key;
  }

  getPregenArgs(): any[] {
    return [this.key];
  }
}

export class PokemonLevelIncrementModifierType extends PokemonModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      (_type, args) => new PokemonLevelIncrementModifier(this, (args[0] as PlayerPokemon).id),
      (_pokemon: PlayerPokemon) => null,
    );
  }

  getDescription(): string {
    let levels = 1;
    const hasCandyJar = globalScene.modifiers.find(modifier => modifier instanceof LevelIncrementBoosterModifier);
    if (hasCandyJar) {
      levels += hasCandyJar.stackCount;
    }
    return i18next.t("modifierType:ModifierType.PokemonLevelIncrementModifierType.description", { levels });
  }
}

export class AllPokemonLevelIncrementModifierType extends ModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(localeKey, iconImage, (_type, _args) => new PokemonLevelIncrementModifier(this, -1));
  }

  getDescription(): string {
    let levels = 1;
    const hasCandyJar = globalScene.modifiers.find(modifier => modifier instanceof LevelIncrementBoosterModifier);
    if (hasCandyJar) {
      levels += hasCandyJar.stackCount;
    }
    return i18next.t("modifierType:ModifierType.AllPokemonLevelIncrementModifierType.description", { levels });
  }
}

export class BaseStatBoosterModifierType
  extends PokemonHeldItemModifierType
  implements GeneratedPersistentModifierType
{
  private stat: PermanentStat;
  private key: string;

  constructor(stat: PermanentStat) {
    const key = BaseStatBoosterModifierTypeGenerator.items[stat];
    super("", key, (_type, args) => new BaseStatModifier(this, (args[0] as Pokemon).id, this.stat));

    this.stat = stat;
    this.key = key;
  }

  get name(): string {
    return i18next.t(`modifierType:BaseStatBoosterItem.${this.key}`);
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.BaseStatBoosterModifierType.description", {
      stat: i18next.t(getStatKey(this.stat)),
    });
  }

  getPregenArgs(): any[] {
    return [this.stat];
  }
}

/**
 * Shuckle Juice item
 */
export class PokemonBaseStatTotalModifierType
  extends PokemonHeldItemModifierType
  implements GeneratedPersistentModifierType
{
  private readonly statModifier: 10 | -15;

  constructor(statModifier: 10 | -15) {
    super(
      statModifier > 0
        ? "modifierType:ModifierType.MYSTERY_ENCOUNTER_SHUCKLE_JUICE_GOOD"
        : "modifierType:ModifierType.MYSTERY_ENCOUNTER_SHUCKLE_JUICE_BAD",
      statModifier > 0 ? "berry_juice_good" : "berry_juice_bad",
      (_type, args) => new PokemonBaseStatTotalModifier(this, (args[0] as Pokemon).id, statModifier),
    );
    this.statModifier = statModifier;
  }

  override getDescription(): string {
    return this.statModifier > 0
      ? i18next.t("modifierType:ModifierType.MYSTERY_ENCOUNTER_SHUCKLE_JUICE_GOOD.description")
      : i18next.t("modifierType:ModifierType.MYSTERY_ENCOUNTER_SHUCKLE_JUICE_BAD.description");
  }

  public getPregenArgs(): any[] {
    return [this.statModifier];
  }
}

class AllPokemonFullHpRestoreModifierType extends ModifierType {
  private descriptionKey: string;

  constructor(localeKey: string, iconImage: string, descriptionKey?: string, newModifierFunc?: NewModifierFunc) {
    super(
      localeKey,
      iconImage,
      newModifierFunc || ((_type, _args) => new PokemonHpRestoreModifier(this, -1, 0, 100, false)),
    );

    this.descriptionKey = descriptionKey!; // TODO: is this bang correct?
  }

  getDescription(): string {
    return i18next.t(
      `${this.descriptionKey || "modifierType:ModifierType.AllPokemonFullHpRestoreModifierType"}.description` as any,
    );
  }
}

class AllPokemonFullReviveModifierType extends AllPokemonFullHpRestoreModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      "modifierType:ModifierType.AllPokemonFullReviveModifierType",
      (_type, _args) => new PokemonHpRestoreModifier(this, -1, 0, 100, false, true),
    );
    this.group = "revive";
  }
}

export class MoneyRewardModifierType extends ModifierType {
  private moneyMultiplier: number;
  private moneyMultiplierDescriptorKey: string;

  constructor(localeKey: string, iconImage: string, moneyMultiplier: number, moneyMultiplierDescriptorKey: string) {
    super(localeKey, iconImage, (_type, _args) => new MoneyRewardModifier(this, moneyMultiplier), "money", "se/buy");

    this.moneyMultiplier = moneyMultiplier;
    this.moneyMultiplierDescriptorKey = moneyMultiplierDescriptorKey;
  }

  getDescription(): string {
    const moneyAmount = new NumberHolder(globalScene.getWaveMoneyAmount(this.moneyMultiplier));
    globalScene.applyModifiers(MoneyMultiplierModifier, true, moneyAmount);
    const formattedMoney = formatMoney(globalScene.moneyFormat, moneyAmount.value);

    return i18next.t("modifierType:ModifierType.MoneyRewardModifierType.description", {
      moneyMultiplier: i18next.t(this.moneyMultiplierDescriptorKey as any),
      moneyAmount: formattedMoney,
    });
  }
}

export class ExpBoosterModifierType extends ModifierType {
  private boostPercent: number;

  constructor(localeKey: string, iconImage: string, boostPercent: number) {
    super(localeKey, iconImage, () => new ExpBoosterModifier(this, boostPercent));

    this.boostPercent = boostPercent;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.ExpBoosterModifierType.description", {
      boostPercent: this.boostPercent,
    });
  }
}

export class PokemonExpBoosterModifierType extends PokemonHeldItemModifierType {
  private boostPercent: number;

  constructor(localeKey: string, iconImage: string, boostPercent: number) {
    super(
      localeKey,
      iconImage,
      (_type, args) => new PokemonExpBoosterModifier(this, (args[0] as Pokemon).id, boostPercent),
    );

    this.boostPercent = boostPercent;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonExpBoosterModifierType.description", {
      boostPercent: this.boostPercent,
    });
  }
}

export class PokemonFriendshipBoosterModifierType extends PokemonHeldItemModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(localeKey, iconImage, (_type, args) => new PokemonFriendshipBoosterModifier(this, (args[0] as Pokemon).id));
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonFriendshipBoosterModifierType.description");
  }
}

export class PokemonMoveAccuracyBoosterModifierType extends PokemonHeldItemModifierType {
  private amount: number;

  constructor(localeKey: string, iconImage: string, amount: number, group?: string, soundName?: string) {
    super(
      localeKey,
      iconImage,
      (_type, args) => new PokemonMoveAccuracyBoosterModifier(this, (args[0] as Pokemon).id, amount),
      group,
      soundName,
    );

    this.amount = amount;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonMoveAccuracyBoosterModifierType.description", {
      accuracyAmount: this.amount,
    });
  }
}

export class PokemonMultiHitModifierType extends PokemonHeldItemModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      (type, args) => new PokemonMultiHitModifier(type as PokemonMultiHitModifierType, (args[0] as Pokemon).id),
    );
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.PokemonMultiHitModifierType.description");
  }
}

export class TypeGemModifierType extends PokemonHeldItemModifierType implements GeneratedPersistentModifierType {
  public moveType: PokemonType;
  public boostPercent: number;

  constructor(moveType: PokemonType, boostPercent: number) {
    super(
      "",
      `${TypeGemItem[moveType]?.toLowerCase()}`,
      (_type, args) => new TypeGemModifier(this, (args[0] as Pokemon).id, moveType, boostPercent),
      "type_gem",
    );

    this.moveType = moveType;
    this.boostPercent = boostPercent;

    const heldItemSelectFilter = this.selectFilter;
    this.selectFilter = (pokemon: PlayerPokemon) => {
      const heldItemResult = heldItemSelectFilter?.(pokemon);
      if (heldItemResult != null) {
        return heldItemResult;
      }

      return pokemon.getMoveset(true).some(move => move && getAttackMoveItemTypes(pokemon, move).includes(moveType))
        ? null
        : PartyUiHandler.NoEffectMessage;
    };
  }

  get name(): string {
    return i18next.t(`modifierType:TypeGemItem.${TypeGemItem[this.moveType]?.toLowerCase()}`);
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.TypeGemModifierType.description", {
      moveType: i18next.t(`pokemonInfo:type.${toCamelCase(PokemonType[this.moveType])}`),
      boostPercent: this.boostPercent,
    });
  }

  getPregenArgs(): any[] {
    return [this.moveType];
  }
}

export class LoadedDiceModifierType extends PokemonHeldItemModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      (type, args) => new LoadedDiceModifier(type as LoadedDiceModifierType, (args[0] as Pokemon).id),
    );

    const heldItemSelectFilter = this.selectFilter;
    this.selectFilter = (pokemon: PlayerPokemon) => {
      const heldItemResult = heldItemSelectFilter?.(pokemon);
      if (heldItemResult != null) {
        return heldItemResult;
      }

      return pokemon.getMoveset(true).some(move => move && isLoadedDiceBoostedMove(move.getMove()))
        ? null
        : PartyUiHandler.NoEffectMessage;
    };
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.LOADED_DICE.description");
  }
}

export class BoosterEnergyModifierType extends PokemonHeldItemModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      (type, args) => new BoosterEnergyModifier(type as BoosterEnergyModifierType, (args[0] as Pokemon).id),
    );

    const heldItemSelectFilter = this.selectFilter;
    this.selectFilter = (pokemon: PlayerPokemon) => {
      const heldItemResult = heldItemSelectFilter?.(pokemon);
      if (heldItemResult != null) {
        return heldItemResult;
      }

      return [AbilityId.PROTOSYNTHESIS, AbilityId.QUARK_DRIVE].some(ability =>
        pokemon.hasAbility(ability, false, true),
      )
        ? null
        : PartyUiHandler.NoEffectMessage;
    };
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.BOOSTER_ENERGY.description");
  }
}

export class UnownBoxModifierType extends PokemonHeldItemModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(localeKey, iconImage, (type, args) => new UnownBoxModifier(type, (args[0] as Pokemon).id));

    const heldItemSelectFilter = this.selectFilter;
    this.selectFilter = (pokemon: PlayerPokemon) => {
      const heldItemResult = heldItemSelectFilter?.(pokemon);
      if (heldItemResult != null) {
        return heldItemResult;
      }

      return pokemon.hasSpecies(SpeciesId.UNOWN) ? null : PartyUiHandler.NoEffectMessage;
    };
  }
}

export class TmModifierType extends PokemonModifierType {
  public moveId: MoveId;

  constructor(moveId: MoveId) {
    super(
      "",
      `tm_${PokemonType[allMoves[moveId].type].toLowerCase()}`,
      (_type, args) => new TmModifier(this, (args[0] as PlayerPokemon).id),
      (pokemon: PlayerPokemon) => {
        if (!pokemon.isTmCompatible(moveId, true)) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
      "tm",
    );

    this.moveId = moveId;
  }

  get name(): string {
    return i18next.t("modifierType:ModifierType.TmModifierType.name", {
      moveId: getTmNumber(this.moveId),
      moveName: allMoves[this.moveId].name,
    });
  }

  getDescription(): string {
    return i18next.t(
      globalScene.enableMoveInfo
        ? "modifierType:ModifierType.TmModifierTypeWithInfo.description"
        : "modifierType:ModifierType.TmModifierType.description",
      { moveName: allMoves[this.moveId].name },
    );
  }
}

export class EvolutionItemModifierType extends PokemonModifierType implements GeneratedPersistentModifierType {
  public evolutionItem: EvolutionItem;

  constructor(evolutionItem: EvolutionItem) {
    super(
      "",
      EvolutionItem[evolutionItem].toLowerCase(),
      (_type, args) => new EvolutionItemModifier(this, (args[0] as PlayerPokemon).id),
      (pokemon: PlayerPokemon) => {
        if (
          speciesDataRegistry.hasEvolutions(pokemon.species.speciesId)
          && speciesDataRegistry
            .getEvolutions(pokemon.species.speciesId)
            .filter(e => e.validate(pokemon, false, this.evolutionItem)).length > 0
          && pokemon.getFormKey() !== SpeciesFormKey.GIGANTAMAX
        ) {
          return null;
        }
        if (
          pokemon.isFusion()
          && pokemon.fusionSpecies
          && speciesDataRegistry.hasEvolutions(pokemon.fusionSpecies.speciesId)
          && speciesDataRegistry
            .getEvolutions(pokemon.fusionSpecies.speciesId)
            .filter(e => e.validate(pokemon, true, this.evolutionItem)).length > 0
          && pokemon.getFusionFormKey() !== SpeciesFormKey.GIGANTAMAX
        ) {
          return null;
        }

        return PartyUiHandler.NoEffectMessage;
      },
    );

    this.evolutionItem = evolutionItem;
  }

  get name(): string {
    return i18next.t(`modifierType:EvolutionItem.${EvolutionItem[this.evolutionItem]}`);
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.EvolutionItemModifierType.description");
  }

  getPregenArgs(): any[] {
    return [this.evolutionItem];
  }
}

function getFormChangeItemTriggersForPokemon(
  pokemon: Pokemon,
  speciesId: SpeciesId,
  preFormKey: string | null,
  checkConditions = false,
  requireMissingItem = false,
): SpeciesFormChangeItemTrigger[] {
  if (preFormKey === null || !speciesDataRegistry.hasFormChanges(speciesId)) {
    return [];
  }

  return speciesDataRegistry
    .getFormChanges(speciesId)
    .filter(fc => {
      const itemTrigger = fc.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | null;
      if (!itemTrigger || fc.preFormKey !== preFormKey) {
        return false;
      }
      if (
        checkConditions
        && fc.conditions.length > 0
        && fc.conditions.filter(cond => cond instanceof SpeciesFormChangeCondition && cond.predicate(pokemon)).length
          === 0
      ) {
        return false;
      }
      return (
        !requireMissingItem
        || !globalScene.findModifier(
          m =>
            m instanceof PokemonFormChangeItemModifier
            && m.pokemonId === pokemon.id
            && m.formChangeItem === itemTrigger.item,
        )
      );
    })
    .map(fc => fc.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger)
    .filter(t => t?.active);
}

function getFormChangeItemTriggerEntriesForPokemon(
  pokemon: Pokemon,
  speciesId: SpeciesId,
  preFormKey: string | null,
): { trigger: SpeciesFormChangeItemTrigger; formKey: string }[] {
  if (preFormKey === null || !speciesDataRegistry.hasFormChanges(speciesId)) {
    return [];
  }

  return speciesDataRegistry.getFormChanges(speciesId).flatMap(fc => {
    const trigger = fc.findTrigger(SpeciesFormChangeItemTrigger) as SpeciesFormChangeItemTrigger | null;
    if (
      !trigger?.active
      || fc.preFormKey !== preFormKey
      || (fc.conditions.length > 0
        && fc.conditions.filter(cond => cond instanceof SpeciesFormChangeCondition && cond.predicate(pokemon)).length
          === 0)
      || globalScene.findModifierForPokemon(
        m =>
          m instanceof PokemonFormChangeItemModifier && m.pokemonId === pokemon.id && m.formChangeItem === trigger.item,
        pokemon,
      )
    ) {
      return [];
    }

    return [{ trigger, formKey: fc.formKey }];
  });
}

/**
 * Class that represents form changing items
 */
export class FormChangeItemModifierType extends PokemonModifierType implements GeneratedPersistentModifierType {
  public formChangeItem: FormChangeItem;

  constructor(formChangeItem: FormChangeItem) {
    super(
      "",
      FormChangeItem[formChangeItem].toLowerCase(),
      (_type, [pokemon]) => formChangeItem === FormChangeItem.PARTNER_CAP
        ? new PartnerCapModifier(this, pokemon.id, true, PartnerCapModifier.getUncappedForm(pokemon))
        : new PokemonFormChangeItemModifier(this, pokemon.id, formChangeItem, !isFormSelectionItem(formChangeItem)),
      (pokemon: PlayerPokemon) => {
        if (formChangeItem === FormChangeItem.PARTNER_CAP && pokemon.getHeldItems().some(m => m.is("PartnerCapModifier"))) {
          return PartyUiHandler.NoEffectMessage;
        }
        if (isFormSelectionItem(formChangeItem)) {
          return canReceiveFormSelectionItem(pokemon, formChangeItem) ? null : PartyUiHandler.NoEffectMessage;
        }
        if (this.formChangeItem === FormChangeItem.LEGEND_PLATE) {
          return pokemon.hasSpecies(SpeciesId.ARCEUS) && pokemon.hasAbility(AbilityId.MULTITYPE)
            ? null
            : PartyUiHandler.NoEffectMessage;
        }

        // Make sure the Pokemon has alternate forms
        const formChangeItemTriggers = [
          ...getFormChangeItemTriggersForPokemon(pokemon, pokemon.species.speciesId, pokemon.getFormKey()),
          ...(pokemon.isFusion() && pokemon.fusionSpecies
            ? getFormChangeItemTriggersForPokemon(pokemon, pokemon.fusionSpecies.speciesId, pokemon.getFusionFormKey())
            : []),
        ];
        if (formChangeItemTriggers.some(t => t.item === this.formChangeItem)) {
          return null;
        }

        return PartyUiHandler.NoEffectMessage;
      },
    );

    this.formChangeItem = formChangeItem;
  }

  get name(): string {
    return i18next.t(`modifierType:FormChangeItem.${FormChangeItem[this.formChangeItem]}`);
  }

  getDescription(): string {
    if (isFormSelectionItem(this.formChangeItem)) {
      return i18next.t(`modifierType:ModifierType.${FormChangeItem[this.formChangeItem]}.description`);
    }
    if (this.formChangeItem === FormChangeItem.STRANGE_HELMET || this.formChangeItem === FormChangeItem.PARTNER_CAP) {
      return i18next.t(`modifierType:ModifierType.${FormChangeItem[this.formChangeItem]}.description`);
    }
    return i18next.t("modifierType:ModifierType.FormChangeItemModifierType.description");
  }

  getPregenArgs(): any[] {
    return [this.formChangeItem];
  }
}

export class FusePokemonModifierType extends PokemonModifierType {
  constructor(localeKey: string, iconImage: string) {
    super(
      localeKey,
      iconImage,
      (_type, args) =>
        new FusePokemonModifier(
          this,
          (args[0] as PlayerPokemon).id,
          (args[1] as PlayerPokemon).id,
          args[2] as FusionOptions | undefined,
        ),
      (pokemon: PlayerPokemon) => {
        const selectStatus = new BooleanHolder(isSoulLinkEnabled() || pokemon.isFusion() || pokemon.isBioInstabilityEevee() || !!pokemon.penPal || pokemon.penPalMewNoDex);
        applyChallenges(ChallengeType.POKEMON_FUSION, pokemon, selectStatus);
        if (selectStatus.value) {
          return PartyUiHandler.NoEffectMessage;
        }
        return null;
      },
    );
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.FusePokemonModifierType.description");
  }
}

class AttackTypeBoosterModifierTypeGenerator extends ModifierTypeGenerator {
  constructor() {
    super((party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in PokemonType) {
        return new AttackTypeBoosterModifierType(pregenArgs[0] as PokemonType, TYPE_BOOST_ITEM_BOOST_PERCENT);
      }

      const attackMoveTypeWeights = new Map<PokemonType, number>();
      let totalWeight = 0;
      for (const p of party) {
        if (!p.isAllowedInChallenge()) {
          continue;
        }
        for (const pokemonMove of p.getMoveset()) {
          const move = pokemonMove.getMove();
          if (!move.is("AttackMove")) {
            continue;
          }
          // Account for variable type changing moves
          // Get a variable type attribute of the move
          const variableTypeAttr = move.getAttrs("VariableMoveTypeAttr")[0];
          const types = variableTypeAttr?.getTypesForItemSpawn(p, move) ?? p.getMoveTypeForItemSpawn(move);
          for (const type of types) {
            const currentWeight = attackMoveTypeWeights.get(type) ?? 0;
            if (currentWeight < 3) {
              attackMoveTypeWeights.set(type, currentWeight + 1);
              totalWeight++;
            }
          }
        }
      }

      if (attackMoveTypeWeights.size === 0) {
        return null;
      }

      const randInt = randSeedInt(totalWeight);
      let weight = 0;

      for (const [type, typeWeight] of attackMoveTypeWeights.entries()) {
        if (randInt < weight + typeWeight) {
          return new AttackTypeBoosterModifierType(type, TYPE_BOOST_ITEM_BOOST_PERCENT);
        }
        weight += typeWeight;
      }

      return null;
    });
  }
}

class TypeGemModifierTypeGenerator extends ModifierTypeGenerator {
  constructor() {
    super((party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in PokemonType) {
        const moveType = pregenArgs[0] as PokemonType;
        return isRegularItemType(moveType) ? new TypeGemModifierType(moveType, TYPE_GEM_BOOST_PERCENT) : null;
      }

      const attackMoveTypeWeights = new Map<PokemonType, number>();
      let totalWeight = 0;

      for (const pokemon of party) {
        for (const type of getAvailableTypeGemTypes(pokemon)) {
          const currentWeight = attackMoveTypeWeights.get(type) ?? 0;
          if (currentWeight < 3) {
            attackMoveTypeWeights.set(type, currentWeight + 1);
            totalWeight++;
          }
        }
      }

      if (attackMoveTypeWeights.size === 0) {
        return null;
      }

      const randInt = randSeedInt(totalWeight);
      let weight = 0;

      for (const [type, typeWeight] of attackMoveTypeWeights.entries()) {
        if (randInt < weight + typeWeight) {
          return new TypeGemModifierType(type, TYPE_GEM_BOOST_PERCENT);
        }
        weight += typeWeight;
      }

      return null;
    });
  }
}

class BaseStatBoosterModifierTypeGenerator extends ModifierTypeGenerator {
  public static readonly items: Record<PermanentStat, string> = {
    [Stat.HP]: "hp_up",
    [Stat.ATK]: "protein",
    [Stat.DEF]: "iron",
    [Stat.SPATK]: "calcium",
    [Stat.SPDEF]: "zinc",
    [Stat.SPD]: "carbos",
  };

  constructor() {
    super((_party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs) {
        return new BaseStatBoosterModifierType(pregenArgs[0]);
      }
      const randStat: PermanentStat = randSeedInt(Stat.SPD + 1);
      return new BaseStatBoosterModifierType(randStat);
    });
  }
}

class TempStatStageBoosterModifierTypeGenerator extends ModifierTypeGenerator {
  public static readonly items: Record<TempBattleStat, string> = {
    [Stat.ATK]: "x_attack",
    [Stat.DEF]: "x_defense",
    [Stat.SPATK]: "x_sp_atk",
    [Stat.SPDEF]: "x_sp_def",
    [Stat.SPD]: "x_speed",
    [Stat.ACC]: "x_accuracy",
  };

  constructor() {
    super((_party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && TEMP_BATTLE_STATS.includes(pregenArgs[0])) {
        return new TempStatStageBoosterModifierType(pregenArgs[0]);
      }
      const randStat: TempBattleStat = randSeedInt(Stat.ACC, Stat.ATK);
      return new TempStatStageBoosterModifierType(randStat);
    });
  }
}

/**
 * Modifier type generator for {@linkcode SpeciesStatBoosterModifierType}, which
 * encapsulates the logic for weighting the most useful held item from
 * the current list of {@linkcode items}.
 */
class SpeciesStatBoosterModifierTypeGenerator extends ModifierTypeGenerator {
  /** Object comprised of the currently available species-based stat boosting held items */
  public static readonly items = {
    LIGHT_BALL: {
      stats: [Stat.ATK, Stat.SPATK],
      multiplier: 2,
      species: [SpeciesId.PIKACHU],
      rare: true,
    },
    THICK_CLUB: {
      stats: [Stat.ATK],
      multiplier: 2,
      species: [SpeciesId.CUBONE, SpeciesId.MAROWAK, SpeciesId.ALOLA_MAROWAK],
      rare: true,
    },
    METAL_POWDER: {
      stats: [Stat.DEF],
      multiplier: 2,
      species: [SpeciesId.DITTO],
      rare: true,
    },
    QUICK_POWDER: {
      stats: [Stat.SPD],
      multiplier: 2,
      species: [SpeciesId.DITTO],
      rare: true,
    },
    DEEP_SEA_SCALE: {
      stats: [Stat.SPDEF],
      multiplier: 2,
      species: [SpeciesId.CLAMPERL],
      rare: false,
    },
    DEEP_SEA_TOOTH: {
      stats: [Stat.SPATK],
      multiplier: 2,
      species: [SpeciesId.CLAMPERL],
      rare: false,
    },
  };

  constructor(rare: boolean) {
    super((party: readonly Pokemon[], pregenArgs?: any[]) => {
      const items = SpeciesStatBoosterModifierTypeGenerator.items;
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in items) {
        return new SpeciesStatBoosterModifierType(pregenArgs[0] as SpeciesStatBoosterItem);
      }

      // Get a pool of items based on the rarity.
      const keys: SpeciesStatBoosterItem[] = [];
      const values: ObjectValues<typeof items>[] = [];
      const weights: number[] = [];
      for (const [key, val] of Object.entries(SpeciesStatBoosterModifierTypeGenerator.items)) {
        if (val.rare !== rare) {
          continue;
        }
        values.push(val);
        keys.push(key);
        weights.push(0);
      }

      for (const p of party) {
        const speciesId = p.getSpeciesForm(true).speciesId;
        const fusionSpeciesId = p.isFusion() ? p.getFusionSpeciesForm(true).speciesId : null;
        const hasFling = p.getMoveset(true).some(m => m.moveId === MoveId.FLING);

        for (const i in values) {
          const checkedSpecies = values[i].species;
          const checkedStats = values[i].stats;

          // If party member already has the item being weighted currently, skip to the next item
          const hasItem = p
            .getHeldItems()
            .some(
              m =>
                m instanceof SpeciesStatBoosterModifier
                && (m as SpeciesStatBoosterModifier).contains(checkedSpecies[0], checkedStats[0]),
            );

          if (!hasItem) {
            if (checkedSpecies.includes(speciesId) || (!!fusionSpeciesId && checkedSpecies.includes(fusionSpeciesId))) {
              // Add weight if party member has a matching species or, if applicable, a matching fusion species
              weights[i]++;
            } else if (checkedSpecies.includes(SpeciesId.PIKACHU) && hasFling) {
              // Add weight to Light Ball if party member has Fling
              weights[i]++;
            }
          }
        }
      }

      let totalWeight = 0;
      for (const weight of weights) {
        totalWeight += weight;
      }

      if (totalWeight !== 0) {
        const randInt = randSeedInt(totalWeight, 1);
        let weight = 0;

        for (const i in weights) {
          if (weights[i] !== 0) {
            const curWeight = weight + weights[i];
            if (randInt <= weight + weights[i]) {
              return new SpeciesStatBoosterModifierType(keys[i] as SpeciesStatBoosterItem);
            }
            weight = curWeight;
          }
        }
      }

      return null;
    });
  }
}

class TmModifierTypeGenerator extends ModifierTypeGenerator {
  constructor(tier: ModifierTier) {
    super((party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in MoveId) {
        return new TmModifierType(pregenArgs[0] as MoveId);
      }
      const partyMemberCompatibleTms = party.map(p => (p as PlayerPokemon).getCompatibleTms(true, true, true));
      const owner = party[0] && globalScene.getPlayerIndexForPokemon(party[0]);
      const storedMoves = new Set(owner === undefined ? [] : globalScene.getPlayerBagTms(owner)
        .filter(tm => tm.quantity > 0).map(tm => tm.moveId));
      const tierUniqueCompatibleTms = partyMemberCompatibleTms
        .flat()
        .filter(tm => !storedMoves.has(tm))
        .filter(tm => tmPoolTiers[tm] === tier)
        .filter(tm => !allMoves[tm].name.endsWith(" (N)"))
        .filter((tm, i, array) => array.indexOf(tm) === i);
      if (tierUniqueCompatibleTms.length === 0) {
        return null;
      }
      // TODO: should this use `randSeedItem`?
      const randTmIndex = randSeedInt(tierUniqueCompatibleTms.length);
      return new TmModifierType(tierUniqueCompatibleTms[randTmIndex]);
    });
  }
}

function getEvolutionItemPool(party: readonly Pokemon[], rare: boolean): EvolutionItem[] {
  return [
    party
      .filter(
        p =>
          speciesDataRegistry.hasEvolutions(p.species.speciesId)
          && (!p.pauseEvolutions
            || p.species.speciesId === SpeciesId.SLOWPOKE
            || p.species.speciesId === SpeciesId.EEVEE
            || p.species.speciesId === SpeciesId.KIRLIA
            || p.species.speciesId === SpeciesId.SNORUNT),
      )
      .flatMap(p => {
        const evolutions = speciesDataRegistry.getEvolutions(p.species.speciesId);
        return evolutions.filter(e => e.isValidItemEvolution(p));
      }),
    party
      .filter(
        p =>
          p.isFusion()
          && p.fusionSpecies
          && speciesDataRegistry.hasEvolutions(p.fusionSpecies.speciesId)
          && (!p.pauseEvolutions
            || p.fusionSpecies.speciesId === SpeciesId.SLOWPOKE
            || p.fusionSpecies.speciesId === SpeciesId.EEVEE
            || p.fusionSpecies.speciesId === SpeciesId.KIRLIA
            || p.fusionSpecies.speciesId === SpeciesId.SNORUNT),
      )
      .flatMap(p => {
        const evolutions = speciesDataRegistry.getEvolutions(p.fusionSpecies!.speciesId);
        return evolutions.filter(e => e.isValidItemEvolution(p, true));
      }),
  ]
    .flat()
    .flatMap(e => e.evoItem)
    .filter(i => !!i && i > 50 === rare);
}

class EvolutionItemModifierTypeGenerator extends ModifierTypeGenerator {
  constructor(rare: boolean) {
    super((party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in EvolutionItem) {
        return new EvolutionItemModifierType(pregenArgs[0] as EvolutionItem);
      }
      const evolutionItemPool = getEvolutionItemPool(party, rare);

      if (evolutionItemPool.length === 0) {
        return null;
      }

      // TODO: should this use `randSeedItem`?
      return new EvolutionItemModifierType(evolutionItemPool[randSeedInt(evolutionItemPool.length)]!); // TODO: is the bang correct?
    });
  }
}

function getFormChangeItemPool(party: readonly Pokemon[], isRareFormChangeItem: boolean): FormChangeItem[] {
  const items = [
    ...new Set(
      party.flatMap(p => {
        const playerIndex = globalScene.getPlayerIndexForPokemon(p) ?? globalScene.activePlayerIndex;
        let formChangeItemTriggerEntries = getFormChangeItemTriggerEntriesForPokemon(
          p,
          p.species.speciesId,
          p.getFormKey(),
        )
          .concat(
            p.isFusion() && p.fusionSpecies
              ? getFormChangeItemTriggerEntriesForPokemon(p, p.fusionSpecies.speciesId, p.getFusionFormKey())
              : [],
          )
          .filter(
            entry =>
              ((entry.formKey.indexOf(SpeciesFormKey.MEGA) === -1
                && entry.formKey.indexOf(SpeciesFormKey.PRIMAL) === -1)
                || !!globalScene.findModifierForPlayer(m => m instanceof MegaEvolutionAccessModifier, playerIndex))
              && ((entry.formKey.indexOf(SpeciesFormKey.GIGANTAMAX) === -1
                && entry.formKey.indexOf(SpeciesFormKey.ETERNAMAX) === -1)
                || !!globalScene.findModifierForPlayer(m => m instanceof GigantamaxAccessModifier, playerIndex)),
          );

        if (p.hasSpecies(SpeciesId.NECROZMA)) {
          // technically we could use a simplified version and check for formChanges.length > 3, but in case any code changes later, this might break...
          let foundULTRA_Z = false;
          let foundN_LUNA = false;
          let foundN_SOLAR = false;
          formChangeItemTriggerEntries.forEach((entry, _i) => {
            console.log("Checking ", entry.trigger.item);
            switch (entry.trigger.item) {
              case FormChangeItem.ULTRANECROZIUM_Z:
                foundULTRA_Z = true;
                break;
              case FormChangeItem.N_LUNARIZER:
                foundN_LUNA = true;
                break;
              case FormChangeItem.N_SOLARIZER:
                foundN_SOLAR = true;
                break;
            }
          });
          if (foundULTRA_Z && foundN_LUNA && foundN_SOLAR) {
            // all three items are present -> user hasn't acquired any of the N_*ARIZERs -> block ULTRANECROZIUM_Z acquisition.
            formChangeItemTriggerEntries = formChangeItemTriggerEntries.filter(
              entry => entry.trigger.item !== FormChangeItem.ULTRANECROZIUM_Z,
            );
          } else {
            console.log("DID NOT FIND ");
          }
        }
        if (p.hasSpecies(SpeciesId.ARCEUS)) {
          const hasLegendPlateRequirements = hasAllArceusLegendPlateRequirements(p);
          formChangeItemTriggerEntries = formChangeItemTriggerEntries.filter(
            entry => entry.trigger.item !== FormChangeItem.LEGEND_PLATE || hasLegendPlateRequirements,
          );

          if (
            hasLegendPlateRequirements
            && !formChangeItemTriggerEntries.some(entry => entry.trigger.item === FormChangeItem.LEGEND_PLATE)
            && !globalScene.findModifierForPokemon(
              m =>
                m instanceof PokemonFormChangeItemModifier
                && m.pokemonId === p.id
                && m.formChangeItem === FormChangeItem.LEGEND_PLATE,
              p,
            )
          ) {
            formChangeItemTriggerEntries.push({
              trigger: new SpeciesFormChangeItemTrigger(FormChangeItem.LEGEND_PLATE),
              formKey: "legend",
            });
          }
        }
        return formChangeItemTriggerEntries.map(entry => entry.trigger);
      }),
    ),
  ]
    .flat()
    .flatMap(fc => fc.item)
    .filter(i => i !== FormChangeItem.STRANGE_HELMET && i !== FormChangeItem.PARTNER_CAP
      && getReplacementFormItem(i) === undefined && (i && i < 100) === isRareFormChangeItem);
  // Menu items have no automatic form-change trigger. Add one candidate per eligible family.
  if (!isRareFormChangeItem) {
    for (const { item } of FORM_SELECTION_ITEMS) {
      if (party.some(p => canReceiveFormSelectionItem(p, item))) {
        items.push(item);
      }
    }
  }
  return items;
}

export class FormChangeItemModifierTypeGenerator extends ModifierTypeGenerator {
  constructor(isRareFormChangeItem: boolean) {
    super((party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in FormChangeItem) {
        return new FormChangeItemModifierType(pregenArgs[0] as FormChangeItem);
      }
      const formChangeItemPool = getFormChangeItemPool(party, isRareFormChangeItem);

      if (formChangeItemPool.length === 0) {
        return null;
      }

      // TODO: should this use `randSeedItem`?
      return new FormChangeItemModifierType(formChangeItemPool[randSeedInt(formChangeItemPool.length)]);
    });
  }
}

export interface DowsingItemOption {
  item: EvolutionItem | FormChangeItem | ZCrystal;
  type: ModifierType;
  available: boolean;
}

export function getDowsingItemOptions(party: readonly Pokemon[], group: DowsingGroup): DowsingItemOption[] {
  let items: (EvolutionItem | FormChangeItem | ZCrystal)[];
  let eligible: readonly (EvolutionItem | FormChangeItem | ZCrystal)[];
  let tier: ModifierTier;
  switch (group) {
    case "EVOLUTION_ITEM":
    case "RARE_EVOLUTION_ITEM": {
      const rare = group === "RARE_EVOLUTION_ITEM";
      items = getEnumValues(EvolutionItem).filter(item => item !== EvolutionItem.NONE && (item > 50) === rare);
      eligible = getEvolutionItemPool(party, rare);
      tier = rare ? ModifierTier.ULTRA : ModifierTier.GREAT;
      break;
    }
    case "RARE_FORM_CHANGE_ITEM":
    case "FORM_CHANGE_ITEM": {
      const mega = group === "RARE_FORM_CHANGE_ITEM";
      items = getEnumValues(FormChangeItem).filter(
        item => item !== FormChangeItem.NONE && item !== FormChangeItem.STRANGE_HELMET && item !== FormChangeItem.PARTNER_CAP
          && getReplacementFormItem(item) === undefined && (item < 100) === mega,
      );
      eligible = getFormChangeItemPool(party, mega);
      tier = mega ? ModifierTier.ROGUE : ModifierTier.ULTRA;
      break;
    }
    case "Z_CRYSTAL":
      items = Object.values(ZCrystal);
      eligible = hasZMoveAccessForParty(party) ? getReceivableZCrystalsForParty(party) : [];
      tier = ModifierTier.GREAT;
      break;
  }
  const generator = modifierTypes[group]().withIdFromFunc(modifierTypes[group]) as ModifierTypeGenerator;
  generator.setTier(tier);
  return items.map(item => {
    const type = generator.generateType(party, [item])!;
    return { item, type, available: eligible.includes(item) && isGeneratedModifierAllowedByItemSettings(type) };
  });
}

/** Bias only actual player reward rolls, never pool probes, save restoration, or enemy equipment. */
export function applyDowsingPreference(party: readonly Pokemon[], rolledType: ModifierType): ModifierType {
  const group = DOWSING_GROUPS.find(group => group === rolledType.id);
  const playerIndex = party[0] && globalScene.getPlayerIndexForPokemon(party[0]);
  if (!group || playerIndex === undefined) {
    return rolledType;
  }
  const machine = globalScene.findModifierForPlayer(
    modifier => modifier instanceof DowsingMachineModifier,
    playerIndex,
  ) as DowsingMachineModifier | undefined;
  const selected = machine?.preferences[group];
  if (selected === undefined) {
    return rolledType;
  }
  const target = getDowsingItemOptions(party, group).find(option => option.item === selected && option.available);
  if (!target || target.type.tier !== rolledType.tier || randSeedInt(2) !== 0) {
    return rolledType;
  }
  return target.type;
}

/** Apply the matching bias only to real reward rolls, not pool probes or restored items. */
export function applyThreadMatchPreference(party: readonly Pokemon[], rolledType: ModifierType): ModifierType {
  if (!(rolledType instanceof DestinyKnotModifierType)) {
    return rolledType;
  }
  const matches = getUnmatchedThreadColors(party);
  if (!matches.length || randSeedInt(2) !== 0) {
    return rolledType;
  }
  const matched = new DestinyKnotModifierType(randSeedItem(matches));
  matched.id = rolledType.id;
  matched.setTier(rolledType.tier);
  return matched;
}

export class ContactHeldItemTransferChanceModifierType extends PokemonHeldItemModifierType {
  private chancePercent: number;

  constructor(localeKey: string, iconImage: string, chancePercent: number, group?: string, soundName?: string) {
    super(
      localeKey,
      iconImage,
      (type, args) => new ContactHeldItemTransferChanceModifier(type, (args[0] as Pokemon).id, chancePercent),
      group,
      soundName,
    );

    this.chancePercent = chancePercent;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.ContactHeldItemTransferChanceModifierType.description", {
      chancePercent: this.chancePercent,
    });
  }
}

export class TurnHeldItemTransferModifierType extends PokemonHeldItemModifierType {
  constructor(localeKey: string, iconImage: string, group?: string, soundName?: string) {
    super(
      localeKey,
      iconImage,
      (type, args) => new TurnHeldItemTransferModifier(type, (args[0] as Pokemon).id),
      group,
      soundName,
    );
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.TurnHeldItemTransferModifierType.description");
  }
}

export class EnemyAttackStatusEffectChanceModifierType extends ModifierType {
  private chancePercent: number;
  private effect: StatusEffect;

  constructor(localeKey: string, iconImage: string, chancePercent: number, effect: StatusEffect, stackCount?: number) {
    super(
      localeKey,
      iconImage,
      (type, _args) => new EnemyAttackStatusEffectChanceModifier(type, effect, chancePercent, stackCount),
      "enemy_status_chance",
    );

    this.chancePercent = chancePercent;
    this.effect = effect;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.EnemyAttackStatusEffectChanceModifierType.description", {
      chancePercent: this.chancePercent,
      statusEffect: getStatusEffectDescriptor(this.effect),
    });
  }
}

export class EnemyEndureChanceModifierType extends ModifierType {
  private chancePercent: number;

  constructor(localeKey: string, iconImage: string, chancePercent: number) {
    super(localeKey, iconImage, (type, _args) => new EnemyEndureChanceModifier(type, chancePercent), "enemy_endure");

    this.chancePercent = chancePercent;
  }

  getDescription(): string {
    return i18next.t("modifierType:ModifierType.EnemyEndureChanceModifierType.description", {
      chancePercent: this.chancePercent,
    });
  }
}

export class WeightedModifierType {
  public modifierType: ModifierType;
  public weight: number | WeightedModifierTypeWeightFunc;
  public maxWeight: number | WeightedModifierTypeWeightFunc;

  constructor(
    modifierTypeFunc: ModifierTypeFunc,
    weight: number | WeightedModifierTypeWeightFunc,
    maxWeight?: number | WeightedModifierTypeWeightFunc,
  ) {
    this.modifierType = modifierTypeFunc();
    this.modifierType.id = Object.keys(modifierTypeInitObj).find(k => modifierTypeInitObj[k] === modifierTypeFunc)!; // TODO: is this bang correct?
    this.weight = weight;
    this.maxWeight = maxWeight || (weight instanceof Function ? 0 : weight);
  }

  setTier(tier: ModifierTier) {
    this.modifierType.setTier(tier);
  }
}

type BaseModifierOverride = {
  name: Exclude<ModifierTypeKeys, GeneratorModifierOverride["name"]>;
  count?: number;
};

/** Type for modifiers and held items that are constructed via {@linkcode ModifierTypeGenerator}. */
export type GeneratorModifierOverride = {
  count?: number;
} & (
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "SPECIES_STAT_BOOSTER" | "RARE_SPECIES_STAT_BOOSTER">;
      type?: SpeciesStatBoosterItem;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "TEMP_STAT_STAGE_BOOSTER">;
      type?: TempBattleStat;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "BASE_STAT_BOOSTER">;
      type?: Stat;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "MINT">;
      type?: Nature;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "ATTACK_TYPE_BOOSTER" | "TERA_SHARD" | "TYPE_GEM">;
      type?: PokemonType;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "BERRY">;
      type?: BerryType;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "Z_CRYSTAL">;
      type?: ZCrystal;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "EVOLUTION_ITEM" | "RARE_EVOLUTION_ITEM">;
      type?: EvolutionItem;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "FORM_CHANGE_ITEM" | "RARE_FORM_CHANGE_ITEM">;
      type?: FormChangeItem;
    }
  | {
      name: keyof Pick<typeof modifierTypeInitObj, "TM_COMMON" | "TM_GREAT" | "TM_ULTRA" | "TM_MASTER">;
      type?: MoveId;
    }
);

/** Type used to construct modifiers and held items for overriding purposes. */
export type ModifierOverride = GeneratorModifierOverride | BaseModifierOverride;

export type ModifierTypeKeys = keyof typeof modifierTypeInitObj;

const modifierTypeInitObj = Object.freeze({
  POKEBALL: () => new AddPokeballModifierType("pb", PokeballType.POKEBALL, 5),
  GREAT_BALL: () => new AddPokeballModifierType("gb", PokeballType.GREAT_BALL, 5),
  ULTRA_BALL: () => new AddPokeballModifierType("ub", PokeballType.ULTRA_BALL, 5),
  ROGUE_BALL: () => new AddPokeballModifierType("rb", PokeballType.ROGUE_BALL, 5),
  MASTER_BALL: () => new AddPokeballModifierType("mb", PokeballType.MASTER_BALL, 1),
  CLONE_BALL: () => new AddPokeballModifierType("cb", PokeballType.CLONE_BALL, 1),

  RARE_CANDY: () => new PokemonLevelIncrementModifierType("modifierType:ModifierType.RARE_CANDY", "rare_candy"),
  RARER_CANDY: () => new AllPokemonLevelIncrementModifierType("modifierType:ModifierType.RARER_CANDY", "rarer_candy"),

  EVOLUTION_ITEM: () => new EvolutionItemModifierTypeGenerator(false),
  RARE_EVOLUTION_ITEM: () => new EvolutionItemModifierTypeGenerator(true),
  FORM_CHANGE_ITEM: () => new FormChangeItemModifierTypeGenerator(false),
  RARE_FORM_CHANGE_ITEM: () => new FormChangeItemModifierTypeGenerator(true),

  EVOLUTION_TRACKER_GIMMIGHOUL: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.EVOLUTION_TRACKER_GIMMIGHOUL",
      "relic_gold",
      (type, args) =>
        new EvoTrackerModifier(type, (args[0] as Pokemon).id, SpeciesId.GIMMIGHOUL, 10, (args[1] as number) ?? 1),
    ),

  MEGA_BRACELET: () =>
    new ModifierType(
      "modifierType:ModifierType.MEGA_BRACELET",
      "mega_bracelet",
      (type, _args) => new MegaEvolutionAccessModifier(type),
    ),
  DYNAMAX_BAND: () =>
    new ModifierType(
      "modifierType:ModifierType.DYNAMAX_BAND",
      "dynamax_band",
      (type, _args) => new GigantamaxAccessModifier(type),
    ),
  TERA_ORB: () =>
    new ModifierType(
      "modifierType:ModifierType.TERA_ORB",
      "tera_orb",
      (type, _args) => new TerastallizeAccessModifier(type),
    ),
  Z_RING: () =>
    new ModifierType("modifierType:ModifierType.Z_RING", "z_ring", (type, _args) => new ZMoveAccessModifier(type)),
  Z_CRYSTAL: () =>
    new ModifierTypeGenerator((party: readonly Pokemon[], pregenArgs?: any[]) => {
      const zCrystalValues = Object.values(ZCrystal) as ZCrystal[];
      if (pregenArgs && pregenArgs.length === 1 && zCrystalValues.includes(pregenArgs[0] as ZCrystal)) {
        const zCrystal = pregenArgs[0] as ZCrystal;
        return new ZCrystalModifierType(getZCrystalLocaleKey(zCrystal), zCrystal);
      }

      const isEnemyParty = party.some(pokemon => !pokemon.isPlayer());
      if (!isEnemyParty && !hasZMoveAccessForParty(party)) {
        return null;
      }

      const receivableCrystals = getReceivableZCrystalsForParty(party);
      if (receivableCrystals.length === 0) {
        return null;
      }

      const zCrystal = randSeedItem(receivableCrystals);
      return new ZCrystalModifierType(getZCrystalLocaleKey(zCrystal), zCrystal);
    }),
  ALORAICHIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.ALORAICHIUM_Z", ZCrystal.ALORAICHIUM_Z),
  BUGINIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.BUGINIUM_Z", ZCrystal.BUGINIUM_Z),
  DARKINIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.DARKINIUM_Z", ZCrystal.DARKINIUM_Z),
  DECIDIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.DECIDIUM_Z", ZCrystal.DECIDIUM_Z),
  DRAGONIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.DRAGONIUM_Z", ZCrystal.DRAGONIUM_Z),
  EEVIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.EEVIUM_Z", ZCrystal.EEVIUM_Z),
  ELECTRIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.ELECTRIUM_Z", ZCrystal.ELECTRIUM_Z),
  FAIRIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.FAIRIUM_Z", ZCrystal.FAIRIUM_Z),
  FIGHTINIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.FIGHTINIUM_Z", ZCrystal.FIGHTINIUM_Z),
  FIRIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.FIRIUM_Z", ZCrystal.FIRIUM_Z),
  FLYINIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.FLYINIUM_Z", ZCrystal.FLYINIUM_Z),
  GHOSTIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.GHOSTIUM_Z", ZCrystal.GHOSTIUM_Z),
  GRASSIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.GRASSIUM_Z", ZCrystal.GRASSIUM_Z),
  GROUNDIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.GROUNDIUM_Z", ZCrystal.GROUNDIUM_Z),
  ICIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.ICIUM_Z", ZCrystal.ICIUM_Z),
  INCINIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.INCINIUM_Z", ZCrystal.INCINIUM_Z),
  KOMMONIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.KOMMONIUM_Z", ZCrystal.KOMMONIUM_Z),
  LUNALIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.LUNALIUM_Z", ZCrystal.LUNALIUM_Z),
  LYCANIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.LYCANIUM_Z", ZCrystal.LYCANIUM_Z),
  MARSHADIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.MARSHADIUM_Z", ZCrystal.MARSHADIUM_Z),
  MEWNIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.MEWNIUM_Z", ZCrystal.MEWNIUM_Z),
  MIMIKIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.MIMIKIUM_Z", ZCrystal.MIMIKIUM_Z),
  NORMALIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.NORMALIUM_Z", ZCrystal.NORMALIUM_Z),
  PIKANIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.PIKANIUM_Z", ZCrystal.PIKANIUM_Z),
  PIKASHUNIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.PIKASHUNIUM_Z", ZCrystal.PIKASHUNIUM_Z),
  POISONIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.POISONIUM_Z", ZCrystal.POISONIUM_Z),
  PRIMARIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.PRIMARIUM_Z", ZCrystal.PRIMARIUM_Z),
  PSYCHIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.PSYCHIUM_Z", ZCrystal.PSYCHIUM_Z),
  ROCKIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.ROCKIUM_Z", ZCrystal.ROCKIUM_Z),
  SNORLIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.SNORLIUM_Z", ZCrystal.SNORLIUM_Z),
  SOLGANIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.SOLGANIUM_Z", ZCrystal.SOLGANIUM_Z),
  STEELIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.STEELIUM_Z", ZCrystal.STEELIUM_Z),
  TAPUNIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.TAPUNIUM_Z", ZCrystal.TAPUNIUM_Z),
  ULTRANECROZIUM_Z: () =>
    new ZCrystalModifierType("modifierType:ModifierType.ULTRANECROZIUM_Z", ZCrystal.ULTRANECROZIUM_Z),
  WATERIUM_Z: () => new ZCrystalModifierType("modifierType:ModifierType.WATERIUM_Z", ZCrystal.WATERIUM_Z),

  MAP: () => new ModifierType("modifierType:ModifierType.MAP", "map", (type, _args) => new MapModifier(type)),
  OMINOUS_SKULL: () => new ModifierType("modifierType:ModifierType.OMINOUS_SKULL", "ominous_skull", type => new HauntingSkullModifier(type, "ominous")),
  PORTENT_SKULL: () => new ModifierType("modifierType:ModifierType.PORTENT_SKULL", "portent_skull", type => new HauntingSkullModifier(type, "portent")),
  MALEFIC_SKULL: () => new ModifierType("modifierType:ModifierType.MALEFIC_SKULL", "malefic_skull", type => new HauntingSkullModifier(type, "malefic")),
  LESSER_SPIRIT: () => new ModifierType("modifierType:ModifierType.LESSER_SPIRIT", "lesser_spirit", type => new HauntingSpiritModifier(type, false)),
  GREATER_SPIRIT: () => new ModifierType("modifierType:ModifierType.GREATER_SPIRIT", "greater_spirit", type => new HauntingSpiritModifier(type, true)),

  OLD_SEA_MAP: () =>
    new ModifierType(
      "modifierType:ModifierType.OLD_SEA_MAP",
      "old_sea_map",
      (type, _args) => new OldSeaMapModifier(type),
    ),

  EON_FLUTE: () => {
    const ret = new ModifierType(
      "modifierType:ModifierType.EON_FLUTE",
      "eon_flute",
      (type, _args) => new EonFluteModifier(type),
    );
    ret.setTier(ModifierTier.MASTER);
    return ret;
  },

  GLASS_BALL: () => {
    const ret = new ModifierType(
      "modifierType:ModifierType.GLASS_BALL",
      "glass_ball",
      (type, args) => new LegendaryHelperModifier(type, args[0] as AlphLegendaryHelperId),
    );
    ret.setTier(ModifierTier.MASTER);
    return ret;
  },

  GRAND_LAUREL: () =>
    new ModifierType(
      "modifierType:ModifierType.GRAND_LAUREL",
      "grand_laurel",
      (type, _args) => new GrandLaurelModifier(type),
    ),

  LINKING_CORD_GOLD: () =>
    new ModifierType(
      "modifierType:ModifierType.LINKING_CORD_GOLD",
      "linking_cord_gold",
      (type, _args) => new LinkingCordGoldModifier(type),
    ),

  POTION: () => new PokemonHpRestoreModifierType("modifierType:ModifierType.POTION", "potion", 20, 10),
  SUPER_POTION: () =>
    new PokemonHpRestoreModifierType("modifierType:ModifierType.SUPER_POTION", "super_potion", 50, 25),
  HYPER_POTION: () =>
    new PokemonHpRestoreModifierType("modifierType:ModifierType.HYPER_POTION", "hyper_potion", 200, 50),
  MAX_POTION: () => new PokemonHpRestoreModifierType("modifierType:ModifierType.MAX_POTION", "max_potion", 0, 100),
  FULL_RESTORE: () =>
    new PokemonHpRestoreModifierType("modifierType:ModifierType.FULL_RESTORE", "full_restore", 0, 100, true),

  REVIVE: () => new PokemonReviveModifierType("modifierType:ModifierType.REVIVE", "revive", 50),
  MAX_REVIVE: () => new PokemonReviveModifierType("modifierType:ModifierType.MAX_REVIVE", "max_revive", 100),
  PARTNER_REVIVE: () =>
    new PartnerPokemonReviveModifierType("modifierType:ModifierType.PARTNER_REVIVE", "partner_revive", 50),
  PARTNER_MAX_REVIVE: () =>
    new PartnerPokemonReviveModifierType("modifierType:ModifierType.PARTNER_MAX_REVIVE", "partner_max_revive", 100),

  FULL_HEAL: () => new PokemonStatusHealModifierType("modifierType:ModifierType.FULL_HEAL", "full_heal"),

  SACRED_ASH: () => new AllPokemonFullReviveModifierType("modifierType:ModifierType.SACRED_ASH", "sacred_ash"),

  REVIVER_SEED: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.REVIVER_SEED",
      "reviver_seed",
      (type, args) => new PokemonInstantReviveModifier(type, (args[0] as Pokemon).id),
    ),
  WHITE_HERB: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.WHITE_HERB",
      "white_herb",
      (type, args) => new ResetNegativeStatStageModifier(type, (args[0] as Pokemon).id),
    ),

  MIRROR_HERB: () => getMirrorHerbModifierType(),

  POWER_HERB: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.POWER_HERB",
      "power_herb",
      (type, args) => new CooldownHeldItemModifier(type, (args[0] as Pokemon).id, "POWER_HERB"),
    ),
  BLUNDER_POLICY: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.BLUNDER_POLICY",
      "blunder_policy",
      (type, args) => new CooldownHeldItemModifier(type, (args[0] as Pokemon).id, "BLUNDER_POLICY"),
    ),
  WEAKNESS_POLICY: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.WEAKNESS_POLICY",
      "weakness_policy",
      (type, args) => new CooldownHeldItemModifier(type, (args[0] as Pokemon).id, "WEAKNESS_POLICY"),
    ),
  AIR_BALLOON: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.AIR_BALLOON",
      "air_balloon",
      (type, args) => new CooldownHeldItemModifier(type, (args[0] as Pokemon).id, "AIR_BALLOON"),
    ),

  ETHER: () => new PokemonPpRestoreModifierType("modifierType:ModifierType.ETHER", "ether", 10),
  MAX_ETHER: () => new PokemonPpRestoreModifierType("modifierType:ModifierType.MAX_ETHER", "max_ether", -1),

  ELIXIR: () => new PokemonAllMovePpRestoreModifierType("modifierType:ModifierType.ELIXIR", "elixir", 10),
  MAX_ELIXIR: () => new PokemonAllMovePpRestoreModifierType("modifierType:ModifierType.MAX_ELIXIR", "max_elixir", -1),

  PP_UP: () => new PokemonPpUpModifierType("modifierType:ModifierType.PP_UP", "pp_up", 1),
  PP_MAX: () => new PokemonPpUpModifierType("modifierType:ModifierType.PP_MAX", "pp_max", 3),

  POKEBLOCK_KIT: () =>
    new ModifierType(
      "modifierType:ModifierType.POKEBLOCK_KIT",
      "pokeblock_kit_smaller",
      (type, _args) => new PokeblockKitModifier(type),
    ),
  POKEBLOCK_RED: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_RED", "pokeblock_red", {
      [ContestType.COOL]: 10,
    }),
  POKEBLOCK_BLUE: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_BLUE", "pokeblock_blue", {
      [ContestType.BEAUTY]: 10,
    }),
  POKEBLOCK_GREEN: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_GREEN", "pokeblock_green", {
      [ContestType.SMART]: 10,
    }),
  POKEBLOCK_YELLOW: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_YELLOW", "pokeblock_yellow", {
      [ContestType.TOUGH]: 10,
    }),
  POKEBLOCK_PINK: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_PINK", "pokeblock_pink", {
      [ContestType.CUTE]: 10,
    }),
  POKEBLOCK_RED_PLUS: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_RED_PLUS", "pokeblock_red_plus", {
      [ContestType.COOL]: 20,
    }),
  POKEBLOCK_BLUE_PLUS: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_BLUE_PLUS", "pokeblock_blue_plus", {
      [ContestType.BEAUTY]: 20,
    }),
  POKEBLOCK_GREEN_PLUS: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_GREEN_PLUS", "pokeblock_green_plus", {
      [ContestType.SMART]: 20,
    }),
  POKEBLOCK_YELLOW_PLUS: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_YELLOW_PLUS", "pokeblock_yellow_plus", {
      [ContestType.TOUGH]: 20,
    }),
  POKEBLOCK_PINK_PLUS: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_PINK_PLUS", "pokeblock_pink_plus", {
      [ContestType.CUTE]: 20,
    }),
  POKEBLOCK_RAINBOW: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_RAINBOW", "pokeblock_rainbow", {
      [ContestType.COOL]: 10,
      [ContestType.BEAUTY]: 10,
      [ContestType.CUTE]: 10,
      [ContestType.SMART]: 10,
      [ContestType.TOUGH]: 10,
    }),
  POKEBLOCK_RAINBOW_PLUS: () =>
    new PokeblockModifierType("modifierType:ModifierType.POKEBLOCK_RAINBOW_PLUS", "pokeblock_rainbow_plus", {
      [ContestType.COOL]: 20,
      [ContestType.BEAUTY]: 20,
      [ContestType.CUTE]: 20,
      [ContestType.SMART]: 20,
      [ContestType.TOUGH]: 20,
    }),

  /*REPEL: () => new DoubleBattleChanceBoosterModifierType('Repel', 5),
  SUPER_REPEL: () => new DoubleBattleChanceBoosterModifierType('Super Repel', 10),
  MAX_REPEL: () => new DoubleBattleChanceBoosterModifierType('Max Repel', 25),*/

  LURE: () => new DoubleBattleChanceBoosterModifierType("modifierType:ModifierType.LURE", "lure", 10),
  SUPER_LURE: () => new DoubleBattleChanceBoosterModifierType("modifierType:ModifierType.SUPER_LURE", "super_lure", 15),
  MAX_LURE: () => new DoubleBattleChanceBoosterModifierType("modifierType:ModifierType.MAX_LURE", "max_lure", 30),

  SPECIES_STAT_BOOSTER: () => new SpeciesStatBoosterModifierTypeGenerator(false),
  RARE_SPECIES_STAT_BOOSTER: () => new SpeciesStatBoosterModifierTypeGenerator(true),

  TEMP_STAT_STAGE_BOOSTER: () => new TempStatStageBoosterModifierTypeGenerator(),

  DIRE_HIT: () =>
    new (class extends ModifierType {
      getDescription(): string {
        return i18next.t("modifierType:ModifierType.TempStatStageBoosterModifierType.description", {
          stat: i18next.t("modifierType:ModifierType.DIRE_HIT.extra.raises"),
          amount: i18next.t("modifierType:ModifierType.TempStatStageBoosterModifierType.extra.stage"),
        });
      }
    })("modifierType:ModifierType.DIRE_HIT", "dire_hit", (type, _args) => new TempCritBoosterModifier(type, 5)),

  BASE_STAT_BOOSTER: () => new BaseStatBoosterModifierTypeGenerator(),

  ATTACK_TYPE_BOOSTER: () => new AttackTypeBoosterModifierTypeGenerator(),
  TYPE_GEM: () => new TypeGemModifierTypeGenerator(),

  MINT: () =>
    new ModifierTypeGenerator((_party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in Nature) {
        return new PokemonNatureChangeModifierType(pregenArgs[0] as Nature);
      }
      return new PokemonNatureChangeModifierType(randSeedItem(getEnumValues(Nature)));
    }),

  MYSTICAL_ROCK: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.MYSTICAL_ROCK",
      "mystical_rock",
      (type, args) => new FieldEffectModifier(type, (args[0] as Pokemon).id),
    ),
  LIGHT_CLAY: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.LIGHT_CLAY",
      "light_clay",
      (type, args) => new ScreenEffectModifier(type, (args[0] as Pokemon).id),
    ),

  TERA_SHARD: () =>
    new ModifierTypeGenerator((party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in PokemonType) {
        return new TerastallizeModifierType(pregenArgs[0] as PokemonType);
      }
      if (globalScene.getModifiers(TerastallizeAccessModifier).length === 0) {
        return null;
      }
      const teraTypes: PokemonType[] = [];
      for (const p of party) {
        if (
          !(p.hasSpecies(SpeciesId.TERAPAGOS) || p.hasSpecies(SpeciesId.OGERPON) || p.hasSpecies(SpeciesId.SHEDINJA))
        ) {
          teraTypes.push(p.teraType);
        }
      }
      let excludedType = PokemonType.UNKNOWN;
      if (teraTypes.length > 0 && teraTypes.filter(t => t === teraTypes[0]).length === teraTypes.length) {
        excludedType = teraTypes[0];
      }
      let shardType = randSeedInt(64) ? (randSeedInt(18) as PokemonType) : PokemonType.STELLAR;
      while (shardType === excludedType) {
        shardType = randSeedInt(64) ? (randSeedInt(18) as PokemonType) : PokemonType.STELLAR;
      }
      return new TerastallizeModifierType(shardType);
    }),

  DESTINY_KNOT: () => new ModifierTypeGenerator((party, pregenArgs) => {
    // Explicit variants also reconstruct saved items and encounter rewards, independent of drop availability.
    if (pregenArgs) {
      return isThreadColor(pregenArgs[0]) ? new DestinyKnotModifierType(pregenArgs[0]) : null;
    }
    if (!isModifierAllowedByItemSettings("DESTINY_KNOT")) {
      return null;
    }
    const colors = getAvailableThreadColors(party);
    return colors.length > 0 ? new DestinyKnotModifierType(randSeedItem(colors)) : null;
  }),

  BERRY: () =>
    new ModifierTypeGenerator((_party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs && pregenArgs.length === 1 && pregenArgs[0] in BerryType) {
        const berryType = pregenArgs[0] as BerryType;
        return isModifierAllowedByItemSettings("BERRY", [berryType]) ? new BerryModifierType(berryType) : null;
      }
      const enemyPokemon = _party.find(pokemon => pokemon.isEnemy());
      return getRandomGroupedBerryHeldItemType(enemyPokemon);
    }),

  TM_COMMON: () => new TmModifierTypeGenerator(ModifierTier.COMMON),
  TM_GREAT: () => new TmModifierTypeGenerator(ModifierTier.GREAT),
  TM_ULTRA: () => new TmModifierTypeGenerator(ModifierTier.ULTRA),
  TM_MASTER: () => new TmModifierTypeGenerator(ModifierTier.MASTER),

  MEMORY_MUSHROOM: () => new RememberMoveModifierType("modifierType:ModifierType.MEMORY_MUSHROOM", "big_mushroom"),

  EXP_SHARE: () =>
    new ModifierType("modifierType:ModifierType.EXP_SHARE", "exp_share", (type, _args) => new ExpShareModifier(type)),
  EXP_BALANCE: () =>
    new ModifierType(
      "modifierType:ModifierType.EXP_BALANCE",
      "exp_balance",
      (type, _args) => new ExpBalanceModifier(type),
    ),

  OVAL_CHARM: () =>
    new ModifierType(
      "modifierType:ModifierType.OVAL_CHARM",
      "oval_charm",
      (type, _args) => new MultipleParticipantExpBonusModifier(type),
    ),

  EXP_CHARM: () => new ExpBoosterModifierType("modifierType:ModifierType.EXP_CHARM", "exp_charm", 25),
  SUPER_EXP_CHARM: () => new ExpBoosterModifierType("modifierType:ModifierType.SUPER_EXP_CHARM", "super_exp_charm", 60),
  GOLDEN_EXP_CHARM: () =>
    new ExpBoosterModifierType("modifierType:ModifierType.GOLDEN_EXP_CHARM", "golden_exp_charm", 100),

  LUCKY_EGG: () => new PokemonExpBoosterModifierType("modifierType:ModifierType.LUCKY_EGG", "lucky_egg", 40),
  GOLDEN_EGG: () => new PokemonExpBoosterModifierType("modifierType:ModifierType.GOLDEN_EGG", "golden_egg", 100),

  SOOTHE_BELL: () => new PokemonFriendshipBoosterModifierType("modifierType:ModifierType.SOOTHE_BELL", "soothe_bell"),
  JINGLE_BELL: () => {
    const type = new PokemonHeldItemModifierType(
      "modifierType:ModifierType.JINGLE_BELL", "jingle_bell",
      (type, args) => new JingleBellModifier(type, (args[0] as Pokemon).id),
    );
    type.setTier(ModifierTier.ROGUE);
    return type;
  },

  SCOPE_LENS: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.SCOPE_LENS",
      "scope_lens",
      (type, args) => new CritBoosterModifier(type, (args[0] as Pokemon).id, 1),
    ),
  LEEK: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.LEEK",
      "leek",
      (type, args) =>
        new SpeciesCritBoosterModifier(type, (args[0] as Pokemon).id, 2, [
          SpeciesId.FARFETCHD,
          SpeciesId.GALAR_FARFETCHD,
          SpeciesId.SIRFETCHD,
        ]),
    ),

  EVIOLITE: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.EVIOLITE",
      "eviolite",
      (type, args) => new EvolutionStatBoosterModifier(type, (args[0] as Pokemon).id, [Stat.DEF, Stat.SPDEF], 1.5),
    ),

  SOUL_DEW: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.SOUL_DEW",
      "soul_dew",
      (type, args) => new PokemonNatureWeightModifier(type, (args[0] as Pokemon).id),
    ),

  NUGGET: () =>
    new MoneyRewardModifierType(
      "modifierType:ModifierType.NUGGET",
      "nugget",
      1,
      "modifierType:ModifierType.MoneyRewardModifierType.extra.small",
    ),
  BIG_NUGGET: () =>
    new MoneyRewardModifierType(
      "modifierType:ModifierType.BIG_NUGGET",
      "big_nugget",
      2.5,
      "modifierType:ModifierType.MoneyRewardModifierType.extra.moderate",
    ),
  RELIC_GOLD: () =>
    new MoneyRewardModifierType(
      "modifierType:ModifierType.RELIC_GOLD",
      "relic_gold",
      10,
      "modifierType:ModifierType.MoneyRewardModifierType.extra.large",
    ),

  AMULET_COIN: () =>
    new ModifierType(
      "modifierType:ModifierType.AMULET_COIN",
      "amulet_coin",
      (type, _args) => new MoneyMultiplierModifier(type),
    ),
  GOLDEN_PUNCH: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.GOLDEN_PUNCH",
      "golden_punch",
      (type, args) => new DamageMoneyRewardModifier(type, (args[0] as Pokemon).id),
    ),
  COIN_CASE: () =>
    new ModifierType(
      "modifierType:ModifierType.COIN_CASE",
      "coin_case",
      (type, _args) => new MoneyInterestModifier(type),
    ),

  LOCK_CAPSULE: () =>
    new ModifierType(
      "modifierType:ModifierType.LOCK_CAPSULE",
      "lock_capsule",
      (type, _args) => new LockModifierTiersModifier(type),
    ),

  GRIP_CLAW: () =>
    new ContactHeldItemTransferChanceModifierType("modifierType:ModifierType.GRIP_CLAW", "grip_claw", 10),
  WIDE_LENS: () => new PokemonMoveAccuracyBoosterModifierType("modifierType:ModifierType.WIDE_LENS", "wide_lens", 5),

  LOADED_DICE: () => new LoadedDiceModifierType("modifierType:ModifierType.LOADED_DICE", "loaded_dice"),

  BOOSTER_ENERGY: () => new BoosterEnergyModifierType("modifierType:ModifierType.BOOSTER_ENERGY", "booster_energy"),

  UNOWN_BOX: () => new UnownBoxModifierType("modifierType:ModifierType.UNOWN_BOX", "unown_box"),

  MULTI_LENS: () => new PokemonMultiHitModifierType("modifierType:ModifierType.MULTI_LENS", "zoom_lens"),

  HEALING_CHARM: () =>
    new ModifierType(
      "modifierType:ModifierType.HEALING_CHARM",
      "healing_charm",
      (type, _args) => new HealingBoosterModifier(type, 1.1),
    ),
  CANDY_JAR: () =>
    new ModifierType(
      "modifierType:ModifierType.CANDY_JAR",
      "candy_jar",
      (type, _args) => new LevelIncrementBoosterModifier(type),
    ),

  BERRY_POUCH: () =>
    new ModifierType(
      "modifierType:ModifierType.BERRY_POUCH",
      "berry_pouch",
      (type, _args) => new PreserveBerryModifier(type),
    ),

  BERRY_POT: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.BERRY_POT",
      "berry_pot",
      (type, args) => new BerryPotModifier(type, (args[0] as Pokemon).id),
    ),

  PEN_PAL_LETTER: () => new ModifierTypeGenerator(
    (_party, args) => typeof args?.[0] === "string" ? new PenPalLetterModifierType(args[0]) : null,
  ),

  BUDDY_BALL: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.BUDDY_BALL",
      "buddy_ball",
      (type, args) => new BuddyBallModifier(type, (args[0] as Pokemon).id),
    ),

  FOCUS_BAND: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.FOCUS_BAND",
      "focus_band",
      (type, args) => new SurviveDamageModifier(type, (args[0] as Pokemon).id),
    ),

  QUICK_CLAW: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.QUICK_CLAW",
      "quick_claw",
      (type, args) => new BypassSpeedChanceModifier(type, (args[0] as Pokemon).id),
    ),

  KINGS_ROCK: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.KINGS_ROCK",
      "kings_rock",
      (type, args) => new FlinchChanceModifier(type, (args[0] as Pokemon).id),
    ),

  LEFTOVERS: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.LEFTOVERS",
      "leftovers",
      (type, args) => new TurnHealModifier(type, (args[0] as Pokemon).id),
    ),
  SHELL_BELL: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.SHELL_BELL",
      "shell_bell",
      (type, args) => new HitHealModifier(type, (args[0] as Pokemon).id),
    ),

  TOXIC_ORB: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.TOXIC_ORB",
      "toxic_orb",
      (type, args) => new TurnStatusEffectModifier(type, (args[0] as Pokemon).id),
    ),
  FLAME_ORB: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.FLAME_ORB",
      "flame_orb",
      (type, args) => new TurnStatusEffectModifier(type, (args[0] as Pokemon).id),
    ),
  STICKY_BARBS: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.STICKY_BARBS",
      "sticky_barbs",
      (type, args) => new StickyBarbModifier(type, (args[0] as Pokemon).id),
    ),
  LAGGING_TAIL: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.LAGGING_TAIL",
      "lag_tail",
      (type, args) => new LaggingTailModifier(type, (args[0] as Pokemon).id),
    ),
  IRON_BALL: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.IRON_BALL",
      "iron_ball",
      (type, args) => new IronBallModifier(type, (args[0] as Pokemon).id),
    ),

  BATON: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.BATON",
      "baton",
      (type, args) => new SwitchEffectTransferModifier(type, (args[0] as Pokemon).id),
    ),

  SHINY_CHARM: () =>
    new ModifierType(
      "modifierType:ModifierType.SHINY_CHARM",
      "shiny_charm",
      (type, _args) => new ShinyRateBoosterModifier(type),
    ),
  SHINY_BADGE: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.SHINY_BADGE",
      "shiny_badge",
      (type, args) => new ShinyBadgeModifier(type, (args[0] as Pokemon).id),
    ),
  ABILITY_CHARM: () =>
    new ModifierType(
      "modifierType:ModifierType.ABILITY_CHARM",
      "ability_charm",
      (type, _args) => new HiddenAbilityRateBoosterModifier(type),
    ),
  CATCHING_CHARM: () =>
    new ModifierType(
      "modifierType:ModifierType.CATCHING_CHARM",
      "catching_charm",
      (type, _args) => new CriticalCatchChanceBoosterModifier(type),
    ),

  IV_SCANNER: () =>
    new ModifierType("modifierType:ModifierType.IV_SCANNER", "scanner", (type, _args) => new IvScannerModifier(type)),
  DOWSING_MACHINE: () =>
    new ModifierType(
      "modifierType:ModifierType.DOWSING_MACHINE",
      "dowsing_machine",
      type => new DowsingMachineModifier(type),
    ),

  DNA_SPLICERS: () => new FusePokemonModifierType("modifierType:ModifierType.DNA_SPLICERS", "dna_splicers"),

  MINI_BLACK_HOLE: () =>
    new TurnHeldItemTransferModifierType("modifierType:ModifierType.MINI_BLACK_HOLE", "mini_black_hole"),

  GAMMA_RAY_BURST: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.GAMMA_RAY_BURST",
      "gamma_ray_burst",
      (type, args) => new GammaRayBurstModifier(type, (args[0] as Pokemon).id),
    ),

  BERSERK_GENE: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.BERSERK_GENE",
      "berserk_gene",
      (type, args) => new BerserkGeneModifier(type, (args[0] as Pokemon).id),
    ),

  STRANGE_HELMET: () => {
    const type = new FormChangeItemModifierType(FormChangeItem.STRANGE_HELMET);
    type.setTier(ModifierTier.ROGUE);
    return type;
  },

  PARTNER_CAP: () => {
    const type = new FormChangeItemModifierType(FormChangeItem.PARTNER_CAP);
    type.setTier(ModifierTier.ROGUE);
    return type;
  },

  SILPH_SCOPE: () => {
    const type = new PokemonHeldItemModifierType(
      "modifierType:ModifierType.SILPH_SCOPE",
      "silphscope",
      (type, args) => new SilphScopeModifier(type, (args[0] as Pokemon).id),
    );
    type.setTier(ModifierTier.ROGUE);
    return type;
  },

  VOUCHER: () => new AddVoucherModifierType(VoucherType.REGULAR, 1),
  VOUCHER_PLUS: () => new AddVoucherModifierType(VoucherType.PLUS, 1),
  VOUCHER_PREMIUM: () => new AddVoucherModifierType(VoucherType.PREMIUM, 1),

  GOLDEN_POKEBALL: () =>
    new ModifierType(
      "modifierType:ModifierType.GOLDEN_POKEBALL",
      "pb_gold",
      (type, _args) => new ExtraModifierModifier(type),
      undefined,
      "se/pb_bounce_1",
    ),
  SILVER_POKEBALL: () =>
    new ModifierType(
      "modifierType:ModifierType.SILVER_POKEBALL",
      "pb_silver",
      (type, _args) => new TempExtraModifierModifier(type, 100),
      undefined,
      "se/pb_bounce_1",
    ),

  ENEMY_DAMAGE_BOOSTER: () =>
    new ModifierType(
      "modifierType:ModifierType.ENEMY_DAMAGE_BOOSTER",
      "wl_item_drop",
      (type, _args) => new EnemyDamageBoosterModifier(type, 5),
    ),
  ENEMY_THIEF: () =>
    new ModifierType(
      "modifierType:ModifierType.ENEMY_THIEF",
      "wl_custom_thief",
      type => new EnemyThiefTokenModifier(type),
    ),
  ENEMY_DAMAGE_REDUCTION: () =>
    new ModifierType(
      "modifierType:ModifierType.ENEMY_DAMAGE_REDUCTION",
      "wl_guard_spec",
      (type, _args) => new EnemyDamageReducerModifier(type, 2.5),
    ),
  //ENEMY_SUPER_EFFECT_BOOSTER: () => new ModifierType('Type Advantage Token', 'Increases damage of super effective attacks by 30%', (type, _args) => new EnemySuperEffectiveDamageBoosterModifier(type, 30), 'wl_custom_super_effective'),
  ENEMY_HEAL: () =>
    new ModifierType(
      "modifierType:ModifierType.ENEMY_HEAL",
      "wl_potion",
      (type, _args) => new EnemyTurnHealModifier(type, 2),
    ),
  ENEMY_ATTACK_POISON_CHANCE: () =>
    new EnemyAttackStatusEffectChanceModifierType(
      "modifierType:ModifierType.ENEMY_ATTACK_POISON_CHANCE",
      "wl_antidote",
      5,
      StatusEffect.POISON,
    ),
  ENEMY_ATTACK_PARALYZE_CHANCE: () =>
    new EnemyAttackStatusEffectChanceModifierType(
      "modifierType:ModifierType.ENEMY_ATTACK_PARALYZE_CHANCE",
      "wl_paralyze_heal",
      2.5,
      StatusEffect.PARALYSIS,
    ),
  ENEMY_ATTACK_BURN_CHANCE: () =>
    new EnemyAttackStatusEffectChanceModifierType(
      "modifierType:ModifierType.ENEMY_ATTACK_BURN_CHANCE",
      "wl_burn_heal",
      5,
      StatusEffect.BURN,
    ),
  ENEMY_STATUS_EFFECT_HEAL_CHANCE: () =>
    new ModifierType(
      "modifierType:ModifierType.ENEMY_STATUS_EFFECT_HEAL_CHANCE",
      "wl_full_heal",
      (type, _args) => new EnemyStatusEffectHealChanceModifier(type, 2.5),
    ),
  ENEMY_ENDURE_CHANCE: () =>
    new EnemyEndureChanceModifierType("modifierType:ModifierType.ENEMY_ENDURE_CHANCE", "wl_reset_urge", 2),
  ENEMY_FUSED_CHANCE: () =>
    new ModifierType(
      "modifierType:ModifierType.ENEMY_FUSED_CHANCE",
      "wl_custom_spliced",
      (type, _args) => new EnemyFusionChanceModifier(type, 1),
    ),

  MYSTERY_ENCOUNTER_SHUCKLE_JUICE: () =>
    new ModifierTypeGenerator((_party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs) {
        return new PokemonBaseStatTotalModifierType(pregenArgs[0] as 10 | -15);
      }
      return new PokemonBaseStatTotalModifierType(10);
    }),
  MYSTERY_ENCOUNTER_OLD_GATEAU: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.MYSTERY_ENCOUNTER_OLD_GATEAU",
      "old_gateau",
      (type, args) => new PokemonBaseStatFlatModifier(type, (args[0] as Pokemon).id),
    ),
  MYSTERY_ENCOUNTER_BLACK_SLUDGE: () =>
    new ModifierTypeGenerator((_party: readonly Pokemon[], pregenArgs?: any[]) => {
      if (pregenArgs) {
        return new ModifierType(
          "modifierType:ModifierType.MYSTERY_ENCOUNTER_BLACK_SLUDGE",
          "black_sludge",
          (type, _args) => new HealShopCostModifier(type, pregenArgs[0] as number),
        );
      }
      return new ModifierType(
        "modifierType:ModifierType.MYSTERY_ENCOUNTER_BLACK_SLUDGE",
        "black_sludge",
        (type, _args) => new HealShopCostModifier(type, 2.5),
      );
    }),
  MYSTERY_ENCOUNTER_MACHO_BRACE: () =>
    new PokemonHeldItemModifierType(
      "modifierType:ModifierType.MYSTERY_ENCOUNTER_MACHO_BRACE",
      "macho_brace",
      (type, args) => new PokemonIncrementingStatModifier(type, (args[0] as Pokemon).id),
    ),
  MYSTERY_ENCOUNTER_GOLDEN_BUG_NET: () =>
    new ModifierType(
      "modifierType:ModifierType.MYSTERY_ENCOUNTER_GOLDEN_BUG_NET",
      "golden_net",
      (type, _args) => new BoostBugSpawnModifier(type),
    ),
});

/**
 * The initial set of modifier types, used to generate the modifier pool.
 */
export type ModifierTypes = typeof modifierTypeInitObj;

export interface ModifierPool {
  [tier: string]: WeightedModifierType[];
}

let modifierPoolThresholds = {};
let ignoredPoolIndexes = {};

let dailyStarterModifierPoolThresholds = {};
// biome-ignore lint/correctness/noUnusedVariables: TODO explain why this is marked as OK
let ignoredDailyStarterPoolIndexes = {};

let enemyModifierPoolThresholds = {};
// biome-ignore lint/correctness/noUnusedVariables: TODO explain why this is marked as OK
let enemyIgnoredPoolIndexes = {};

let enemyBuffModifierPoolThresholds = {};
// biome-ignore lint/correctness/noUnusedVariables: TODO explain why this is marked as OK
let enemyBuffIgnoredPoolIndexes = {};

const tierWeights = [768 / 1024, 195 / 1024, 48 / 1024, 12 / 1024, 1 / 1024];
/**
 * Allows a unit test to check if an item exists in the Modifier Pool. \
 * Checks the pool directly, rather than attempting to reroll for the item.
 */
export const itemPoolChecks: Map<ModifierTypeKeys, boolean | undefined> = new Map();

export function regenerateModifierPoolThresholds(
  party: readonly Pokemon[],
  poolType: ModifierPoolType,
  rerollCount = 0,
  playerIndex?: PlayerIndex,
) {
  const pool = getModifierPoolForType(poolType);
  itemPoolChecks.forEach((_v, k) => {
    itemPoolChecks.set(k, false);
  });

  // this is bad but the file is being removed anyways in modifier rework
  const ignoredIndexes: any = {};
  const modifierTableData: any = {};
  const thresholds = Object.fromEntries(
    new Map(
      Object.keys(pool).map(tStr => {
        const t = Number.parseInt(tStr) as ModifierTier;
        ignoredIndexes[t] = [];
        const thresholds = new Map();
        const tierModifierIds: string[] = [];
        let tierMaxWeight = 0;
        let i = 0;
        pool[t].reduce((total: number, modifierType: WeightedModifierType) => {
          const weightedModifierType = modifierType as WeightedModifierType;
          const existingModifiers =
            poolType === ModifierPoolType.PLAYER
              ? globalScene.findModifiersForPlayer(
                  m => m.type.id === weightedModifierType.modifierType.id,
                  playerIndex ?? globalScene.activePlayerIndex,
                )
              : globalScene.findModifiers(m => m.type.id === weightedModifierType.modifierType.id, false);
          const itemModifierType =
            weightedModifierType.modifierType instanceof ModifierTypeGenerator
              ? weightedModifierType.modifierType.generateType(party)
              : weightedModifierType.modifierType;
          const allowedBySettings =
            isModifierAllowedByItemSettings(weightedModifierType.modifierType.id)
            && isGeneratedModifierAllowedByItemSettings(itemModifierType)
            && !(
              poolType === ModifierPoolType.PLAYER
              && itemModifierType instanceof AddPokeballModifierType
              && !globalScene.canPlayerReceivePokeballRewards(playerIndex ?? globalScene.activePlayerIndex)
            );
          const weight =
            allowedBySettings
            && (existingModifiers.length === 0
              || itemModifierType instanceof PokemonHeldItemModifierType
              || itemModifierType instanceof FormChangeItemModifierType
              || existingModifiers.find(m => m.stackCount < m.getMaxStackCount(true)))
              ? weightedModifierType.weight instanceof Function
                ? // biome-ignore lint/complexity/noBannedTypes: TODO: refactor to not use Function type
                  (weightedModifierType.weight as Function)(party, rerollCount)
                : (weightedModifierType.weight as number)
              : 0;
          if (weightedModifierType.maxWeight) {
            const modifierId = weightedModifierType.modifierType.id;
            tierModifierIds.push(modifierId);
            const outputWeight = useMaxWeightForOutput ? weightedModifierType.maxWeight : weight;
            modifierTableData[modifierId] = {
              weight: outputWeight,
              tier: t,
              tierPercent: 0,
              totalPercent: 0,
            };
            tierMaxWeight += outputWeight;
          }
          if (weight) {
            total += weight;
          } else {
            ignoredIndexes[t].push(i++);
            return total;
          }
          if (itemPoolChecks.has(modifierType.modifierType.id as ModifierTypeKeys)) {
            itemPoolChecks.set(modifierType.modifierType.id as ModifierTypeKeys, true);
          }
          thresholds.set(total, i++);
          return total;
        }, 0);
        for (const id of tierModifierIds) {
          modifierTableData[id].tierPercent = Math.floor((modifierTableData[id].weight / tierMaxWeight) * 10000) / 100;
        }
        return [t, Object.fromEntries(thresholds)];
      }),
    ),
  );
  for (const id of Object.keys(modifierTableData)) {
    modifierTableData[id].totalPercent =
      Math.floor(modifierTableData[id].tierPercent * tierWeights[modifierTableData[id].tier] * 100) / 100;
    modifierTableData[id].tier = ModifierTier[modifierTableData[id].tier];
  }
  if (outputModifierData) {
    console.table(modifierTableData);
  }
  switch (poolType) {
    case ModifierPoolType.PLAYER:
      modifierPoolThresholds = thresholds;
      ignoredPoolIndexes = ignoredIndexes;
      break;
    case ModifierPoolType.WILD:
    case ModifierPoolType.TRAINER:
      enemyModifierPoolThresholds = thresholds;
      enemyIgnoredPoolIndexes = ignoredIndexes;
      break;
    case ModifierPoolType.ENEMY_BUFF:
      enemyBuffModifierPoolThresholds = thresholds;
      enemyBuffIgnoredPoolIndexes = ignoredIndexes;
      break;
    case ModifierPoolType.DAILY_STARTER:
      dailyStarterModifierPoolThresholds = thresholds;
      ignoredDailyStarterPoolIndexes = ignoredIndexes;
      break;
  }
}

export interface CustomModifierSettings {
  /** Offer the seasonal held item in addition to the normal choices, if not already owned. */
  offerJingleBell?: boolean;
  /** Stable separation for multiple reward rounds on the same event wave. */
  rewardSeedOffset?: number;
  /** Disable extra Alph, token and Pokeblock choices for an exclusive event reward. */
  allowBonusRewards?: boolean;
  /** If specified, will override the next X items to be the specified tier. These can upgrade with luck. */
  guaranteedModifierTiers?: ModifierTier[];
  /** If specified, will generate every remaining shop item at this tier. */
  forcedModifierTier?: ModifierTier;
  /** If specified, will override the first X items to be specific modifier options (these should be pre-genned). */
  guaranteedModifierTypeOptions?: ModifierTypeOption[];
  /** If specified, will override the next X items to be auto-generated from specific modifier functions (these don't have to be pre-genned). */
  guaranteedModifierTypeFuncs?: ModifierTypeFunc[];
  /**
   * If set to `true`, will fill the remainder of shop items that were not overridden by the 3 options above, up to the `count` param value.
   * @example
   * ```ts
   * count = 4;
   * customModifierSettings = { guaranteedModifierTiers: [ModifierTier.GREAT], fillRemaining: true };
   * ```
   * The first item in the shop will be `GREAT` tier, and the remaining `3` items will be generated normally.
   *
   * If `fillRemaining: false` in the same scenario, only 1 `GREAT` tier item will appear in the shop (regardless of the value of `count`).
   * @defaultValue `false`
   */
  fillRemaining?: boolean;
  /** If specified, can adjust the amount of money required for a shop reroll. If set to a negative value, the shop will not allow rerolls at all. */
  rerollMultiplier?: number | undefined;
  /**
   * If `false`, will prevent set item tiers from upgrading via luck.
   * @defaultValue `true`
   */
  allowLuckUpgrades?: boolean;
}

export function getModifierTypeFuncById(id: string): ModifierTypeFunc {
  return modifierTypeInitObj[id];
}

/**
 * Generates modifier options for a {@linkcode SelectModifierPhase}
 * @param count - Determines the number of items to generate
 * @param party - Party is required for generating proper modifier pools
 * @param modifierTiers - (Optional) If specified, rolls items in the specified tiers. Commonly used for tier-locking with Lock Capsule.
 * @param customModifierSettings - See {@linkcode CustomModifierSettings}
 */
export function getPlayerModifierTypeOptions(
  count: number,
  party: PlayerPokemon[],
  modifierTiers?: ModifierTier[],
  customModifierSettings?: CustomModifierSettings,
): ModifierTypeOption[] {
  const options: ModifierTypeOption[] = [];
  const retryCount = Math.min(count * 5, 50);
  if (customModifierSettings) {
    // Guaranteed mod options first
    if (
      customModifierSettings?.guaranteedModifierTypeOptions
      && customModifierSettings.guaranteedModifierTypeOptions.length > 0
    ) {
      options.push(
        ...customModifierSettings.guaranteedModifierTypeOptions!.filter(option =>
          isGeneratedModifierAllowedByItemSettings(option.type),
        ),
      );
    }

    // Guaranteed mod functions second
    if (
      customModifierSettings.guaranteedModifierTypeFuncs
      && customModifierSettings.guaranteedModifierTypeFuncs.length > 0
    ) {
      customModifierSettings.guaranteedModifierTypeFuncs!.forEach((mod, _i) => {
        const modifierId = Object.keys(modifierTypeInitObj).find(k => modifierTypeInitObj[k] === mod) as string;
        let guaranteedMod: ModifierType = modifierTypeInitObj[modifierId]?.();

        // Populates item id and tier
        guaranteedMod = guaranteedMod
          .withIdFromFunc(modifierTypeInitObj[modifierId])
          .withTierFromPool(ModifierPoolType.PLAYER, party);

        const modType =
          guaranteedMod instanceof ModifierTypeGenerator ? guaranteedMod.generateType(party) : guaranteedMod;
        if (modType && isGeneratedModifierAllowedByItemSettings(modType)) {
          const option = new ModifierTypeOption(modType, 0);
          options.push(option);
        }
      });
    }

    // Guaranteed tiers third
    if (customModifierSettings.guaranteedModifierTiers && customModifierSettings.guaranteedModifierTiers.length > 0) {
      const allowLuckUpgrades = customModifierSettings.allowLuckUpgrades ?? true;
      for (const tier of customModifierSettings.guaranteedModifierTiers) {
        options.push(getModifierTypeOptionWithRetry(options, retryCount, party, tier, allowLuckUpgrades));
      }
    }

    // Fill remaining
    if (options.length < count && customModifierSettings.fillRemaining) {
      const allowLuckUpgrades = customModifierSettings.allowLuckUpgrades ?? true;
      while (options.length < count) {
        options.push(
          getModifierTypeOptionWithRetry(
            options,
            retryCount,
            party,
            customModifierSettings.forcedModifierTier,
            allowLuckUpgrades,
          ),
        );
      }
    }
  } else {
    for (let i = 0; i < count; i++) {
      const tier = modifierTiers && modifierTiers.length > i ? modifierTiers[i] : undefined;
      options.push(getModifierTypeOptionWithRetry(options, retryCount, party, tier));
    }
  }

  overridePlayerModifierTypeOptions(options, party);

  return options;
}

/**
 * Will generate a {@linkcode ModifierType} from the {@linkcode ModifierPoolType.PLAYER} pool, attempting to retry duplicated items up to retryCount
 * @param existingOptions Currently generated options
 * @param retryCount How many times to retry before allowing a dupe item
 * @param party Current player party, used to calculate items in the pool
 * @param tier If specified will generate item of tier
 * @param allowLuckUpgrades `true` to allow items to upgrade tiers (the little animation that plays and is affected by luck)
 */
function getModifierTypeOptionWithRetry(
  existingOptions: ModifierTypeOption[],
  retryCount: number,
  party: PlayerPokemon[],
  tier?: ModifierTier,
  allowLuckUpgrades?: boolean,
): ModifierTypeOption {
  allowLuckUpgrades = allowLuckUpgrades ?? true;
  let candidate = getNewModifierTypeOption(party, ModifierPoolType.PLAYER, tier, undefined, 0, allowLuckUpgrades);
  const candidateValidity = new BooleanHolder(true);
  applyChallenges(ChallengeType.WAVE_REWARD, candidate, candidateValidity);
  let r = 0;
  while (
    (existingOptions.length > 0
      && ++r < retryCount
      && existingOptions.filter(o => o.type.name === candidate?.type.name || o.type.group === candidate?.type.group)
        .length > 0)
    || !candidateValidity.value
  ) {
    candidate = getNewModifierTypeOption(
      party,
      ModifierPoolType.PLAYER,
      candidate?.type.tier ?? tier,
      candidate?.upgradeCount,
      0,
      allowLuckUpgrades,
    );
    applyChallenges(ChallengeType.WAVE_REWARD, candidate, candidateValidity);
  }
  return candidate!;
}

/**
 * Replaces the {@linkcode ModifierType} of the entries within {@linkcode options} with any
 * {@linkcode ModifierOverride} entries listed in the active reward override
 * up to the smallest amount of entries between {@linkcode options} and the override array.
 * @param options Array of naturally rolled {@linkcode ModifierTypeOption}s
 * @param party Array of the player's current party
 */
export function overridePlayerModifierTypeOptions(options: ModifierTypeOption[], party: PlayerPokemon[]) {
  const waveIndex = globalScene.currentBattle?.waveIndex ?? 0;
  const itemRewardOverride =
    activeOverrides.WAVE_ITEM_REWARD_OVERRIDE?.[waveIndex] ?? activeOverrides.ITEM_REWARD_OVERRIDE;
  if (!Array.isArray(itemRewardOverride)) {
    console.warn("[Reward override] Expected an item array; keeping normally generated rewards.", itemRewardOverride);
    return;
  }
  const minLength = Math.min(options.length, itemRewardOverride.length);
  for (let i = 0; i < minLength; i++) {
    const override: ModifierOverride = itemRewardOverride[i];
    const modifierFunc = modifierTypeInitObj[override.name];
    let modifierType: ModifierType | null = modifierFunc();

    if (modifierType instanceof ModifierTypeGenerator) {
      const pregenArgs = "type" in override && override.type !== null ? [override.type] : undefined;
      modifierType = modifierType.generateType(party, pregenArgs);
    }

    if (modifierType) {
      const optionType = modifierType.withIdFromFunc(modifierFunc).withTierFromPool(ModifierPoolType.PLAYER, party);
      if (isGeneratedModifierAllowedByItemSettings(optionType)) {
        options[i].type = optionType;
      }
    }
  }
}

export function getPlayerShopModifierTypeOptionsForWave(waveIndex: number, baseCost: number): ModifierTypeOption[] {
  if (!(waveIndex % 10)) {
    return [];
  }

  const options = [
    [
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.POTION), 0, baseCost * 0.2),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.ETHER), 0, baseCost * 0.4),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.REVIVE), 0, baseCost * 2),
      ...(globalScene.twoPlayerMode
        ? [new ModifierTypeOption(getModifierType(modifierTypeInitObj.PARTNER_REVIVE), 0, baseCost * 3)]
        : []),
    ],
    [
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.SUPER_POTION), 0, baseCost * 0.45),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.FULL_HEAL), 0, baseCost),
    ],
    [
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.ELIXIR), 0, baseCost),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.MAX_ETHER), 0, baseCost),
    ],
    [
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.HYPER_POTION), 0, baseCost * 0.8),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.MAX_REVIVE), 0, baseCost * 2.75),
      ...(globalScene.twoPlayerMode
        ? [new ModifierTypeOption(getModifierType(modifierTypeInitObj.PARTNER_MAX_REVIVE), 0, baseCost * 4.125)]
        : []),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.MEMORY_MUSHROOM), 0, baseCost * 4),
    ],
    [
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.MAX_POTION), 0, baseCost * 1.5),
      new ModifierTypeOption(getModifierType(modifierTypeInitObj.MAX_ELIXIR), 0, baseCost * 2.5),
    ],
    [new ModifierTypeOption(getModifierType(modifierTypeInitObj.FULL_RESTORE), 0, baseCost * 2.25)],
    [new ModifierTypeOption(getModifierType(modifierTypeInitObj.SACRED_ASH), 0, baseCost * 10)],
  ];

  return options
    .slice(0, Math.ceil(Math.max(waveIndex + 10, 0) / 30))
    .flat()
    .filter(shopItem => {
      if (!isGeneratedModifierAllowedByItemSettings(shopItem.type)) {
        return false;
      }
      const status = new BooleanHolder(true);
      applyChallenges(ChallengeType.SHOP_ITEM, shopItem, status);
      return status.value;
    });
}

export function getEnemyBuffModifierForWave(
  tier: ModifierTier,
  enemyModifiers: PersistentModifier[],
): EnemyPersistentModifier {
  let tierStackCount: number;
  switch (tier) {
    case ModifierTier.ULTRA:
      tierStackCount = 5;
      break;
    case ModifierTier.GREAT:
      tierStackCount = 3;
      break;
    default:
      tierStackCount = 1;
      break;
  }

  const retryCount = 50;
  let candidate = getNewModifierTypeOption([], ModifierPoolType.ENEMY_BUFF, tier);
  let r = 0;
  let matchingModifier: PersistentModifier | undefined;
  while (
    ++r < retryCount
    && (matchingModifier = enemyModifiers.find(m => m.type.id === candidate?.type?.id))
    && matchingModifier.getMaxStackCount() < matchingModifier.stackCount + (r < 10 ? tierStackCount : 1)
  ) {
    candidate = getNewModifierTypeOption([], ModifierPoolType.ENEMY_BUFF, tier);
  }

  const modifier = candidate?.type?.newModifier() as EnemyPersistentModifier;
  modifier.stackCount = tierStackCount;

  return modifier;
}

export function getEnemyModifierTypesForWave(
  waveIndex: number,
  count: number,
  party: EnemyPokemon[],
  poolType: ModifierPoolType.WILD | ModifierPoolType.TRAINER,
  upgradeChance = 0,
): PokemonHeldItemModifierType[] {
  const ret = new Array(count)
    .fill(0)
    .map(
      () =>
        getNewModifierTypeOption(party, poolType, undefined, upgradeChance && !randSeedInt(upgradeChance) ? 1 : 0)
          ?.type as PokemonHeldItemModifierType,
    );
  if (!(waveIndex % 1000)) {
    ret.push(getModifierType(modifierTypeInitObj.MINI_BLACK_HOLE) as PokemonHeldItemModifierType);
  }
  return ret;
}

export function getDailyRunStarterModifiers(party: PlayerPokemon[]): PokemonHeldItemModifier[] {
  const ret: PokemonHeldItemModifier[] = [];
  for (const p of party) {
    for (let m = 0; m < 3; m++) {
      const tierValue = randSeedInt(64);

      let tier: ModifierTier;
      if (tierValue > 25) {
        tier = ModifierTier.COMMON;
      } else if (tierValue > 12) {
        tier = ModifierTier.GREAT;
      } else if (tierValue > 4) {
        tier = ModifierTier.ULTRA;
      } else if (tierValue) {
        tier = ModifierTier.ROGUE;
      } else {
        tier = ModifierTier.MASTER;
      }

      const modifier = getNewModifierTypeOption(party, ModifierPoolType.DAILY_STARTER, tier)?.type?.newModifier(
        p,
      ) as PokemonHeldItemModifier;
      ret.push(modifier);
    }
  }

  return ret;
}

/**
 * Generates a ModifierType from the specified pool
 * @param party party of the trainer using the item
 * @param poolType PLAYER/WILD/TRAINER
 * @param tier If specified, will override the initial tier of an item (can still upgrade with luck)
 * @param upgradeCount If defined, means that this is a new ModifierType being generated to override another via luck upgrade. Used for recursive logic
 * @param retryCount Max allowed tries before the next tier down is checked for a valid ModifierType
 * @param allowLuckUpgrades Default true. If false, will not allow ModifierType to randomly upgrade to next tier
 */
function getNewModifierTypeOption(
  party: Pokemon[],
  poolType: ModifierPoolType,
  tier?: ModifierTier,
  upgradeCount?: number,
  retryCount = 0,
  allowLuckUpgrades = true,
): ModifierTypeOption | null {
  const player = !poolType;
  const pool = getModifierPoolForType(poolType);
  let thresholds: object;
  switch (poolType) {
    case ModifierPoolType.PLAYER:
      thresholds = modifierPoolThresholds;
      break;
    case ModifierPoolType.WILD:
      thresholds = enemyModifierPoolThresholds;
      break;
    case ModifierPoolType.TRAINER:
      thresholds = enemyModifierPoolThresholds;
      break;
    case ModifierPoolType.ENEMY_BUFF:
      thresholds = enemyBuffModifierPoolThresholds;
      break;
    case ModifierPoolType.DAILY_STARTER:
      thresholds = dailyStarterModifierPoolThresholds;
      break;
  }
  if (tier === undefined) {
    const roll = rollRewardTier(player && allowLuckUpgrades ? getPartyLuckValue(party) : undefined, upgradeCount);
    tier = roll.tier;
    upgradeCount = roll.upgradeCount;
    while (tier && (!Object.hasOwn(pool, tier) || pool[tier].length === 0)) {
      tier--;
      if (upgradeCount) {
        upgradeCount--;
      }
    }
  } else if (upgradeCount === undefined && player) {
    upgradeCount = 0;
    if (tier < ModifierTier.MASTER && allowLuckUpgrades) {
      const partyLuckValue = getPartyLuckValue(party);
      const upgradeOdds = Math.floor(128 / ((partyLuckValue + 4) / 4));
      while (Object.hasOwn(pool, tier + upgradeCount + 1) && pool[tier + upgradeCount + 1].length > 0) {
        if (randSeedInt(upgradeOdds) < 4) {
          upgradeCount++;
        } else {
          break;
        }
      }
      tier += upgradeCount;
    }
  } else if (retryCount >= 100 && tier) {
    retryCount = 0;
    tier--;
  }

  const tierThresholds = Object.keys(thresholds[tier]);
  const totalWeight = Number.parseInt(tierThresholds.at(-1)!);
  const value = randSeedInt(totalWeight);
  let index: number | undefined;
  for (const t of tierThresholds) {
    const threshold = Number.parseInt(t);
    if (value < threshold) {
      index = thresholds[tier][threshold];
      break;
    }
  }

  if (index === undefined) {
    return null;
  }

  if (player) {
    console.log(index, ignoredPoolIndexes[tier].filter(i => i <= index).length, ignoredPoolIndexes[tier]);
  }
  let modifierType: ModifierType | null = pool[tier][index].modifierType;
  if (modifierType instanceof ModifierTypeGenerator) {
    modifierType = (modifierType as ModifierTypeGenerator).generateType(party);
    if (modifierType === null || !isGeneratedModifierAllowedByItemSettings(modifierType)) {
      if (player) {
        console.log(ModifierTier[tier], upgradeCount);
      }
      return getNewModifierTypeOption(party, poolType, tier, upgradeCount, ++retryCount);
    }
  } else if (!isGeneratedModifierAllowedByItemSettings(modifierType)) {
    return getNewModifierTypeOption(party, poolType, tier, upgradeCount, ++retryCount);
  }

  if (poolType === ModifierPoolType.PLAYER) {
    modifierType = applyDowsingPreference(party, modifierType);
    modifierType = applyThreadMatchPreference(party, modifierType);
  }

  console.log(modifierType, player ? "" : "(enemy)");

  return new ModifierTypeOption(modifierType as ModifierType, upgradeCount!); // TODO: is this bang correct?
}

export function getDefaultModifierTypeForTier(tier: ModifierTier): ModifierType {
  const modifierPool = getModifierPoolForType(ModifierPoolType.PLAYER);
  let modifierType: ModifierType | WeightedModifierType = modifierPool[tier || ModifierTier.COMMON][0];
  if (modifierType instanceof WeightedModifierType) {
    modifierType = (modifierType as WeightedModifierType).modifierType;
  }
  return modifierType;
}

export class ModifierTypeOption {
  public type: ModifierType;
  public upgradeCount: number;
  public cost: number;

  constructor(type: ModifierType, upgradeCount: number, cost = 0) {
    this.type = type;
    this.upgradeCount = upgradeCount;
    this.cost = Math.min(Math.round(cost), Number.MAX_SAFE_INTEGER);
  }
}

/**
 * Calculates the team's luck value.
 * @param party The player's party.
 * @returns A number between 0 and 14 based on the party's total luck value, or a random number between 0 and 14 if the player is in Daily Run mode.
 */
export function getPartyLuckValue(party: readonly Pokemon[]): number {
  if (globalScene.gameMode.isDaily) {
    const DailyLuck = new NumberHolder(0);
    globalScene.executeWithSeedOffset(
      () => {
        const eventLuck = getDailyEventSeedLuck();
        if (eventLuck != null) {
          DailyLuck.value = eventLuck;
          return;
        }

        DailyLuck.value = randSeedInt(15); // Random number between 0 and 14
      },
      0,
      globalScene.seed,
    );
    return DailyLuck.value;
  }

  const eventSpecies = timedEventManager.getEventLuckBoostedSpecies();
  const luck = Phaser.Math.Clamp(
    party
      .map(p => (p.isAllowedInBattle() ? p.getLuck() + (eventSpecies.includes(p.species.speciesId) ? 1 : 0) : 0))
      .reduce((total: number, value: number) => (total += value), 0),
    0,
    14,
  );
  return Math.min(timedEventManager.getEventLuckBoost() + (luck ?? 0), 14);
}

export function getLuckString(luckValue: number): string {
  return ["D", "C", "C+", "B-", "B", "B+", "A-", "A", "A+", "A++", "S", "S+", "SS", "SS+", "SSS"][luckValue];
}

export function getLuckTextTint(luckValue: number): number {
  let modifierTier: ModifierTier;
  if (luckValue > 11) {
    modifierTier = ModifierTier.LUXURY;
  } else if (luckValue > 9) {
    modifierTier = ModifierTier.MASTER;
  } else if (luckValue > 5) {
    modifierTier = ModifierTier.ROGUE;
  } else if (luckValue > 2) {
    modifierTier = ModifierTier.ULTRA;
  } else if (luckValue) {
    modifierTier = ModifierTier.GREAT;
  } else {
    modifierTier = ModifierTier.COMMON;
  }
  return getModifierTierTextTint(modifierTier);
}

export function initModifierTypes() {
  Object.assign(modifierTypes, modifierTypeInitObj);
}

const POKEBLOCK_MODIFIER_TYPES_BY_TIER: Record<
  ModifierTier.COMMON | ModifierTier.GREAT | ModifierTier.ULTRA | ModifierTier.ROGUE,
  ModifierTypeFunc[]
> = {
  [ModifierTier.COMMON]: [
    modifierTypeInitObj.POKEBLOCK_RED,
    modifierTypeInitObj.POKEBLOCK_BLUE,
    modifierTypeInitObj.POKEBLOCK_GREEN,
    modifierTypeInitObj.POKEBLOCK_YELLOW,
    modifierTypeInitObj.POKEBLOCK_PINK,
  ],
  [ModifierTier.GREAT]: [
    modifierTypeInitObj.POKEBLOCK_RED_PLUS,
    modifierTypeInitObj.POKEBLOCK_BLUE_PLUS,
    modifierTypeInitObj.POKEBLOCK_GREEN_PLUS,
    modifierTypeInitObj.POKEBLOCK_YELLOW_PLUS,
    modifierTypeInitObj.POKEBLOCK_PINK_PLUS,
  ],
  [ModifierTier.ULTRA]: [modifierTypeInitObj.POKEBLOCK_RAINBOW],
  [ModifierTier.ROGUE]: [modifierTypeInitObj.POKEBLOCK_RAINBOW_PLUS],
};

export function getPokeblockModifierTypeOption(party: PlayerPokemon[], allowLuckUpgrades = true): ModifierTypeOption {
  const tierValue = randSeedInt(1024);
  let upgradeCount = 0;

  if (tierValue && allowLuckUpgrades) {
    const partyLuckValue = getPartyLuckValue(party);
    const upgradeOdds = Math.floor(128 / ((partyLuckValue + 4) / 4));
    while (randSeedInt(upgradeOdds) < 4) {
      upgradeCount++;
    }
  }

  let tier: ModifierTier;
  if (tierValue > 255) {
    tier = ModifierTier.COMMON;
  } else if (tierValue > 60) {
    tier = ModifierTier.GREAT;
  } else if (tierValue > 12) {
    tier = ModifierTier.ULTRA;
  } else {
    tier = ModifierTier.ROGUE;
  }

  const upgradedTier = Math.min(tier + upgradeCount, ModifierTier.ROGUE) as
    | ModifierTier.COMMON
    | ModifierTier.GREAT
    | ModifierTier.ULTRA
    | ModifierTier.ROGUE;
  const modifierTypeFunc = randSeedItem(POKEBLOCK_MODIFIER_TYPES_BY_TIER[upgradedTier]);
  const modifierType = modifierTypeFunc().withIdFromFunc(modifierTypeFunc);
  modifierType.setTier(upgradedTier);

  return new ModifierTypeOption(modifierType, Math.max(0, upgradedTier - tier));
}

// TODO: If necessary, add the rest of the modifier types here.
// For now, doing the minimal work until the modifier rework lands.
const ModifierTypeConstructorMap = Object.freeze({
  ModifierTypeGenerator,
  PokemonHeldItemModifierType,
  TypeGemModifierType,
  ZCrystalModifierType,
});

/**
 * Map of of modifier type strings to their constructor type
 */
export type ModifierTypeConstructorMap = typeof ModifierTypeConstructorMap;

/**
 * Map of modifier type strings to their instance type
 */
export type ModifierTypeInstanceMap = {
  [K in keyof ModifierTypeConstructorMap]: InstanceType<ModifierTypeConstructorMap[K]>;
};

export type ModifierTypeString = keyof ModifierTypeConstructorMap;
