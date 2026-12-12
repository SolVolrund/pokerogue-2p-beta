import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { getJingleBellEncounterWeight } from "#utils/jingle-bell";
import { Animation } from "#app/animations";
import { Battle } from "#app/battle";
import { createHordeBattleState, getHordeChanceDenominator, HORDE_ENEMY_SPRITE_OFFSETS, HORDE_MIN_WAVE } from "#data/horde-battle";
import { getCooldownHeldItemId, getSavedCooldownHeldItemId, isCooldownHeldItem, isLegacyCooldownHeldItem, type CooldownHeldItemId } from "#data/cooldown-held-items";
import { rescueReleasedHeldItems } from "#utils/item-bag";
import {
  ANTI_VARIANCE_WEIGHT_MODIFIER,
  BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT,
  MYSTERY_ENCOUNTER_SPAWN_MAX_WEIGHT,
  PLAYER_PARTY_MAX_SIZE,
} from "#app/constants";
import type { GameMode } from "#app/game-mode";
import { getGameMode } from "#app/game-mode";
import { audioManager } from "#app/global-audio-manager";
import { timedEventManager } from "#app/global-event-manager";
import { initGlobalScene } from "#app/global-scene";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { starterColors } from "#app/global-vars/starter-colors";
import { InputsController } from "#app/inputs-controller";
import { LoadingScene } from "#app/loading-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { activeOverrides } from "#app/overrides";
import type { Phase } from "#app/phase";
import { PhaseManager } from "#app/phase-manager";
import { FieldSpritePipeline } from "#app/pipelines/field-sprite";
import { InvertPostFX } from "#app/pipelines/invert";
import { SpritePipeline } from "#app/pipelines/sprite";
import { SceneBase } from "#app/scene-base";
import { TurnCommandManager } from "#app/turn-command-manager";
import type {
  TwoPlayerInputContext,
  TwoPlayerProfileSnapshot,
  TwoPlayerRunBootstrap,
  TwoPlayerSettingsSnapshot,
  TwoPlayerTitleStart,
} from "#app/two-player-input-transport";
import { UiInputs } from "#app/ui-inputs";
import { ROCKET_HQ_EXECUTIVES } from "#balance/biomes/rocket-hq";
import { STARTING_WAVE } from "#balance/misc";
import { FRIENDSHIP_GAIN_FROM_BATTLE } from "#balance/starters";
import {
  ALPH_INFINITE_TILE_CHARACTERS,
  ALPH_MAX_TILE_COUNT,
  ALPH_TILE_CHARACTERS,
  type AlphTileCounts,
  createInitialAlphTileCounts,
  getAlphTileTextureKey,
} from "#data/alph/alph-tiles";
import { ALPH_LEGENDARY_HELPER_CONFIGS, type AlphLegendaryHelperId } from "#data/alph/legendary-helpers";
import { initCommonAnims, initMoveAnim, loadCommonAnimAssets, loadMoveAnimAssets } from "#data/battle-anims";
import { isContestHallScheduledEncounterDue } from "#data/contests/contest-hall-schedule";
import type { ContestMoveSelection } from "#data/contests/contest-state";
import { getDailyMysteryEncounter } from "#data/daily-seed/daily-run";
import { allMoves, biomeDepths, modifierTypes } from "#data/data-lists";
import { getClassicFinalBossDialogue } from "#data/dialogue";
import { getLevelTotalExp } from "#data/exp";
import type { FusionComponent } from "#data/fusion-options";
import type { VsEnemyTokenPurchaseState } from "#data/vs-enemy-tokens";
import type { SpeciesFormChangeTrigger } from "#data/form-change-triggers";
import { SpeciesFormChangeManualTrigger, SpeciesFormChangeTimeOfDayTrigger } from "#data/form-change-triggers";
import { Gender } from "#data/gender";
import { MAX_PER_TYPE_POKEBALLS } from "#data/pokeball";
import { SpeciesFormChange } from "#data/pokemon-forms";
import type { PokemonSpecies, PokemonSpeciesFilter } from "#data/pokemon-species";
import { getTypeDamageMultiplier, getTypeRgb } from "#data/type";
import { AiType } from "#enums/ai-type";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattleStyle } from "#enums/battle-style";
import { BattleType } from "#enums/battle-type";
import type { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BerryType } from "#enums/berry-type";
import { BiomeId } from "#enums/biome-id";
import { Command } from "#enums/command";
import { EaseType } from "#enums/ease-type";
import { ExpGainsSpeed } from "#enums/exp-gains-speed";
import { ExpNotification } from "#enums/exp-notification";
import { FieldPosition } from "#enums/field-position";
import { ClassicFixedBossWaves } from "#enums/fixed-boss-waves";
import { FormChangeItem } from "#enums/form-change-item";
import { GameModes } from "#enums/game-modes";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { MoneyFormat } from "#enums/money-format";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { Nature } from "#enums/nature";
import { PlayerGender } from "#enums/player-gender";
import {
  getPlayerTrainerSpriteBackTextureKey,
  getPlayerTrainerSpriteOption,
  getPlayerTrainerSpriteYOffset,
  PlayerTrainerSprite,
} from "#enums/player-trainer-sprite";
import { PokeballType } from "#enums/pokeball";
import type { PokemonAnimType } from "#enums/pokemon-anim-type";
import { PokemonType } from "#enums/pokemon-type";
import { ShopCursorTarget } from "#enums/shop-cursor-target";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import { TimeOfDay } from "#enums/time-of-day";
import type { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { TypeHints } from "#enums/type-hints";
import { UiMode } from "#enums/ui-mode";
import { UiTheme } from "#enums/ui-theme";
import { NewArenaEvent } from "#events/battle-scene";
import { Arena, getBiomeAssetKey, getBiomeHasProps, getBiomePropCount } from "#field/arena";
import { isReadyForGreatHaunt } from "#utils/haunting-utils";
import { ArenaBase } from "#field/arena-base";
import { DamageNumberHandler } from "#field/damage-number-handler";
import type { Pokemon } from "#field/pokemon";
import { DEFAULT_CRYSTAL_COLOR, EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { PokemonSpriteSparkleHandler } from "#field/pokemon-sprite-sparkle-handler";
import { Trainer } from "#field/trainer";
import type { EnemyPersistentModifier, Modifier, ModifierPredicate } from "#modifiers/modifier";
import {
  ConsumableModifier,
  ConsumablePokemonModifier,
  DoubleBattleChanceBoosterModifier,
  EonFluteModifier,
  ExpBalanceModifier,
  ExpShareModifier,
  FusePokemonModifier,
  HealingBoosterModifier,
  LegendaryHelperModifier,
  ModifierBar,
  MultipleParticipantExpBonusModifier,
  PersistentModifier,
  PokemonExpBoosterModifier,
  PokemonFormChangeItemModifier,
  PokemonHeldItemModifier,
  combinePenPalGiftEffects,
  PokemonHpRestoreModifier,
  PokemonIncrementingStatModifier,
  RememberMoveModifier,
  ShinyBadgeModifier,
  type TurnHeldItemTransferModifier,
} from "#modifiers/modifier";
import {
  getDefaultModifierTypeForTier,
  getEnemyModifierTypesForWave,
  getLuckString,
  getLuckTextTint,
  getPartyLuckValue,
  type ModifierType,
  type ModifierTypeGenerator,
  PokemonHeldItemModifierType,
} from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import { getDueDejaVuSchedule } from "#mystery-encounters/deja-vu-ghosts";
import { getGtsMalfunctionTargetWave } from "#mystery-encounters/gts-malfunction-encounter";
import {
  getMysteryEncounterCompatibilityAllowlist,
  getMysteryEncounterCompatibilityMode,
  getMysteryEncounterVsVariant,
  type MysteryEncounterCompatibilityContext,
  type MysteryEncounterCompatibilityMode,
  type MysteryEncounterVsVariant,
} from "#mystery-encounters/mystery-encounter-compatibility";
import { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterSaveData, ROCKET_HQ_FLOORS } from "#mystery-encounters/mystery-encounter-save-data";
import { SeasonalEncounterState } from "#data/seasonal-encounters";
import { rollTowerTrainerEncounter } from "#utils/pokemon-tower-utils";
import { allMysteryEncounters, mysteryEncountersByBiome } from "#mystery-encounters/mystery-encounters";
import { FIRST_RESERVED_ENCOUNTER_WAVE } from "#mystery-encounters/encounter-reservation";
import { expSpriteKeys } from "#sprites/sprite-keys";
import { hasExpSprite } from "#sprites/sprite-utils";
import type { Variant } from "#sprites/variant";
import { clearVariantData, variantColorCache, variantData } from "#sprites/variant";
import type { Achv } from "#system/achv";
import { achvs, ModifierAchv, MoneyAchv } from "#system/achv";
import { GameData } from "#system/game-data";
import { initGameSpeed } from "#system/game-speed";
import type { PokemonData } from "#system/pokemon-data";
import { MusicPreference, Setting, SettingType, setSetting } from "#system/settings";
import { getMysteryEncounterEventSettings, isMysteryEncounterEnabledBySettings } from "#system/settings-events";
import { isJollyRocketAvailable } from "#mystery-encounters/jolly-rocket-encounter";
import { getFinalBossSettings } from "#system/settings-bosses";
import { FINAL_BOSS_SPECIES } from "#utils/final-boss-settings";
import type { Voucher } from "#system/voucher";
import { vouchers } from "#system/voucher";
import { trainerConfigs } from "#trainers/trainer-config";
import type { Constructor } from "#types/common";
import type { HeldModifierConfig } from "#types/held-modifier-config";
import type { Localizable } from "#types/locales";
import type {
  NewBattleConstructedProps,
  NewBattleInitialProps,
  NewBattleResolvedProps,
  NewBattleSavedProps,
} from "#types/new-battle-props";
import type { BagMedicineData, BagTmData, SessionSaveData } from "#types/save-data";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { AbilityBar } from "#ui/ability-bar";
import { ArenaFlyout } from "#ui/arena-flyout";
import { CandyBar } from "#ui/candy-bar";
import { CharSprite } from "#ui/char-sprite";
import type { ContestInputUiHandler } from "#ui/contest-input-ui-handler";
import { MessageUiHandler } from "#ui/message-ui-handler";
import { PartyExpBar } from "#ui/party-exp-bar";
import { PokeballTray } from "#ui/pokeball-tray";
import { PokemonInfoContainer } from "#ui/pokemon-info-container";
import { addTextObject, getTextColor, RAINBOW_TINT } from "#ui/text";
import { UI } from "#ui/ui";
import { addUiThemeOverrides, updateWindowType } from "#ui/ui-theme";
import { playTween } from "#utils/anim-utils";
import { deferHeldItemRecovery, removeHeldItemForBattle } from "#utils/battle-held-items";
import { getEnemyBattlerIndex, getFieldIndexFromBattlerIndex, getPlayerBattlerIndex } from "#utils/battler-index-utils";
import {
  isClassicFinalBossPhaseTwo,
  isUnownCrystalBossRushWave,
  isUnownCrystalGauntletWave,
  isUnownRealFinalBossWave,
  MOLLY_HALE_CRYSTAL_ENCOUNTER_CHANCE,
} from "#utils/classic-final-boss-utils";
import {
  BooleanHolder,
  fixedInt,
  formatMoney,
  getBiomeName,
  getIvsFromId,
  isBetween,
  NumberHolder,
  randomString,
  randSeedInt,
  randSeedItem,
  shiftCharCodes,
} from "#utils/common";
import {
  type ComputerPartnerKey,
  type ComputerPartnerRolePreferences,
  getComputerPartnerProfile,
} from "#utils/computer-partner-profile";
import type { StarterPreferences } from "#utils/data";
import {
  deepCopy,
  deepMergeSpriteData,
  getStarterPreferencesDataString,
  loadStarterPreferences,
  parseStarterPreferences,
  saveStarterPreferences,
} from "#utils/data";
import { getEnumValues } from "#utils/enums";
import { cachedFetch } from "#utils/fetch-utils";
import { getModifierPoolForType, getModifierType } from "#utils/modifier-utils";
import {
  consumePlayerCardHandoff,
  getPlayerCharacter,
  LEGACY_PLAYER_APPEARANCE_SETTINGS,
  type PlayerCardIdentity,
  readLegacyAppearanceSettings,
  type RunPlayerAppearances,
  validateRunPlayerAppearances,
} from "#utils/player-card";
import { normalizePlayerDisplayName } from "#utils/player-display-name";
import { decodeNickname, getPokemonSpecies } from "#utils/pokemon-utils";
import {
  canReceiveThread,
  invalidateThreadInventories,
  isDestinyKnot,
  isSoulLinkEnabled,
  refreshSoulBondHpForParties,
  withSoulBondStatRefresh,
} from "#utils/soul-bond";
import { capitalizeFirstLetterOnly } from "#utils/strings";
import i18next from "i18next";
import Phaser from "phaser";

type PlayerCatchPokeballType = Exclude<PokeballType, PokeballType.LUXURY_BALL | PokeballType.GLASS_BALL | PokeballType.SAFARI_BALL>;
export type PokeballCounts = Record<PlayerCatchPokeballType, number>;
export type TwoPlayerIndex = 0 | 1;
export type PlayerIndex = TwoPlayerIndex | 2;
export type EnemyPlayerInputSeat = "ep";
export type InputSeat = PlayerIndex | EnemyPlayerInputSeat;
export type InputOwner = InputSeat | "both" | "none";
export type LocalInputSeat = InputSeat | "both";
export type MultiplayerPlayerCount = 1 | 2 | 3;
const TRAINER_BACK_CENTER_X = 106;
const TRAINER_BACK_LEFT_X = 74;
const TRAINER_BACK_RIGHT_X = 138;
const TRAINER_BACK_THREE_LEFT_X = 58;
const TRAINER_BACK_THREE_CENTER_X = 106;
const TRAINER_BACK_THREE_RIGHT_X = 154;
// Previous two-trainer positions were P1 x=90 and P2 x=122.
const TWO_PLAYER_GUEST_SYSTEM_SAVE_KEY = "pokerogue_2p_guest_system_save";
const TWO_PLAYER_SESSION_SYSTEM_SAVE_KEYS = [
  "pokerogue_2p_session_system_save_0",
  "pokerogue_2p_session_system_save_1",
  "pokerogue_3p_session_system_save_2",
] as const;
const TWO_PLAYER_SESSION_STARTER_PREF_KEYS = [
  "pokerogue_2p_session_starter_prefs_0",
  "pokerogue_2p_session_starter_prefs_1",
  "pokerogue_3p_session_starter_prefs_2",
] as const;
const TWO_PLAYER_PROFILE_HANDSHAKE_BUILD = "profile-handshake-2026-06-17c";
const TWO_PLAYER_SYNC_SETTING_TYPES = new Set<SettingType>([SettingType.GENERAL, SettingType.DISPLAY, SettingType.ITEMS]);
// Leave empty for normal encounter scheduling.
const DEBUG_FORCED_MYSTERY_ENCOUNTERS: Partial<Record<number, MysteryEncounterType>> = {};
const DEBUG_FORCED_MYSTERY_ENCOUNTER_BYPASS_REQUIREMENTS = false;
const DEBUG_FORCED_MYSTERY_ENCOUNTER_PLAYER_MONEY: number | null = null;
const EON_FLUTE_HELPER_SOURCE_ID = "eon_flute" as const;
type LegendaryHelperSourceId = typeof EON_FLUTE_HELPER_SOURCE_ID | AlphLegendaryHelperId;
const EON_FLUTE_HELPER_SPECIES = [SpeciesId.LATIAS, SpeciesId.LATIOS] as const;
const EON_FLUTE_HELPER_MOVES: Record<(typeof EON_FLUTE_HELPER_SPECIES)[number], MoveId[]> = {
  [SpeciesId.LATIAS]: [MoveId.MIST_BALL, MoveId.DRAGON_PULSE, MoveId.WISH, MoveId.RECOVER],
  [SpeciesId.LATIOS]: [MoveId.LUSTER_PURGE, MoveId.DRAGON_PULSE, MoveId.CHILLING_WATER, MoveId.RECOVER],
};
const EON_FLUTE_FREE_LEPPA_BERRY_COUNT = 2;
const EON_FLUTE_BERRY_COST = 5;
const EON_FLUTE_TYPE_BOOSTER_COST = 10;
const EON_FLUTE_ROGUE_ITEM_COST = 20;
const EON_FLUTE_MASTER_ITEM_COST = 40;
const EON_FLUTE_MAX_BERRIES = 8;
const EON_FLUTE_MAX_TYPE_BOOSTERS = 6;
const EON_FLUTE_MAX_ROGUE_ITEMS = 3;
const EON_FLUTE_BERRY_LOADOUT = [
  BerryType.SITRUS,
  BerryType.LUM,
  BerryType.PETAYA,
  BerryType.APICOT,
  BerryType.GANLON,
  BerryType.SITRUS,
  BerryType.LUM,
  BerryType.PETAYA,
] as const;
// Modifier factories are registered after module loading, so resolve these keys when summoning.
const EON_FLUTE_ROGUE_LOADOUT = ["LEFTOVERS", "SHELL_BELL", "LEFTOVERS"] as const;
export interface PlayerRunState {
  ballDesign?: import("#data/ball-design").BallDesign | undefined;
  party: PlayerPokemon[];
  money: number;
  pokeballCounts: PokeballCounts;
  modifiers: PersistentModifier[];
  bagItems: PokemonHeldItemModifier[];
  bagMedicines: BagMedicineData[];
  bagTms: BagTmData[];
  alphTiles: AlphTileCounts;
  alphLegendaryHelpersUsed: AlphLegendaryHelperId[];
  lastCrystalRecruitmentWave?: number;
  lastCloneBallAllowanceWave?: number;
  eonFluteGuest?: PlayerPokemon;
  eonFluteGuestSource?: LegendaryHelperSourceId;
}

export interface TwoPlayerDebugStateCheckpoint {
  fingerprint: string;
  summary: Record<string, unknown>;
  inputContext?: TwoPlayerInputContext;
  contestMoveSelection?: ContestMoveSelection;
}

const STRICT_TWO_PLAYER_INPUT_CONTEXT_UI_MODES = new Set<UiMode>([
  UiMode.MESSAGE,
  UiMode.EVOLUTION_SCENE,
  UiMode.COMMAND,
  UiMode.FIGHT,
  UiMode.BALL,
  UiMode.TARGET_SELECT,
  UiMode.MODIFIER_SELECT,
  UiMode.SAVE_SLOT,
  UiMode.PARTY,
  UiMode.BAG,
  UiMode.STARTER_SELECT,
  UiMode.CONFIRM,
  UiMode.OPTION_SELECT,
  UiMode.MENU_OPTION_SELECT,
  UiMode.CHALLENGE_SELECT,
  UiMode.MYSTERY_ENCOUNTER,
  UiMode.CONTEST_INPUT,
  UiMode.MINING_INPUT,
  UiMode.ALPH_WALL,
  UiMode.FUSION_SUMMARY,
]);

interface TwoPlayerRewardDebugState {
  waveIndex: number | null;
  playerIndex: PlayerIndex;
  rerollCount: number;
  rewardSeedOffset: number;
  party: Record<string, unknown>[];
  modifiers: Record<string, unknown>[];
  rewards: string[];
}

function createDefaultPokeballCounts(): PokeballCounts {
  const pokeballCounts = Object.fromEntries(
    getEnumValues(PokeballType)
      .filter(pt => pt !== PokeballType.LUXURY_BALL && pt !== PokeballType.GLASS_BALL && pt !== PokeballType.SAFARI_BALL)
      .map(t => [t, 0]),
  ) as PokeballCounts;

  pokeballCounts[PokeballType.POKEBALL] = 5;
  return pokeballCounts;
}

function createInitialPokeballCounts(): PokeballCounts {
  if (activeOverrides.POKEBALL_OVERRIDE.active) {
    return { ...activeOverrides.POKEBALL_OVERRIDE.pokeballs };
  }

  return createDefaultPokeballCounts();
}

function createPlayerRunState(): PlayerRunState {
  return {
    party: [],
    money: 0,
    pokeballCounts: createInitialPokeballCounts(),
    modifiers: [],
    bagItems: [],
    bagMedicines: [],
    bagTms: [],
    alphTiles: createInitialAlphTileCounts(),
    alphLegendaryHelpersUsed: [],
  };
}

function createPlayerRunStates(): PlayerRunState[] {
  return [createPlayerRunState(), createPlayerRunState(), createPlayerRunState()];
}

function getPlayerIndexes(count: MultiplayerPlayerCount): PlayerIndex[] {
  return [0, 1, 2].slice(0, count) as PlayerIndex[];
}

function normalizeComputerPartnerPlayerIndexes(
  playerCount: MultiplayerPlayerCount,
  computerPartner: boolean,
  playerIndexes?: PlayerIndex[],
  allowPlayerOne = false,
): PlayerIndex[] {
  if (!computerPartner) {
    return [];
  }

  const activeComputerSeats = getPlayerIndexes(playerCount).filter(playerIndex => allowPlayerOne || playerIndex > 0);
  const normalizedIndexes = [...new Set(playerIndexes ?? activeComputerSeats)]
    .filter(playerIndex => (allowPlayerOne || playerIndex > 0) && activeComputerSeats.includes(playerIndex))
    .sort((a, b) => a - b);

  return normalizedIndexes.length > 0 ? normalizedIndexes : activeComputerSeats;
}

function parseComputerPartnerPlayerToken(token: string): PlayerIndex | undefined {
  switch (token.trim().toLowerCase()) {
    case "1":
    case "p1":
    case "player1":
    case "host":
      return 0;
    case "2":
    case "p2":
    case "player2":
    case "guest":
    case "guest1":
    case "guest-1":
    case "guest_1":
      return 1;
    case "3":
    case "p3":
    case "player3":
    case "guest2":
    case "guest-2":
    case "guest_2":
      return 2;
    default:
      return;
  }
}

function isTwoPlayerPrototypeEnabled(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("twoPlayer") === "1";
}

function getTwoPlayerPartySize(): 3 | 6 {
  if (typeof window === "undefined") {
    return 6;
  }

  return new URLSearchParams(window.location.search).get("twoPlayerPartySize") === "3" ? 3 : 6;
}

function getTwoPlayerPlayerCount(): MultiplayerPlayerCount {
  if (typeof window === "undefined") {
    return 2;
  }

  const playerCount = new URLSearchParams(window.location.search).get("twoPlayerPlayerCount");
  return playerCount === "1" ? 1 : playerCount === "3" ? 3 : 2;
}

function isTwoPlayerComputerPartnerEnabled(): boolean {
  return (
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("twoPlayerComputerPartner") === "1"
  );
}

function isTwoPlayerVsModeEnabled(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("twoPlayerVsMode") === "1";
}

function isTwoPlayerEnemyPlayerModeEnabled(): boolean {
  return (
    typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("twoPlayerEnemyPlayerMode") === "1"
  );
}

function getTwoPlayerComputerPartnerPlayerIndexes(
  playerCount: MultiplayerPlayerCount,
  computerPartner = isTwoPlayerComputerPartnerEnabled(),
): PlayerIndex[] {
  if (typeof window === "undefined") {
    return normalizeComputerPartnerPlayerIndexes(playerCount, computerPartner);
  }

  const partnerPlayerParam = new URLSearchParams(window.location.search).get("twoPlayerComputerPartnerPlayers");
  const parsedPlayerIndexes = partnerPlayerParam
    ?.split(/[,\s]+/g)
    .map(parseComputerPartnerPlayerToken)
    .filter((playerIndex): playerIndex is PlayerIndex => playerIndex !== undefined);

  return normalizeComputerPartnerPlayerIndexes(
    playerCount,
    computerPartner,
    parsedPlayerIndexes,
    isTwoPlayerEnemyPlayerModeEnabled(),
  );
}

function getTwoPlayerLocalInputSeat(): LocalInputSeat {
  if (typeof window === "undefined") {
    return "both";
  }

  const localPlayer = new URLSearchParams(window.location.search).get("twoPlayerLocalPlayer")?.toLowerCase();
  switch (localPlayer) {
    case "1":
    case "p1":
    case "player1":
    case "host":
      return 0;
    case "2":
    case "p2":
    case "player2":
    case "guest":
      return 1;
    case "3":
    case "p3":
    case "player3":
    case "guest2":
    case "guest-2":
    case "guest_2":
      return 2;
    case "ep":
    case "enemy":
    case "enemyplayer":
    case "enemy-player":
    case "enemy_player":
      return "ep";
    default:
      return "both";
  }
}

function getTwoPlayerRunSeedOverride(): string | undefined {
  if (typeof window === "undefined") {
    return;
  }

  return new URLSearchParams(window.location.search).get("twoPlayerRunSeed") ?? undefined;
}

function getTwoPlayerDebugHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export interface InfoToggle {
  toggleInfo(force?: boolean): void;
  isActive(): boolean;
}

/**
 * The `BattleScene` is the primary scene for the game.
 *
 * Despite its name, it handles _everything_ other than initial asset loading,
 * up to and including title menuing and settings handling.
 */
// TODO: Breakup into multiple scenes if possible/practical
export class BattleScene extends SceneBase {
  public inputController: InputsController;
  public uiInputs: UiInputs;

  public sessionPlayTime: number | null = null;
  public isRestoringSession = false;
  public lastSavePlayTime: number | null = null;
  // TODO: move these settings into a settings helper object
  public gameSpeed = 1;
  public damageNumbersMode = 0;
  public reroll = false;
  public shopCursorTarget: number = ShopCursorTarget.REWARDS;
  public commandCursorMemory = false;
  public dexForDevs = false;
  public showMissingRibbons = false;
  public showMovesetFlyout = true;
  public showArenaFlyout = true;
  public showTimeOfDayWidget = true;
  public timeOfDayAnimation: EaseType = EaseType.NONE;
  public showLevelUpStats = true;
  public enableTutorials: boolean = import.meta.env.VITE_BYPASS_TUTORIAL === "1";
  public enableMoveInfo = true;
  public enableRetries = false;
  public hideIvs = false;
  public hideMoveSkipConfirm = false;
  // TODO: Remove all plain numbers in place of enums or `const object` equivalents for clarity
  /**
   * Determines the condition for a notification should be shown for Candy Upgrades
   * - 0 = 'Off'
   * - 1 = 'Passives Only'
   * - 2 = 'On'
   */
  public candyUpgradeNotification = 0;
  /**
   * Determines what type of notification is used for Candy Upgrades
   * - 0 = 'Icon'
   * - 1 = 'Animation'
   */
  public candyUpgradeDisplay = 0;
  public moneyFormat: MoneyFormat = MoneyFormat.NORMAL;
  public uiTheme: UiTheme = UiTheme.DEFAULT;
  public windowType = 0;
  public experimentalSprites = false;
  public musicPreference: MusicPreference = MusicPreference.ALLGENS;
  public moveAnimations = true;
  public expGainsSpeed: ExpGainsSpeed = ExpGainsSpeed.DEFAULT;
  public skipSeenDialogues = false;
  public manualMessageClear = false;
  /**
   * Determines if the egg hatching animation should be skipped
   * - 0 = Never (never skip animation)
   * - 1 = Ask (ask to skip animation when hatching 2 or more eggs)
   * - 2 = Always (automatically skip animation when hatching 2 or more eggs)
   */
  public eggSkipPreference = 0;
  /**
   * Defines the {@linkcode ExpNotification | Experience gain display mode}.
   * @defaultValue {@linkcode ExpNotification.DEFAULT}
   */
  public expParty: ExpNotification = ExpNotification.DEFAULT;
  public hpBarSpeed = 0;
  public fusionPaletteSwaps = true;
  public enableTouchControls = false;
  public enableVibration = false;
  public showBgmBar = true;
  public hideUsername = false;
  /** Determines the selected battle style. */
  public battleStyle: BattleStyle = BattleStyle.SWITCH;
  public plannerAiEnabled = false;
  public twoPlayerInputLockoutMs = 100;
  public privateTurnSelection = false;
  /** Defines whether and how to show type effectiveness hints. */
  public typeHints: TypeHints = TypeHints.OFF;

  public preferBatonPass = true;

  public disableMenu = false;

  public gameData: GameData;
  public systemSaves: GameData[] | undefined;
  private localPlayerSystemSave: GameData | undefined;
  /** The numeric slot number of the current save slot being played. */
  public sessionSlotId: number;

  /** Manager for the phases active in the battle scene */
  public readonly phaseManager: PhaseManager;
  /**
   * Global state variable indicating AI moveset generation is in progress
   *
   * @remarks
   * It is intended that this is set to `true` while movesets are being generated.
   * Its purpose is to skip certain checks and effects that are not relevant during
   * the moveset generation process, such as ability suppression checks.
   *
   * @defaultValue `false`
   */
  public movesetGenInProgress = false;

  /** A manager for the commands and moves used in the current battle. */
  public readonly turnCommandManager: TurnCommandManager = new TurnCommandManager();
  public field: Phaser.GameObjects.Container;
  public fieldUI: Phaser.GameObjects.Container;
  public charSprite: CharSprite;
  public pbTray: PokeballTray;
  public pbTrayEnemy: PokeballTray;
  public abilityBar: AbilityBar;
  public partyExpBar: PartyExpBar;
  public candyBar: CandyBar;
  public arenaBg: Phaser.GameObjects.Sprite;
  public arenaBgTransition: Phaser.GameObjects.Sprite;
  public arenaPlayer: ArenaBase;
  public arenaPlayerTransition: ArenaBase;
  public arenaEnemy: ArenaBase;
  public arenaNextEnemy: ArenaBase;
  public arena: Arena;
  public gameMode: GameMode;
  public score: number;
  public lockModifierTiers: boolean;
  public trainer: Phaser.GameObjects.Sprite;
  public trainerPartner: Phaser.GameObjects.Sprite;
  public trainerGuest2: Phaser.GameObjects.Sprite;
  public lastEnemyTrainer: Trainer | null;
  public currentBattle: Battle;
  public aiCommandInProgress = false;
  public pokeballCounts: PokeballCounts;
  public money: number;
  public pokemonInfoContainer: PokemonInfoContainer;
  private party: PlayerPokemon[];
  public twoPlayerMode: boolean = isTwoPlayerPrototypeEnabled();
  public twoPlayerPartySize: 3 | 6 = getTwoPlayerPartySize();
  public twoPlayerComputerPartner: boolean = isTwoPlayerComputerPartnerEnabled();
  public twoPlayerVsMode: boolean = isTwoPlayerVsModeEnabled();
  public twoPlayerEnemyPlayerMode: boolean = isTwoPlayerEnemyPlayerModeEnabled();
  public computerPartnerKey: ComputerPartnerKey = "alex";
  public computerPartnerKeys: ComputerPartnerKey[] = ["alex", "alex", "alex"];
  public computerPartnerRolePreferences: Partial<Record<PlayerIndex, ComputerPartnerRolePreferences>> = {};
  public activePlayerIndex: PlayerIndex = 0;
  public inputOwner: InputOwner = "none";
  public twoPlayerLocalInputSeat: LocalInputSeat = getTwoPlayerLocalInputSeat();
  public multiplayerPlayerCount: MultiplayerPlayerCount = this.twoPlayerMode ? getTwoPlayerPlayerCount() : 1;
  public computerPartnerPlayerIndexes: PlayerIndex[] = getTwoPlayerComputerPartnerPlayerIndexes(
    this.multiplayerPlayerCount,
    this.twoPlayerComputerPartner,
  );
  public threePlayerLocalMode =
    this.twoPlayerMode && this.multiplayerPlayerCount === 3 && this.twoPlayerLocalInputSeat === "both";
  public playerTrainerSprite: PlayerTrainerSprite = PlayerTrainerSprite.BASE_BOY;
  private runPlayerAppearances: RunPlayerAppearances = {};
  private enemyPlayerIdentity: PlayerCardIdentity | undefined;
  public playerCardCompatibilityError: string | undefined;
  public twoPlayerGuestGender: PlayerGender = PlayerGender.FEMALE;
  public twoPlayerGuestTrainerSprite: PlayerTrainerSprite = PlayerTrainerSprite.BASE_GIRL;
  public threePlayerGuestGender: PlayerGender = PlayerGender.MALE;
  public threePlayerGuestTrainerSprite: PlayerTrainerSprite = PlayerTrainerSprite.BASE_BOY;
  public twoPlayerMysteryDecisionPriority: PlayerIndex = 0;
  public playerDecisionTieBreakPriorities: Partial<Record<string, PlayerIndex>> = {};
  public aiReservationTieBreakPriorities: Partial<Record<string, PlayerIndex>> = {};
  public twoPlayerProfileSlotsReady: boolean[] = [false, false, false];
  public readonly privateVsLanePeers = new Set<PlayerIndex>();
  public readonly privateBiomeBossPeers = new Set<PlayerIndex>();
  public readonly privateFinalBossPeers = new Set<PlayerIndex>();
  public readonly fieldSlotOwners: PlayerIndex[] = [0, 1, 2];
  public players: PlayerRunState[] = createPlayerRunStates();
  private localPlayerSystemSaveLoaded = false;
  private twoPlayerLastRewardDebugState: TwoPlayerRewardDebugState | undefined;
  private twoPlayerProfileReadyResolvers: Array<(ready: boolean) => void> = [];
  private pendingTwoPlayerTitleStart: TwoPlayerTitleStart | undefined;
  private twoPlayerTitleStartHandler: ((titleStart: TwoPlayerTitleStart) => void) | undefined;
  /** Session save data that pertains to Mystery Encounters */
  public mysteryEncounterSaveData: MysteryEncounterSaveData = new MysteryEncounterSaveData();
  public finalBossPool: SpeciesId[] = [...FINAL_BOSS_SPECIES];
  public seasonalEncounters = new SeasonalEncounterState();
  public unownCrystalMollyAppeared = false;
  /** If the previous wave was a MysteryEncounter, tracks the object with this variable. Mostly used for visual object cleanup */
  public lastMysteryEncounter?: MysteryEncounter | undefined;
  /** Combined Biome and Wave count text */
  private biomeWaveText: Phaser.GameObjects.Text;
  private moneyText: Phaser.GameObjects.Text;
  private scoreText: Phaser.GameObjects.Text;
  private luckLabelText: Phaser.GameObjects.Text;
  private luckText: Phaser.GameObjects.Text;
  private modifierBar: ModifierBar;
  private enemyModifierBar: ModifierBar;
  private privateModifierBarBattle: Battle | undefined;
  public arenaFlyout: ArenaFlyout;

  private fieldOverlay: Phaser.GameObjects.Rectangle;
  private shopOverlay: Phaser.GameObjects.Rectangle;
  private shopOverlayShown = false;
  private shopOverlayOpacity = 0.8;

  public modifiers: PersistentModifier[];
  private enemyModifiers: PersistentModifier[];
  private vsEnemyModifiersByPlayer: Record<PlayerIndex, PersistentModifier[]> = {
    0: [],
    1: [],
    2: [],
  };
  private vsEnemyTokenPurchaseStateByPlayer: Record<PlayerIndex, VsEnemyTokenPurchaseState> = {
    0: { lowerTierPurchasesSinceHighest: 0 },
    1: { lowerTierPurchasesSinceHighest: 0 },
    2: { lowerTierPurchasesSinceHighest: 0 },
  };
  public uiContainer: Phaser.GameObjects.Container;
  public ui: UI;

  public seed: string;
  public waveSeed: string;
  public waveCycleOffset: number;
  /**
   * Whether to offset Gym Leader waves by 10 (30, 50, 70 instead of 20, 40, 60).
   * Determined at the start of the run, and is unused for non-Classic game modes.
   */
  public offsetGym = false;

  public damageNumberHandler: DamageNumberHandler;
  private spriteSparkleHandler: PokemonSpriteSparkleHandler;

  public fieldSpritePipeline: FieldSpritePipeline;
  public spritePipeline: SpritePipeline;

  private playTimeTimer: Phaser.Time.TimerEvent;

  public rngSeedOverride = "";
  public rngOffset = 0;

  public inputMethod: string;
  private readonly infoToggles: InfoToggle[] = [];

  /**
   * Allows subscribers to listen for events
   *
   * Current Events:
   * - {@linkcode BattleSceneEventType.MOVE_USED} {@linkcode MoveUsedEvent}
   * - {@linkcode BattleSceneEventType.TURN_INIT} {@linkcode TurnInitEvent}
   * - {@linkcode BattleSceneEventType.TURN_END} {@linkcode TurnEndEvent}
   * - {@linkcode BattleSceneEventType.NEW_ARENA} {@linkcode NewArenaEvent}
   */
  public readonly eventTarget: EventTarget = new EventTarget();

  /** A helper class containing several animation-related functions. */
  public readonly animations: Animation = new Animation();
  declare renderer: Phaser.Renderer.WebGL.WebGLRenderer;

  constructor() {
    super("battle");
    this.phaseManager = new PhaseManager();
    this.updateGameInfo();
    initGlobalScene(this);
  }

  loadPokemonAtlas(key: string, atlasPath: string, experimental?: boolean) {
    if (atlasPath.startsWith("missfit-toy/") || atlasPath.startsWith("rocket-mecha/")) {
      this.load.atlas(key, `images/events/${atlasPath}.png`, `images/events/${atlasPath}.json`);
      return;
    }
    if (experimental === undefined) {
      experimental = this.experimentalSprites;
    }
    const variant = atlasPath.includes("variant/") || /_[0-3]$/.test(atlasPath);
    if (experimental) {
      experimental = hasExpSprite(key);
    }
    if (variant) {
      atlasPath = atlasPath.replace("variant/", "");
    }
    this.load.atlas(
      key,
      `images/pokemon/${variant ? "variant/" : ""}${experimental ? "exp/" : ""}${atlasPath}.png`,
      `images/pokemon/${variant ? "variant/" : ""}${experimental ? "exp/" : ""}${atlasPath}.json`,
    );
  }

  /**
   * Load game assets necessary for the scene to run.
   * Called by Phaser on new game start.
   */
  public async preload(): Promise<void> {
    this.load.image("gift_given", "images/items/gift_given.png");
    this.load.image("alph_wall", "images/ui/alph/alph_wall.png");
    [...ALPH_TILE_CHARACTERS, ...ALPH_INFINITE_TILE_CHARACTERS].forEach(character => {
      this.load.image(getAlphTileTextureKey(character), `images/ui/alph/tile_${character}.png`);
    });

    /**
     * These moves serve as fallback animations for other moves without loaded animations, and
     * must be loaded prior to game start.
     */
    const defaultMoves = [MoveId.TACKLE, MoveId.TAIL_WHIP, MoveId.FOCUS_ENERGY, MoveId.STRUGGLE];

    await Promise.all([
      this.initVariantData(),
      initCommonAnims().then(() => loadCommonAnimAssets(true)),
      Promise.all(defaultMoves.map(m => initMoveAnim(m))).then(() => loadMoveAnimAssets(defaultMoves, true)),
      this.initStarterColors(),
    ]).catch(reason => {
      throw new Error(`Unexpected error during BattleScene preLoad!\nReason: ${reason}`);
    });
  }

  /**
   * Create game objects with loaded assets.
   * Called by Phaser on new game start.
   */
  public create(): void {
    this.scene.remove(LoadingScene.KEY);
    initGameSpeed(this);
    this.inputController = new InputsController();
    this.uiInputs = new UiInputs(this.inputController);

    this.gameData = new GameData();

    addUiThemeOverrides();

    this.load.setBaseURL();

    this.spritePipeline = new SpritePipeline(this.game);
    this.renderer.pipelines.add("Sprite", this.spritePipeline);
    this.fieldSpritePipeline = new FieldSpritePipeline(this.game);
    this.renderer.pipelines.add("FieldSprite", this.fieldSpritePipeline);

    this.launchBattle();
  }

  update() {
    this.ui?.update();
  }

  // TODO: Split this up into multiple sub-methods
  launchBattle() {
    const biome = activeOverrides.STARTING_BIOME_OVERRIDE || BiomeId.PLAINS;
    const biomeKey = getBiomeAssetKey(biome);

    this.arenaBg = this.add
      .sprite(0, 0, `${biomeKey}_bg`)
      .setName("sprite-arena-bg")
      .setPipeline(this.fieldSpritePipeline)
      .setScale(6)
      .setOrigin(0)
      .setSize(320, 240);
    this.arenaBgTransition = this.add
      .sprite(0, 0, `${biomeKey}_bg`)
      .setName("sprite-arena-bg-transition")
      .setPipeline(this.fieldSpritePipeline)
      .setScale(6)
      .setOrigin(0)
      .setSize(320, 240)
      .setVisible(false);

    this.field = this.add //
      .container(0, 0)
      .setName("field")
      .setScale(6);
    this.fieldUI = this.add //
      .container(0, this.game.canvas.height)
      .setName("field-ui")
      .setDepth(1)
      .setScale(6);

    const transition = this.make.rexTransitionImagePack(
      {
        x: 0,
        y: 0,
        scale: 6,
        key: "loading_bg",
        origin: { x: 0, y: 0 },
      },
      true,
    );

    // TODO: fix the typing in a `.d.ts` file so the `ts-ignore` is no longer necessary
    /* biome-ignore lint/suspicious/noTsIgnore: ts-ignore is necessary because `tsc` and `tsgo` require the directive to be on different lines,
     *   meaning `@ts-expect-error` is guaranteed to emit a diagnostic on one of the lines depending on which one is used
     */
    // @ts-ignore
    transition.transit({
      mode: "blinds",
      /* biome-ignore lint/suspicious/noTsIgnore: ts-ignore is necessary because `tsc` and `tsgo` require the directive to be on different lines,
       *   meaning `@ts-expect-error` is guaranteed to emit a diagnostic on one of the lines depending on which one is used
       */
      // @ts-ignore
      ease: "Cubic.easeInOut",
      duration: 1250,
    });
    transition.once("complete", () => {
      transition.destroy();
    });
    this.add.existing(transition);

    this.uiContainer = this.add //
      .container(0, 0)
      .setName("ui")
      .setDepth(2)
      .setScale(6);

    const overlayWidth = this.scaledCanvas.width;
    const overlayHeight = this.scaledCanvas.height - 48;
    this.fieldOverlay = this.add
      .rectangle(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, 0x424242)
      .setName("rect-field-overlay")
      .setOrigin(0)
      .setAlpha(0);
    this.shopOverlay = this.add
      .rectangle(0, overlayHeight * -1 - 48, overlayWidth, overlayHeight, 0x070707)
      .setName("rect-shop-overlay")
      .setOrigin(0)
      .setAlpha(0);

    this.money = 0;
    this.pokeballCounts = createInitialPokeballCounts();
    this.modifiers = [];
    this.enemyModifiers = [];

    this.modifierBar = new ModifierBar() //
      .setName("modifier-bar");
    this.add.existing(this.modifierBar);

    this.enemyModifierBar = new ModifierBar(true) //
      .setName("enemy-modifier-bar");
    this.add.existing(this.enemyModifierBar);

    this.charSprite = new CharSprite() //
      .setName("sprite-char")
      .setup();
    this.pbTray = new PokeballTray(true) //
      .setName("pb-tray")
      .setup();
    this.pbTrayEnemy = new PokeballTray(false) //
      .setName("enemy-pb-tray")
      .setup();
    this.abilityBar = new AbilityBar() //
      .setName("ability-bar")
      .setup();
    this.partyExpBar = new PartyExpBar() //
      .setName("party-exp-bar")
      .setup();

    this.candyBar = new CandyBar() //
      .setName("candy-bar")
      .setup();

    this.biomeWaveText = addTextObject(this.scaledCanvas.width - 2, 0, STARTING_WAVE.toString(), TextStyle.BATTLE_INFO)
      .setName("text-biome-wave")
      .setOrigin(1, 0.5);
    this.moneyText = addTextObject(this.scaledCanvas.width - 2, 0, "", TextStyle.MONEY)
      .setName("text-money")
      .setOrigin(1, 0.5);

    this.scoreText = addTextObject(this.scaledCanvas.width - 2, 0, "", TextStyle.PARTY, { fontSize: "36px" })
      .setName("text-score")
      .setOrigin(1, 0.5);

    this.luckText = addTextObject(this.scaledCanvas.width - 2, 0, "", TextStyle.PARTY, { fontSize: "36px" })
      .setName("text-luck")
      .setOrigin(1, 0.5)
      .setVisible(false);

    this.luckLabelText = addTextObject(
      this.scaledCanvas.width - 2,
      0,
      i18next.t("common:luckIndicator"),
      TextStyle.PARTY,
      { fontSize: "36px" },
    )
      .setName("text-luck-label")
      .setOrigin(1, 0.5)
      .setVisible(false);

    this.arenaFlyout = new ArenaFlyout();
    this.pokemonInfoContainer = new PokemonInfoContainer(this.scaledCanvas.width + 52, -this.scaledCanvas.height + 66) //
      .setup();
    this.updateUIPositions();

    this.damageNumberHandler = new DamageNumberHandler();
    this.spriteSparkleHandler = new PokemonSpriteSparkleHandler() //
      .setup();

    this.fieldUI
      .add([
        this.fieldOverlay,
        this.shopOverlay,
        this.charSprite,
        this.pbTray,
        this.pbTrayEnemy,
        this.abilityBar,
        this.partyExpBar,
        this.candyBar,
        this.biomeWaveText,
        this.moneyText,
        this.scoreText,
        this.luckText,
        this.luckLabelText,
        this.arenaFlyout,
        this.pokemonInfoContainer,
      ])
      .moveBelow<Phaser.GameObjects.GameObject>(this.arenaFlyout, this.fieldOverlay);

    this.uiContainer.add([this.modifierBar, this.enemyModifierBar]);

    this.party = [];
    this.resetPlayerRunStates();

    this.arenaPlayer = new ArenaBase(true) //
      .setName("arena-player");
    this.arenaPlayerTransition = new ArenaBase(true) //
      .setName("arena-player-transition")
      .setVisible(false);
    this.arenaEnemy = new ArenaBase(false) //
      .setName("arena-enemy");
    this.arenaNextEnemy = new ArenaBase(false) //
      .setName("arena-next-enemy")
      .setVisible(false);
    this.field.add([this.arenaPlayer, this.arenaPlayerTransition, this.arenaEnemy, this.arenaNextEnemy]);

    this.trainer = this.addFieldSprite(0, 0, this.getTrainerBackTextureKey(0))
      .setOrigin(0.5, 1)
      .setName("sprite-trainer");
    this.trainerPartner = this.addFieldSprite(0, 0, this.getTrainerBackTextureKey(1))
      .setOrigin(0.5, 1)
      .setName("sprite-trainer-partner")
      .setVisible(false);
    this.trainerGuest2 = this.addFieldSprite(0, 0, this.getTrainerBackTextureKey(2))
      .setOrigin(0.5, 1)
      .setName("sprite-trainer-guest-2")
      .setVisible(false);
    this.field.add([this.trainer, this.trainerPartner, this.trainerGuest2]);

    this.anims.create({
      key: "prompt",
      frames: this.anims.generateFrameNumbers("prompt", { start: 1, end: 4 }),
      frameRate: 6,
      repeat: -1,
      showOnStart: true,
    });
    this.anims.create({
      key: "tera_sparkle",
      frames: this.anims.generateFrameNumbers("tera_sparkle", {
        start: 0,
        end: 12,
      }),
      frameRate: 18,
      repeat: 0,
      showOnStart: true,
      hideOnComplete: true,
    });

    this.reset(false, false, true);

    // Initialize UI-related aspects and then start the login phase.
    this.ui = new UI();
    this.uiContainer.add(this.ui);
    this.ui.setup();

    this.phaseManager.toTitleScreen(true);
    this.phaseManager.shiftPhase();
  }

  initSession(): void {
    if (this.sessionPlayTime === null) {
      this.sessionPlayTime = 0;
    }
    if (this.lastSavePlayTime === null) {
      this.lastSavePlayTime = 0;
    }

    if (this.playTimeTimer) {
      this.playTimeTimer.destroy();
    }

    this.playTimeTimer = this.time.addEvent({
      delay: fixedInt(1000),
      repeat: -1,
      callback: () => {
        if (this.gameData) {
          this.gameData.gameStats.playTime++;
        }
        if (this.sessionPlayTime !== null) {
          this.sessionPlayTime++;
        }
        if (this.lastSavePlayTime !== null) {
          this.lastSavePlayTime++;
        }
      },
    });

    this.updateBiomeWaveText();
    this.updateMoneyText();
    this.updateScoreText();
  }

  async initExpSprites(): Promise<void> {
    if (expSpriteKeys.size > 0) {
      return;
    }
    const res = await cachedFetch("./exp-sprites.json");
    const keys = await res.json();
    if (!Array.isArray(keys)) {
      throw new Error("EXP Sprites were not array when fetched!");
    }

    // TODO: Optimize this
    for (const k of keys) {
      expSpriteKeys.add(k);
    }
  }

  /**
   * Initialize the variant data.
   * If experimental sprites are enabled, their entries are replaced via this method.
   */
  private spriteVariantSources?: { consistent: object; experimental: object };

  async initVariantData(): Promise<void> {
    const [consistent, experimental] = await Promise.all([
      cachedFetch("./images/pokemon/variant/_masterlist.json").then(r => r.json()),
      cachedFetch("./images/pokemon/variant/_exp_masterlist.json").then(r => r.json()),
      this.initExpSprites(),
    ]);
    this.spriteVariantSources = { consistent, experimental };
    this.refreshSpriteVariantData();
  }

  public refreshSpriteVariantData(): void {
    // Preload both sets so synchronized settings never leave a partially rebuilt lookup.
    if (!this.spriteVariantSources) {
      return;
    }
    clearVariantData();
    Object.assign(variantData, deepCopy(this.spriteVariantSources.consistent));
    if (this.experimentalSprites) {
      deepMergeSpriteData(variantData, this.spriteVariantSources.experimental);
    }
    for (const key of Object.keys(variantColorCache)) {
      delete variantColorCache[key];
    }
  }

  async initStarterColors(): Promise<void> {
    if (Object.keys(starterColors).length > 0) {
      // already initialized
      return;
    }
    const sc = await cachedFetch("./starter-colors.json").then(res => res.json());
    for (const key of Object.keys(sc)) {
      starterColors[key] = sc[key];
    }
  }

  private syncLegacyStateForActivePlayer(): void {
    if (!this.twoPlayerMode) {
      return;
    }

    const activePlayer = this.players[this.activePlayerIndex];
    this.party = activePlayer.party;
    this.money = activePlayer.money;
    this.pokeballCounts = activePlayer.pokeballCounts;
    this.modifiers = activePlayer.modifiers;
  }

  private initializePlayerSystemSaves(): void {
    console.info(`[PokeRogue 2P] ${TWO_PLAYER_PROFILE_HANDSHAKE_BUILD}`);
    const localSystemSave = this.getLocalPlayerSystemSave();
    if (this.threePlayerLocalMode) {
      this.systemSaves = [
        localSystemSave,
        this.loadSessionSystemSave(1) ?? this.cloneLocalSystemSaveForPlayer(1),
        this.loadSessionSystemSave(2) ?? this.cloneLocalSystemSaveForPlayer(2),
      ];
      this.refreshTwoPlayerProfileSlotsReady();
      return;
    }

    const localSeat = this.getLocalSystemSaveSeat();
    this.refreshTwoPlayerProfileSlotsReady();

    this.systemSaves = getPlayerIndexes(this.multiplayerPlayerCount).map(playerIndex => {
      if (localSeat !== "host-and-guest-local" && playerIndex === localSeat) {
        return localSystemSave;
      }

      if (localSeat === "host-and-guest-local" && playerIndex === 0) {
        return localSystemSave;
      }

      return (
        this.loadSessionSystemSave(playerIndex) ?? (playerIndex === 1 ? this.loadGuestSystemSave() : new GameData(true))
      );
    });
  }

  private cloneLocalSystemSaveForPlayer(playerIndex: PlayerIndex): GameData {
    try {
      return GameData.fromRawSystem(this.getLocalPlayerSystemSave().getSystemSaveDataString(), false, playerIndex);
    } catch (err) {
      console.warn(`Failed to clone local profile for player ${playerIndex}; creating a fresh profile.`, err);
      return new GameData(true);
    }
  }

  private ensurePlayerSystemSaves(): GameData[] {
    if (!this.systemSaves) {
      this.initializePlayerSystemSaves();
    }

    return this.systemSaves!;
  }

  public configureTwoPlayerMode(
    enabled: boolean,
    partySize: 3 | 6 = 6,
    computerPartner = false,
    playerCount: MultiplayerPlayerCount = enabled ? 2 : 1,
    computerPartnerPlayerIndexes?: PlayerIndex[],
    vsMode = false,
    enemyPlayerMode = false,
  ): void {
    if (!this.twoPlayerMode) {
      this.localPlayerSystemSave = this.gameData;
    }

    const localSystemSave = this.getLocalPlayerSystemSave();
    if (this.systemSaves && this.isLocalSystemSaveOwner(0)) {
      this.gameData = this.systemSaves[0];
    } else {
      this.gameData = localSystemSave;
    }

    const previousPlayerCount = this.multiplayerPlayerCount;

    this.twoPlayerMode = enabled;
    this.twoPlayerVsMode = enabled && vsMode;
    this.twoPlayerEnemyPlayerMode = enabled && enemyPlayerMode;
    this.multiplayerPlayerCount = enabled ? playerCount : 1;
    this.threePlayerLocalMode = enabled && playerCount === 3 && this.twoPlayerLocalInputSeat === "both";
    if (previousPlayerCount !== this.multiplayerPlayerCount) {
      this.twoPlayerProfileSlotsReady = [false, false, false];
    }
    this.twoPlayerPartySize = enabled ? partySize : 6;
    this.computerPartnerPlayerIndexes = normalizeComputerPartnerPlayerIndexes(
      this.multiplayerPlayerCount,
      enabled && computerPartner,
      computerPartnerPlayerIndexes,
      enabled && enemyPlayerMode,
    );
    this.twoPlayerComputerPartner = this.computerPartnerPlayerIndexes.length > 0;
    if (!this.twoPlayerComputerPartner) {
      this.computerPartnerKey = "alex";
      this.computerPartnerKeys = ["alex", "alex", "alex"];
      this.computerPartnerRolePreferences = {};
    }
    this.activePlayerIndex = 0;
    this.inputOwner = "none";
    this.refreshTwoPlayerProfileSlotsReady();

    if (enabled) {
      if (!this.systemSaves || this.systemSaves.length < this.multiplayerPlayerCount) {
        this.initializePlayerSystemSaves();
      }
      this.syncLocalPlayerSystemSaveSlot();
      this.applyPlayerPokeballRestrictions();
      this.syncLegacyStateForActivePlayer();
      if (!this.threePlayerLocalMode) {
        this.uiInputs?.broadcastTwoPlayerProfileSnapshot();
        this.uiInputs?.broadcastTwoPlayerSettingsSnapshot();
      }
    } else {
      this.twoPlayerVsMode = false;
      this.twoPlayerEnemyPlayerMode = false;
      this.gameData = localSystemSave;
      this.localPlayerSystemSave = this.gameData;
      this.systemSaves = undefined;
      this.syncSinglePlayerStateReference();
    }

    this.updateMoneyText(false);
    this.refreshPlayerModifierBar();
  }

  private loadGuestSystemSave(): GameData {
    const guestSystemSave = localStorage.getItem(TWO_PLAYER_GUEST_SYSTEM_SAVE_KEY);
    if (!guestSystemSave) {
      return new GameData(true);
    }

    try {
      return GameData.fromRawSystem(guestSystemSave, false, 1);
    } catch (err) {
      console.warn("Failed to load 2P guest profile; creating a fresh guest profile.", err);
      return new GameData(true);
    }
  }

  /** The device owner's permanent profile, independent of the active player or EP's shared-run view. */
  public getLocalPlayerSystemSave(): GameData {
    if (!this.twoPlayerMode) {
      this.localPlayerSystemSave = this.gameData;
    }

    if (!this.localPlayerSystemSave) {
      this.localPlayerSystemSave = this.gameData;
    }

    return this.localPlayerSystemSave;
  }

  public markLocalPlayerSystemSaveLoaded(): void {
    const profile = this.getLocalPlayerSystemSave();
    const handoff = consumePlayerCardHandoff();
    if (handoff) {
      profile.playerCharacterId = handoff.characterId;
      profile.playerDisplayName = handoff.name;
    }
    profile.initializePlayerCard(readLegacyAppearanceSettings());
    this.localPlayerSystemSaveLoaded = true;
    if (handoff) {
      try {
        profile.saveSystemLocal();
      } catch (error) {
        console.warn("The Player Card is available for this lobby but could not be saved locally.", error);
      }
    }

    if (this.twoPlayerMode) {
      this.syncLocalPlayerSystemSaveSlot();
      this.refreshTwoPlayerProfileSlotsReady();
      this.uiInputs?.broadcastTwoPlayerProfileSnapshot();
    }
  }

  public isLocalPlayerSystemSaveLoaded(): boolean {
    return this.localPlayerSystemSaveLoaded;
  }

  private syncLocalPlayerSystemSaveSlot(): void {
    if (!this.twoPlayerMode || !this.systemSaves || !this.localPlayerSystemSaveLoaded) {
      return;
    }

    if (this.threePlayerLocalMode) {
      this.systemSaves[0] = this.getLocalPlayerSystemSave();
      this.twoPlayerProfileSlotsReady = [true, true, true];
      return;
    }

    const localSeat = this.getLocalSystemSaveSeat();
    if (localSeat === "enemy-player") {
      return;
    }

    const localPlayerIndex = localSeat === "host-and-guest-local" ? 0 : localSeat;
    this.systemSaves[localPlayerIndex] = this.getLocalPlayerSystemSave();
    this.twoPlayerProfileSlotsReady[localPlayerIndex] = true;
  }

  public getLocalTwoPlayerProfileSnapshot(): TwoPlayerProfileSnapshot | undefined {
    if (!this.twoPlayerMode || !this.gameData || !this.localPlayerSystemSaveLoaded) {
      return;
    }

    const profile = this.getLocalPlayerSystemSave();
    profile.initializePlayerCard(readLegacyAppearanceSettings());
    const localSeat = this.getLocalSystemSaveSeat();
    if (localSeat === "host-and-guest-local") {
      return;
    }
    if (localSeat === "enemy-player") {
      this.enemyPlayerIdentity = { name: profile.playerDisplayName, characterId: profile.playerCharacterId! };
      this.resolveTwoPlayerProfileReadyWaiters();
      return { playerIndex: "ep", identity: { ...this.enemyPlayerIdentity } };
    }

    this.syncLocalPlayerSystemSaveSlot();

    return {
      playerIndex: localSeat,
      playerCardVersion: 1,
      privateVsLanes: true,
      privateBiomeBossTurns: true,
      privateFinalBossTurns: true,
      systemSave: this.getLocalPlayerSystemSave().getSystemSaveDataString(),
      starterPreferences: getStarterPreferencesDataString(loadStarterPreferences()),
    };
  }

  public getTwoPlayerSettingsSnapshot(): TwoPlayerSettingsSnapshot | undefined {
    if (!this.twoPlayerMode || this.twoPlayerLocalInputSeat !== 0) {
      return;
    }

    const savedSettings = this.getSavedSettings();
    const settings: Record<string, number> = {};
    for (const key of this.getTwoPlayerSyncedSettingKeys()) {
      settings[key] = this.getSavedSettingValue(key, savedSettings);
    }

    return { settings };
  }

  public applyTwoPlayerSettingsSnapshot(settingsSnapshot: TwoPlayerSettingsSnapshot): boolean {
    if (!this.twoPlayerMode || this.twoPlayerLocalInputSeat === 0) {
      return false;
    }

    const syncedSettingKeys = new Set<string>(this.getTwoPlayerSyncedSettingKeys());
    const savedSettings = this.getSavedSettings();
    let applied = false;
    for (const [key, value] of Object.entries(settingsSnapshot.settings)) {
      if (!syncedSettingKeys.has(key) || !Number.isInteger(value)) {
        continue;
      }

      const normalizedValue = this.normalizeSettingValue(key, value);
      setSetting(key, normalizedValue);
      savedSettings[key] = normalizedValue;
      applied = true;
    }

    if (applied) {
      savedSettings.gameVersion = this.game.config.gameVersion;
      localStorage.setItem("settings", JSON.stringify(savedSettings));
    }

    return applied;
  }

  private getTwoPlayerSyncedSettingKeys(): string[] {
    return [
      ...Setting.filter(
        setting => TWO_PLAYER_SYNC_SETTING_TYPES.has(setting.type) && !LEGACY_PLAYER_APPEARANCE_SETTINGS.has(setting.key),
      ).map(setting => setting.key),
      ...getMysteryEncounterEventSettings().map(setting => setting.key),
      ...getFinalBossSettings().map(setting => setting.key),
    ];
  }

  private getSavedSettings(): Record<string, unknown> {
    const savedSettings = localStorage.getItem("settings");
    if (!savedSettings) {
      return {};
    }

    try {
      const parsedSettings = JSON.parse(savedSettings);
      return parsedSettings && typeof parsedSettings === "object" ? parsedSettings : {};
    } catch {
      return {};
    }
  }

  private getSavedSettingValue(key: string, savedSettings: Record<string, unknown>): number {
    const savedValue = savedSettings[key];
    if (Number.isInteger(savedValue)) {
      return savedValue as number;
    }

    return this.getSettingDefaultValue(key);
  }

  private normalizeSettingValue(key: string, value: number): number {
    const baseSetting = Setting.find(setting => setting.key === key);
    if (baseSetting) {
      return baseSetting.options[value] ? value : baseSetting.default;
    }

    const eventSetting = [...getMysteryEncounterEventSettings(), ...getFinalBossSettings()].find(setting => setting.key === key);
    if (eventSetting) {
      return eventSetting.options[value] ? value : eventSetting.default;
    }

    return value;
  }

  private getSettingDefaultValue(key: string): number {
    return (
      Setting.find(setting => setting.key === key)?.default
      ?? getMysteryEncounterEventSettings().find(setting => setting.key === key)?.default
      ?? getFinalBossSettings().find(setting => setting.key === key)?.default
      ?? 0
    );
  }

  public applyTwoPlayerProfileSnapshot(profileSnapshot: TwoPlayerProfileSnapshot): boolean {
    if (profileSnapshot.playerIndex === "ep") {
      if (
        !this.twoPlayerMode || !this.twoPlayerEnemyPlayerMode
        || this.twoPlayerLocalInputSeat === "ep" || this.twoPlayerLocalInputSeat === "both"
      ) {
        return false;
      }
      if (!getPlayerCharacter(profileSnapshot.identity.characterId)) {
        this.enemyPlayerIdentity = undefined;
        this.playerCardCompatibilityError = "Unknown EP character. All players need the same game build.";
        return false;
      }
      this.enemyPlayerIdentity = {
        ...profileSnapshot.identity,
        name: normalizePlayerDisplayName(profileSnapshot.identity.name),
      };
      this.resolveTwoPlayerProfileReadyWaiters();
      return true;
    }
    if (!this.twoPlayerMode || this.threePlayerLocalMode || this.isLocalSystemSaveOwner(profileSnapshot.playerIndex)) {
      return false;
    }
    if (profileSnapshot.playerCardVersion !== 1) {
      this.twoPlayerProfileSlotsReady[profileSnapshot.playerIndex] = false;
      this.playerCardCompatibilityError = "This player has an older Player Card format. Please use the same game build.";
      return false;
    }

    let gameData: GameData;
    try {
      gameData = GameData.fromRawSystem(profileSnapshot.systemSave, false, profileSnapshot.playerIndex);
    } catch (err) {
      this.twoPlayerProfileSlotsReady[profileSnapshot.playerIndex] = false;
      this.playerCardCompatibilityError = "Could not read a player profile. All players need the same game build.";
      console.warn(`Failed to import 2P profile snapshot for player ${profileSnapshot.playerIndex}.`, err);
      return false;
    }

    const systemSaves = this.ensurePlayerSystemSaves();
    systemSaves[profileSnapshot.playerIndex] = gameData;
    if (profileSnapshot.privateVsLanes === true) this.privateVsLanePeers.add(profileSnapshot.playerIndex);
    else this.privateVsLanePeers.delete(profileSnapshot.playerIndex);
    if (profileSnapshot.privateBiomeBossTurns === true) this.privateBiomeBossPeers.add(profileSnapshot.playerIndex);
    else this.privateBiomeBossPeers.delete(profileSnapshot.playerIndex);
    if (profileSnapshot.privateFinalBossTurns === true) this.privateFinalBossPeers.add(profileSnapshot.playerIndex);
    else this.privateFinalBossPeers.delete(profileSnapshot.playerIndex);
    this.twoPlayerProfileSlotsReady[profileSnapshot.playerIndex] = true;
    this.saveSessionSystemSaveLocal(profileSnapshot.playerIndex, gameData);
    this.saveSessionStarterPreferencesLocal(
      profileSnapshot.playerIndex,
      parseStarterPreferences(profileSnapshot.starterPreferences),
    );

    if (this.activePlayerIndex === profileSnapshot.playerIndex) {
      this.syncActiveSystemSaveForActivePlayer();
    }

    this.resolveTwoPlayerProfileReadyWaiters();
    return true;
  }

  private refreshTwoPlayerProfileSlotsReady(preserveReadySlots = true): void {
    if (!this.twoPlayerMode) {
      this.twoPlayerProfileSlotsReady = [true, true, true];
      this.resolveTwoPlayerProfileReadyWaiters();
      return;
    }

    if (this.threePlayerLocalMode) {
      this.twoPlayerProfileSlotsReady = [true, true, true];
      this.resolveTwoPlayerProfileReadyWaiters();
      return;
    }

    const localSeat = this.getLocalSystemSaveSeat();
    const activePlayerIndexes = this.getActivePlayerIndexes();
    this.twoPlayerProfileSlotsReady = ([0, 1, 2] as PlayerIndex[]).map(playerIndex => {
      if (!activePlayerIndexes.includes(playerIndex)) {
        return true;
      }

      if (this.isComputerPartnerPlayer(playerIndex)) {
        return true;
      }

      if (preserveReadySlots && this.twoPlayerProfileSlotsReady[playerIndex]) {
        return true;
      }

      if (localSeat === "host-and-guest-local") {
        return playerIndex === 0 ? this.localPlayerSystemSaveLoaded : true;
      }

      return playerIndex === localSeat && this.localPlayerSystemSaveLoaded;
    });
    this.resolveTwoPlayerProfileReadyWaiters();
  }

  public resetTwoPlayerProfileExchangeForRun(): void {
    this.privateVsLanePeers.clear();
    this.privateBiomeBossPeers.clear();
    this.privateFinalBossPeers.clear();
    this.playerCardCompatibilityError = undefined;
    this.enemyPlayerIdentity = undefined;
    if (!this.twoPlayerMode) {
      return;
    }

    this.refreshTwoPlayerProfileSlotsReady(false);
  }

  public isTwoPlayerProfileExchangeComplete(): boolean {
    const enemyReady =
      !this.twoPlayerEnemyPlayerMode || this.twoPlayerLocalInputSeat === "both" || !!this.enemyPlayerIdentity;
    return !this.twoPlayerMode || (this.twoPlayerProfileSlotsReady.every(Boolean) && enemyReady);
  }

  public waitForTwoPlayerProfileExchange(timeoutMs = 15000): Promise<boolean> {
    if (this.isTwoPlayerProfileExchangeComplete()) {
      return Promise.resolve(true);
    }

    return new Promise(resolve => {
      const resolver = (ready: boolean) => {
        clearTimeout(timeout);
        resolve(ready);
      };
      const timeout = setTimeout(() => {
        this.twoPlayerProfileReadyResolvers = this.twoPlayerProfileReadyResolvers.filter(r => r !== resolver);
        resolve(this.isTwoPlayerProfileExchangeComplete());
      }, timeoutMs);

      this.twoPlayerProfileReadyResolvers.push(resolver);
    });
  }

  private resolveTwoPlayerProfileReadyWaiters(): void {
    if (!this.isTwoPlayerProfileExchangeComplete() || this.twoPlayerProfileReadyResolvers.length === 0) {
      return;
    }

    const resolvers = this.twoPlayerProfileReadyResolvers.splice(0, this.twoPlayerProfileReadyResolvers.length);
    resolvers.forEach(resolve => resolve(true));
  }

  public getLocalSystemSaveSeat(): PlayerIndex | "host-and-guest-local" | "enemy-player" {
    if (!this.twoPlayerMode || this.twoPlayerLocalInputSeat === "both") {
      return "host-and-guest-local";
    }

    if (this.twoPlayerLocalInputSeat === "ep") {
      return "enemy-player";
    }

    return this.twoPlayerLocalInputSeat;
  }

  public isLocalSystemSaveOwner(playerIndex: PlayerIndex): boolean {
    if (!this.twoPlayerMode) {
      return true;
    }

    if (this.threePlayerLocalMode) {
      return playerIndex === 0;
    }

    const localSeat = this.getLocalSystemSaveSeat();
    if (localSeat === "enemy-player") {
      return false;
    }

    return localSeat === "host-and-guest-local" ? playerIndex === 0 : localSeat === playerIndex;
  }

  /** Gameplay-facing profile; EP views P1. Use getLocalPlayerSystemSave for permanent saving. */
  public getLocalPlayerGameData(): GameData {
    if (!this.twoPlayerMode) {
      return this.getLocalPlayerSystemSave();
    }

    const localSeat = this.getLocalSystemSaveSeat();
    if (localSeat === "host-and-guest-local" || localSeat === "enemy-player") {
      return this.ensurePlayerSystemSaves()[0];
    }

    this.syncLocalPlayerSystemSaveSlot();
    return this.getLocalPlayerSystemSave();
  }

  public getLocalPlayerCardProfile(): GameData {
    return this.getLocalPlayerSystemSave();
  }

  private loadSessionSystemSave(playerIndex: PlayerIndex): GameData | undefined {
    const systemSave = localStorage.getItem(TWO_PLAYER_SESSION_SYSTEM_SAVE_KEYS[playerIndex]);
    if (!systemSave) {
      return;
    }

    try {
      return GameData.fromRawSystem(systemSave, false, playerIndex);
    } catch (err) {
      console.warn(
        `Failed to load temporary 2P session profile for player ${playerIndex}; creating a fresh profile.`,
        err,
      );
      return;
    }
  }

  private saveSessionSystemSaveLocal(playerIndex: PlayerIndex, gameData = this.getPlayerGameData(playerIndex)): void {
    localStorage.setItem(TWO_PLAYER_SESSION_SYSTEM_SAVE_KEYS[playerIndex], gameData.getSystemSaveDataString());
  }

  private loadSessionStarterPreferences(playerIndex: PlayerIndex): StarterPreferences {
    return parseStarterPreferences(localStorage.getItem(TWO_PLAYER_SESSION_STARTER_PREF_KEYS[playerIndex]));
  }

  private saveSessionStarterPreferencesLocal(playerIndex: PlayerIndex, preferences: StarterPreferences): void {
    localStorage.setItem(TWO_PLAYER_SESSION_STARTER_PREF_KEYS[playerIndex], getStarterPreferencesDataString(preferences));
  }

  public getPlayerStarterPreferences(playerIndex: PlayerIndex = this.activePlayerIndex): StarterPreferences {
    if (!this.twoPlayerMode || this.isLocalSystemSaveOwner(playerIndex)) {
      return loadStarterPreferences();
    }

    return this.loadSessionStarterPreferences(playerIndex);
  }

  public getPlayerStarterPreferencesCopy(playerIndex: PlayerIndex = this.activePlayerIndex): StarterPreferences {
    return deepCopy(this.getPlayerStarterPreferences(playerIndex));
  }

  public savePlayerStarterPreferences(
    preferences: StarterPreferences,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): void {
    if (!this.twoPlayerMode || this.isLocalSystemSaveOwner(playerIndex)) {
      saveStarterPreferences(preferences);
      return;
    }

    this.saveSessionStarterPreferencesLocal(playerIndex, preferences);
  }

  /** Handles non-local saves. Retired profile objects are discarded, including after leaving multiplayer. */
  public tryCacheRemoteTwoPlayerSystemSave(gameData: GameData): boolean {
    if (gameData === this.getLocalPlayerSystemSave()) {
      return false;
    }

    const playerIndex = this.getTwoPlayerSystemSavePlayerIndex(gameData);
    if (this.twoPlayerMode && playerIndex !== undefined && !this.isLocalSystemSaveOwner(playerIndex)) {
      this.saveSessionSystemSaveLocal(playerIndex, gameData);
    }
    // Only the device owner's current profile may fall through to permanent storage or the account API.
    return true;
  }

  public getTwoPlayerSystemSavePlayerIndex(gameData: GameData): PlayerIndex | undefined {
    if (!this.systemSaves) {
      return;
    }

    const playerIndex = this.systemSaves.indexOf(gameData);
    return playerIndex >= 0 && playerIndex < 3 ? (playerIndex as PlayerIndex) : undefined;
  }

  private syncActiveSystemSaveForActivePlayer(): void {
    if (!this.twoPlayerMode) {
      return;
    }

    if (this.isLocalSystemSaveOwner(this.activePlayerIndex)) {
      this.syncLocalPlayerSystemSaveSlot();
    }

    this.gameData = this.getPlayerGameData(this.activePlayerIndex);
  }

  private syncSinglePlayerStateReference(): void {
    if (this.twoPlayerMode) {
      return;
    }

    this.players[0].party = this.party;
    this.players[0].money = this.money;
    this.players[0].pokeballCounts = this.pokeballCounts;
    this.players[0].modifiers = this.modifiers;
  }

  private resetPlayerRunStates(): void {
    this.players = createPlayerRunStates();
    this.activePlayerIndex = 0;
    this.inputOwner = "none";

    if (this.twoPlayerMode) {
      this.applyPlayerPokeballRestrictions();
      this.syncLegacyStateForActivePlayer();
      this.syncActiveSystemSaveForActivePlayer();
    } else {
      this.syncSinglePlayerStateReference();
    }
  }

  public getPlayerState(playerIndex: PlayerIndex = this.activePlayerIndex): PlayerRunState {
    if (this.twoPlayerMode) {
      return this.players[playerIndex];
    }

    this.syncSinglePlayerStateReference();
    return this.players[0];
  }

  public getActivePlayerIndexes(): PlayerIndex[] {
    return this.twoPlayerMode ? getPlayerIndexes(this.multiplayerPlayerCount) : [0];
  }

  public getComputerPartnerPlayerIndexes(): PlayerIndex[] {
    return this.computerPartnerPlayerIndexes.filter(playerIndex => this.isComputerPartnerPlayer(playerIndex));
  }

  public isCpuPlayersVsEnemyPlayerMode(): boolean {
    return (
      this.twoPlayerEnemyPlayerMode
      && this.twoPlayerComputerPartner
      && this.getActivePlayerIndexes().every(playerIndex => this.isComputerPartnerPlayer(playerIndex))
    );
  }

  public resolvePlayerTieBreak(playerIndexes: PlayerIndex[]): PlayerIndex {
    const participants = [...new Set(playerIndexes)]
      .filter(playerIndex => this.getActivePlayerIndexes().includes(playerIndex))
      .sort((a, b) => a - b);
    if (participants.length === 0) {
      return 0;
    }
    if (participants.length === 1) {
      return participants[0];
    }

    const tieBreakKey = participants.join("-");
    const currentPriority = this.playerDecisionTieBreakPriorities[tieBreakKey];
    const winningPlayerIndex =
      currentPriority !== undefined && participants.includes(currentPriority) ? currentPriority : participants[0];
    const nextPriorityIndex = (participants.indexOf(winningPlayerIndex) + 1) % participants.length;
    this.playerDecisionTieBreakPriorities[tieBreakKey] = participants[nextPriorityIndex];

    if (tieBreakKey === "0-1") {
      this.twoPlayerMysteryDecisionPriority = this.playerDecisionTieBreakPriorities[tieBreakKey] ?? 0;
    }

    return winningPlayerIndex;
  }

  public resolveAIReservationTieBreak(playerIndexes: PlayerIndex[]): PlayerIndex {
    const participants = [...new Set(playerIndexes)]
      .filter(
        playerIndex => this.getActivePlayerIndexes().includes(playerIndex) && this.isComputerPartnerPlayer(playerIndex),
      )
      .sort((a, b) => a - b);
    if (participants.length === 0) {
      return 0;
    }
    if (participants.length === 1) {
      return participants[0];
    }

    const tieBreakKey = participants.join("-");
    const currentPriority = this.aiReservationTieBreakPriorities[tieBreakKey];
    const winningPlayerIndex =
      currentPriority !== undefined && participants.includes(currentPriority) ? currentPriority : participants[0];
    const nextPriorityIndex = (participants.indexOf(winningPlayerIndex) + 1) % participants.length;
    this.aiReservationTieBreakPriorities[tieBreakKey] = participants[nextPriorityIndex];

    return winningPlayerIndex;
  }

  public getBattleFieldSlotCount(): number {
    if (this.currentBattle?.horde) {
      return this.currentBattle.getPlayerBattlerCount();
    }
    if (this.twoPlayerEnemyPlayerMode && this.multiplayerPlayerCount === 1) {
      return this.currentBattle?.double ? 2 : 1;
    }

    return this.twoPlayerMode ? this.getPlayerFieldOwners().length : this.currentBattle?.getBattlerCount() ?? 1;
  }

  public getPlayerBattlerIndex(fieldIndex: number): BattlerIndex {
    return getPlayerBattlerIndex(fieldIndex);
  }

  public getEnemyBattlerIndex(fieldIndex: number): BattlerIndex {
    return getEnemyBattlerIndex(fieldIndex);
  }

  public getFieldIndexForBattlerIndex(battlerIndex: BattlerIndex | number): number {
    return getFieldIndexFromBattlerIndex(battlerIndex);
  }

  public setActivePlayerIndex(playerIndex: PlayerIndex): void {
    this.activePlayerIndex = playerIndex;
    this.syncLegacyStateForActivePlayer();
    this.syncActiveSystemSaveForActivePlayer();
    this.updateMoneyText(false);
    this.refreshPlayerModifierBar();
  }

  public setInputOwner(inputOwner: InputOwner): void {
    this.inputOwner = inputOwner;

    if (!this.twoPlayerMode) {
      return;
    }

    switch (inputOwner) {
      case 0:
        updateWindowType(1);
        break;
      case 1:
        updateWindowType(2);
        break;
      case 2:
        updateWindowType(3);
        break;
      case "ep":
        updateWindowType(4);
        break;
      case "both":
        updateWindowType(5);
        break;
    }
  }

  public clearInputOwner(): void {
    this.inputOwner = "none";
  }

  public waitForPlayerInput(playerIndex: PlayerIndex): void {
    this.setActivePlayerIndex(playerIndex);
    this.setInputOwner(playerIndex);
    this.broadcastTwoPlayerInputReadyCheckpoint();
  }

  public waitForSharedInput(): void {
    this.setInputOwner("both");
    this.broadcastTwoPlayerInputReadyCheckpoint();
  }

  public waitForEnemyPlayerInput(): void {
    this.setInputOwner("ep");
    this.broadcastTwoPlayerInputReadyCheckpoint();
  }

  public waitForPlayerSideProgressionInput(playerIndex: PlayerIndex = 0): void {
    if (this.isCpuPlayersVsEnemyPlayerMode()) {
      this.setActivePlayerIndex(playerIndex);
      this.waitForEnemyPlayerInput();
      return;
    }

    this.waitForPlayerInput(playerIndex);
  }

  private broadcastTwoPlayerInputReadyCheckpoint(): void {
    if (!this.twoPlayerMode) {
      return;
    }

    setTimeout(() => this.uiInputs?.broadcastTwoPlayerCheckpoint("input-ready"), 0);
  }

  public recordTwoPlayerRewardDebugState(
    playerIndex: PlayerIndex,
    rerollCount: number,
    rewardSeedOffset: number,
    rewards: string[],
  ): void {
    if (!this.twoPlayerMode) {
      return;
    }

    this.twoPlayerLastRewardDebugState = {
      waveIndex: this.currentBattle?.waveIndex ?? null,
      playerIndex,
      rerollCount,
      rewardSeedOffset,
      party: this.getPlayerParty(playerIndex).map(pokemon => this.getTwoPlayerDebugPokemonState(pokemon) ?? {}),
      modifiers: this.getPlayerModifiers(playerIndex).map(modifier => this.getTwoPlayerDebugModifierState(modifier)),
      rewards,
    };

    console.debug("[PokeRogue 2P reward]", this.twoPlayerLastRewardDebugState);
  }

  public canAcceptLocalInput(): boolean {
    if (!this.twoPlayerMode || this.twoPlayerLocalInputSeat === "both") {
      return true;
    }

    if (this.canProxyComputerPartnerInput()) {
      return true;
    }

    return this.inputOwner === "none" || this.inputOwner === "both" || this.inputOwner === this.twoPlayerLocalInputSeat;
  }

  public canProxyComputerPartnerInput(): boolean {
    return (
      this.twoPlayerMode
      && this.twoPlayerLocalInputSeat === 0
      && typeof this.inputOwner === "number"
      && this.isComputerPartnerPlayer(this.inputOwner)
    );
  }

  public getLocalInputPlayerIndex(): PlayerIndex {
    if (this.canProxyComputerPartnerInput()) {
      return this.inputOwner as PlayerIndex;
    }

    return typeof this.twoPlayerLocalInputSeat === "number" ? this.twoPlayerLocalInputSeat : this.activePlayerIndex;
  }

  public getLocalInputSeatForInput(): InputSeat {
    if (this.canProxyComputerPartnerInput()) {
      return this.inputOwner as PlayerIndex;
    }

    return this.twoPlayerLocalInputSeat === "both" ? this.activePlayerIndex : this.twoPlayerLocalInputSeat;
  }

  public canAcceptRemoteInput(inputSeat: InputSeat): boolean {
    if (!this.twoPlayerMode) {
      return false;
    }

    return this.inputOwner === "none" || this.inputOwner === "both" || this.inputOwner === inputSeat;
  }

  public getTwoPlayerDebugStateCheckpoint(): TwoPlayerDebugStateCheckpoint | undefined {
    if (!this.twoPlayerMode) {
      return;
    }

    const currentPhase = this.phaseManager.getCurrentPhase();
    // Private cursors and waiting screens aren't part of the shared simulation.
    const privateMenu = currentPhase?.phaseName === "PrivateFightPhase" || currentPhase?.phaseName === "PrivateRegistrationPhase"
      || currentPhase?.phaseName === "PrivateRewardPhase";
    const uiMode = privateMenu ? UiMode.MESSAGE : this.ui?.getMode() ?? null;
    const inputContext = privateMenu ? undefined : this.getTwoPlayerInputContext(uiMode, currentPhase);
    const contestMoveSelection = uiMode === UiMode.CONTEST_INPUT
      ? this.ui.getHandler<ContestInputUiHandler>().getMoveSelection()
      : undefined;
    const summary = {
      waveIndex: this.currentBattle?.waveIndex ?? null,
      battleType: this.currentBattle?.battleType ?? null,
      double: this.currentBattle?.double ?? false,
      seed: this.seed ?? null,
      waveSeed: this.waveSeed ?? null,
      biome: this.arena?.biomeId ?? null,
      seasonalEncounters: { ...this.seasonalEncounters },
      finalBossPool: [...this.finalBossPool],
      playerDecisionTieBreakPriorities: { ...this.playerDecisionTieBreakPriorities },
      hauntedTrainer: this.currentBattle?.trainer?.haunted ?? false,
      jollyTrainer: this.currentBattle?.trainer?.jolly ?? false,
      jollyRocket: this.currentBattle?.trainer?.jollyRocket ?? false,
      trainerMedicineBags: this.currentBattle?.trainer?.medicineBags,
      greatHaunt: this.currentBattle?.greatHauntState,
      horde: this.currentBattle?.horde,
      magicRoomTurns: this.arena?.getTag(ArenaTagType.MAGIC_ROOM)?.turnCount ?? null,
      phase: currentPhase?.phaseName ?? null,
      uiMode,
      uiModeName: uiMode === null ? null : UiMode[uiMode],
      twoPlayerEnemyPlayerMode: this.twoPlayerEnemyPlayerMode,
      twoPlayerVsMode: this.twoPlayerVsMode,
      ...(this.twoPlayerVsMode
        ? {
            vsEnemyModifiersByPlayer: this.getActivePlayerIndexes().map(playerIndex =>
              this.getVsEnemyModifiersForPlayer(playerIndex).map(modifier => this.getTwoPlayerDebugModifierState(modifier)),
            ),
            vsEnemyTokenPurchaseStateByPlayer: this.getActivePlayerIndexes().map(playerIndex =>
              this.getVsEnemyTokenPurchaseState(playerIndex),
            ),
          }
        : {}),
      activePlayerIndex: this.activePlayerIndex,
      inputOwner: this.inputOwner,
      inputContext,
      ...(contestMoveSelection ? { contestMoveSelection } : {}),
      lastReward: this.twoPlayerLastRewardDebugState ?? null,
      fieldOwners: this.getPlayerFieldOwners(),
      players: this.getActivePlayerIndexes().map(playerIndex => ({
        playerIndex,
        computerPartner: this.isComputerPartnerPlayer(playerIndex),
        ballDesign: this.getPlayerState(playerIndex).ballDesign,
        lastCrystalRecruitmentWave: this.getPlayerState(playerIndex).lastCrystalRecruitmentWave ?? 0,
        lastCloneBallAllowanceWave: this.getPlayerState(playerIndex).lastCloneBallAllowanceWave ?? 0,
        money: this.getPlayerMoney(playerIndex),
        pokeballs: [...Object.entries(this.getPlayerPokeballCounts(playerIndex))].sort(
          ([left], [right]) => Number(left) - Number(right),
        ),
        party: this.getPlayerParty(playerIndex).map(pokemon => this.getTwoPlayerDebugPokemonState(pokemon)),
        modifiers: this.getPlayerModifiers(playerIndex).map(modifier => this.getTwoPlayerDebugModifierState(modifier)),
        bagItems: this.getPlayerBag(playerIndex).map(modifier => this.getTwoPlayerDebugModifierState(modifier)),
        bagMedicines: this.getPlayerBagMedicines(playerIndex).map(item => ({ ...item })),
        bagTms: this.getPlayerBagTms(playerIndex).map(item => ({ ...item })),
      })),
      enemies: this.getEnemyParty().map(pokemon => this.getTwoPlayerDebugPokemonState(pokemon)),
      enemyModifiers: this.enemyModifiers.map(modifier => this.getTwoPlayerDebugModifierState(modifier)),
    };

    return {
      fingerprint: getTwoPlayerDebugHash(JSON.stringify(summary)),
      summary,
      ...(inputContext ? { inputContext } : {}),
      ...(contestMoveSelection ? { contestMoveSelection } : {}),
    };
  }

  private getTwoPlayerInputContext(
    uiMode: UiMode | null,
    currentPhase: Phase | undefined,
  ): TwoPlayerInputContext | undefined {
    const sharedGacha = uiMode === UiMode.EGG_GACHA && currentPhase?.phaseName === "PrivatePauseMenuPhase";
    if (uiMode === null || (!sharedGacha && !STRICT_TWO_PLAYER_INPUT_CONTEXT_UI_MODES.has(uiMode))) {
      return;
    }

    const handler = this.ui?.getHandler();
    const messageInputContextKey =
      handler instanceof MessageUiHandler ? handler.getTwoPlayerMessageInputContextKey() : undefined;
    if ((uiMode === UiMode.MESSAGE || uiMode === UiMode.EVOLUTION_SCENE) && !messageInputContextKey) {
      return;
    }

    const phaseWithFieldIndex = currentPhase as (Phase & { getFieldIndex?: () => number }) | undefined;
    if ((uiMode === UiMode.MESSAGE || uiMode === UiMode.EVOLUTION_SCENE) && messageInputContextKey) {
      const messagePromptKey = {
        waveIndex: this.currentBattle?.waveIndex ?? null,
        rocketHqFloor: this.currentBattle?.rocketHqFloor,
        battleType: this.currentBattle?.battleType ?? null,
        phase: currentPhase?.phaseName ?? null,
        phaseFieldIndex: phaseWithFieldIndex?.getFieldIndex?.() ?? null,
        uiMode,
        uiModeName: UiMode[uiMode],
        message: messageInputContextKey,
      };
      return {
        id: getTwoPlayerDebugHash(JSON.stringify(messagePromptKey)),
        promptId: getTwoPlayerDebugHash(JSON.stringify(messagePromptKey)),
        strict: true,
        key: messagePromptKey,
      };
    }

    const handlerInputContextState = (handler as { getTwoPlayerInputContextState?: () => Record<string, unknown> })
      ?.getTwoPlayerInputContextState?.() ?? null;
    const handlerInputContextPromptState =
      (handler as { getTwoPlayerInputContextPromptState?: () => Record<string, unknown> })
        ?.getTwoPlayerInputContextPromptState?.() ?? null;
    const promptKey = {
      waveIndex: this.currentBattle?.waveIndex ?? null,
      rocketHqFloor: this.currentBattle?.rocketHqFloor,
      battleType: this.currentBattle?.battleType ?? null,
      phase: currentPhase?.phaseName ?? null,
      phaseFieldIndex: phaseWithFieldIndex?.getFieldIndex?.() ?? null,
      uiMode,
      uiModeName: UiMode[uiMode],
      handlerActive: handler?.active ?? false,
      activePlayerIndex: this.activePlayerIndex,
      inputOwner: this.inputOwner,
      fieldOwners: this.getPlayerFieldOwners(),
      playerFieldPokemonIds: this.getPlayerField().map(pokemon => pokemon?.id ?? null),
      horde: this.currentBattle?.horde,
      enemyFieldPokemonIds: this.getEnemyField().map(pokemon => pokemon?.id ?? null),
      message: messageInputContextKey ?? null,
      handlerPromptState: handlerInputContextPromptState,
    };
    const contextKey = {
      ...promptKey,
      cursor: handler?.getCursor?.() ?? null,
      handlerState: handlerInputContextState,
    };

    return {
      id: getTwoPlayerDebugHash(JSON.stringify(contextKey)),
      promptId: getTwoPlayerDebugHash(JSON.stringify(promptKey)),
      strict: true,
      key: contextKey,
    };
  }

  private getTwoPlayerDebugPokemonState(pokemon: Pokemon | undefined): Record<string, unknown> | null {
    if (!pokemon) {
      return null;
    }

    return {
      id: pokemon.id,
      speciesId: pokemon.species.speciesId,
      formIndex: pokemon.formIndex,
      fusionSpeciesId: pokemon.fusionSpecies?.speciesId ?? null,
      fusionFormIndex: pokemon.fusionFormIndex ?? null,
      level: pokemon.level,
      exp: pokemon.exp,
      hp: pokemon.hp,
      maxHp: pokemon.getMaxHp(),
      status: pokemon.status?.effect ?? null,
      abilityIndex: pokemon.abilityIndex,
      gender: pokemon.gender,
      shiny: pokemon.shiny,
      haunted: pokemon.isHaunted(),
      jolly: pokemon.jolly,
      variant: pokemon.variant,
      isActive: pokemon.isActive(),
      switchOutStatus: pokemon.switchOutStatus,
      embargoTurns: pokemon.getTag(BattlerTagType.EMBARGO)?.turnCount ?? null,
      consumedHeldItems: pokemon.battleData.consumedHeldItems ?? null,
      removedHeldItems: pokemon.battleData.removedHeldItems,
      moves: pokemon.getMoveset(true).map(move => ({
        moveId: move.moveId,
        ppUsed: move.ppUsed,
        ppUp: move.ppUp,
        maxPpOverride: move.maxPpOverride ?? null,
      })),
    };
  }

  private getTwoPlayerDebugModifierState(modifier: PersistentModifier): Record<string, unknown> {
    return {
      kind: modifier.constructor.name,
      typeId: modifier.type.id,
      iconImage: modifier.type.iconImage,
      stackCount: modifier.stackCount,
      args: modifier.getArgs(),
      recoverableBattleTransfer: modifier instanceof PokemonHeldItemModifier ? modifier.recoverableBattleTransfer ?? null : null,
    };
  }

  public refreshEnemyOwnedIconsForInputOwner(): void {
    if (!this.twoPlayerMode) {
      return;
    }

    this.getEnemyField().forEach(pokemon => pokemon.getBattleInfo().refreshOwnedIcon(pokemon));
  }

  public getTrainerGender(playerIndex: PlayerIndex = 0): PlayerGender {
    return getPlayerTrainerSpriteOption(this.getTrainerSprite(playerIndex)).gender;
  }

  public getTrainerSprite(playerIndex: PlayerIndex = 0): PlayerTrainerSprite {
    if (this.isComputerPartnerPlayer(playerIndex)) {
      const sprite = getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex)).trainerSprite;
      if (sprite !== undefined) {
        return sprite;
      }
    }
    const saved = getPlayerCharacter(this.runPlayerAppearances[playerIndex]);
    if (saved) {
      return saved.sprite;
    }
    if (this.isComputerPartnerPlayer(playerIndex)) {
      // Alex has no fixed costume. Resolve his default from the synchronized lead,
      // not from the guest settings that happened to load on this computer.
      return playerIndex === 0 || this.getTrainerGender(0) === PlayerGender.FEMALE
        ? PlayerTrainerSprite.BASE_BOY
        : PlayerTrainerSprite.BASE_GIRL;
    }
    if (this.gameData) {
      const local = this.getLocalPlayerSystemSave();
      const id =
        this.twoPlayerLocalInputSeat === "both" && playerIndex > 0
          ? local?.localGuestCharacterIds?.[playerIndex - 1]
          : this.getPlayerGameData(playerIndex)?.playerCharacterId;
      const character = getPlayerCharacter(id);
      if (character) {
        return character.sprite;
      }
    }
    if (playerIndex === 2) {
      return this.threePlayerGuestTrainerSprite;
    }

    return playerIndex === 1 ? this.twoPlayerGuestTrainerSprite : this.playerTrainerSprite;
  }

  public startRunPlayerAppearances(): void {
    this.runPlayerAppearances = {};
    this.runPlayerAppearances = Object.fromEntries(
      this.getActivePlayerIndexes().map(index => [index, getPlayerTrainerSpriteOption(this.getTrainerSprite(index)).atlasKey]),
    );
    if (this.twoPlayerEnemyPlayerMode) {
      const enemyId = this.enemyPlayerIdentity?.characterId ?? this.getLocalPlayerSystemSave().playerCharacterId;
      if (enemyId) {
        this.runPlayerAppearances.ep = enemyId;
      }
    }
    this.refreshRunTrainerAppearances();
  }

  public getRunPlayerAppearances(): RunPlayerAppearances {
    if (Object.keys(this.runPlayerAppearances).length === 0) {
      this.startRunPlayerAppearances();
    }
    return { ...this.runPlayerAppearances };
  }

  public restoreRunPlayerAppearances(appearances?: RunPlayerAppearances): void {
    this.runPlayerAppearances = validateRunPlayerAppearances(appearances ?? {});
    // Legacy saves have no snapshot. TitlePhase freezes their cards after the profile handshake.
    this.refreshRunTrainerAppearances();
  }

  private refreshRunTrainerAppearances(): void {
    [this.trainer, this.trainerPartner, this.trainerGuest2].forEach((sprite, index) => {
      if (sprite) {
        const playerIndex = index as PlayerIndex;
        sprite.setTexture(this.getTrainerBackTextureKey(playerIndex));
        this.setTrainerBackSpritePosition(sprite, playerIndex, sprite.x);
      }
    });
  }

  public getTrainerBackTextureKey(playerIndex: PlayerIndex = 0, pokeball = false): string {
    return getPlayerTrainerSpriteBackTextureKey(this.getTrainerSprite(playerIndex), pokeball);
  }

  public getTrainerBackSpriteY(playerIndex: PlayerIndex = 0, baseY = 186): number {
    return baseY + getPlayerTrainerSpriteYOffset(this.getTrainerSprite(playerIndex));
  }

  public getTrainerBackSpriteX(playerIndex: PlayerIndex = 0, hasPartnerTrainer = false): number {
    if (!hasPartnerTrainer) {
      return TRAINER_BACK_CENTER_X;
    }

    if (this.getPlayerFieldOwners().length > 2) {
      switch (playerIndex) {
        case 0:
          return TRAINER_BACK_THREE_LEFT_X;
        case 1:
          return TRAINER_BACK_THREE_RIGHT_X;
        case 2:
          return TRAINER_BACK_THREE_CENTER_X;
      }
    }

    return playerIndex === 0 ? TRAINER_BACK_LEFT_X : TRAINER_BACK_RIGHT_X;
  }

  public isComputerPartnerPlayer(playerIndex: PlayerIndex): boolean {
    return (
      this.twoPlayerComputerPartner
      && this.twoPlayerMode
      && this.getActivePlayerIndexes().includes(playerIndex)
      && this.computerPartnerPlayerIndexes.includes(playerIndex)
    );
  }

  public getComputerPartnerKey(playerIndex: PlayerIndex = 1): ComputerPartnerKey {
    return playerIndex === 1 ? this.computerPartnerKey : (this.computerPartnerKeys[playerIndex] ?? "alex");
  }

  /** A monotype CPU's Ace keeps its trainer's type even with optional Ace mechanics disabled. */
  public getComputerPartnerAceType(pokemon: Pokemon): PokemonType | undefined {
    if (!pokemon.isPlayer() || !pokemon.computerPartnerAce) {
      return;
    }
    const playerIndex = this.getPlayerIndexForPokemon(pokemon);
    if (playerIndex === undefined || !this.isComputerPartnerPlayer(playerIndex)) {
      return;
    }
    return getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex)).monotype;
  }

  public isComputerPartnerEvolutionAllowed(pokemon: Pokemon, targetSpeciesId: SpeciesId, forFusion = false): boolean {
    if (!pokemon.isPlayer()) {
      return true;
    }
    const playerIndex = this.getPlayerIndexForPokemon(pokemon);
    if (playerIndex === undefined || !this.isComputerPartnerPlayer(playerIndex)) {
      return true;
    }
    const species = forFusion ? pokemon.fusionSpecies : pokemon.species;
    const profile = getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex));
    if (profile.monogen !== undefined && getPokemonSpecies(targetSpeciesId).generation !== profile.monogen) {
      return false;
    }
    if (!pokemon.computerPartnerAce) {
      return true;
    }
    const requiredTarget = species && profile.aceEvolutionTargets?.[species.speciesId];
    return requiredTarget == null || targetSpeciesId === requiredTarget;
  }

  public canPlayerUsePokeballs(playerIndex: PlayerIndex, ballType?: PokeballType): boolean {
    if (ballType === PokeballType.SAFARI_BALL) {
      return false;
    }
    if (!this.isComputerPartnerPlayer(playerIndex)) {
      return true;
    }
    const recruitment = getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex)).recruitment;
    return recruitment !== "crystal"
      && (recruitment !== "clone" || ballType === undefined || ballType === PokeballType.CLONE_BALL);
  }

  public canPlayerReceivePokeballRewards(playerIndex: PlayerIndex): boolean {
    return !this.isComputerPartnerPlayer(playerIndex)
      || !getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex)).recruitment;
  }

  private applyPlayerPokeballRestrictions(): void {
    for (const playerIndex of this.getActivePlayerIndexes()) {
      // Ally selection can precede multiplayer setup, when the public getter aliases P1.
      const balls = this.players[playerIndex].pokeballCounts;
      for (const type of Object.keys(balls)) {
        if (!this.canPlayerUsePokeballs(playerIndex, Number(type) as PokeballType)) {
          balls[type] = 0;
        }
      }
    }
  }

  public grantComputerPartnerCloneBallAllowance(): void {
    const wave = this.currentBattle?.waveIndex ?? 0;
    if (wave < 1 || wave % 10 !== 1) {
      return;
    }
    for (const playerIndex of this.getComputerPartnerPlayerIndexes()) {
      if (getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex)).recruitment !== "clone") {
        continue;
      }
      const player = this.getPlayerState(playerIndex);
      if ((player.lastCloneBallAllowanceWave ?? 0) >= wave) {
        continue;
      }
      player.pokeballCounts[PokeballType.CLONE_BALL] = Math.min(
        MAX_PER_TYPE_POKEBALLS,
        (player.pokeballCounts[PokeballType.CLONE_BALL] ?? 0) + (wave === 1 ? 5 : 1),
      );
      player.lastCloneBallAllowanceWave = wave;
    }
  }

  public setComputerPartnerKey(playerIndex: PlayerIndex, key: ComputerPartnerKey): void {
    this.computerPartnerKeys[playerIndex] = key;
    if (playerIndex === 1) {
      this.computerPartnerKey = key;
    }
    if (!getComputerPartnerProfile(key).usesPlayerSelectedStarters) {
      delete this.computerPartnerRolePreferences[playerIndex];
    }

    const profile = getComputerPartnerProfile(key);
    this.applyPlayerPokeballRestrictions();
    const fallbackGender =
      this.getPlayerGameData(0).gender === PlayerGender.FEMALE ? PlayerGender.MALE : PlayerGender.FEMALE;
    const fallbackSprite =
      fallbackGender === PlayerGender.FEMALE ? PlayerTrainerSprite.BASE_GIRL : PlayerTrainerSprite.BASE_BOY;

    if (playerIndex === 1) {
      this.twoPlayerGuestGender = profile.trainerGender ?? fallbackGender;
      this.twoPlayerGuestTrainerSprite = profile.trainerSprite ?? fallbackSprite;
    } else if (playerIndex === 2) {
      this.threePlayerGuestGender = profile.trainerGender ?? fallbackGender;
      this.threePlayerGuestTrainerSprite = profile.trainerSprite ?? fallbackSprite;
    }

    const trainerSprite =
      playerIndex === 1 ? this.trainerPartner : playerIndex === 2 ? this.trainerGuest2 : this.trainer;
    if (trainerSprite) {
      trainerSprite.setTexture(this.getTrainerBackTextureKey(playerIndex));
      this.setTrainerBackSpritePosition(trainerSprite, playerIndex, trainerSprite.x);
    }
  }

  public getComputerPartnerRolePreferences(playerIndex: PlayerIndex): ComputerPartnerRolePreferences | undefined {
    return this.computerPartnerRolePreferences[playerIndex];
  }

  public setComputerPartnerRolePreferences(
    playerIndex: PlayerIndex,
    rolePreferences?: ComputerPartnerRolePreferences,
  ): void {
    if (rolePreferences && rolePreferences.length > 0) {
      this.computerPartnerRolePreferences[playerIndex] = [...rolePreferences];
    } else {
      delete this.computerPartnerRolePreferences[playerIndex];
    }
  }

  public setTrainerBackSpritePosition(
    trainerSprite: Phaser.GameObjects.Sprite,
    playerIndex: PlayerIndex,
    x: number,
    baseY = 186,
  ): Phaser.GameObjects.Sprite {
    return trainerSprite
      .setScale(getPlayerTrainerSpriteOption(this.getTrainerSprite(playerIndex)).scale ?? 1)
      .setPosition(x, this.getTrainerBackSpriteY(playerIndex, baseY));
  }

  public getPlayerTrainerBackSprite(playerIndex: PlayerIndex): Phaser.GameObjects.Sprite {
    const sprite = playerIndex === 1 ? this.trainerPartner : playerIndex === 2 ? this.trainerGuest2 : this.trainer;
    return sprite.setScale(getPlayerTrainerSpriteOption(this.getTrainerSprite(playerIndex)).scale ?? 1);
  }

  // TODO: Add a `getPartyOnSide` function for getting the party of a pokemon
  public getPlayerParty(playerIndex: PlayerIndex = this.activePlayerIndex): PlayerPokemon[] {
    return this.getPlayerState(playerIndex).party;
  }

  public getPlayerPartyLimit(_playerIndex: PlayerIndex = this.activePlayerIndex): number {
    if (!this.twoPlayerMode || this.twoPlayerPartySize === PLAYER_PARTY_MAX_SIZE) {
      return PLAYER_PARTY_MAX_SIZE;
    }

    return this.multiplayerPlayerCount > 2 ? 2 : 3;
  }

  public isPlayerPartyFull(playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    return this.getPlayerParty(playerIndex).length >= this.getPlayerPartyLimit(playerIndex);
  }

  public getPlayerMoney(playerIndex: PlayerIndex = this.activePlayerIndex): number {
    return this.getPlayerState(playerIndex).money;
  }

  public setPlayerMoney(amount: number, playerIndex: PlayerIndex = this.activePlayerIndex): void {
    const playerState = this.getPlayerState(playerIndex);
    playerState.money = amount;

    if (!this.twoPlayerMode || playerIndex === this.activePlayerIndex) {
      this.money = amount;
    }
  }

  public getPlayerPokeballCounts(playerIndex: PlayerIndex = this.activePlayerIndex): PokeballCounts {
    return this.getPlayerState(playerIndex).pokeballCounts;
  }

  public getPlayerAlphTiles(playerIndex: PlayerIndex = this.activePlayerIndex): AlphTileCounts {
    const alphTiles = this.getPlayerState(playerIndex).alphTiles;
    if (activeOverrides.ALPH_TILE_STOCKPILE_OVERRIDE) {
      for (const character of ALPH_TILE_CHARACTERS) {
        alphTiles[character] = ALPH_MAX_TILE_COUNT;
      }
    }
    return alphTiles;
  }

  public getPlayerAlphLegendaryHelpersUsed(playerIndex: PlayerIndex = this.activePlayerIndex): AlphLegendaryHelperId[] {
    return this.getPlayerState(playerIndex).alphLegendaryHelpersUsed;
  }

  public hasUsedAlphLegendaryHelper(
    helperId: AlphLegendaryHelperId,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): boolean {
    return this.getPlayerAlphLegendaryHelpersUsed(playerIndex).includes(helperId);
  }

  public markAlphLegendaryHelperUsed(
    helperId: AlphLegendaryHelperId,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): void {
    const usedHelpers = this.getPlayerAlphLegendaryHelpersUsed(playerIndex);
    if (!usedHelpers.includes(helperId)) {
      usedHelpers.push(helperId);
    }
  }

  public getPlayerModifiers(playerIndex: PlayerIndex = this.activePlayerIndex): PersistentModifier[] {
    return this.getPlayerState(playerIndex).modifiers;
  }

  public getPlayerBag(playerIndex: PlayerIndex = this.activePlayerIndex): PokemonHeldItemModifier[] {
    return this.getPlayerState(playerIndex).bagItems;
  }

  public getPlayerBagMedicines(playerIndex: PlayerIndex = this.activePlayerIndex): BagMedicineData[] {
    return this.getPlayerState(playerIndex).bagMedicines;
  }

  public getPlayerBagTms(playerIndex: PlayerIndex = this.activePlayerIndex): BagTmData[] {
    return this.getPlayerState(playerIndex).bagTms;
  }

  public getEonFluteGuest(playerIndex: PlayerIndex = this.activePlayerIndex): PlayerPokemon | undefined {
    return this.getPlayerState(playerIndex).eonFluteGuest;
  }

  public getEonFluteGuests(): PlayerPokemon[] {
    return this.getActivePlayerIndexes()
      .map(playerIndex => this.getEonFluteGuest(playerIndex))
      .filter((pokemon): pokemon is PlayerPokemon => !!pokemon);
  }

  public getEonFluteGuestOwner(pokemon: Pokemon): PlayerIndex | undefined {
    const owner = this.getActivePlayerIndexes().find(playerIndex => this.getEonFluteGuest(playerIndex) === pokemon);
    return owner;
  }

  public isEonFluteGuest(pokemon: Pokemon): pokemon is PlayerPokemon {
    return pokemon instanceof PlayerPokemon && this.getEonFluteGuestOwner(pokemon) !== undefined;
  }

  public isLegendaryHelperGuest(pokemon: Pokemon): pokemon is PlayerPokemon {
    const owner = this.getEonFluteGuestOwner(pokemon);
    if (owner === undefined) {
      return false;
    }

    const sourceId = this.getPlayerState(owner).eonFluteGuestSource;
    return sourceId !== undefined && sourceId !== EON_FLUTE_HELPER_SOURCE_ID;
  }

  public hasEonFluteModifier(playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    return !!this.findModifierForPlayer(m => m instanceof EonFluteModifier, playerIndex);
  }

  public getLegendaryHelperModifier(
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): LegendaryHelperModifier | undefined {
    return this.findModifierForPlayer(m => m instanceof LegendaryHelperModifier, playerIndex) as
      | LegendaryHelperModifier
      | undefined;
  }

  public hasLegendaryHelperModifier(playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    return !!this.getLegendaryHelperModifier(playerIndex);
  }

  public hasEonFluteSummonedThisBattle(playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    return this.currentBattle?.eonFluteSummonedPlayerIndexes.includes(playerIndex) ?? false;
  }

  public markEonFluteSummonedThisBattle(playerIndex: PlayerIndex = this.activePlayerIndex): void {
    const summonedPlayerIndexes = this.currentBattle?.eonFluteSummonedPlayerIndexes;
    if (summonedPlayerIndexes && !summonedPlayerIndexes.includes(playerIndex)) {
      summonedPlayerIndexes.push(playerIndex);
    }
  }

  public hasEonFluteProtection(playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    const guest = this.getEonFluteGuest(playerIndex);
    return (
      (!!guest && !guest.isFainted())
      || (!this.hasEonFluteSummonedThisBattle(playerIndex)
        && (this.hasLegendaryHelperModifier(playerIndex) || this.hasEonFluteModifier(playerIndex)))
    );
  }

  public hasPlayerUsablePokemonOrEonFlute(playerIndex: PlayerIndex): boolean {
    return this.hasPlayerUsablePokemon(playerIndex) || this.hasEonFluteProtection(playerIndex);
  }

  public getEonFluteFieldIndex(playerIndex: PlayerIndex): number {
    const fieldIndex = this.getPlayerFieldOwners().indexOf(playerIndex);
    return fieldIndex > -1 ? fieldIndex : 0;
  }

  public createEonFluteGuest(playerIndex: PlayerIndex = this.activePlayerIndex): PlayerPokemon {
    const existingGuest = this.getEonFluteGuest(playerIndex);
    if (existingGuest && !existingGuest.isFainted()) {
      this.syncEonFluteGuestLevel(existingGuest);
      this.ensureEonFluteGuestLoadout(playerIndex, existingGuest);
      this.markEonFluteSummonedThisBattle(playerIndex);
      return existingGuest;
    }

    const sourceId = this.getLegendaryHelperSourceId(playerIndex);
    const level = this.getEonFluteGuestLevel(playerIndex);
    let guest: PlayerPokemon | undefined;

    this.executeWithSeedOffset(
      () => {
        const helperConfig =
          sourceId && sourceId !== EON_FLUTE_HELPER_SOURCE_ID ? ALPH_LEGENDARY_HELPER_CONFIGS[sourceId] : undefined;
        const speciesId =
          helperConfig?.species
          ?? (randSeedItem(EON_FLUTE_HELPER_SPECIES) as (typeof EON_FLUTE_HELPER_SPECIES)[number]);
        const species = getPokemonSpecies(speciesId);
        guest = this.addPlayerPokemon(
          species,
          level,
          undefined,
          undefined,
          undefined,
          false,
          undefined,
          new Array(6).fill(31),
          undefined,
          undefined,
          pokemon => {
            pokemon.aiType = AiType.SMART;
            pokemon.eonFluteGuest = true;
            pokemon.pokeball = PokeballType.POKEBALL;
            if (helperConfig) {
              pokemon.nickname = btoa(unescape(encodeURIComponent(helperConfig.nickname)));
            }
            const moves =
              helperConfig?.moves ?? EON_FLUTE_HELPER_MOVES[speciesId as (typeof EON_FLUTE_HELPER_SPECIES)[number]];
            pokemon.moveset = moves.map(moveId => new PokemonMove(moveId));
            pokemon.summonData.moveset = pokemon.moveset;
          },
        );
      },
      (this.currentBattle?.waveIndex ?? 0) * 67 + playerIndex + 1701,
      this.waveSeed,
    );

    if (!guest) {
      throw new Error("Failed to create Eon Flute helper Pokemon.");
    }

    this.setEonFluteGuest(playerIndex, guest, sourceId ?? EON_FLUTE_HELPER_SOURCE_ID);
    this.grantEonFluteGuestLoadout(playerIndex, guest);
    this.markEonFluteSummonedThisBattle(playerIndex);
    return guest;
  }

  private getLegendaryHelperSourceId(playerIndex: PlayerIndex): LegendaryHelperSourceId | undefined {
    const legendaryHelper = this.getLegendaryHelperModifier(playerIndex);
    if (legendaryHelper) {
      return legendaryHelper.getHelperId();
    }

    return this.hasEonFluteModifier(playerIndex) ? EON_FLUTE_HELPER_SOURCE_ID : undefined;
  }

  private syncEonFluteGuestLevel(pokemon: PlayerPokemon): void {
    const owner = this.getEonFluteGuestOwner(pokemon) ?? this.activePlayerIndex;
    const level = this.getEonFluteGuestLevel(owner);
    if (pokemon.level === level) {
      return;
    }

    const hpRatio = pokemon.getHpRatio(true);
    pokemon.level = level;
    pokemon.exp = getLevelTotalExp(level, pokemon.species.growthRate);
    pokemon.calculateStats();
    pokemon.hp = Math.max(1, Math.min(pokemon.getMaxHp(), Math.ceil(pokemon.getMaxHp() * hpRatio)));
    pokemon.updateInfo();
  }

  private getEonFluteGuestLevel(playerIndex: PlayerIndex): number {
    const levelCap = this.getMaxExpLevel();
    if (levelCap < Number.MAX_SAFE_INTEGER) {
      return levelCap;
    }

    const party = this.getPlayerParty(playerIndex);
    return Math.max(this.currentBattle?.getLevelForWave() ?? 1, ...party.map(pokemon => pokemon.level));
  }

  private ensureEonFluteGuestLoadout(playerIndex: PlayerIndex, pokemon: PlayerPokemon): void {
    const hasLoadout =
      this.findModifiersForPlayer(
        modifier =>
          modifier instanceof PokemonHeldItemModifier
          && modifier.eonFluteGuestItem
          && modifier.pokemonId === pokemon.id,
        playerIndex,
      ).length > 0;

    if (!hasLoadout) {
      this.grantEonFluteGuestLoadout(playerIndex, pokemon);
    }
  }

  private grantEonFluteGuestLoadout(playerIndex: PlayerIndex, pokemon: PlayerPokemon): void {
    this.clearEonFluteGuestLoadout(playerIndex, pokemon);

    this.addEonFluteGuestBerry(playerIndex, pokemon, BerryType.LEPPA, EON_FLUTE_FREE_LEPPA_BERRY_COUNT);

    let budget = Math.max(0, this.currentBattle?.waveIndex ?? 0);
    const spend = (cost: number, grant: () => boolean): boolean => {
      if (budget < cost || !grant()) {
        return false;
      }
      budget -= cost;
      return true;
    };

    spend(EON_FLUTE_MASTER_ITEM_COST, () =>
      this.addEonFluteGuestHeldItemType(
        playerIndex,
        pokemon,
        modifierTypes.MULTI_LENS().withIdFromFunc(modifierTypes.MULTI_LENS),
      ),
    );

    let rogueItems = 0;
    for (const modifierTypeId of EON_FLUTE_ROGUE_LOADOUT) {
      const modifierTypeFunc = modifierTypes[modifierTypeId];
      if (
        rogueItems >= EON_FLUTE_MAX_ROGUE_ITEMS
        || !spend(EON_FLUTE_ROGUE_ITEM_COST, () =>
          this.addEonFluteGuestHeldItemType(playerIndex, pokemon, modifierTypeFunc().withIdFromFunc(modifierTypeFunc)),
        )
      ) {
        break;
      }
      rogueItems++;
    }

    const typeBoosterLoadout = this.getEonFluteTypeBoosterLoadout(pokemon);
    let typeBoosters = 0;
    while (typeBoosterLoadout.length > 0 && typeBoosters < EON_FLUTE_MAX_TYPE_BOOSTERS) {
      const moveType = typeBoosterLoadout[typeBoosters % typeBoosterLoadout.length];
      if (!spend(EON_FLUTE_TYPE_BOOSTER_COST, () => this.addEonFluteGuestTypeBooster(playerIndex, pokemon, moveType))) {
        break;
      }
      typeBoosters++;
    }

    let berries = 0;
    for (const berryType of EON_FLUTE_BERRY_LOADOUT) {
      if (
        berries >= EON_FLUTE_MAX_BERRIES
        || !spend(EON_FLUTE_BERRY_COST, () => this.addEonFluteGuestBerry(playerIndex, pokemon, berryType))
      ) {
        break;
      }
      berries++;
    }

    this.updateModifiers(true, true, playerIndex);
  }

  private getEonFluteTypeBoosterLoadout(pokemon: PlayerPokemon): PokemonType[] {
    const owner = this.getEonFluteGuestOwner(pokemon);
    const sourceId = owner === undefined ? undefined : this.getPlayerState(owner).eonFluteGuestSource;
    if (sourceId && sourceId !== EON_FLUTE_HELPER_SOURCE_ID) {
      return [...ALPH_LEGENDARY_HELPER_CONFIGS[sourceId].typeBoosters];
    }

    const attackingTypes = new Set<PokemonType>();
    for (const pokemonMove of pokemon.getMoveset()) {
      const move = pokemonMove.getMove();
      if (move.is("AttackMove")) {
        attackingTypes.add(move.type);
      }
    }

    return [PokemonType.PSYCHIC, PokemonType.DRAGON, PokemonType.WATER].filter(type => attackingTypes.has(type));
  }

  private addEonFluteGuestBerry(
    playerIndex: PlayerIndex,
    pokemon: PlayerPokemon,
    berryType: BerryType,
    stackCount = 1,
  ): boolean {
    const modifierType = (
      modifierTypes.BERRY().withIdFromFunc(modifierTypes.BERRY) as ModifierTypeGenerator
    ).generateType([pokemon], [berryType]);
    return this.addEonFluteGuestHeldItemType(playerIndex, pokemon, modifierType, stackCount);
  }

  private addEonFluteGuestTypeBooster(
    playerIndex: PlayerIndex,
    pokemon: PlayerPokemon,
    moveType: PokemonType,
  ): boolean {
    const modifierType = (
      modifierTypes.ATTACK_TYPE_BOOSTER().withIdFromFunc(modifierTypes.ATTACK_TYPE_BOOSTER) as ModifierTypeGenerator
    ).generateType([pokemon], [moveType]);
    return this.addEonFluteGuestHeldItemType(playerIndex, pokemon, modifierType);
  }

  private addEonFluteGuestHeldItemType(
    playerIndex: PlayerIndex,
    pokemon: PlayerPokemon,
    modifierType: ModifierType | null,
    stackCount = 1,
  ): boolean {
    if (!(modifierType instanceof PokemonHeldItemModifierType)) {
      return false;
    }

    const modifier = modifierType.newModifier(pokemon);
    if (!(modifier instanceof PokemonHeldItemModifier)) {
      return false;
    }

    const maxStackCount = modifier.getMaxHeldItemCount(pokemon);
    modifier.stackCount = Math.min(Math.max(1, stackCount), maxStackCount);
    if (modifier.stackCount < 1) {
      return false;
    }

    modifier.eonFluteGuestItem = true;
    modifier.isTransferable = false;
    return modifier.add(this.getPlayerModifiers(playerIndex), false);
  }

  private clearEonFluteGuestLoadout(playerIndex: PlayerIndex, pokemon: PlayerPokemon): void {
    const loadoutModifiers = this.findModifiersForPlayer(
      modifier =>
        modifier instanceof PokemonHeldItemModifier && modifier.eonFluteGuestItem && modifier.pokemonId === pokemon.id,
      playerIndex,
    );

    for (const modifier of loadoutModifiers) {
      this.removeModifier(modifier, false, playerIndex);
    }
  }

  public setEonFluteGuest(
    playerIndex: PlayerIndex,
    pokemon: PlayerPokemon,
    sourceId: LegendaryHelperSourceId = EON_FLUTE_HELPER_SOURCE_ID,
  ): void {
    const playerState = this.getPlayerState(playerIndex);
    const existingGuest = playerState.eonFluteGuest;
    if (existingGuest && existingGuest !== pokemon) {
      this.clearEonFluteGuest(playerIndex, true);
    }
    pokemon.eonFluteGuest = true;
    playerState.eonFluteGuest = pokemon;
    playerState.eonFluteGuestSource = sourceId;
  }

  public clearEonFluteGuest(playerIndex: PlayerIndex, destroy = true): PlayerPokemon | undefined {
    const playerState = this.getPlayerState(playerIndex);
    const guest = playerState.eonFluteGuest;
    if (!guest) {
      return;
    }

    delete playerState.eonFluteGuest;
    delete playerState.eonFluteGuestSource;
    guest.eonFluteGuest = false;
    this.clearEonFluteGuestLoadout(playerIndex, guest);

    if (guest.isOnField()) {
      this.field.remove(guest, destroy);
    } else if (destroy) {
      guest.destroy();
    }

    return guest;
  }

  public consumeEonFlute(playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    const sourceId =
      this.getPlayerState(playerIndex).eonFluteGuestSource ?? this.getLegendaryHelperSourceId(playerIndex);
    const modifier = this.findModifierForPlayer(
      m =>
        sourceId && sourceId !== EON_FLUTE_HELPER_SOURCE_ID
          ? m instanceof LegendaryHelperModifier && m.getHelperId() === sourceId
          : m instanceof EonFluteModifier,
      playerIndex,
    );
    if (!modifier) {
      return false;
    }

    const removed = this.removeModifier(modifier, false, playerIndex);
    if (removed) {
      this.updateModifiers(true, undefined, playerIndex);
    }
    return removed;
  }

  public dismissEonFluteGuestIfOwnerRevived(
    playerIndex: PlayerIndex = this.activePlayerIndex,
    queuePhase = true,
  ): boolean {
    const guest = this.getEonFluteGuest(playerIndex);
    if (!guest || !this.hasPlayerUsablePokemon(playerIndex)) {
      return false;
    }

    if (queuePhase && guest.isOnField()) {
      this.phaseManager.pushNew("EonFluteDismissPhase", playerIndex, true, true);
    } else {
      this.clearEonFluteGuest(playerIndex, true);
    }
    return true;
  }

  public queueEonFluteDismissalsForRevivedPlayers(): boolean {
    const playerIndexes = this.getPlayerFieldOwners().filter(playerIndex => {
      const guest = this.getEonFluteGuest(playerIndex);
      return !!guest && guest.isOnField() && this.hasPlayerUsablePokemon(playerIndex);
    });

    for (const playerIndex of playerIndexes.toReversed()) {
      this.phaseManager.unshiftNew("EonFluteDismissPhase", playerIndex, true, true);
    }

    return playerIndexes.length > 0;
  }

  public getPlayerGameData(playerIndex: PlayerIndex = this.activePlayerIndex): GameData {
    if (!this.twoPlayerMode) {
      return this.gameData;
    }

    if (this.isLocalSystemSaveOwner(playerIndex)) {
      this.syncLocalPlayerSystemSaveSlot();
    }

    return this.ensurePlayerSystemSaves()[playerIndex];
  }

  public getPlayerDisplayName(playerIndex: PlayerIndex = this.activePlayerIndex): string {
    if (this.isComputerPartnerPlayer(playerIndex)) {
      return getComputerPartnerProfile(this.getComputerPartnerKey(playerIndex)).name;
    }
    if (this.hideUsername) {
      return `Player ${playerIndex + 1}`;
    }
    return this.getPlayerGameData(playerIndex)?.getPlayerDisplayName(playerIndex) ?? `Player ${playerIndex + 1}`;
  }

  public async savePlayerSystemSave(playerIndex: PlayerIndex = this.activePlayerIndex): Promise<boolean> {
    if (this.twoPlayerMode && this.isLocalSystemSaveOwner(playerIndex) && !this.localPlayerSystemSaveLoaded) {
      return false;
    }

    if (this.twoPlayerMode && this.isLocalSystemSaveOwner(playerIndex)) {
      this.syncLocalPlayerSystemSaveSlot();
    }

    const gameData = this.getPlayerGameData(playerIndex);
    if (!this.twoPlayerMode || this.isLocalSystemSaveOwner(playerIndex)) {
      return await gameData.saveSystem();
    }

    this.saveSessionSystemSaveLocal(playerIndex, gameData);
    return true;
  }

  public savePlayerSystemSaveLocal(playerIndex: PlayerIndex = this.activePlayerIndex): void {
    if (!this.twoPlayerMode) {
      return;
    }

    if (this.isLocalSystemSaveOwner(playerIndex) && !this.localPlayerSystemSaveLoaded) {
      return;
    }

    const gameData = this.getPlayerGameData(playerIndex);
    if (this.isLocalSystemSaveOwner(playerIndex)) {
      this.syncLocalPlayerSystemSaveSlot();
      gameData.saveSystemLocal();
      return;
    }

    this.saveSessionSystemSaveLocal(playerIndex, gameData);
  }

  private getModifierList(player = true, playerIndex: PlayerIndex = this.activePlayerIndex): PersistentModifier[] {
    return player ? this.getPlayerModifiers(playerIndex) : this.enemyModifiers;
  }

  public setMysteryEncounterBattlePlayerFieldOwners(playerIndexes?: PlayerIndex[], doubleForSinglePlayer = false): void {
    if (!this.currentBattle) {
      return;
    }

    this.currentBattle.mysteryEncounterSoloPlayerIndex = undefined;
    if (!this.twoPlayerMode || playerIndexes?.length === 0) {
      this.currentBattle.playerFieldOwners = undefined;
      return;
    }

    const fieldOwners = [...new Set(playerIndexes)].slice(0, this.multiplayerPlayerCount) as PlayerIndex[];
    if (doubleForSinglePlayer && fieldOwners.length === 1) {
      this.currentBattle.mysteryEncounterSoloPlayerIndex = fieldOwners[0];
      fieldOwners.push(fieldOwners[0]);
    }
    this.currentBattle.playerFieldOwners = fieldOwners;
    this.setActivePlayerIndex(fieldOwners[0]);

    this.getActivePlayerIndexes()
      .filter(playerIndex => !fieldOwners.includes(playerIndex))
      .map(playerIndex => this.getPlayerParty(playerIndex)[0])
      .filter((pokemon): pokemon is PlayerPokemon => !!pokemon && pokemon.isOnField())
      .forEach(pokemon => pokemon.leaveField(true, true, false));
  }

  public clearMysteryEncounterBattlePlayerFieldOwners(): void {
    if (this.currentBattle) {
      this.currentBattle.playerFieldOwners = undefined;
      this.currentBattle.mysteryEncounterSoloPlayerIndex = undefined;
      this.currentBattle.mysteryEncounterEnemySidePlayerIndexes = undefined;
    }
  }

  public setMysteryEncounterEnemySidePlayerIndexes(playerIndexes?: PlayerIndex[]): void {
    if (!this.currentBattle) {
      return;
    }

    this.currentBattle.mysteryEncounterEnemySidePlayerIndexes =
      (playerIndexes?.length ?? 0) > 0
        ? [...new Set(playerIndexes)].filter(playerIndex => this.getActivePlayerIndexes().includes(playerIndex))
        : undefined;
  }

  public isMysteryEncounterEnemySidePlayer(playerIndex: PlayerIndex): boolean {
    return !!this.currentBattle?.mysteryEncounterEnemySidePlayerIndexes?.includes(playerIndex);
  }

  public getPlayerFieldOwners(): PlayerIndex[] {
    if (!this.twoPlayerMode) {
      return [0];
    }

    if (this.currentBattle?.horde) {
      return this.fieldSlotOwners.slice(0, this.multiplayerPlayerCount);
    }
    if (this.twoPlayerEnemyPlayerMode && this.multiplayerPlayerCount === 1) {
      return new Array(this.currentBattle?.double ? 2 : 1).fill(0) as PlayerIndex[];
    }

    return (
      (this.currentBattle?.playerFieldOwners?.length ?? 0) > 0
        ? this.currentBattle.playerFieldOwners
        : this.fieldSlotOwners.slice(0, this.multiplayerPlayerCount)
    ) as PlayerIndex[];
  }

  public getPlayerIndexForFieldSlot(fieldSlot: number): PlayerIndex {
    if (!this.twoPlayerMode) {
      return 0;
    }
    return this.getPlayerFieldOwners()[fieldSlot] ?? this.fieldSlotOwners[fieldSlot] ?? 0;
  }

  public getPlayerPokemonForFieldSlot(fieldSlot: number): PlayerPokemon | undefined {
    if (!this.twoPlayerMode) {
      const guest = fieldSlot === 0 ? this.getEonFluteGuest(0) : undefined;
      return guest && !guest.isFainted() ? guest : this.getPlayerParty()[fieldSlot];
    }

    if (this.twoPlayerEnemyPlayerMode && this.multiplayerPlayerCount === 1) {
      const guest = fieldSlot === 0 ? this.getEonFluteGuest(0) : undefined;
      return guest && !guest.isFainted() ? guest : this.getPlayerParty(0)[fieldSlot];
    }

    const playerIndex = this.getPlayerIndexForFieldSlot(fieldSlot);
    const guest = this.getEonFluteGuest(playerIndex);
    const partyIndex = this.getPlayerPartyIndexForFieldSlot(fieldSlot);
    return guest && !guest.isFainted()
      ? partyIndex === 0 ? guest : undefined
      : this.getPlayerParty(playerIndex)[partyIndex];
  }

  public getPlayerPartyIndexForFieldSlot(fieldSlot: number): number {
    if (!this.twoPlayerMode) {
      return fieldSlot;
    }
    const owner = this.getPlayerIndexForFieldSlot(fieldSlot);
    return this.getPlayerFieldOwners().slice(0, fieldSlot).filter(index => index === owner).length;
  }

  public getPlayerActiveSlotCount(playerIndex: PlayerIndex = this.activePlayerIndex): number {
    return this.twoPlayerMode
      ? Math.max(1, this.getPlayerFieldOwners().filter(owner => owner === playerIndex).length)
      : this.getBattleFieldSlotCount();
  }

  public isPlayerSwitchReserved(playerIndex: PlayerIndex, partyIndex: number, fieldIndex: number): boolean {
    return this.getPlayerFieldOwners().some((owner, slot) => {
      const command = this.currentBattle.turnCommands?.[this.getPlayerBattlerIndex(slot)];
      return owner === playerIndex && slot !== fieldIndex
        && command?.command === Command.POKEMON && command.cursor === partyIndex;
    });
  }

  /** Trials use normal doubles targeting without changing the run's saved Vs mode. */
  public isVsLaneBattle(): boolean {
    return this.twoPlayerVsMode && this.currentBattle?.mysteryEncounterSoloPlayerIndex === undefined;
  }

  public getBattleParticipantPlayerIndexes(): PlayerIndex[] {
    const soloPlayer = this.currentBattle?.mysteryEncounterSoloPlayerIndex;
    return soloPlayer === undefined ? this.getActivePlayerIndexes() : [soloPlayer];
  }

  public getPlayerIndexForPokemon(pokemon: Pokemon): PlayerIndex | undefined {
    const eonFluteGuestOwner = this.getEonFluteGuestOwner(pokemon);
    if (eonFluteGuestOwner !== undefined) {
      return eonFluteGuestOwner;
    }

    if (!this.twoPlayerMode) {
      return this.getPlayerParty().includes(pokemon as PlayerPokemon) ? 0 : undefined;
    }

    const playerIndex = this.players.findIndex(player => player.party.includes(pokemon as PlayerPokemon));
    return playerIndex === -1 ? undefined : (playerIndex as PlayerIndex);
  }

  /**
   * @returns An array of {@linkcode PlayerPokemon} filtered from the player's party
   * that are {@linkcode Pokemon.isAllowedInBattle | allowed in battle}.
   */
  public getPokemonAllowedInBattle(playerIndex: PlayerIndex = this.activePlayerIndex): PlayerPokemon[] {
    return this.getPlayerParty(playerIndex).filter(p => p.isAllowedInBattle());
  }

  public hasPlayerUsablePokemon(playerIndex: PlayerIndex): boolean {
    return this.getPokemonAllowedInBattle(playerIndex).length > 0;
  }

  public getVsModeSurvivingPlayerIndexes(): PlayerIndex[] {
    if (!this.twoPlayerVsMode) {
      return this.getActivePlayerIndexes();
    }

    return this.getActivePlayerIndexes().filter(playerIndex => this.hasPlayerUsablePokemonOrEonFlute(playerIndex));
  }

  public getVsModeWinnerPlayerIndex(): PlayerIndex | undefined {
    if (!this.twoPlayerVsMode) {
      return undefined;
    }

    const survivingPlayerIndexes = this.getVsModeSurvivingPlayerIndexes();
    return survivingPlayerIndexes.length === 1 ? survivingPlayerIndexes[0] : undefined;
  }

  public queueVsModeVictoryIfDecided(): boolean {
    if (this.isVsModeVictorySuppressed()) {
      return false;
    }

    const winnerPlayerIndex = this.getVsModeWinnerPlayerIndex();
    if (winnerPlayerIndex === undefined) {
      return false;
    }

    this.phaseManager.clearPhaseQueue(true);
    this.phaseManager.pushNew("VsModeVictoryPhase", winnerPlayerIndex);
    return true;
  }

  public queueVsModeTrainerRoundEndIfPlayerDefeated(playerIndex: PlayerIndex): boolean {
    if (
      !this.twoPlayerVsMode
      || this.currentBattle?.battleType !== BattleType.TRAINER
      || this.hasPlayerUsablePokemonOrEonFlute(playerIndex)
      || this.getVsModeWinnerPlayerIndex() !== undefined
    ) {
      return false;
    }

    if (
      this.phaseManager.hasPhaseOfType("BattleEndPhase")
      || this.phaseManager.hasPhaseOfType("TrainerVictoryPhase")
    ) {
      return true;
    }

    this.phaseManager.clearPhaseQueue(true);
    this.phaseManager.pushNew("BattleEndPhase", true);
    this.phaseManager.pushNew("TrainerVictoryPhase");
    this.queueVsModeTrainerRoundVictoryRewards();
    return true;
  }

  private queueVsModeTrainerRoundVictoryRewards(): void {
    if (this.currentBattle.rocketHqFloor) {
      this.phaseManager.pushNew("NewBattlePhase");
      return;
    }
    const gameMode = this.gameMode;
    const currentWaveIndex = this.currentBattle.waveIndex;
    const isFinalWave = gameMode.isWaveFinal(currentWaveIndex);

    if (!gameMode.isEndless && isFinalWave) {
      this.phaseManager.pushNew("NewBattlePhase");
      return;
    }

    this.phaseManager.pushNew("EggLapsePhase");
    if (gameMode.isClassic) {
      switch (currentWaveIndex) {
        case ClassicFixedBossWaves.RIVAL_1:
        case ClassicFixedBossWaves.RIVAL_2:
          timedEventManager
            .getFixedBattleEventRewards(currentWaveIndex)
            .forEach(reward => this.pushVsModeTrainerRoundModifierReward(modifierTypes[reward]));
          break;
        case ClassicFixedBossWaves.EVIL_BOSS_2:
          this.pushVsModeTrainerRoundModifierReward(modifierTypes.LOCK_CAPSULE);
          break;
      }
    }

    if (currentWaveIndex % 10) {
      this.getActivePlayerIndexes().forEach(playerIndex => {
        this.phaseManager.pushNew(
          "SelectModifierPhase",
          undefined,
          undefined,
          gameMode.getFixedBattle(currentWaveIndex)?.customModifierRewardSettings,
          false,
          playerIndex,
        );
      });
    }

    if (gameMode.hasRandomBiomes || this.isNewBiome()) {
      this.phaseManager.pushNew("SelectBiomePhase");
    }

    this.phaseManager.pushNew("NewBattlePhase");
  }

  private pushVsModeTrainerRoundModifierReward(modifierTypeFunc: ModifierTypeFunc): void {
    this.getActivePlayerIndexes().forEach(playerIndex => {
      this.phaseManager.pushNew("ModifierRewardPhase", modifierTypeFunc, playerIndex);
    });
  }

  public isVsModeVictorySuppressed(): boolean {
    return !!this.currentBattle?.mysteryEncounter?.misc?.suppressVsModeVictory;
  }

  public areAllActivePlayersOutOfUsablePokemon(): boolean {
    return this.getActivePlayerIndexes().every(playerIndex => !this.hasPlayerUsablePokemonOrEonFlute(playerIndex));
  }

  public areAllPlayerFieldOwnersOutOfUsablePokemon(): boolean {
    return this.getPlayerFieldOwners().every(playerIndex => !this.hasPlayerUsablePokemonOrEonFlute(playerIndex));
  }

  /**
   * @returns The first {@linkcode PlayerPokemon} that is {@linkcode getPlayerField on the field}
   * and {@linkcode PlayerPokemon.isActive is active}
   * (aka {@linkcode PlayerPokemon.isAllowedInBattle is allowed in battle}),
   * or `undefined` if there are no valid pokemon
   * @param includeSwitching Whether a pokemon that is currently switching out is valid, default `true`
   */
  public getPlayerPokemon(includeSwitching = true): PlayerPokemon | undefined {
    return this.getPlayerField().find(p => p.isActive() && (includeSwitching || p.switchOutStatus === false));
  }

  // TODO: Add `undefined` to return type
  /**
   * Returns the player Pokemon occupying the current battle's one to three field slots.
   * @param active - (Default `false`) Whether to consider only {@linkcode Pokemon.isActive | active} on-field pokemon
   * @returns array of {@linkcode PlayerPokemon}
   */
  public getPlayerField(active = false): PlayerPokemon[] {
    if (this.twoPlayerMode) {
      return this.getPlayerFieldOwners()
        .map((_playerIndex, fieldSlot) => this.getPlayerPokemonForFieldSlot(fieldSlot))
        .filter((p): p is PlayerPokemon => !!p && (!active || p.isActive()));
    }

    const guest = this.getEonFluteGuest(0);
    if (guest && !guest.isFainted()) {
      return !active || guest.isActive() ? [guest] : [];
    }

    const party = this.getPlayerParty();
    if (!party) {
      return [];
    }
    return party
      .slice(0, Math.min(party.length, this.getBattleFieldSlotCount()))
      .filter(p => !active || p.isActive());
  }

  public getEnemyParty(): EnemyPokemon[] {
    return this.currentBattle?.enemyParty ?? [];
  }

  /**
   * @returns The first {@linkcode EnemyPokemon} that is {@linkcode getEnemyField | on the field}
   * and {@linkcode EnemyPokemon.isActive | is active}
   * (aka {@linkcode EnemyPokemon.isAllowedInBattle | is allowed in battle}),
   * or `undefined` if there are no valid pokemon
   * @param includeSwitching Whether a pokemon that is currently switching out is valid, default `true`
   */
  public getEnemyPokemon(includeSwitching = true): EnemyPokemon | undefined {
    return this.getEnemyField().find(p => p.isActive() && (includeSwitching || p.switchOutStatus === false));
  }

  /**
   * Returns the enemy Pokemon occupying the current battle's one to three field slots.
   * @param active - (Default `false`) Whether to consider only {@linkcode Pokemon.isActive | active} on-field pokemon
   * @returns array of {@linkcode EnemyPokemon}
   */
  public getEnemyField(active = false): EnemyPokemon[] {
    const party = this.getEnemyParty();
    return party
      .slice(0, Math.min(party.length, this.currentBattle?.getBattlerCount() ?? 1))
      .filter(p => !active || p.isActive());
  }

  /**
   * Returns an array of Pokemon on both sides of the battle - player first, then enemy.
   * Does not check if Pokemon are on the field, and keeps all six battler-index positions unless filtered.
   * @param activeOnly - Whether to consider only active pokemon (as described by {@linkcode Pokemon.isActive()}); default `false`.
   * If `true`, will also remove all `null` values from the array.
   * @returns An array of {@linkcode Pokemon}, as described above.
   *
   * @remarks
   * This should *only* be used in instances where speed order is not relevant.
   * If speed order matters, use {@linkcode inSpeedOrder}.
   */
  public getField(activeOnly = false): Pokemon[] {
    const ret: Pokemon[] = new Array(this.currentBattle?.horde ? 8 : 6).fill(null);
    const enemyField = this.getEnemyField();
    if (this.twoPlayerMode) {
      this.getPlayerFieldOwners().forEach((_playerIndex, fieldIndex) => {
        const pokemon = this.getPlayerPokemonForFieldSlot(fieldIndex);
        if (pokemon) {
          ret[this.getPlayerBattlerIndex(fieldIndex)] = pokemon;
        }
      });
    } else {
      this.getPlayerField().forEach((pokemon, fieldIndex) => {
        ret[this.getPlayerBattlerIndex(fieldIndex)] = pokemon;
      });
    }
    enemyField.forEach((pokemon, fieldIndex) => {
      ret[this.getEnemyBattlerIndex(fieldIndex)] = pokemon;
    });
    return activeOnly ? ret.filter(p => p?.isActive()) : ret;
  }

  /**
   * Attempt to redirect a move in double battles from a fainted/removed Pokemon to its ally.
   * @param removedPokemon - The {@linkcode Pokemon} having been removed from the field.
   * @param allyPokemon - The {@linkcode Pokemon} allied with the removed Pokemon; will have moves redirected to it
   */
  redirectPokemonMoves(removedPokemon: Pokemon, allyPokemon: Pokemon): void {
    this.phaseManager.redirectMoves(removedPokemon, allyPokemon);
  }

  /**
   * Returns the ModifierBar of this scene, which is declared private and therefore not accessible elsewhere
   * @param isEnemy - Whether to return the enemy modifier bar instead of the player bar; default `false`
   * @returns The {@linkcode ModifierBar} for the given side of the field
   */
  getModifierBar(isEnemy = false): ModifierBar {
    return isEnemy ? this.enemyModifierBar : this.modifierBar;
  }

  private getPlayerModifierBarModifiers(playerIndex: PlayerIndex): PersistentModifier[] {
    const modifiers = this.getPlayerModifiers(playerIndex);
    return this.twoPlayerVsMode ? modifiers.concat(this.vsEnemyModifiersByPlayer[playerIndex]) : modifiers;
  }

  setPrivateBattleModifierBar(active: boolean): void {
    this.privateModifierBarBattle = active ? this.currentBattle : undefined;
    this.refreshPlayerModifierBar();
  }

  private getPlayerModifierBarPlayerIndex(): PlayerIndex {
    if (this.phaseManager?.getCurrentPhase()?.is("PrivateRewardPhase") && typeof this.twoPlayerLocalInputSeat === "number") {
      return this.twoPlayerLocalInputSeat;
    }
    // Presentation only: command resolution must keep its synchronized active player.
    if (this.twoPlayerMode && this.privateTurnSelection && this.currentBattle
      && this.privateModifierBarBattle === this.currentBattle && typeof this.twoPlayerLocalInputSeat === "number") {
      return this.twoPlayerLocalInputSeat;
    }
    return this.activePlayerIndex;
  }

  refreshPlayerModifierBar(hideHeldItems = false, playerIndex: PlayerIndex = this.getPlayerModifierBarPlayerIndex()): void {
    this.modifierBar.updateModifiers(this.getPlayerModifierBarModifiers(playerIndex), hideHeldItems);
  }

  // store info toggles to be accessible by the ui
  addInfoToggle(...infoToggles: InfoToggle[]): void {
    this.infoToggles.push(...infoToggles);
  }

  // return the stored info toggles; used by ui-inputs
  getInfoToggles(activeOnly = false): InfoToggle[] {
    return activeOnly ? this.infoToggles.filter(t => t?.isActive()) : this.infoToggles;
  }

  /**
   * Return the {@linkcode Pokemon} associated with the given ID.
   * @param pokemonId - The PID whose Pokemon will be retrieved
   * @returns The `Pokemon` associated with the given ID,
   * or `undefined` if none is found in either team's party.
   * @see {@linkcode Pokemon.id}
   */
  // TODO: Remove `undefined` from signature
  public getPokemonById(pokemonId: number | undefined): Pokemon | undefined {
    if (pokemonId == null) {
      // biome-ignore lint/complexity/noUselessUndefined: More explicit
      return undefined;
    }

    const party = (
      this.twoPlayerMode
        ? this.getActivePlayerIndexes().flatMap(playerIndex => this.getPlayerParty(playerIndex))
        : (this.getPlayerParty() as Pokemon[])
    ).concat(this.getEnemyParty());
    party.push(...this.getEonFluteGuests());
    return party.find(p => p.id === pokemonId);
  }

  // biome-ignore lint/complexity/useMaxParams: will be fixed later
  addPlayerPokemon(
    species: PokemonSpecies,
    level: number,
    abilityIndex?: number,
    formIndex?: number,
    gender?: Gender,
    shiny?: boolean,
    variant?: Variant,
    ivs?: number[],
    nature?: Nature,
    dataSource?: Pokemon | PokemonData,
    postProcess?: (playerPokemon: PlayerPokemon) => void,
  ): PlayerPokemon {
    const pokemon = new PlayerPokemon(
      species,
      level,
      abilityIndex,
      formIndex,
      gender,
      shiny,
      variant,
      ivs,
      nature,
      dataSource,
    );

    if (postProcess) {
      postProcess(pokemon);
    }

    if (activeOverrides.IVS_OVERRIDE === null) {
      // do nothing
    } else if (Array.isArray(activeOverrides.IVS_OVERRIDE)) {
      if (activeOverrides.IVS_OVERRIDE.length !== 6) {
        throw new Error("The Player IVs override must be an array of length 6 or a number!");
      }
      if (activeOverrides.IVS_OVERRIDE.some(value => !isBetween(value, 0, 31))) {
        throw new Error("All IVs in the player IV override must be between 0 and 31!");
      }
      pokemon.ivs = activeOverrides.IVS_OVERRIDE;
    } else {
      if (!isBetween(activeOverrides.IVS_OVERRIDE, 0, 31)) {
        throw new Error("The Player IV override must be a value between 0 and 31!");
      }
      pokemon.ivs = new Array(6).fill(activeOverrides.IVS_OVERRIDE);
    }

    if (activeOverrides.NATURE_OVERRIDE !== null) {
      pokemon.nature = activeOverrides.NATURE_OVERRIDE;
    }

    pokemon.init();
    return pokemon;
  }

  // biome-ignore lint/complexity/useMaxParams: will be fixed later
  addEnemyPokemon(
    species: PokemonSpecies,
    level: number,
    trainerSlot: TrainerSlot,
    boss = false,
    shinyLock = false,
    dataSource?: PokemonData,
    postProcess?: (enemyPokemon: EnemyPokemon) => void,
    forRival = false,
    ignoreSpeciesOverride = false,
  ): EnemyPokemon {
    if (activeOverrides.ENEMY_LEVEL_OVERRIDE > 0) {
      level = activeOverrides.ENEMY_LEVEL_OVERRIDE;
    }
    const firstWildEncounterSpeciesOverride = activeOverrides.FIRST_WILD_ENCOUNTER_SPECIES_OVERRIDE;
    const shouldUseFirstWildEncounterSpeciesOverride =
      !ignoreSpeciesOverride
      && firstWildEncounterSpeciesOverride
      && this.currentBattle?.battleType === BattleType.WILD
      && this.currentBattle.waveIndex === (activeOverrides.STARTING_WAVE_OVERRIDE ?? STARTING_WAVE);
    if (shouldUseFirstWildEncounterSpeciesOverride) {
      species = getPokemonSpecies(firstWildEncounterSpeciesOverride);
      // The fact that a Pokemon is a boss or not can change based on its Species and level
      boss = this.getEncounterBossSegments(this.currentBattle.waveIndex, level, species) > 1;
    } else if (!ignoreSpeciesOverride && activeOverrides.ENEMY_SPECIES_OVERRIDE) {
      species = getPokemonSpecies(activeOverrides.ENEMY_SPECIES_OVERRIDE);
      // The fact that a Pokemon is a boss or not can change based on its Species and level
      boss = this.getEncounterBossSegments(this.currentBattle.waveIndex, level, species) > 1;
    }

    const pokemon = new EnemyPokemon(species, level, trainerSlot, boss, shinyLock, dataSource, forRival);
    if (activeOverrides.ENEMY_FUSION_OVERRIDE) {
      pokemon.generateFusionSpecies();
    }
    if (activeOverrides.ENEMY_CRYSTALIZATION_OVERRIDE) {
      pokemon.setCrystalized(true, activeOverrides.ENEMY_CRYSTALIZATION_COLOR_OVERRIDE ?? DEFAULT_CRYSTAL_COLOR);
    }

    if (boss && !dataSource) {
      const secondaryIvs = getIvsFromId(randSeedInt(4294967296));

      for (let s = 0; s < pokemon.ivs.length; s++) {
        pokemon.ivs[s] = Math.round(
          Phaser.Math.Linear(
            Math.min(pokemon.ivs[s], secondaryIvs[s]),
            Math.max(pokemon.ivs[s], secondaryIvs[s]),
            0.75,
          ),
        );
      }
    }
    if (postProcess) {
      postProcess(pokemon);
    }

    if (activeOverrides.ENEMY_IVS_OVERRIDE === null) {
      // do nothing
    } else if (Array.isArray(activeOverrides.ENEMY_IVS_OVERRIDE)) {
      if (activeOverrides.ENEMY_IVS_OVERRIDE.length !== 6) {
        throw new Error("The Enemy IVs override must be an array of length 6 or a number!");
      }
      if (activeOverrides.ENEMY_IVS_OVERRIDE.some(value => !isBetween(value, 0, 31))) {
        throw new Error("All IVs in the enemy IV override must be between 0 and 31!");
      }
      pokemon.ivs = activeOverrides.ENEMY_IVS_OVERRIDE;
    } else {
      if (!isBetween(activeOverrides.ENEMY_IVS_OVERRIDE, 0, 31)) {
        throw new Error("The Enemy IV override must be a value between 0 and 31!");
      }
      pokemon.ivs = new Array(6).fill(activeOverrides.ENEMY_IVS_OVERRIDE);
    }

    if (activeOverrides.ENEMY_NATURE_OVERRIDE !== null) {
      pokemon.nature = activeOverrides.ENEMY_NATURE_OVERRIDE;
    }

    pokemon.init();
    return pokemon;
  }

  /**
   * Removes a {@linkcode PlayerPokemon} from the party, and clears modifiers for that Pokemon's id
   * Useful for MEs/Challenges that remove Pokemon from the player party temporarily or permanently
   * @param pokemon
   * @param destroy Default true. If true, will destroy the {@linkcode PlayerPokemon} after removing
   */
  removePokemonFromPlayerParty(pokemon: PlayerPokemon, destroy = true) {
    if (!pokemon) {
      return;
    }

    const playerIndex = this.getPlayerIndexForPokemon(pokemon) ?? this.activePlayerIndex;
    const party = this.getPlayerParty(playerIndex);
    const partyIndex = party.indexOf(pokemon);
    if (partyIndex === -1) {
      return;
    }

    party.splice(partyIndex, 1);
    if (!this.twoPlayerMode || playerIndex === this.activePlayerIndex) {
      this.party = party;
    }
    if (destroy) {
      this.field.remove(pokemon, true);
      pokemon.destroy();
    }
    this.updateModifiers(true, undefined, playerIndex);
  }

  addPokemonIcon(
    pokemon: Pokemon,
    x: number,
    y: number,
    originX = 0.5,
    originY = 0.5,
    ignoreOverride = true,
    useIllusion = false,
  ): Phaser.GameObjects.Container {
    const container = this.add //
      .container(x, y)
      .setName(`${pokemon.name}-icon`);

    const icon = this.add
      .sprite(0, 0, pokemon.getIconAtlasKey(ignoreOverride, useIllusion))
      .setName(`sprite-${pokemon.name}-icon`)
      .setFrame(pokemon.getIconId(ignoreOverride, useIllusion))
      .setOrigin(0.5, 0);
    // Temporary fix to show pokemon's default icon if variant icon doesn't exist
    if (icon.frame.name !== pokemon.getIconId(ignoreOverride, useIllusion)) {
      console.log(`${pokemon.name}'s variant icon does not exist. Replacing with default.`);
      const temp = pokemon.shiny;
      pokemon.shiny = false;
      icon.setTexture(pokemon.getIconAtlasKey(ignoreOverride, useIllusion));
      icon.setFrame(pokemon.getIconId(true, useIllusion));
      pokemon.shiny = temp;
    }
    icon.setOrigin(0.5, 0);

    container.add(icon);

    if (pokemon.isFusion(useIllusion)) {
      const fusionIcon = this.add
        .sprite(0, 0, pokemon.getFusionIconAtlasKey(ignoreOverride, useIllusion))
        .setName("sprite-fusion-icon")
        .setOrigin(0.5, 0)
        .setFrame(pokemon.getFusionIconId(ignoreOverride, useIllusion));

      const originalWidth = icon.width;
      const originalHeight = icon.height;
      const originalFrame = icon.frame;

      const iconHeight = (icon.frame.cutHeight <= fusionIcon.frame.cutHeight ? Math.ceil : Math.floor)(
        (icon.frame.cutHeight + fusionIcon.frame.cutHeight) / 4,
      );

      // Inefficient, but for some reason didn't work with only the unique properties as part of the name
      const iconFrameId = `${icon.frame.name}f${fusionIcon.frame.name}`;

      if (!icon.frame.texture.has(iconFrameId)) {
        icon.frame.texture.add(
          iconFrameId,
          icon.frame.sourceIndex,
          icon.frame.cutX,
          icon.frame.cutY,
          icon.frame.cutWidth,
          iconHeight,
        );
      }

      icon.setFrame(iconFrameId);

      fusionIcon.y = icon.frame.cutHeight;

      const originalFusionFrame = fusionIcon.frame;

      const fusionIconY = fusionIcon.frame.cutY + icon.frame.cutHeight;
      const fusionIconHeight = fusionIcon.frame.cutHeight - icon.frame.cutHeight;

      // Inefficient, but for some reason didn't work with only the unique properties as part of the name
      const fusionIconFrameId = `${fusionIcon.frame.name}f${icon.frame.name}`;

      if (!fusionIcon.frame.texture.has(fusionIconFrameId)) {
        fusionIcon.frame.texture.add(
          fusionIconFrameId,
          fusionIcon.frame.sourceIndex,
          fusionIcon.frame.cutX,
          fusionIconY,
          fusionIcon.frame.cutWidth,
          fusionIconHeight,
        );
      }
      fusionIcon.setFrame(fusionIconFrameId);

      const frameY = (originalFrame.y + originalFusionFrame.y) / 2;
      icon.frame.y = frameY;
      fusionIcon.frame.y = frameY;

      container.add(fusionIcon);

      if (originX !== 0.5) {
        container.x -= originalWidth * (originX - 0.5);
      }
      if (originY !== 0) {
        container.y -= originalHeight * originY;
      }
    } else {
      if (originX !== 0.5) {
        container.x -= icon.width * (originX - 0.5);
      }
      if (originY !== 0) {
        container.y -= icon.height * originY;
      }
    }

    return container;
  }

  setSeed(seed: string): void {
    this.seed = seed;
    this.waveCycleOffset = this.getGeneratedWaveCycleOffset();
    this.offsetGym = this.gameMode.isClassic && this.getGeneratedOffsetGym();
  }

  public applyTwoPlayerRunBootstrap(runBootstrap: TwoPlayerRunBootstrap): void {
    if (!this.twoPlayerMode || !runBootstrap.seed || this.seed === runBootstrap.seed) {
      return;
    }

    const canApplyBeforeBattle = !this.currentBattle;
    this.setSeed(runBootstrap.seed);
    this.resetSeed();

    if (!canApplyBeforeBattle) {
      console.warn(
        "Received 2P run seed after battle generation had already started. Restart the run to fully resync.",
        runBootstrap,
      );
    }
  }

  public applyTwoPlayerTitleStart(titleStart: TwoPlayerTitleStart): void {
    if (!this.twoPlayerMode) {
      return;
    }

    this.pendingTwoPlayerTitleStart = titleStart;
    if (!this.twoPlayerTitleStartHandler && !this.phaseManager.getCurrentPhase()?.is("TitlePhase")) {
      return;
    }

    this.twoPlayerTitleStartHandler?.(titleStart);
  }

  public setTwoPlayerTitleStartHandler(handler: ((titleStart: TwoPlayerTitleStart) => void) | undefined): void {
    this.twoPlayerTitleStartHandler = handler;
  }

  public clearPendingTwoPlayerTitleStart(titleStart: TwoPlayerTitleStart): void {
    if (this.pendingTwoPlayerTitleStart === titleStart) {
      this.pendingTwoPlayerTitleStart = undefined;
    }
  }

  public consumePendingTwoPlayerTitleStart(): TwoPlayerTitleStart | undefined {
    const titleStart = this.pendingTwoPlayerTitleStart;
    this.pendingTwoPlayerTitleStart = undefined;
    return titleStart;
  }

  /**
   * Generates a random number using the current battle's seed
   *
   * This calls {@linkcode Battle.randSeedInt}({@linkcode range}, {@linkcode min}) in `src/battle.ts`
   * which calls {@linkcode randSeedInt randSeedInt}({@linkcode range}, {@linkcode min}) in `src/utils.ts`
   *
   * @param range How large of a range of random numbers to choose from. If {@linkcode range} <= 1, returns {@linkcode min}
   * @param min The minimum integer to pick, default `0`
   * @returns A random integer between {@linkcode min} and ({@linkcode min} + {@linkcode range} - 1)
   */
  randBattleSeedInt(range: number, min = 0): number {
    return this.currentBattle?.randSeedInt(range, min);
  }

  // TODO: Break up function - this does far too much in 1 sitting
  reset(clearScene = false, clearData = false, reloadI18n = false): void {
    this.runPlayerAppearances = {};
    this.playerDecisionTieBreakPriorities = {};
    this.twoPlayerMysteryDecisionPriority = 0;
    if (clearData) {
      this.gameData = new GameData();
      this.localPlayerSystemSave = this.gameData;
      this.localPlayerSystemSaveLoaded = false;
      this.systemSaves = undefined;
    }

    this.turnCommandManager.resetTurnOrder();
    this.gameMode = getGameMode(GameModes.CLASSIC);

    this.disableMenu = false;

    this.score = 0;
    this.money = 0;

    this.lockModifierTiers = false;

    this.pokeballCounts = createInitialPokeballCounts();

    this.modifiers = [];
    this.enemyModifiers = [];
    this.clearVsEnemyModifiers();
    this.resetVsEnemyTokenPurchaseStates();
    this.modifierBar.removeAll(true);
    this.enemyModifierBar.removeAll(true);

    const playerPokemon = this.twoPlayerMode ? this.players.flatMap(player => player.party) : this.getPlayerParty();
    for (const p of playerPokemon) {
      p.destroy();
    }
    this.party = [];
    this.resetPlayerRunStates();
    for (const p of this.getEnemyParty()) {
      p.destroy();
    }

    // If this is a ME, clear any residual visual sprites before reloading
    if (this.currentBattle?.mysteryEncounter?.introVisuals) {
      this.field.remove(this.currentBattle.mysteryEncounter?.introVisuals, true);
    }

    this.currentBattle = null!; // TODO: this should never be `null`, probably needs multiple scenes

    // Reset RNG after end of game or save & quit.
    // This needs to happen after clearing this.currentBattle or the seed will be affected by the last wave played
    const existingTwoPlayerSeed = this.twoPlayerMode ? this.seed : undefined;
    this.setSeed(
      activeOverrides.SEED_OVERRIDE || getTwoPlayerRunSeedOverride() || existingTwoPlayerSeed || randomString(24),
    );
    console.log("Seed:", this.seed);
    this.resetSeed();
    this.uiInputs?.broadcastTwoPlayerRunBootstrap(this.seed);

    this.biomeWaveText.setText(STARTING_WAVE.toString());
    this.biomeWaveText.setVisible(false);

    this.updateMoneyText();
    this.moneyText.setVisible(false);

    this.updateScoreText();
    this.scoreText.setVisible(false);

    [this.luckLabelText, this.luckText].forEach(t => {
      t.setVisible(false);
    });

    this.newArena(activeOverrides.STARTING_BIOME_OVERRIDE || BiomeId.TOWN);

    this.field.setVisible(true);

    this.arenaBgTransition.setPosition(0, 0);
    this.arenaPlayer.setPosition(300, 0);
    this.arenaPlayerTransition.setPosition(0, 0);
    this.arenaEnemy.setPosition(-280, 0);
    this.arenaNextEnemy.setPosition(-280, 0);
    this.arenaNextEnemy.setVisible(false);

    this.arena.init();

    this.trainer.setTexture(this.getTrainerBackTextureKey(0));
    this.setTrainerBackSpritePosition(this.trainer, 0, 406);
    this.trainer.setVisible(true);
    this.trainerPartner.setTexture(this.getTrainerBackTextureKey(1));
    this.setTrainerBackSpritePosition(this.trainerPartner, 1, 438);
    this.trainerPartner.setVisible(false);
    this.trainerGuest2.setTexture(this.getTrainerBackTextureKey(2));
    this.setTrainerBackSpritePosition(this.trainerGuest2, 2, 422);
    this.trainerGuest2.setVisible(false);

    this.mysteryEncounterSaveData = new MysteryEncounterSaveData();
    this.finalBossPool = [...FINAL_BOSS_SPECIES];
    this.seasonalEncounters = new SeasonalEncounterState();
    this.unownCrystalMollyAppeared = false;

    this.updateGameInfo();

    if (reloadI18n) {
      const localizable: Localizable[] = [
        ...speciesDataRegistry.getAllSpecies(),
        ...allMoves,
        ...getEnumValues(ModifierPoolType)
          .map(mpt => getModifierPoolForType(mpt))
          .flatMap(mp =>
            Object.values(mp)
              .flat()
              .map(mt => mt.modifierType)
              .filter((mt): mt is ModifierType & Localizable => "localize" in mt && typeof mt.localize === "function"),
          ),
      ];
      for (const item of localizable) {
        item.localize();
      }
    }

    if (clearScene) {
      // Reload variant data in case sprite set has changed
      this.initVariantData();

      audioManager.fadeOutBgm(250);
      this.tweens.add({
        targets: [this.uiContainer],
        alpha: 0,
        duration: 250,
        ease: "Sine.easeInOut",
        onComplete: () => {
          this.ui.freeUIData();
          this.uiContainer.remove(this.ui, true);
          this.uiContainer.destroy();
          this.children.removeAll(true);
          // TODO: Do we even need this?
          this.game.domContainer.innerHTML = "";
          // TODO: `launchBattle` calls `reset(false, false, true)`
          this.launchBattle();
        },
      });
    }
  }

  // TODO: Invert the chances for this
  private getDoubleBattleChance(newWaveIndex: number, soloWild = false): number {
    const useSoloLureTable = soloWild && newWaveIndex % 10 !== 0;
    const lureCount = Math.min(this.getModifiers(DoubleBattleChanceBoosterModifier).length, 3);
    const doubleChance = new NumberHolder(
      useSoloLureTable ? [8, 2, 1, 1][lureCount] : newWaveIndex % 10 === 0 ? 32 : 8,
    );
    if (!useSoloLureTable) {
      this.applyModifiers(DoubleBattleChanceBoosterModifier, true, doubleChance);
    }
    for (const p of this.getPlayerField()) {
      // TODO: This passes `null` to `applyAbAttrs`
      applyAbAttrs("DoubleBattleChanceAbAttr", { pokemon: p, chance: doubleChance });
    }
    return Math.max(doubleChance.value, 1);
  }

  private rollSoloWildBattlerCount(waveIndex: number): 1 | 2 | 3 {
    const lureCount = Math.min(this.getModifiers(DoubleBattleChanceBoosterModifier).length, 3);
    // Roll triples first; the double odds are conditional on that roll failing.
    const tripleChance = (waveIndex % 10 === 0 ? [128, 32, 8, 2] : [32, 8, 2, 1])[lureCount];
    if (randSeedInt(tripleChance) === 0) {
      return 3;
    }
    return randSeedInt(this.getDoubleBattleChance(waveIndex, true)) === 0 ? 2 : 1;
  }

  isNewBiome(currentBattle = this.currentBattle) {
    if (this.seasonalEncounters.tower && this.arena.biomeId === BiomeId.POKEMON_TOWER) {
      return this.seasonalEncounters.tower.floor <= 1;
    }
    if (isUnownCrystalBossRushWave(currentBattle.waveIndex, this.gameMode.modeId)) {
      return true;
    }

    const isWaveIndexMultipleOfTen = !(currentBattle.waveIndex % 10);
    const isEndlessOrDaily = this.gameMode.hasShortBiomes || this.gameMode.isDaily;
    const isEndlessFifthWave = this.gameMode.hasShortBiomes && currentBattle.waveIndex % 5 === 0;
    const isWaveIndexMultipleOfFiftyMinusOne = currentBattle.waveIndex % 50 === 49;
    return isWaveIndexMultipleOfTen || isEndlessFifthWave || (isEndlessOrDaily && isWaveIndexMultipleOfFiftyMinusOne);
  }

  /**
   * Create and initialize a new battle.
   * @param fromSession - The {@linkcode SessionSaveData} being used to seed the battle. \
   *   Should be omitted if not loading an existing save file.
   * @returns The newly created `Battle` instance.
   */
  public newBattle(fromSession?: SessionSaveData): Battle {
    const tower = this.seasonalEncounters.tower;
    const hq = this.mysteryEncounterSaveData.rocketHq;
    if (hq && !fromSession) {
      hq.floor++;
    }
    if (tower && !fromSession) {
      tower.floor++;
      tower.boss = this.getActivePlayerIndexes().every(isReadyForGreatHaunt);
    }
    const props = this.getNewBattleProps(fromSession);
    const { waveIndex, mysteryEncounterType } = props;
    const resolved: NewBattleInitialProps = { waveIndex, mysteryEncounterType };

    // TODO: This _should_ be safe to move elsewhere but idk
    this.resetSeed(waveIndex);

    // Set attributes of the `resolved` object based on the type of battle being created.
    if (fromSession) {
      this.handleSavedBattle(resolved, props);
      if (resolved.battleType === BattleType.MYSTERY_ENCOUNTER && resolved.mysteryEncounterType == null) {
        // Older checkpoints could omit the type before the encounter finished initializing.
        resolved.mysteryEncounterType = this.mysteryEncounterSaveData.encounteredEvents
          .findLast(event => event.waveIndex === waveIndex)?.type ?? this.rollMysteryEncounterType(waveIndex);
        if (resolved.mysteryEncounterType == null) {
          resolved.battleType = BattleType.WILD;
        }
      }
    } else if (hq) {
      const trainerType = hq.floor === ROCKET_HQ_FLOORS ? TrainerType.GIOVANNI
        : hq.floor === ROCKET_HQ_FLOORS - 1 ? randSeedItem(ROCKET_HQ_EXECUTIVES)
        : this.arena.randomTrainerType(waveIndex);
      resolved.battleType = BattleType.TRAINER;
      resolved.trainer = this.generateNewBattleTrainer(waveIndex, trainerType);
      this.field.add(resolved.trainer);
    } else if (tower) {
      const players = this.getActivePlayerIndexes().length;
      if (!tower.boss && rollTowerTrainerEncounter()) {
        const types = this.getActivePlayerIndexes().map(() => this.arena.randomTrainerType(waveIndex));
        const trainer = new Trainer(types[0], TrainerVariant.DEFAULT, 0, undefined, undefined, trainerConfigs[types[0]],
          types[1], TrainerVariant.DEFAULT, types[1] === undefined ? undefined : trainerConfigs[types[1]],
          types[2], TrainerVariant.DEFAULT, types[2] === undefined ? undefined : trainerConfigs[types[2]]);
        trainer.haunted = true;
        resolved.trainer = trainer;
        resolved.battleType = BattleType.TRAINER;
        this.field.add(trainer);
      } else {
        resolved.battleType = BattleType.WILD;
      }
      resolved.double = players > 1;
    } else if (this.gameMode.isFixedBattle(waveIndex)) {
      this.handleFixedBattle(resolved);
    } else {
      this.handleNonFixedBattle(resolved);
    }

    if (resolved.battleType == null) {
      throw new Error(
        "BattleScene.newBattle lacked battle type information inside new battle config!\nData:\n"
          + JSON.stringify(resolved),
      );
    }
    if (!fromSession) {
      this.tryRollHorde(resolved);
    }
    resolved.double = this.checkIsDouble(resolved as NewBattleConstructedProps);

    const lastBattle: Battle | null = this.currentBattle;
    const maxExpLevel = this.getMaxExpLevel();

    this.lastEnemyTrainer = lastBattle?.trainer ?? null;
    this.lastMysteryEncounter = lastBattle?.mysteryEncounter;

    // TODO: Is this even needed?
    if (lastBattle?.double && !resolved.double) {
      this.phaseManager.tryRemovePhase("SwitchPhase");
      // TODO: We already do this later in the function
      for (const p of this.getPlayerField()) {
        p.lapseTag(BattlerTagType.COMMANDED);
      }
    }

    this.executeWithSeedOffset(
      () => {
        // NB: Type assertion is fine as resolved should always be populated at this point
        this.currentBattle = new Battle(this.gameMode, resolved as NewBattleResolvedProps);
      },
      waveIndex << 3, // TODO: Why use this specific bitshift?
      this.waveSeed,
    );
    this.currentBattle.rocketHqFloor = hq?.floor;
    this.currentBattle.incrementTurn();
    if (fromSession?.greatHauntState) {
      this.currentBattle.greatHauntState = fromSession.greatHauntState;
    } else if (!fromSession && tower?.boss) {
      this.currentBattle.greatHauntState = { stage: "ghost", fallen: [], forcedFaintIds: [] };
      this.currentBattle.enemyLevels = this.currentBattle.enemyLevels?.slice(0, 1);
    }
    if (!fromSession && !tower && !hq) {
      this.grantComputerPartnerCloneBallAllowance();
    }

    if (!fromSession?.waveIndex && lastBattle) {
      this.doPostBattleCleanup(lastBattle, maxExpLevel);
    }
    return this.currentBattle;
  }

  /**
   * Helper function to {@linkcode BattleScene.newBattle | newBattle} to initialize variables
   * with defaults if no session data is provided.
   * @param fromSession - The session data being used to initialize the battle
   * @returns The new battle props
   */
  // TODO: If or when the `resetSeed` call is (re)moved from `newBattle`, move this inline into `handleSavedBattle`
  private getNewBattleProps(fromSession?: SessionSaveData): NewBattleSavedProps {
    if (fromSession == null) {
      return {
        battleType: BattleType.WILD,
        // Don't increment wave index when computing starting wave
        waveIndex:
          this.mysteryEncounterSaveData.rocketHq?.entryWave ?? this.seasonalEncounters.tower?.returnWave ?? (this.currentBattle == null
            ? (activeOverrides.STARTING_WAVE_OVERRIDE ?? STARTING_WAVE)
            : this.currentBattle.waveIndex + 1),
      };
    }

    const { waveIndex, battleType, trainer: trainerData, mysteryEncounterType: sessionMEType } = fromSession;
    // TODO: Remove fallback once we stop using `-1` as a default value for session data fields (which wastes space)
    const mysteryEncounterType = sessionMEType === -1 ? undefined : sessionMEType;

    let fixedDouble: boolean;
    // make sure illegal battle types don't occur due to save data corruption (e.g. from enum shifting)
    if (
      trainerData?.variant === TrainerVariant.DOUBLE
      && !trainerConfigs[trainerData.trainerType].hasDouble
      && !trainerConfigs[trainerData.trainerType].doubleOnly
      && trainerData.partnerTrainerType == null
    ) {
      trainerData.variant = TrainerVariant.DEFAULT;
      fixedDouble = false;
    } else if (
      trainerData
      && trainerData.variant !== TrainerVariant.DOUBLE
      && trainerConfigs[trainerData.trainerType].doubleOnly
    ) {
      trainerData.variant = TrainerVariant.DOUBLE;
      fixedDouble = true;
    }

    switch (battleType) {
      case BattleType.WILD:
        fixedDouble = (fromSession.wildBattlerCount ?? fromSession.enemyParty.length) > 1;
        break;
      case BattleType.TRAINER: {
        const config = trainerConfigs[trainerData.trainerType];
        fixedDouble =
          config.doubleOnly
          || (config.hasDouble && trainerData.variant === TrainerVariant.DOUBLE)
          || (trainerData.partnerTrainerType != null && trainerData.variant === TrainerVariant.DOUBLE);
        break;
      }
      case BattleType.MYSTERY_ENCOUNTER:
        fixedDouble = false;
        break;
    }

    return {
      battleType,
      mysteryEncounterType,
      waveIndex,
      trainerData,
      double: fixedDouble,
      wildBattlerCount: fromSession.wildBattlerCount,
      horde: fromSession.horde,
    } satisfies NewBattleSavedProps;
  }

  /**
   * Sub-method of {@linkcode newBattle} that handles fixed trainer battles.
   * @param resolved - The object to modify
   */
  private handleFixedBattle(resolved: NewBattleInitialProps): void {
    const { waveIndex } = resolved;
    // Bang is justified as this code is only called when `isFixedBattle` is true
    const battleConfig = this.gameMode.getFixedBattle(waveIndex)!;
    resolved.double = battleConfig.double;
    resolved.battleType = battleConfig.battleType;

    // `!` tells TS this will always be defined; necessary due to block scoping from using `executeWithSeedOffset`
    let trainer!: Trainer;
    this.executeWithSeedOffset(
      () => {
        trainer = battleConfig.getTrainer();
      },
      // TODO: This is only used to ensure evil team leaders get pre-generated as the same team, which is EXTREMELY susceptible to internal RNG changes
      // Instead, the save data can store the evil team/gym leader preset used upon run creation
      (battleConfig.seedOffsetWaveIndex || waveIndex) << 8,
    );
    this.field.add(trainer);
    resolved.trainer = trainer;
  }

  /**
   * Sub-method of {@linkcode newBattle} that handles loading existing saved battles.
   * @param resolved - The object to modify
   * @param props - The {@linkcode NewBattleSavedProps} created from the save data
   */
  private handleSavedBattle(resolved: NewBattleInitialProps, props: NewBattleSavedProps): void {
    resolved.battleType = props.battleType;
    resolved.double = props.double;
    resolved.wildBattlerCount = props.wildBattlerCount;
    resolved.horde = props.horde;
    resolved.trainer = props.trainerData?.toTrainer();
    if (resolved.trainer) {
      this.field.add(resolved.trainer);
    }
  }

  /**
   * Sub-method of {@linkcode newBattle} that handles generating a new battle from scratch.
   * @param resolved - The object to modify properties of
   */
  private handleNonFixedBattle(resolved: NewBattleInitialProps): void {
    const { waveIndex } = resolved;
    const shouldSpawnMollyHaleCrystalEncounter = this.shouldSpawnMollyHaleCrystalEncounter(waveIndex);
    const forcedHaunting = activeOverrides.STARTING_HAUNTED_TRAINER_OVERRIDE
      && waveIndex === (activeOverrides.STARTING_WAVE_OVERRIDE ?? STARTING_WAVE)
      && !shouldSpawnMollyHaleCrystalEncounter;

    resolved.battleType =
      shouldSpawnMollyHaleCrystalEncounter
        ? BattleType.TRAINER
        : isUnownCrystalGauntletWave(waveIndex, this.gameMode.modeId)
        ? BattleType.WILD
        : !this.gameMode.hasTrainers || activeOverrides.DISABLE_STANDARD_TRAINERS_OVERRIDE
        ? BattleType.WILD
        : (activeOverrides.BATTLE_TYPE_OVERRIDE
          ?? (this.gameMode.isWaveTrainer(waveIndex) ? BattleType.TRAINER : BattleType.WILD));

    if (this.isDebugForcedMysteryEncounterWave(BattleType.WILD, waveIndex)) {
      resolved.battleType = BattleType.WILD;
    }

    // Check for mystery encounter
    // Can only occur in place of a standard (non-boss) wild battle, waves 10-180
    // NB: battle type checks are offloaded to `isWaveMysteryEncounter`
    // TODO: This means MEs can generate when the override is set to `BattleType.WILD`
    const forcedMysteryEncounterType = this.getForcedMysteryEncounterTypeForWave(resolved.battleType, waveIndex);
    const isMysteryEncounterWave =
      !forcedHaunting
      && (!this.twoPlayerMode || this.getMultiplayerMysteryEncounterAllowlist().length > 0)
      && !activeOverrides.BATTLE_TYPE_OVERRIDE
      && (forcedMysteryEncounterType != null || this.isWaveMysteryEncounter(resolved.battleType, waveIndex));

    if (isMysteryEncounterWave || resolved.battleType === BattleType.MYSTERY_ENCOUNTER) {
      const type = this.rollMysteryEncounterType(waveIndex, forcedMysteryEncounterType);
      if (type == null) {
        resolved.battleType = BattleType.WILD;
        return;
      }
      const shouldResetEncounterSpawnChance =
        !this.isScheduledContestHallMysteryEncounterWave(resolved.battleType, waveIndex)
        && !this.isScheduledGtsMalfunctionMysteryEncounterWave(resolved.battleType, waveIndex)
        && !this.isScheduledDejaVuMysteryEncounterWave(resolved.battleType, waveIndex);
      resolved.battleType = BattleType.MYSTERY_ENCOUNTER;
      resolved.mysteryEncounterType = type;
      if (shouldResetEncounterSpawnChance) {
        // Reset to base spawn weight
        this.mysteryEncounterSaveData.encounterSpawnChance = BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT;
      }
      return;
    }

    const haunted = forcedHaunting || (!shouldSpawnMollyHaleCrystalEncounter && this.rollHauntingEncounter(waveIndex));
    const jolly = !haunted && !shouldSpawnMollyHaleCrystalEncounter && this.rollJollyEncounter(waveIndex);
    if (haunted || jolly) {
      resolved.battleType = BattleType.TRAINER;
    }

    if (resolved.battleType !== BattleType.TRAINER) {
      return;
    }

    const trainer = shouldSpawnMollyHaleCrystalEncounter
      ? this.generateMollyHaleCrystalEncounterTrainer()
      : jolly && !this.seasonalEncounters.winter.resolved
        ? this.generateNewBattleTrainer(waveIndex, TrainerType.ROCKET_GRUNT)
        : this.generateNewBattleTrainer(waveIndex);
    trainer.haunted = haunted;
    trainer.jolly = jolly;
    trainer.jollyRocket = jolly && !this.seasonalEncounters.winter.resolved;
    this.field.add(trainer);
    resolved.trainer = trainer;
  }

  private isSeasonalEncounterEligible(waveIndex: number): boolean {
    if (
      !this.gameMode.hasTrainers
      || this.gameMode.isDaily
      || waveIndex <= 10
      || this.gameMode.isBoss(waveIndex)
      || this.gameMode.isFixedBattle(waveIndex)
      || this.gameMode.isWaveFinal(waveIndex)
      || this.arena.biomeId === BiomeId.END
      || this.arena.biomeId === BiomeId.ROCKET_HQ
      || this.arena.biomeId === BiomeId.POKEMON_TOWER
      || activeOverrides.BATTLE_TYPE_OVERRIDE !== null
      || activeOverrides.DISABLE_STANDARD_TRAINERS_OVERRIDE
      || activeOverrides.RANDOM_TRAINER_OVERRIDE !== null
    ) {
      return false;
    }
    return true;
  }

  private rollJollyEncounter(waveIndex: number): boolean {
    if (!this.isSeasonalEncounterEligible(waveIndex)) return false;
    let jolly = false;
    this.executeWithSeedOffset(() => {
      jolly = this.seasonalEncounters.winter.roll(waveIndex, () => randSeedInt(100));
    }, waveIndex * 3000 + 211);
    return jolly;
  }

  private rollHauntingEncounter(waveIndex: number): boolean {
    if (!this.isSeasonalEncounterEligible(waveIndex)) return false;
    let haunted = false;
    this.executeWithSeedOffset(
      () => {
        const chance = activeOverrides.HAUNTED_ENCOUNTER_CHANCE_OVERRIDE;
        haunted = chance === null
          ? this.seasonalEncounters.roll(waveIndex, () => randSeedInt(100))
          : !this.seasonalEncounters.hauntingsResolved && randSeedInt(100) < Math.max(0, Math.min(chance, 100));
      },
      waveIndex * 3000 + 137,
    );
    return haunted;
  }

  private shouldSpawnMollyHaleCrystalEncounter(waveIndex: number): boolean {
    return (
      isUnownCrystalBossRushWave(waveIndex, this.gameMode.modeId)
      && !this.unownCrystalMollyAppeared
      && randSeedInt(MOLLY_HALE_CRYSTAL_ENCOUNTER_CHANCE) === 0
    );
  }

  private generateMollyHaleCrystalEncounterTrainer(): Trainer {
    this.unownCrystalMollyAppeared = true;
    return new Trainer(TrainerType.MOLLY_HALE, TrainerVariant.DEFAULT);
  }

  /**
   * Helper function to randomly determine the attributes of a newly generated trainer.
   * @param waveIndex - The wave number being generated
   * @returns The generated trainer.
   */
  private generateNewBattleTrainer(
    waveIndex: number,
    trainerType = activeOverrides.RANDOM_TRAINER_OVERRIDE?.trainerType ?? this.arena.randomTrainerType(waveIndex),
  ): Trainer {
    const config = trainerConfigs[trainerType];

    let doubleTrainer: boolean;
    const shouldUseMultiplayerTrainerPartners =
      this.twoPlayerMode
      && (!this.twoPlayerEnemyPlayerMode || this.multiplayerPlayerCount > 1);
    if (config.doubleOnly) {
      doubleTrainer = true;
    } else if (
      shouldUseMultiplayerTrainerPartners
      && this.twoPlayerPartySize === 6
      && config.hasDouble
      && config.trainerTypeDouble
    ) {
      doubleTrainer = true;
    } else if (
      // Add a check that special trainers can't be double except for tate and liza - they should use the normal double chance
      // TODO: Review this
      !config.hasDouble
      || (config.trainerTypeDouble && ![TrainerType.TATE, TrainerType.LIZA].includes(trainerType))
    ) {
      doubleTrainer = false;
    } else {
      doubleTrainer = randSeedInt(this.getDoubleBattleChance(waveIndex)) === 0;
    }

    const overrideVariant = doubleTrainer
      ? TrainerVariant.DOUBLE
      : activeOverrides.RANDOM_TRAINER_OVERRIDE?.trainerVariant;
    const variant = overrideVariant ?? (randSeedInt(2) ? TrainerVariant.FEMALE : TrainerVariant.DEFAULT);

    return new Trainer(trainerType, variant);
  }

  /** Roll the separate horde chance before deciding the ordinary wild encounter size. */
  private tryRollHorde(props: NewBattleInitialProps): void {
    const { waveIndex } = props;
    if (props.battleType !== BattleType.WILD || props.double != null || this.twoPlayerVsMode
      || waveIndex < HORDE_MIN_WAVE || this.seasonalEncounters.tower
      || this.gameMode.isFixedBattle(waveIndex) || this.gameMode.isBoss(waveIndex)
      || this.gameMode.isWaveFinal(waveIndex) || this.gameMode.isEndlessBoss(waveIndex)
      || isUnownCrystalGauntletWave(waveIndex, this.gameMode.modeId)
      || this.arena.biomeId === BiomeId.END || this.arena.biomeId === BiomeId.ROCKET_HQ
      || this.arena.biomeId === BiomeId.POKEMON_TOWER || activeOverrides.BATTLE_STYLE_OVERRIDE != null) {
      return;
    }
    const teams = this.getActivePlayerIndexes().length;
    const chance = getHordeChanceDenominator(teams, this.getModifiers(DoubleBattleChanceBoosterModifier).length);
    const chanceOverride = activeOverrides.HORDE_ENCOUNTER_CHANCE_OVERRIDE;
    // An independent stream keeps ordinary encounter rolls unchanged when the horde roll misses.
    this.executeWithSeedOffset(() => {
      const rolledHorde = chanceOverride == null
        ? randSeedInt(chance) === 0
        : randSeedInt(100) < Math.max(0, Math.min(100, chanceOverride));
      if (rolledHorde) {
        const owners = this.twoPlayerMode ? this.fieldSlotOwners.slice(0, teams) : [0 as PlayerIndex];
        const slots = owners.flatMap((owner, slot) => this.hasPlayerUsablePokemonOrEonFlute(owner) ? [slot] : []);
        if (slots.length) {
          props.horde = createHordeBattleState(slots);
        }
      }
    }, waveIndex * 3000 + 193);
  }

  /** Determine whether either side needs more than one field slot. */
  private checkIsDouble(props: NewBattleConstructedProps): boolean {
    if (props.horde) {
      return true;
    }
    if (this.seasonalEncounters.tower) {
      return this.getActivePlayerIndexes().length > 1;
    }
    const { double: forcedDouble, battleType, waveIndex, trainer } = props;
    if (this.twoPlayerMode && (!this.twoPlayerEnemyPlayerMode || this.multiplayerPlayerCount > 1)) {
      if (isUnownRealFinalBossWave(waveIndex, this.gameMode.modeId)) {
        return battleType !== BattleType.MYSTERY_ENCOUNTER;
      }

      return (
        battleType !== BattleType.MYSTERY_ENCOUNTER
        && !(this.gameMode.isClassic && this.gameMode.isWaveFinal(waveIndex))
      );
    }

    if (!this.twoPlayerMode && battleType === BattleType.WILD && activeOverrides.BATTLE_STYLE_OVERRIDE === "triple") {
      props.wildBattlerCount = 3;
      return true;
    }

    // TODO: enforce using the proper override depending on whether it's a trainer or a wild battle
    const doubleBattleOverride = this.doCheckDoubleOverride(waveIndex);
    if (doubleBattleOverride != null) {
      props.wildBattlerCount = undefined;
      return doubleBattleOverride;
    }

    // Edge cases
    if (
      this.gameMode.isWaveFinal(waveIndex) // Endless bosses and classic mode finales are never double battles
      || isUnownRealFinalBossWave(waveIndex, this.gameMode.modeId)
      || this.gameMode.isEndlessBoss(waveIndex)
      || battleType === BattleType.MYSTERY_ENCOUNTER // MEs are never double battles
    ) {
      return false;
    }

    if (forcedDouble != null) {
      return forcedDouble;
    }

    // Standard wild battle chance
    // TODO: Rework the calcs here - this is weird
    if (battleType === BattleType.WILD) {
      if (!this.twoPlayerMode) {
        props.wildBattlerCount = this.rollSoloWildBattlerCount(waveIndex);
        return props.wildBattlerCount > 1;
      }
      return randSeedInt(this.getDoubleBattleChance(waveIndex)) === 0;
    }
    return trainer?.variant === TrainerVariant.DOUBLE;
  }

  /**
   * Check the double battle override for the current wave.
   * @param waveIndex - The wave number of the newly generated wave
   * @returns Whether the wave should be forced into being a double battle.
   * Returns `undefined` if the override is `null`.
   */
  private doCheckDoubleOverride(waveIndex: number): boolean | undefined {
    switch (activeOverrides.BATTLE_STYLE_OVERRIDE) {
      case "triple":
        // Handled for solo wild encounters by checkIsDouble.
        return;
      case "double":
        return true;
      case "single":
        return false;
      case "even-doubles":
        return waveIndex % 2 === 0;
      case "odd-doubles":
        return waveIndex % 2 === 1;
      default:
        activeOverrides.BATTLE_STYLE_OVERRIDE satisfies null;
        return;
    }
  }

  // TODO: Split this up and move it to a "post battle phase"
  private doPostBattleCleanup(lastBattle: Battle, maxExpLevel: number): void {
    const hqFloor = this.currentBattle.rocketHqFloor;
    const isNewBiome = hqFloor
      ? hqFloor === 1
      : lastBattle.rocketHqFloor === ROCKET_HQ_FLOORS || this.isNewBiome(lastBattle);
    /** Whether to reset and recall pokemon */
    const resetArenaState =
      isNewBiome
      || lastBattle.mysteryEncounterBattleStarted
      || [BattleType.TRAINER, BattleType.MYSTERY_ENCOUNTER].includes(this.currentBattle.battleType)
      || this.currentBattle.isClassicFinalBoss;

    for (const enemyPokemon of this.getEnemyParty()) {
      enemyPokemon.destroy();
    }

    if (!hqFloor) {
      this.trySpreadPokerus();
    }
    if (!hqFloor && !isNewBiome && this.currentBattle.waveIndex % 10 === 5) {
      this.arena.updatePoolsForTimeOfDay();
    }

    // Use the previous slot count so shrinking encounters still recall every outgoing Pokemon.
    const playerField =
      this.twoPlayerEnemyPlayerMode && this.multiplayerPlayerCount === 1
        ? this.getPlayerParty(0).slice(0, lastBattle.getPlayerBattlerCount())
        : this.twoPlayerMode
          ? this.getPlayerField()
          : this.getPlayerParty().slice(0, lastBattle.getPlayerBattlerCount());
    if (!resetArenaState && (lastBattle.horde || this.currentBattle.horde
      || lastBattle.getPlayerBattlerCount() !== this.currentBattle.getPlayerBattlerCount())) {
      for (let i = this.currentBattle.getPlayerBattlerCount(); i < playerField.length; i++) {
        if (playerField[i].isOnField()) {
          this.phaseManager.pushNew("ReturnPhase", i);
        }
      }
      this.phaseManager.pushNew("ToggleDoublePositionPhase", this.getBattleFieldSlotCount() > 1,
        lastBattle.horde?.playerCount ?? lastBattle.getPlayerBattlerCount());
    }
    if (resetArenaState) {
      this.arena.resetArenaEffects();

      playerField.forEach((pokemon, index) => {
        pokemon.lapseTag(BattlerTagType.COMMANDED);
        const eonFluteGuestOwner = this.getEonFluteGuestOwner(pokemon);
        if (eonFluteGuestOwner !== undefined) {
          if (pokemon.isOnField()) {
            this.phaseManager.pushNew("EonFluteDismissPhase", eonFluteGuestOwner, false, false);
          }
          return;
        }
        if (pokemon.isOnField()) {
          this.phaseManager.pushNew("ReturnPhase", index);
        }
      });

      for (const pokemon of this.getActivePlayerIndexes().flatMap(owner => this.getPlayerParty(owner))) {
        pokemon.resetBattleAndWaveData();
        pokemon.resetTera();
        applyAbAttrs("PostBattleInitAbAttr", { pokemon });
        // Terapagos resets tera on each fight
        if (pokemon.hasSpecies(SpeciesId.TERAPAGOS)) {
          this.arena.resetPlayerTerasUsed(this.getPlayerIndexForPokemon(pokemon) ?? 0);
        }
      }
      for (const pokemon of this.getEonFluteGuests()) {
        pokemon.resetBattleAndWaveData();
        pokemon.resetTera();
      }

      if (!this.trainer.visible) {
        this.phaseManager.pushNew("ShowTrainerPhase");
      }
    }

    for (const pokemon of this.getActivePlayerIndexes().flatMap(owner => this.getPlayerParty(owner))) {
      this.triggerPokemonFormChange(pokemon, SpeciesFormChangeTimeOfDayTrigger);
    }

    if ((hqFloor || !this.gameMode.hasRandomBiomes) && !isNewBiome) {
      this.phaseManager.pushNew("NextEncounterPhase");
    } else {
      this.phaseManager.pushNew("NewBiomeEncounterPhase");

      const newMaxExpLevel = this.getMaxExpLevel();
      if (newMaxExpLevel > maxExpLevel) {
        this.phaseManager.pushNew("LevelCapPhase");
      }
    }
  }

  newArena(biome: BiomeId, playerFaints = 0, preserveZMoveRecharge = false): Arena {
    const playerZMoveReadyWaveByPlayer = preserveZMoveRecharge ? this.arena?.playerZMoveReadyWaveByPlayer : undefined;
    const playerWhiteHerbReadyWaveByPlayer = preserveZMoveRecharge ? this.arena?.playerWhiteHerbReadyWaveByPlayer : undefined;
    const playerHeldItemReadyWaves = preserveZMoveRecharge ? this.arena?.playerHeldItemReadyWaves : undefined;
    this.arena = new Arena(biome, playerFaints);
    this.arena.restorePlayerZMoveReadyWaves(playerZMoveReadyWaveByPlayer);
    this.arena.restorePlayerWhiteHerbReadyWaves(playerWhiteHerbReadyWaveByPlayer);
    this.arena.restorePlayerHeldItemReadyWaves(playerHeldItemReadyWaves);
    this.eventTarget.dispatchEvent(new NewArenaEvent());

    this.arenaBg.pipelineData = {
      terrainColorRatio: this.arena.bgTerrainColorRatioForBiome,
    };

    return this.arena;
  }
  


  /**
   * Loads the visual assets for a given biome, including background, arena layers, and props. \
   * If the assets are already in the texture cache, it resolves immediately.
   * @param biome - The {@linkcode BiomeId} of the biome to load assets for
   * @returns A promise that resolves when the assets have finished loading
   */
  public async loadBiomeAssets(biome: BiomeId): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<void>();
    const btKey = getBiomeAssetKey(biome);

    const isBaseAnimated = btKey === "end";
    const baseAKey = `${btKey}_a`;
    const baseBKey = `${btKey}_b`;
    let queuedAssets = 0;

    const loadMissingImage = (key: string): void => {
      if (!this.textures.exists(key)) {
        queuedAssets++;
        this.loadImage(key, "arenas");
      }
    };

    const loadMissingAtlas = (key: string): void => {
      if (!this.textures.exists(key)) {
        queuedAssets++;
        this.loadAtlas(key, "arenas");
      }
    };

    loadMissingImage(`${btKey}_bg`);

    if (isBaseAnimated) {
      loadMissingAtlas(baseAKey);
      loadMissingAtlas(baseBKey);
    } else {
      loadMissingImage(baseAKey);
      loadMissingImage(baseBKey);
    }

    if (getBiomeHasProps(biome)) {
      for (let p = 1; p <= getBiomePropCount(biome); p++) {
        const isPropAnimated = p === 3 && ["power_plant", "end"].includes(btKey);
        const propKey = `${btKey}_b_${p}`;
        if (isPropAnimated) {
          loadMissingAtlas(propKey);
        } else {
          loadMissingImage(propKey);
        }
      }
    }

    if (queuedAssets === 0) {
      resolve();
      return promise;
    }

    this.load.once(Phaser.Loader.Events.COMPLETE, resolve);
    this.load.start();

    return promise;
  }

  /**
   * Clears the visual assets for a given biome from the texture cache to free up memory. \
   * The "TOWN" biome is exempt from clearing as it is the base biome.
   * @param biome - The {@linkcode BiomeId} of the biome to clear assets for
   */
  public clearBiomeAssets(biome: BiomeId): void {
    const btKey = getBiomeAssetKey(biome);

    // Don't clear TOWN — it's the starting biome
    if (biome === BiomeId.TOWN) {
      return;
    }

    if (this.arena && this.arena.biomeId !== biome && getBiomeAssetKey(this.arena.biomeId) === btKey) {
      return;
    }

    const keysToClear = [`${btKey}_bg`, `${btKey}_a`, `${btKey}_b`];

    if (getBiomeHasProps(biome)) {
      for (let p = 1; p <= getBiomePropCount(biome); p++) {
        keysToClear.push(`${btKey}_b_${p}`);
      }
    }

    for (const key of keysToClear) {
      if (this.textures.exists(key)) {
        this.textures.remove(key);
      }
    }
  }
  updateFieldScale(): Promise<void> {
    return new Promise(resolve => {
      const fieldScale =
        Math.floor(
          Math.pow(
            1
              / this.getField(true)
                .map(p => p.getFieldScaleReference())
                .reduce((highestScale: number, scale: number) => (highestScale = Math.max(scale, highestScale)), 0),
            0.7,
          ) * 40,
        ) / 40;
      this.setFieldScale(fieldScale).then(() => resolve());
    });
  }

  updateFieldDepthOrder(): void {
    const unownFinalBossId = isUnownRealFinalBossWave(this.currentBattle.waveIndex, this.gameMode.modeId)
      ? this.currentBattle.unownFinalBossState?.bossPokemonId
      : undefined;
    const positionOrder = (pokemon: Pokemon): number => {
      if (this.currentBattle.horde && pokemon.isEnemy()) {
        return HORDE_ENEMY_SPRITE_OFFSETS[pokemon.fieldPosition][1];
      }
      if (pokemon.id === unownFinalBossId) {
        return -1;
      }

      switch (pokemon.fieldPosition) {
        case FieldPosition.CENTER:
          return 2;
        case FieldPosition.RIGHT:
          return 1;
        case FieldPosition.LEFT:
        default:
          return 0;
      }
    };
    const sortByPosition = (a: Pokemon, b: Pokemon): number => positionOrder(a) - positionOrder(b);
    const bringToTopIfPresent = (pokemon: Pokemon): void => {
      if (this.field.getIndex(pokemon) > -1) {
        this.field.bringToTop(pokemon);
      }
    };

    for (const pokemon of [...this.getEnemyField(true)].sort(sortByPosition)) {
      bringToTopIfPresent(pokemon);
    }
    for (const pokemon of [...this.getPlayerField(true)].sort(sortByPosition)) {
      bringToTopIfPresent(pokemon);
    }
  }

  setFieldScale(scale: number, instant = false): Promise<void> {
    return new Promise(resolve => {
      scale *= 6;
      if (this.field.scale === scale) {
        return resolve();
      }

      const defaultWidth = this.arenaBg.width * 6;
      const defaultHeight = 132 * 6;
      const scaledWidth = this.arenaBg.width * scale;
      const scaledHeight = 132 * scale;

      this.tweens.add({
        targets: this.field,
        scale,
        x: (defaultWidth - scaledWidth) / 2,
        y: defaultHeight - scaledHeight,
        duration: instant ? 0 : fixedInt(Math.abs(this.field.scale - scale) * 200),
        ease: "Sine.easeInOut",
        onComplete: () => resolve(),
      });
    });
  }

  // TODO: break this up
  public getSpeciesFormIndex(species: PokemonSpecies, gender?: Gender, nature?: Nature, ignoreArena = false): number {
    if (species.forms == null) {
      console.warn(`Form data missing for ${species.name}!\n`, species);
      return 0;
    }
    if (species.forms.length === 0) {
      return 0;
    }

    const isEggPhase =
      this.phaseManager.getCurrentPhase().is("EggLapsePhase")
      || this.phaseManager.getCurrentPhase().is("EggHatchPhase");

    const isTrainerBattle = this.currentBattle?.battleType === BattleType.TRAINER;

    // Give trainers with specialty types an appropriately-typed form for Wormadam, Rotom, Arceus, Oricorio, Silvally, or Paldean Tauros.
    if (!isEggPhase && isTrainerBattle && this.currentBattle.trainer?.config.hasSpecialtyType()) {
      if (species.speciesId === SpeciesId.WORMADAM) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.GROUND:
            return 1; // Sandy Cloak
          case PokemonType.STEEL:
            return 2; // Trash Cloak
          case PokemonType.GRASS:
            return 0; // Plant Cloak
        }
      }
      if (species.speciesId === SpeciesId.ROTOM) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.FLYING:
            return 4; // Fan Rotom
          case PokemonType.GHOST:
            return 0; // Lightbulb Rotom
          case PokemonType.FIRE:
            return 1; // Heat Rotom
          case PokemonType.WATER:
            return 2; // Wash Rotom
          case PokemonType.GRASS:
            return 5; // Mow Rotom
          case PokemonType.ICE:
            return 3; // Frost Rotom
        }
      }
      if (species.speciesId === SpeciesId.ORICORIO) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.GHOST:
            return 3; // Sensu Style
          case PokemonType.FIRE:
            return 0; // Baile Style
          case PokemonType.ELECTRIC:
            return 1; // Pom-Pom Style
          case PokemonType.PSYCHIC:
            return 2; // Pa'u Style
        }
      }
      if (species.speciesId === SpeciesId.PALDEA_TAUROS) {
        switch (this.currentBattle.trainer.config.specialtyType) {
          case PokemonType.FIRE:
            return 1; // Blaze Breed
          case PokemonType.WATER:
            return 2; // Aqua Breed
        }
      }
      if (species.speciesId === SpeciesId.SILVALLY || species.speciesId === SpeciesId.ARCEUS) {
        // Would probably never happen, but might as well
        return this.currentBattle.trainer.config.specialtyType;
      }
    }

    switch (species.speciesId) {
      case SpeciesId.UNOWN:
        return randSeedInt(28); // A-Z, ! and ?; Schooling is an Alph Wall transformation.
      case SpeciesId.MAGEARNA:
        return randSeedInt(2); // Normal and Original Color; both Mega forms require Magearnite.
      case SpeciesId.SHELLOS:
      case SpeciesId.GASTRODON:
      case SpeciesId.ROTOM:
      case SpeciesId.BASCULIN:
      case SpeciesId.DEERLING:
      case SpeciesId.SAWSBUCK:
      case SpeciesId.SCATTERBUG:
      case SpeciesId.SPEWPA:
      case SpeciesId.VIVILLON:
      case SpeciesId.FLABEBE:
      case SpeciesId.FLOETTE:
      case SpeciesId.FLORGES:
      case SpeciesId.FURFROU:
      case SpeciesId.PUMPKABOO:
      case SpeciesId.GOURGEIST:
      case SpeciesId.ORICORIO:
      case SpeciesId.ZARUDE:
      case SpeciesId.SQUAWKABILLY:
      case SpeciesId.PALDEA_TAUROS:
        return randSeedInt(species.forms.length);
      case SpeciesId.TATSUGIRI:
        return randSeedInt(3);
      case SpeciesId.SINISTEA:
      case SpeciesId.POLTEAGEIST:
      case SpeciesId.MAUSHOLD:
      case SpeciesId.DUDUNSPARCE:
      case SpeciesId.POLTCHAGEIST:
      case SpeciesId.SINISTCHA:
        return randSeedInt(16) ? 0 : 1;
      case SpeciesId.PICHU:
        return randSeedInt(8) ? 0 : 1;
      case SpeciesId.PIKACHU:
        if (isTrainerBattle && this.currentBattle?.waveIndex < 30) {
          return 0; // Ban Cosplay and Partner Pika from Trainers before wave 30
        }
        return randSeedInt(8);
      case SpeciesId.EEVEE:
        if (isTrainerBattle && this.currentBattle?.waveIndex < 30 && !isEggPhase) {
          return 0; // No Partner Eevee for Wave 12 Preschoolers
        }
        return randSeedInt(2);
      case SpeciesId.FROAKIE:
      case SpeciesId.FROGADIER:
      case SpeciesId.GRENINJA:
        if (isTrainerBattle && !isEggPhase) {
          return 0; // Don't give trainers Battle Bond Greninja, Froakie or Frogadier
        }
        return randSeedInt(2);
      case SpeciesId.URSHIFU:
        return randSeedInt(2);
      case SpeciesId.ZYGARDE:
        return randSeedInt(4);
      case SpeciesId.MINIOR:
        return randSeedInt(7);
      case SpeciesId.ALCREMIE:
        return randSeedInt(9);
      case SpeciesId.MEOWSTIC:
      case SpeciesId.INDEEDEE:
      case SpeciesId.BASCULEGION:
      case SpeciesId.OINKOLOGNE:
        return gender === Gender.FEMALE ? 1 : 0;
      case SpeciesId.TOXTRICITY: {
        const lowkeyNatures: readonly Nature[] = [
          Nature.LONELY,
          Nature.BOLD,
          Nature.RELAXED,
          Nature.TIMID,
          Nature.SERIOUS,
          Nature.MODEST,
          Nature.MILD,
          Nature.QUIET,
          Nature.BASHFUL,
          Nature.CALM,
          Nature.GENTLE,
          Nature.CAREFUL,
        ];
        if (nature !== undefined && lowkeyNatures.includes(nature)) {
          return 1;
        }
        return 0;
      }
      case SpeciesId.GIMMIGHOUL:
        // In game modes with MEs (currently Classic only),
        // chest form Gimmighoul is only allowed to appear in the Mysterious Chest Encounter
        if (this.gameMode.hasMysteryEncounters && !isEggPhase) {
          return 1; // Wandering form
        }
        return randSeedInt(species.forms.length);
      case SpeciesId.BURMY:
      case SpeciesId.WORMADAM:
        if (ignoreArena) {
          return randSeedInt(species.forms.length);
        }
        switch (this.arena.biomeId) {
          case BiomeId.BEACH:
            return 1;
          case BiomeId.SLUM:
            return 2;
        }
        return 0;
      case SpeciesId.LYCANROC:
        if (ignoreArena) {
          return randSeedInt(species.forms.length);
        }
        switch (this.arena.getTimeOfDay()) {
          case TimeOfDay.DAWN:
          case TimeOfDay.DAY:
            return 0;
          case TimeOfDay.DUSK:
            return 2;
          case TimeOfDay.NIGHT:
            return 1;
        }
        return 0;
    }

    return 0;
  }

  private getGeneratedOffsetGym(): boolean {
    let ret = false;
    this.executeWithSeedOffset(
      () => {
        ret = !randSeedInt(2);
      },
      0,
      this.seed.toString(),
    );
    return ret;
  }

  private getGeneratedWaveCycleOffset(): number {
    let ret = 0;
    this.executeWithSeedOffset(
      () => {
        ret = randSeedInt(8) * 5;
      },
      0,
      this.seed.toString(),
    );
    return ret;
  }

  getEncounterBossSegments(waveIndex: number, level: number, species?: PokemonSpecies, forceBoss = false): number {
    if (activeOverrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE > 1) {
      return activeOverrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE;
    }
    if (activeOverrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE === 1) {
      // The rest of the code expects to be returned 0 and not 1 if the enemy is not a boss
      return 0;
    }

    if (this.gameMode.isDaily && this.gameMode.isWaveFinal(waveIndex)) {
      if (this.gameMode.dailyConfig?.boss?.segments != null) {
        return this.gameMode.dailyConfig.boss.segments;
      }
      return 5;
    }

    let isBoss: boolean | undefined;
    if (
      forceBoss
      || isUnownCrystalBossRushWave(waveIndex, this.gameMode.modeId)
      || isUnownRealFinalBossWave(waveIndex, this.gameMode.modeId)
      || (species && (species.subLegendary || species.legendary || species.mythical))
    ) {
      isBoss = true;
    } else {
      this.executeWithSeedOffset(() => {
        isBoss =
          waveIndex % 10 === 0
          || (this.gameMode.hasRandomBosses
            && randSeedInt(100) < Math.min(Math.max(Math.ceil((waveIndex - 250) / 50), 0) * 2, 30));
      }, waveIndex << 2);
    }
    if (!isBoss) {
      return 0;
    }

    let ret = 2;

    if (level >= 100) {
      ret++;
    }
    if (species && species.baseTotal >= 670) {
      ret++;
    }
    ret += Math.floor(waveIndex / 250);

    return ret;
  }

  trySpreadPokerus(): void {
    const party = this.getPlayerParty();
    const infectedIndexes: number[] = [];
    const spread = (index: number, spreadTo: number) => {
      const partyMember = party[index + spreadTo];
      if (!partyMember.pokerus && !randSeedInt(10)) {
        partyMember.pokerus = true;
        infectedIndexes.push(index + spreadTo);
      }
    };
    party.forEach((pokemon, p) => {
      if (!pokemon.pokerus || infectedIndexes.indexOf(p) > -1) {
        return;
      }

      this.executeWithSeedOffset(
        () => {
          if (p) {
            spread(p, -1);
          }
          if (p < party.length - 1) {
            spread(p, 1);
          }
        },
        this.currentBattle.waveIndex + (p << 8),
      );
    });
  }

  // TODO: Refactor this and other RNG functions - these dearly need help
  resetSeed(waveIndex?: number): void {
    const wave = waveIndex ?? this.currentBattle?.waveIndex ?? 0;
    this.waveSeed = shiftCharCodes(this.seed, wave);
    const tower = this.seasonalEncounters.tower;
    if (tower) {
      this.waveSeed += `:tower:${this.seasonalEncounters.towerVisits}:${tower.floor}`;
    }
    const hqFloor = this.mysteryEncounterSaveData?.rocketHq?.floor;
    if (hqFloor) {
      this.waveSeed += `:rocket-hq:${hqFloor}`;
    }
    Phaser.Math.RND.sow([this.waveSeed]);
    console.log("Wave Seed:", this.waveSeed, wave);
  }

  executeWithSeedOffset(func: () => void, offset: number, seedOverride?: string): void {
    if (!func) {
      return;
    }
    const tempRngOffset = this.rngOffset;
    const tempRngSeedOverride = this.rngSeedOverride;
    const state = Phaser.Math.RND.state();
    const floorSeed = this.seasonalEncounters.tower || this.mysteryEncounterSaveData?.rocketHq?.floor ? this.waveSeed : "";
    const seed = seedOverride || floorSeed || this.seed;
    Phaser.Math.RND.sow([shiftCharCodes(seed, offset)]);
    this.rngOffset = offset;
    this.rngSeedOverride = seedOverride || floorSeed;
    func();
    Phaser.Math.RND.state(state);
    this.rngOffset = tempRngOffset;
    this.rngSeedOverride = tempRngSeedOverride;
  }

  addFieldSprite(
    x: number,
    y: number,
    texture: string | Phaser.Textures.Texture,
    frame?: string | number,
    terrainColorRatio = 0,
  ): Phaser.GameObjects.Sprite {
    const ret = this.add //
      .sprite(x, y, texture, frame)
      .setPipeline(this.fieldSpritePipeline);
    if (terrainColorRatio) {
      ret.pipelineData["terrainColorRatio"] = terrainColorRatio;
    }

    return ret;
  }

  addPokemonSprite(
    pokemon: Pokemon,
    x: number,
    y: number,
    texture: string | Phaser.Textures.Texture,
    frame?: string | number,
    hasShadow = false,
    ignoreOverride = false,
  ): Phaser.GameObjects.Sprite {
    const ret = this.addFieldSprite(x, y, texture, frame);
    this.initPokemonSprite(ret, pokemon, hasShadow, ignoreOverride);
    return ret;
  }

  initPokemonSprite(
    sprite: Phaser.GameObjects.Sprite,
    pokemon?: Pokemon,
    hasShadow = false,
    ignoreOverride = false,
  ): Phaser.GameObjects.Sprite {
    sprite.setPipeline(this.spritePipeline, {
      tone: [0.0, 0.0, 0.0, 0.0],
      hasShadow,
      ignoreOverride,
      teraColor: pokemon ? getTypeRgb(pokemon.getTeraType()) : undefined,
      isTerastallized: pokemon ? pokemon.isTerastallized : false,
      crystalColor: pokemon ? pokemon.getCrystalColor() : undefined,
      isCrystalized: pokemon ? pokemon.isCrystalized() : false,
    });
    this.spriteSparkleHandler.add(sprite);
    return sprite;
  }

  moveBelowOverlay<T extends Phaser.GameObjects.GameObject>(gameObject: T) {
    this.fieldUI.moveBelow<any>(gameObject, this.fieldOverlay);
  }
  processInfoButton(pressed: boolean): void {
    this.arenaFlyout.toggleFlyout(pressed);
  }

  public async showFieldOverlay(duration: number): Promise<void> {
    await playTween(
      {
        targets: this.fieldOverlay,
        alpha: 0.5,
        ease: "Sine.easeOut",
        duration,
      },
      this,
    );
  }

  public async hideFieldOverlay(duration: number): Promise<void> {
    await playTween(
      {
        targets: this.fieldOverlay,
        alpha: 0,
        duration,
        ease: "Cubic.easeIn",
      },
      this,
    );
  }

  updateShopOverlayOpacity(value: number): void {
    this.shopOverlayOpacity = value;

    if (this.shopOverlayShown) {
      this.shopOverlay.setAlpha(this.shopOverlayOpacity);
    }
  }

  public async showShopOverlay(duration: number): Promise<void> {
    this.shopOverlayShown = true;
    await playTween({
      targets: this.shopOverlay,
      alpha: this.shopOverlayOpacity,
      ease: "Sine.easeOut",
      duration,
    });
  }

  public async hideShopOverlay(duration: number): Promise<void> {
    this.shopOverlayShown = false;
    await playTween({
      targets: this.shopOverlay,
      alpha: 0,
      duration,
      ease: "Cubic.easeIn",
    });
  }

  showEnemyModifierBar(): void {
    this.enemyModifierBar.setVisible(true);
  }

  hideEnemyModifierBar(): void {
    this.enemyModifierBar.setVisible(false);
  }

  updateBiomeWaveText(): void {
    const tower = this.seasonalEncounters.tower;
    const hqFloor = this.currentBattle.rocketHqFloor;
    const isBoss = hqFloor ? hqFloor === ROCKET_HQ_FLOORS : tower ? tower.boss : !(this.currentBattle.waveIndex % 10);
    const floor = hqFloor ?? tower?.floor;
    const location = tower?.boss ? i18next.t("battle:towerBoss")
      : floor != null ? i18next.t("battle:towerFloor", { floor })
      : this.currentBattle.waveIndex.toString();
    const biomeString: string = getBiomeName(this.arena.biomeId);
    this.fieldUI.moveAbove(this.biomeWaveText, this.luckText);
    this.biomeWaveText
      .setText(biomeString + " - " + location)
      .setColor(isBoss ? "#f89890" : "#ffffff")
      .setShadowColor(isBoss ? "#984038" : "#636363")
      .setVisible(true);
  }

  updateMoneyText(forceVisible = true): void {
    const rewardPhase = this.phaseManager?.getCurrentPhase();
    const money = rewardPhase?.is("PrivateRewardPhase") && !rewardPhase.observing
      ? this.getPlayerMoney(rewardPhase.seat) : this.money;
    if (money === undefined) {
      return;
    }
    const formattedMoney = formatMoney(this.moneyFormat, money);
    this.moneyText.setText(i18next.t("battleScene:moneyOwned", { formattedMoney }));
    this.fieldUI.moveAbove(this.moneyText, this.luckText);
    if (forceVisible) {
      this.moneyText.setVisible(true);
    }
  }

  animateMoneyChanged(positiveChange: boolean): void {
    if (this.tweens.getTweensOf(this.moneyText).length > 0) {
      return;
    }
    const deltaScale = this.moneyText.scale * 0.14 * +positiveChange;
    this.moneyText.setShadowColor(positiveChange ? "#008000" : "#FF0000");
    this.tweens.add({
      targets: this.moneyText,
      duration: 250,
      scale: this.moneyText.scale + deltaScale,
      loop: 0,
      yoyo: true,
      onComplete: _ => this.moneyText.setShadowColor(getTextColor(TextStyle.MONEY, true)),
    });
  }

  updateScoreText(): void {
    const { score } = this;
    this.scoreText // formatting
      .setText(i18next.t("battleScene:score", { score }))
      .setVisible(this.gameMode.isDaily);
  }

  /**
   * Displays the current luck value.
   * @param duration The time for this label to fade in, if it is not already visible.
   */
  updateAndShowText(duration: number, playerIndex: PlayerIndex = this.activePlayerIndex): void {
    const labels = [this.luckLabelText, this.luckText];
    for (const label of labels) {
      label.setAlpha(0);
    }
    const luckValue = getPartyLuckValue(this.getPlayerParty(playerIndex));
    this.luckText.setText(getLuckString(luckValue));
    if (luckValue < 14) {
      this.luckText.setTint(getLuckTextTint(luckValue));
    } else {
      this.luckText.setTint(...RAINBOW_TINT);
    }
    this.luckLabelText.setX(this.scaledCanvas.width - 2 - (this.luckText.displayWidth + 2));
    this.tweens.add({
      targets: labels,
      duration,
      alpha: 1,
      onComplete: () => {
        for (const label of labels) {
          label.setVisible(true);
        }
      },
    });
  }

  hideLuckText(duration: number): void {
    if (this.reroll) {
      return;
    }
    const labels = [this.luckLabelText, this.luckText];
    this.tweens.add({
      targets: labels,
      duration,
      alpha: 0,
      onComplete: () => {
        for (const label of labels) {
          label.setVisible(false);
        }
      },
    });
  }

  updateUIPositions(): void {
    const enemyModifierCount = this.enemyModifiers.filter(m => m.isIconVisible()).length;
    const biomeWaveTextHeight = this.biomeWaveText.getBottomLeft().y - this.biomeWaveText.getTopLeft().y;
    this.biomeWaveText.setY(
      -this.scaledCanvas.height
        + (enemyModifierCount ? (enemyModifierCount <= 12 ? 15 : 24) : 0)
        + biomeWaveTextHeight / 2,
    );
    this.moneyText.setY(this.biomeWaveText.y + 10);
    this.scoreText.setY(this.moneyText.y + 10);
    [this.luckLabelText, this.luckText].map(l =>
      l.setY((this.scoreText.visible ? this.scoreText : this.moneyText).y + 10),
    );
    const offsetY = (this.scoreText.visible ? this.scoreText : this.moneyText).y + 15;
    this.partyExpBar.setY(offsetY);
    this.candyBar.setY(offsetY + 15);
    this.ui?.achvBar.setY(this.scaledCanvas.height + offsetY);
  }

  /**
   * Pushes all {@linkcode Phaser.GameObjects.Text} objects in the top right to the bottom of the canvas
   */
  sendTextToBack(): void {
    this.fieldUI.sendToBack(this.biomeWaveText);
    this.fieldUI.sendToBack(this.moneyText);
    this.fieldUI.sendToBack(this.scoreText);
  }

  addFaintedEnemyScore(enemy: EnemyPokemon): void {
    let scoreIncrease =
      enemy.getSpeciesForm().getBaseExp()
      * (enemy.level / this.getMaxExpLevel())
      * ((enemy.ivs.reduce((iv: number, total: number) => (total += iv), 0) / 93) * 0.2 + 0.8);
    this.findModifiers(m => m instanceof PokemonHeldItemModifier && m.pokemonId === enemy.id, false).map(
      m => (scoreIncrease *= (m as PokemonHeldItemModifier).getScoreMultiplier()),
    );
    if (enemy.isBoss()) {
      scoreIncrease *= Math.sqrt(enemy.bossSegments);
    }
    this.currentBattle.battleScore += Math.ceil(scoreIncrease);
  }

  getMaxExpLevel(ignoreLevelCap = false): number {
    const capOverride = activeOverrides.LEVEL_CAP_OVERRIDE ?? 0;
    if (capOverride > 0) {
      return capOverride;
    }

    if (ignoreLevelCap || capOverride < 0) {
      return Number.MAX_SAFE_INTEGER;
    }

    const waveIndex = Math.ceil((this.currentBattle?.waveIndex || 1) / 10) * 10;
    const difficultyWaveIndex = this.gameMode.getWaveForDifficulty(waveIndex);
    const baseLevel = (1 + difficultyWaveIndex / 2 + Math.pow(difficultyWaveIndex / 25, 2)) * 1.2;
    return Math.ceil(baseLevel / 2) * 2 + 2;
  }

  randomSpecies(
    waveIndex: number,
    level: number,
    fromArenaPool = false,
    speciesFilter?: PokemonSpeciesFilter,
    filterAllEvolutions = false,
  ): PokemonSpecies {
    if (fromArenaPool) {
      return this.arena.randomSpecies(waveIndex, level, 0, getPartyLuckValue(this.party));
    }

    // TODO: simplify this?
    const filteredSpecies = speciesFilter
      ? [
          ...new Set(
            speciesDataRegistry
              .getAllSpecies()
              .filter(s => s.isCatchable() && speciesFilter(s))
              .map(s => {
                if (!filterAllEvolutions) {
                  while (speciesDataRegistry.hasPrevolution(s.speciesId)) {
                    s = getPokemonSpecies(speciesDataRegistry.getPrevolution(s.speciesId)!);
                  }
                }
                return s;
              }),
          ),
        ]
      : // TODO: Why is `filterAllEvolutions` only checked if there is a speciesFilter?
        speciesDataRegistry.getAllSpecies().filter(s => s.isCatchable());
    return randSeedItem(filteredSpecies);
  }

  generateRandomBiome(waveIndex: number): BiomeId {
    const relWave = waveIndex % 250;
    const biomes = Object.values(BiomeId).filter(
      // Special destinations outside the normal route graph have no depth
      // weight (e.g. Alto Mare and Secret Garden) and cannot enter this pool.
      b => b !== BiomeId.TOWN && b !== BiomeId.END && b !== BiomeId.FARAWAY_ISLAND && b !== BiomeId.ROCKET_HQ && b !== BiomeId.POKEMON_TOWER
        && biomeDepths[b] !== undefined,
    );
    const maxDepth = biomeDepths[BiomeId.END][0] - 2;
    const depthWeights = new Array(maxDepth + 1)
      .fill(null)
      .map((_, i: number) => ((1 - Math.min(Math.abs(i / (maxDepth - 1) - relWave / 250) + 0.25, 1)) / 0.75) * 250);
    const biomeThresholds: number[] = [];
    let totalWeight = 0;
    for (const biome of biomes) {
      totalWeight += Math.ceil(depthWeights[biomeDepths[biome][0] - 1] / biomeDepths[biome][1]);
      biomeThresholds.push(totalWeight);
    }

    const randInt = randSeedInt(totalWeight);

    for (let i = 0; i < biomes.length; i++) {
      if (randInt < biomeThresholds[i]) {
        return biomes[i];
      }
    }

    return randSeedItem(biomes);
  }

  toggleInvert(invert: boolean): void {
    if (invert) {
      this.cameras.main.setPostPipeline(InvertPostFX);
    } else {
      this.cameras.main.removePostPipeline("InvertPostFX");
    }
  }

  addMoney(amount: number): void {
    this.addMoneyForPlayer(amount);
  }

  addMoneyForPlayer(amount: number, playerIndex: PlayerIndex = this.activePlayerIndex, showUpdate = true): void {
    const money = Math.min(this.getPlayerMoney(playerIndex) + amount, Number.MAX_SAFE_INTEGER);
    this.setPlayerMoney(money, playerIndex);

    if (showUpdate && (!this.twoPlayerMode || playerIndex === this.activePlayerIndex)) {
      this.updateMoneyText();
      this.animateMoneyChanged(true);
    }
    if (amount > 0 && !this.isComputerPartnerPlayer(playerIndex)) {
      this.validateAchvsForPlayer(MoneyAchv, playerIndex, playerIndex);
    }
  }

  getWaveMoneyAmount(moneyMultiplier: number, waveIndex = this.seasonalEncounters.getTowerDifficultyWave() ?? this.currentBattle.waveIndex): number {
    const waveSetIndex = Math.ceil(waveIndex / 10) - 1;
    const moneyValue =
      Math.pow((waveSetIndex + 1 + (0.75 + (((waveIndex - 1) % 10) + 1) / 10)) * 100, 1 + 0.005 * waveSetIndex)
      * moneyMultiplier;
    return Math.floor(moneyValue / 10) * 10;
  }

  canReceiveWhiteHerb(playerIndex: PlayerIndex, transferring?: PokemonHeldItemModifier): boolean {
    return this.canReceiveCooldownHeldItem("WHITE_HERB", playerIndex, transferring);
  }

  canReceiveCooldownHeldItem(
    itemId: CooldownHeldItemId,
    playerIndex: PlayerIndex,
    transferring?: PokemonHeldItemModifier,
  ): boolean {
    const inventory = [...this.getPlayerModifiers(playerIndex), ...this.getPlayerBag(playerIndex)];
    // Existing copies can move within their owner's inventory, including legacy duplicates.
    if (transferring && isLegacyCooldownHeldItem(transferring) && inventory.includes(transferring)) {
      return true;
    }
    const alreadyOwned = inventory.some(
      item =>
        item !== transferring
        && isCooldownHeldItem(item)
        && getCooldownHeldItemId(item) === itemId
        && item.getStackCount() > 0,
    );

    const awaitingReturn = this.getPlayerParty(playerIndex).some(
      pokemon => pokemon.battleData.removedHeldItems.some(item => getSavedCooldownHeldItemId(item) === itemId && item.stackCount > 0),
    );

    return !alreadyOwned && !awaitingReturn;
  }
  addModifier(
    modifier: Modifier | null,
    ignoreUpdate?: boolean,
    playSound?: boolean,
    virtual?: boolean,
    instant?: boolean,
    cost?: number,
    playerIndex: PlayerIndex = this.activePlayerIndex,
    onFormChange?: (formChange: SpeciesFormChange) => void,
  ): boolean {
    // We check against modifier.type to stop a bug related to loading in a pokemon that has a form change item, which prior to some patch
    // that changed form change modifiers worked, had previously set the `type` field to null.
    // TODO: This is not the right place to check for this; it should ideally go in a session migrator.
    if (!modifier || !modifier.type) {
      return false;
    }
    
    if (isCooldownHeldItem(modifier)) {
      const holder = this.getPokemonById(modifier.pokemonId);

      if (
        !holder
        || this.getPlayerIndexForPokemon(holder) !== playerIndex
        || modifier.getStackCount() !== 1
        || !this.canReceiveCooldownHeldItem(getCooldownHeldItemId(modifier), playerIndex)
      ) {
        return false;
      }
    }
    
    if (isDestinyKnot(modifier)) {
      if (isSoulLinkEnabled()) modifier.isTransferable = false;
      const pokemon = this.getPokemonById(modifier.pokemonId);
      if (
        !pokemon
        || this.getPlayerIndexForPokemon(pokemon) !== playerIndex
        || modifier.stackCount !== 1
        || !canReceiveThread(pokemon, modifier.color)
      ) {
        return false;
      }
    }
    let success = false;
    const soundName = modifier.type.soundName;
    if (!this.isComputerPartnerPlayer(playerIndex)) {
      this.validateAchvsForPlayer(ModifierAchv, playerIndex, modifier);
    }
    const modifiersToRemove: PersistentModifier[] = [];
    if (modifier instanceof PersistentModifier) {
      const playerModifiers = this.getPlayerModifiers(playerIndex);
      if ((modifier as PersistentModifier).add(playerModifiers, !!virtual)) {
        // Acquiring the item succeeds even when its immediate effect does not trigger.
        success = true;
        if (modifier instanceof PokemonFormChangeItemModifier) {
          const pokemon = this.getPokemonById(modifier.pokemonId);
          if (pokemon) {
            modifier.apply(pokemon, true, onFormChange);
          }
        }
        if (modifier instanceof ShinyBadgeModifier) {
          const pokemon = this.getPokemonById(modifier.pokemonId);
          if (pokemon) {
            modifier.apply(pokemon, "shiny");
          }
        }
        if (playSound && !this.sound.get(soundName)) {
          audioManager.playSound(soundName);
        }
      } else if (!virtual) {
        const defaultModifierType = getDefaultModifierTypeForTier(modifier.type.tier);
        this.phaseManager.queueMessage(
          i18next.t("battle:itemStackFull", {
            fullItemName: modifier.type.name,
            itemName: defaultModifierType.name,
          }),
          undefined,
          false,
          3000,
        );
        return this.addModifier(
          defaultModifierType.newModifier(),
          ignoreUpdate,
          playSound,
          false,
          instant,
          undefined,
          playerIndex,
        );
      }

      for (const rm of modifiersToRemove) {
        this.removeModifier(rm, false, playerIndex);
      }

      if (!ignoreUpdate && !virtual) {
        this.updateModifiers(true, instant, playerIndex);
      }
    } else if (modifier instanceof ConsumableModifier) {
      if (playSound && !this.sound.get(soundName)) {
        audioManager.playSound(soundName);
      }

      if (modifier instanceof ConsumablePokemonModifier) {
        const party = this.getPlayerParty(playerIndex);
        for (const p in party) {
          const pokemon = party[p];

          const args: unknown[] = [];
          if (modifier instanceof PokemonHpRestoreModifier) {
            if ((modifier as PokemonHpRestoreModifier).fainted) {
              args.push(1);
            } else {
              const hpRestoreMultiplier = new NumberHolder(1);
              this.applyModifiersForPlayer(HealingBoosterModifier, playerIndex, hpRestoreMultiplier);
              args.push(hpRestoreMultiplier.value);
            }
          } else if (modifier instanceof FusePokemonModifier) {
            args.push(this.getPokemonById(modifier.fusePokemonId) as PlayerPokemon);
          } else if (modifier instanceof RememberMoveModifier && cost != null) {
            args.push(cost);
          }

          if (modifier.shouldApply(pokemon, ...args)) {
            const result = modifier.apply(pokemon, ...args);
            success ||= result;
          }
        }

        party.forEach(p => {
          p.updateInfo(instant);
        });
      } else {
        const args = [this, playerIndex];
        if (modifier.shouldApply(...args)) {
          const result = modifier.apply(...args);
          success ||= result;
        }
      }
    }
    return success;
  }

  addEnemyModifier(modifier: PersistentModifier, ignoreUpdate?: boolean, instant?: boolean): Promise<void> {
    if (isDestinyKnot(modifier)) {
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const modifiersToRemove: PersistentModifier[] = [];
      if ((modifier as PersistentModifier).add(this.enemyModifiers, false)) {
        if (modifier instanceof PokemonFormChangeItemModifier) {
          const pokemon = this.getPokemonById(modifier.pokemonId);
          if (pokemon) {
            modifier.apply(pokemon, true);
          }
        }
        for (const rm of modifiersToRemove) {
          this.removeModifier(rm, true);
        }
      }
      if (!ignoreUpdate) {
        this.updateModifiers(false, instant);
      }
      resolve();
    });
  }

  addVsEnemyModifier(
    playerIndex: PlayerIndex,
    modifier: EnemyPersistentModifier,
    ignoreUpdate?: boolean,
    instant?: boolean,
  ): Promise<void> {
    return new Promise(resolve => {
      const modifiers = this.vsEnemyModifiersByPlayer[playerIndex];
      if (modifier.add(modifiers, false) && !ignoreUpdate) {
        this.updatePartyForModifiers(this.getEnemyParty(), instant).then(() => resolve());
        return;
      }
      resolve();
    });
  }

  clearVsEnemyModifiers(playerIndex?: PlayerIndex): void {
    if (playerIndex === undefined) {
      this.vsEnemyModifiersByPlayer[0] = [];
      this.vsEnemyModifiersByPlayer[1] = [];
      this.vsEnemyModifiersByPlayer[2] = [];
      return;
    }

    this.vsEnemyModifiersByPlayer[playerIndex] = [];
  }

  getVsEnemyModifiersForPlayer(playerIndex: PlayerIndex): PersistentModifier[] {
    return this.vsEnemyModifiersByPlayer[playerIndex];
  }

  getVsEnemyTokenPurchaseState(playerIndex: PlayerIndex): VsEnemyTokenPurchaseState {
    return this.vsEnemyTokenPurchaseStateByPlayer[playerIndex];
  }

  setVsEnemyTokenPurchaseState(playerIndex: PlayerIndex, state?: Partial<VsEnemyTokenPurchaseState>): void {
    this.vsEnemyTokenPurchaseStateByPlayer[playerIndex] = {
      lowerTierPurchasesSinceHighest: Math.max(0, Math.floor(state?.lowerTierPurchasesSinceHighest ?? 0)),
    };
  }

  resetVsEnemyTokenPurchaseStates(): void {
    ([0, 1, 2] as PlayerIndex[]).forEach(playerIndex => this.setVsEnemyTokenPurchaseState(playerIndex));
  }

  /**
   * Try to transfer a held item to another pokemon.
   * If the recepient already has the maximum amount allowed for this item, the transfer is cancelled.
   * The quantity to transfer is automatically capped at how much the recepient can take before reaching the maximum stack size for the item.
   * A transfer that moves a quantity smaller than what is specified in the transferQuantity parameter is still considered successful.
   * @param itemModifier {@linkcode PokemonHeldItemModifier} item to transfer (represents the whole stack)
   * @param target {@linkcode Pokemon} recepient in this transfer
   * @param playSound `true` to play a sound when transferring the item
   * @param transferQuantity How many items of the stack to transfer. Optional, defaults to `1`
   * @param instant ??? (Optional)
   * @param ignoreUpdate ??? (Optional)
   * @param itemLost If `true`, treat the item's current holder as losing the item (for now, this simply enables Unburden). Default is `true`.
   * @returns `true` if the transfer was successful
   */
  tryTransferHeldItemModifier(
    itemModifier: PokemonHeldItemModifier,
    target: Pokemon,
    playSound: boolean,
    transferQuantity = 1,
    instant?: boolean,
    ignoreUpdate?: boolean,
    itemLost = true,
  ): boolean {
    if (!itemModifier.isTransferable) {
      return false;
    }
    if (
      isCooldownHeldItem(itemModifier)
      && target.isPlayer()
    ) {
      const owner = this.getPlayerIndexForPokemon(target);

      if (
        owner === undefined
        || (!isLegacyCooldownHeldItem(itemModifier) && itemModifier.getStackCount() !== 1)
        || !this.canReceiveCooldownHeldItem(getCooldownHeldItemId(itemModifier), owner, itemModifier)
      ) {
        return false;
      }
    }
    const source = itemModifier.pokemonId ? (itemModifier.getPokemon() ?? null) : null;
    if (
      isDestinyKnot(itemModifier)
      && (itemModifier.stackCount !== 1
        || source === target
        || source?.isEnemy()
        || !canReceiveThread(target, itemModifier.color, itemModifier))
    ) {
      return false;
    }
    const cancelled = new BooleanHolder(false);

    if (source && source.isPlayer() !== target.isPlayer()) {
      applyAbAttrs("BlockItemTheftAbAttr", { pokemon: source, cancelled });
    }

    if (cancelled.value) {
      return false;
    }

    const newItemModifier = itemModifier.clone() as PokemonHeldItemModifier;
    newItemModifier.pokemonId = target.id;
    const targetPlayerIndex = target.isPlayer() ? this.getPlayerIndexForPokemon(target) : undefined;
    const sourcePlayerIndex = source?.isPlayer() ? this.getPlayerIndexForPokemon(source) : undefined;
    this.prepareRecoverableHeldItemTransfer(itemModifier, newItemModifier, source, sourcePlayerIndex);
    const matchingModifier = this.findModifier(
      m => m instanceof PokemonHeldItemModifier && m.match(newItemModifier),
      target.isPlayer(),
      targetPlayerIndex,
    ) as PokemonHeldItemModifier;

    if (!newItemModifier.recoverableBattleTransfer && matchingModifier?.recoverableBattleTransfer) {
      newItemModifier.recoverableBattleTransfer = { ...matchingModifier.recoverableBattleTransfer };
    }

    if (newItemModifier.recoverableBattleTransfer?.pokemonId === target.id) {
      newItemModifier.recoverableBattleTransfer = undefined;
    }

    if (matchingModifier) {
      const maxStackCount = matchingModifier.getMaxStackCount();
      if (matchingModifier.stackCount >= maxStackCount) {
        return false;
      }
      const countTaken = Math.min(
        transferQuantity,
        itemModifier.stackCount,
        maxStackCount - matchingModifier.stackCount,
      );
      itemModifier.stackCount -= countTaken;
      newItemModifier.stackCount = matchingModifier.stackCount + countTaken;
    } else {
      const countTaken = Math.min(transferQuantity, itemModifier.stackCount, newItemModifier.getMaxStackCount());
      if (countTaken <= 0) {
        return false;
      }
      itemModifier.stackCount -= countTaken;
      newItemModifier.stackCount = countTaken;
    }

    const removeOld = itemModifier.stackCount === 0;

    if (!removeOld || !source || this.removeModifier(itemModifier, source.isEnemy(), sourcePlayerIndex)) {
      const addModifier = () => {
        if (!matchingModifier || this.removeModifier(matchingModifier, target.isEnemy(), targetPlayerIndex)) {
          if (target.isPlayer()) {
            if (isLegacyCooldownHeldItem(newItemModifier) && sourcePlayerIndex === targetPlayerIndex) {
              this.addRecoveredHeldItem(newItemModifier, target);
              if (!ignoreUpdate) this.updateModifiers(true, instant, targetPlayerIndex);
            } else {
              this.addModifier(newItemModifier, ignoreUpdate, playSound, false, instant, undefined, targetPlayerIndex);
            }
            if (source && itemLost) {
              applyAbAttrs("PostItemLostAbAttr", { pokemon: source });
            }
            return true;
          }
          this.addEnemyModifier(newItemModifier, ignoreUpdate, instant);
          if (source && itemLost) {
            applyAbAttrs("PostItemLostAbAttr", { pokemon: source });
          }
          return true;
        }
        return false;
      };
      if (source && source.isPlayer() !== target.isPlayer() && !ignoreUpdate) {
        this.updateModifiers(source.isPlayer(), instant, sourcePlayerIndex);
        addModifier();
      } else {
        addModifier();
      }
      return true;
    }
    return false;
  }

  private prepareRecoverableHeldItemTransfer(
    sourceModifier: PokemonHeldItemModifier,
    transferredModifier: PokemonHeldItemModifier,
    source: Pokemon | null,
    sourcePlayerIndex?: PlayerIndex,
  ): void {
    if (sourceModifier.recoverableBattleTransfer) {
      transferredModifier.recoverableBattleTransfer = { ...sourceModifier.recoverableBattleTransfer };
      return;
    }

    if (source?.isPlayer() && sourcePlayerIndex !== undefined && sourceModifier.isBattleTransferRecoverable()) {
      transferredModifier.recoverableBattleTransfer = {
        pokemonId: source.id,
        playerIndex: sourcePlayerIndex,
      };
    }
  }

  recoverBattleTransferredHeldItems(playerIndexes: PlayerIndex[], enemyOnly = false): void {
    const playerInventories = playerIndexes.map(playerIndex => this.getPlayerModifiers(playerIndex));
    const sourceLists = [...playerInventories, this.enemyModifiers, this.currentBattle.postBattleLoot];
    // Older battles may reference the same item in both an inventory and the loot pool.
    const trackedItems = new Set(
      sourceLists.flat().filter(
        (modifier): modifier is PokemonHeldItemModifier =>
          modifier instanceof PokemonHeldItemModifier && !!modifier.recoverableBattleTransfer,
      ),
    );
    const recoveredPokemon = new Set<Pokemon>();

    for (const modifier of trackedItems) {
      if (enemyOnly && playerInventories.some(inventory => inventory.includes(modifier))) {
        continue;
      }
      const transferSource = modifier.recoverableBattleTransfer;
      if (!transferSource) {
        continue;
      }

      const originalPlayerIndex = transferSource.playerIndex as PlayerIndex;
      const originalPokemon = this.getPokemonById(transferSource.pokemonId);
      if (!originalPokemon?.isPlayer() || !playerIndexes.includes(originalPlayerIndex)) {
        continue;
      }

      if (
        modifier.pokemonId === originalPokemon.id
        && this.getPlayerModifiers(originalPlayerIndex).includes(modifier)
      ) {
        modifier.recoverableBattleTransfer = undefined;
        const loot = this.currentBattle.postBattleLoot;
        for (let index = loot.length - 1; index >= 0; index--) {
          if (loot[index] === modifier) {
            loot.splice(index, 1);
          }
        }
        continue;
      }

      if (modifier.stackCount > 0) {
        const recoveredModifier = modifier.clone() as PokemonHeldItemModifier;
        recoveredModifier.pokemonId = originalPokemon.id;
        recoveredModifier.stackCount = modifier.stackCount;
        recoveredModifier.recoverableBattleTransfer = undefined;
        recoveredModifier.eonFluteGuestItem = modifier.eonFluteGuestItem;
        if (this.addRecoveredHeldItem(recoveredModifier, originalPokemon)) {
          recoveredPokemon.add(originalPokemon);
        } else {
          deferHeldItemRecovery(originalPokemon, recoveredModifier);
        }
      }

      // Remove every alias only after the item is restored or secured in its owner's saved recovery records.
      for (const list of sourceLists) {
        for (let index = list.length - 1; index >= 0; index--) {
          if (list[index] === modifier) {
            list.splice(index, 1);
          }
        }
      }
    }

    for (const pokemon of recoveredPokemon) {
      this.phaseManager.queueMessage(
        i18next.t("modifier:recoverBattleTransferredItems", {
          pokemonNameWithAffix: getPokemonNameWithAffix(pokemon),
        }),
      );
    }
  }

  tryFlingHeldItemModifier(
    itemModifier: PokemonHeldItemModifier,
    source: Pokemon,
    recoverAfterBattle = false,
  ): boolean {
    if (itemModifier.pokemonId !== -1 && itemModifier.pokemonId !== source.id) {
      return false;
    }

    if (recoverAfterBattle) {
      return removeHeldItemForBattle(source, itemModifier);
    }

    const sourcePlayerIndex = source.isPlayer() ? this.getPlayerIndexForPokemon(source) : undefined;

    itemModifier.stackCount--;
    const removed =
      itemModifier.stackCount > 0 || this.removeModifier(itemModifier, source.isEnemy(), sourcePlayerIndex);
    if (!removed) {
      return false;
    }

    applyAbAttrs("PostItemLostAbAttr", { pokemon: source });
    this.updateModifiers(source.isPlayer(), true, sourcePlayerIndex);
    return true;
  }

  /** Recovery must not convert an over-cap item into a reward or play acquisition effects. */
  addRecoveredHeldItem(item: PokemonHeldItemModifier, pokemon: Pokemon): boolean {
    const playerIndex = pokemon.isPlayer() ? this.getPlayerIndexForPokemon(pokemon) : undefined;
    const existing = pokemon.getHeldItems().find(held => held.match(item));
    if (isLegacyCooldownHeldItem(item) && Number.isSafeInteger(item.stackCount) && item.stackCount > 0) {
      if (existing) existing.stackCount += item.stackCount;
      else this.getModifierList(pokemon.isPlayer(), playerIndex).push(item);
      return true;
    }
    if (item.stackCount + (existing?.getStackCount() ?? 0) > item.getMaxStackCount()) {
      return false;
    }
    return item.add(this.getModifierList(pokemon.isPlayer(), playerIndex), false);
  }

  /**
   * Attempt to discard one or more copies of a held item.
   * @param itemModifier - The {@linkcode PokemonHeldItemModifier} being discarded
   * @param discardQuantity - The number of copies to remove (up to the amount currently held); default `1`
   * @returns Whether the item was successfully discarded.
   * Removing fewer items than requested is still considered a success.
   */
  tryDiscardHeldItemModifier(itemModifier: PokemonHeldItemModifier, discardQuantity = 1): boolean {
    if (!itemModifier.isTransferable) {
      return false;
    }
    const countTaken = Math.min(discardQuantity, itemModifier.stackCount);
    itemModifier.stackCount -= countTaken;

    if (itemModifier.stackCount > 0) {
      return true;
    }

    const source = itemModifier.pokemonId ? itemModifier.getPokemon() : null;
    return this.removeModifier(
      itemModifier,
      false,
      source?.isPlayer() ? this.getPlayerIndexForPokemon(source) : undefined,
    );
  }

  canTransferHeldItemModifier(itemModifier: PokemonHeldItemModifier, target: Pokemon, transferQuantity = 1): boolean {
    if (!itemModifier.isTransferable) {
      return false;
    }
    if (
      isCooldownHeldItem(itemModifier)
      && target.isPlayer()
    ) {
      const owner = this.getPlayerIndexForPokemon(target);

      if (
        owner === undefined
        || (!isLegacyCooldownHeldItem(itemModifier) && itemModifier.getStackCount() !== 1)
        || !this.canReceiveCooldownHeldItem(getCooldownHeldItemId(itemModifier), owner, itemModifier)
      ) {
        return false;
      }
    }
    const mod = itemModifier.clone() as PokemonHeldItemModifier;
    const source = mod.pokemonId ? mod.getPokemon() : null;
    if (
      isDestinyKnot(itemModifier)
      && (itemModifier.stackCount !== 1
        || source === target
        || source?.isEnemy()
        || !canReceiveThread(target, itemModifier.color, itemModifier))
    ) {
      return false;
    }
    const cancelled = new BooleanHolder(false);

    if (source && source.isPlayer() !== target.isPlayer()) {
      applyAbAttrs("BlockItemTheftAbAttr", { pokemon: source, cancelled });
    }

    if (cancelled.value) {
      return false;
    }

    const targetPlayerIndex = target.isPlayer() ? this.getPlayerIndexForPokemon(target) : undefined;
    mod.pokemonId = target.id;
    const matchingModifier = this.findModifier(
      m => m instanceof PokemonHeldItemModifier && m.match(mod),
      target.isPlayer(),
      targetPlayerIndex,
    ) as PokemonHeldItemModifier;

    if (matchingModifier) {
      const maxStackCount = matchingModifier.getMaxStackCount();
      if (matchingModifier.stackCount >= maxStackCount) {
        return false;
      }
      const countTaken = Math.min(transferQuantity, mod.stackCount, maxStackCount - matchingModifier.stackCount);
      mod.stackCount -= countTaken;
    } else {
      mod.pokemonId = target.id;
      const countTaken = Math.min(transferQuantity, mod.stackCount, mod.getMaxStackCount());
      if (countTaken <= 0) {
        return false;
      }
      mod.stackCount -= countTaken;
    }

    const removeOld = mod.stackCount === 0;

    return (
      !removeOld
      || !source
      || this.hasModifier(
        itemModifier,
        !source.isPlayer(),
        source.isPlayer() ? this.getPlayerIndexForPokemon(source) : undefined,
      )
    );
  }

  removePartyMemberModifiers(
    partyMemberIndex: number,
    playerIndex: PlayerIndex = this.activePlayerIndex,
    rescueToBag = false,
  ): Promise<void> {
    return new Promise(resolve => {
      const modifiers = this.getPlayerModifiers(playerIndex);
      const pokemonId = this.getPlayerParty(playerIndex)[partyMemberIndex].id;
      if (rescueToBag) {
        rescueReleasedHeldItems(playerIndex, pokemonId);
      }
      const modifiersToRemove = modifiers.filter(
        m => m instanceof PokemonHeldItemModifier && (m as PokemonHeldItemModifier).pokemonId === pokemonId,
      );
      for (const m of modifiersToRemove) {
        modifiers.splice(modifiers.indexOf(m), 1);
      }
      this.updateModifiers(true, undefined, playerIndex);
      resolve();
    });
  }

  generateEnemyModifiers(heldModifiersConfigs?: (HeldModifierConfig[] | undefined)[]): Promise<void> {
    return new Promise(resolve => {
      if (this.currentBattle.isClassicFinalBoss) {
        return resolve();
      }
      const difficultyWaveIndex = this.gameMode.getWaveForDifficulty(this.currentBattle.waveIndex);
      const trainerBattle = this.currentBattle.battleType === BattleType.TRAINER
        || this.currentBattle.mysteryEncounter?.encounterMode === MysteryEncounterMode.TRAINER_BATTLE;
      const isFinalBoss = this.gameMode.isWaveFinal(this.currentBattle.waveIndex);
      let chances = Math.ceil(difficultyWaveIndex / 10);
      if (isFinalBoss) {
        chances = Math.ceil(chances * 2.5);
      }

      const party = this.getEnemyParty();

      if (this.currentBattle.trainer) {
        const modifiers = this.currentBattle.trainer.genModifiers(party);
        for (const modifier of modifiers) {
          this.addEnemyModifier(modifier, true, true);
        }
      }

      party.forEach((enemyPokemon: EnemyPokemon, i: number) => {
        if (heldModifiersConfigs && i < heldModifiersConfigs.length && heldModifiersConfigs[i]) {
          for (const mt of heldModifiersConfigs[i]) {
            let modifier: PokemonHeldItemModifier;
            if (mt.modifier instanceof PokemonHeldItemModifierType) {
              modifier = mt.modifier.newModifier(enemyPokemon);
            } else {
              modifier = mt.modifier as PokemonHeldItemModifier;
              modifier.pokemonId = enemyPokemon.id;
            }
            modifier.stackCount = mt.stackCount ?? 1;
            modifier.isTransferable = mt.isTransferable ?? modifier.isTransferable;
            this.addEnemyModifier(modifier, true);
          }
        } else {
          const isBoss =
            enemyPokemon.isBoss()
            || (trainerBattle && !!this.currentBattle.trainer?.config.isBoss);
          let upgradeChance = 32;
          if (isBoss) {
            upgradeChance /= 2;
          }
          if (isFinalBoss) {
            upgradeChance /= 8;
          }
          let count = 0;
          for (let c = 0; c < chances; c++) {
            if (!randSeedInt(this.gameMode.getEnemyModifierChance(isBoss))) {
              count++;
            }
          }
          if (isBoss) {
            count = Math.max(count, Math.floor(chances / 2));
          }
          getEnemyModifierTypesForWave(
            difficultyWaveIndex,
            count,
            [enemyPokemon],
            trainerBattle ? ModifierPoolType.TRAINER : ModifierPoolType.WILD,
            upgradeChance,
          ).map(mt => mt.newModifier(enemyPokemon).add(this.enemyModifiers, false));
        }
        return true;
      });
      this.updateModifiers(false);
      resolve();
    });
  }

  /**
   * Removes all modifiers from enemy pokemon of {@linkcode PersistentModifier} type
   */
  clearEnemyModifiers(): void {
    const modifiersToRemove = this.enemyModifiers.filter(m => m instanceof PersistentModifier);
    for (const m of modifiersToRemove) {
      this.enemyModifiers.splice(this.enemyModifiers.indexOf(m), 1);
    }
    this.updateModifiers(false);
    this.updateUIPositions();
  }

  /**
   * Removes all modifiers from enemy pokemon of {@linkcode PokemonHeldItemModifier} type
   * @param pokemon - If specified, only removes held items from that {@linkcode Pokemon}
   */
  clearEnemyHeldItemModifiers(pokemon?: Pokemon): void {
    const modifiersToRemove = this.enemyModifiers.filter(
      m => m instanceof PokemonHeldItemModifier && (!pokemon || m.getPokemon() === pokemon),
    );
    for (const m of modifiersToRemove) {
      this.enemyModifiers.splice(this.enemyModifiers.indexOf(m), 1);
    }
    this.updateModifiers(false);
    this.updateUIPositions();
  }

  setModifiersVisible(visible: boolean) {
    [this.modifierBar, this.enemyModifierBar].map(m => m.setVisible(visible));
  }

  // TODO: Document this
  updateModifiers(player = true, instant?: boolean, playerIndex: PlayerIndex = this.activePlayerIndex): void {
    invalidateThreadInventories();
    const modifiers = this.getModifierList(player, playerIndex);
    for (let m = 0; m < modifiers.length; m++) {
      const modifier = modifiers[m];
      if (
        modifier instanceof PokemonHeldItemModifier
        && !this.getPokemonById((modifier as PokemonHeldItemModifier).pokemonId)
      ) {
        modifiers.splice(m--, 1);
      }
      if (
        modifier instanceof PokemonHeldItemModifier
        && modifier.getSpecies() != null
        && !this.getPokemonById(modifier.pokemonId)?.hasSpecies(modifier.getSpecies()!)
      ) {
        modifiers.splice(m--, 1);
      }
    }
    for (const modifier of modifiers) {
      if (modifier instanceof PersistentModifier) {
        (modifier as PersistentModifier).virtualStackCount = 0;
      }
    }

    const modifiersClone = modifiers.slice(0);
    for (const modifier of modifiersClone) {
      if (!modifier.getStackCount()) {
        modifiers.splice(modifiers.indexOf(modifier), 1);
      }
    }

    this.updatePartyForModifiers(player ? this.getPlayerParty(playerIndex) : this.getEnemyParty(), instant);
    refreshSoulBondHpForParties();
    if (!player || !this.twoPlayerMode || playerIndex === this.getPlayerModifierBarPlayerIndex()) {
      if (player) {
        this.modifierBar.updateModifiers(this.getPlayerModifierBarModifiers(playerIndex));
      } else {
        this.enemyModifierBar.updateModifiers(modifiers);
      }
    }
    if (!player) {
      this.updateUIPositions();
    }
  }

  updatePartyForModifiers(party: Pokemon[], instant?: boolean): Promise<void> {
    return new Promise(resolve => {
      withSoulBondStatRefresh(() => party.forEach(p => p.calculateStats()));
      Promise.allSettled(party.map(p => p.updateInfo(instant))).then(() => resolve());
    });
  }

  hasModifier(modifier: PersistentModifier, enemy = false, playerIndex: PlayerIndex = this.activePlayerIndex): boolean {
    const modifiers = enemy ? this.enemyModifiers : this.getPlayerModifiers(playerIndex);
    return modifiers.indexOf(modifier) > -1;
  }

  /**
   * Removes a currently owned item. If the item is stacked, the entire item stack
   * gets removed. This function does NOT apply in-battle effects, such as Unburden.
   * If in-battle effects are needed, use {@linkcode Pokemon.loseHeldItem} instead.
   * @param modifier The item to be removed.
   * @param enemy `true` to remove an item owned by the enemy rather than the player; default `false`.
   * @returns `true` if the item exists and was successfully removed, `false` otherwise
   */
  removeModifier(
    modifier: PersistentModifier,
    enemy = false,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): boolean {
    const modifiers = enemy ? this.enemyModifiers : this.getPlayerModifiers(playerIndex);
    const modifierIndex = modifiers.indexOf(modifier);
    if (modifierIndex > -1) {
      modifiers.splice(modifierIndex, 1);
      if (isDestinyKnot(modifier)) {
        refreshSoulBondHpForParties();
      }
      if (modifier instanceof PokemonFormChangeItemModifier) {
        const pokemon = this.getPokemonById(modifier.pokemonId);
        if (pokemon) {
          modifier.apply(pokemon, false);
        }
      }
      return true;
    }

    return false;
  }

  /**
   * Get all of the modifiers that match `modifierType`
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @returns the list of all modifiers that matched `modifierType`.
   */
  getModifiers<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): T[] {
    return this.getModifierList(player, playerIndex).filter((m): m is T => m instanceof modifierType);
  }

  getModifiersForPlayer<T extends PersistentModifier>(modifierType: Constructor<T>, playerIndex: PlayerIndex): T[] {
    return this.getModifiers(modifierType, true, playerIndex);
  }

  /**
   * Get all of the modifiers that pass the `modifierFilter` function
   * @param modifierFilter The function used to filter a target's modifiers
   * @param isPlayer Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @returns the list of all modifiers that passed the `modifierFilter` function
   */
  findModifiers(
    modifierFilter: ModifierPredicate,
    isPlayer = true,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): PersistentModifier[] {
    return this.getModifierList(isPlayer, playerIndex).filter(modifierFilter);
  }

  findModifiersForPlayer(modifierFilter: ModifierPredicate, playerIndex: PlayerIndex): PersistentModifier[] {
    return this.findModifiers(modifierFilter, true, playerIndex);
  }

  findModifiersForPokemon(modifierFilter: ModifierPredicate, pokemon: Pokemon): PersistentModifier[] {
    const playerIndex = pokemon.isPlayer() ? this.getPlayerIndexForPokemon(pokemon) : undefined;
    return this.findModifiers(modifierFilter, pokemon.isPlayer(), playerIndex);
  }

  /**
   * Find the first modifier that pass the `modifierFilter` function
   * @param modifierFilter The function used to filter a target's modifiers
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @returns the first modifier that passed the `modifierFilter` function; `undefined` if none passed
   */
  findModifier(
    modifierFilter: ModifierPredicate,
    player = true,
    playerIndex: PlayerIndex = this.activePlayerIndex,
  ): PersistentModifier | undefined {
    return this.getModifierList(player, playerIndex).find(modifierFilter);
  }

  findModifierForPlayer(modifierFilter: ModifierPredicate, playerIndex: PlayerIndex): PersistentModifier | undefined {
    return this.findModifier(modifierFilter, true, playerIndex);
  }

  findModifierForPokemon(modifierFilter: ModifierPredicate, pokemon: Pokemon): PersistentModifier | undefined {
    const playerIndex = pokemon.isPlayer() ? this.getPlayerIndexForPokemon(pokemon) : undefined;
    return this.findModifier(modifierFilter, pokemon.isPlayer(), playerIndex);
  }

  /**
   * Apply all modifiers that match `modifierType` in a random order
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @param args The list of arguments needed to invoke `modifierType.apply`
   * @returns the list of all modifiers that matched `modifierType` and were applied.
   */
  applyShuffledModifiers<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    ...args: Parameters<T["apply"]>
  ): T[] {
    let modifiers = this.getModifierList(player).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    this.executeWithSeedOffset(
      () => {
        const shuffleModifiers = mods => {
          if (mods.length === 0) {
            return mods;
          }
          const rand = randSeedInt(mods.length);
          return [mods[rand], ...shuffleModifiers(mods.filter((_, i) => i !== rand))];
        };
        modifiers = shuffleModifiers(modifiers);
      },
      this.currentBattle.turn << 4,
      this.waveSeed,
    );
    return this.applyModifiersInternal(modifiers, player, args);
  }

  /**
   * Apply all modifiers that match `modifierType`
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @param args The list of arguments needed to invoke `modifierType.apply`
   * @returns the list of all modifiers that matched `modifierType` and were applied.
   */
  applyModifiers<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    ...args: Parameters<T["apply"]>
  ): T[] {
    const modifiers = this.getModifierList(player).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    return this.applyModifiersInternal(modifiers, player, args);
  }

  applyModifiersForPlayer<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    playerIndex: PlayerIndex,
    ...args: Parameters<T["apply"]>
  ): T[] {
    const modifiers = this.getPlayerModifiers(playerIndex).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    return this.applyModifiersInternal(modifiers, true, args);
  }

  applyModifiersForPokemon<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    pokemon: Pokemon,
    ...args: Parameters<T["apply"]>
  ): T[] {
    const playerIndex = pokemon.isPlayer() ? this.getPlayerIndexForPokemon(pokemon) : undefined;
    if (pokemon.isPlayer() && playerIndex !== undefined) {
      return this.applyModifiersForPlayer(modifierType, playerIndex, ...args);
    }
    return this.applyModifiers(modifierType, pokemon.isPlayer(), ...args);
  }

  private getVsEnemyModifierLaneForPokemon(pokemon: Pokemon): PlayerIndex | undefined {
    if (pokemon.isPlayer()) {
      return undefined;
    }

    if (this.currentBattle?.mysteryEncounterSoloPlayerIndex !== undefined) {
      return this.currentBattle.mysteryEncounterSoloPlayerIndex;
    }

    const fieldIndex = pokemon.getFieldIndex();
    // Mystery encounters can compact the lanes when some players choose not to fight.
    const encounterOwner = this.currentBattle?.playerFieldOwners?.[fieldIndex];
    if (encounterOwner !== undefined) {
      return encounterOwner;
    }
    return this.getActivePlayerIndexes().includes(fieldIndex as PlayerIndex) ? (fieldIndex as PlayerIndex) : undefined;
  }

  private getEnemyModifierListForLane(playerIndex?: PlayerIndex): PersistentModifier[] {
    if (playerIndex === undefined) {
      return this.enemyModifiers;
    }

    return this.enemyModifiers.concat(this.vsEnemyModifiersByPlayer[playerIndex]);
  }

  applyEnemyModifiersForPokemon<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    pokemon: Pokemon,
    ...args: Parameters<T["apply"]>
  ): T[] {
    return this.applyEnemyModifiersForLane(
      modifierType,
      this.getVsEnemyModifierLaneForPokemon(pokemon),
      ...args,
    );
  }

  applyEnemyModifiersForLane<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    playerIndex: PlayerIndex | undefined,
    ...args: Parameters<T["apply"]>
  ): T[] {
    const modifiers = this.getEnemyModifierListForLane(playerIndex).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    return this.applyModifiersInternal(modifiers, false, args);
  }

  applyShuffledEnemyModifiersForPokemon<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    pokemon: Pokemon,
    ...args: Parameters<T["apply"]>
  ): T[] {
    return this.applyShuffledEnemyModifiersForLane(
      modifierType,
      this.getVsEnemyModifierLaneForPokemon(pokemon),
      ...args,
    );
  }

  applyShuffledEnemyModifiersForLane<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    playerIndex: PlayerIndex | undefined,
    ...args: Parameters<T["apply"]>
  ): T[] {
    let modifiers = this.getEnemyModifierListForLane(playerIndex).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    this.executeWithSeedOffset(
      () => {
        const shuffleModifiers = (mods: T[]): T[] => {
          if (mods.length === 0) {
            return mods;
          }
          const rand = randSeedInt(mods.length);
          return [mods[rand], ...shuffleModifiers(mods.filter((_, i) => i !== rand))];
        };
        modifiers = shuffleModifiers(modifiers);
      },
      this.currentBattle.turn << 4,
      this.waveSeed,
    );
    return this.applyModifiersInternal(modifiers, false, args);
  }

  /** Helper function to apply all passed modifiers */
  applyModifiersInternal<T extends PersistentModifier>(
    modifiers: T[],
    player: boolean,
    args: Parameters<T["apply"]>,
  ): T[] {
    const appliedModifiers: T[] = [];
    for (const modifier of combinePenPalGiftEffects(modifiers)) {
      if (modifier.apply(...args)) {
        console.log("Applied", modifier.type.name, player ? "" : "(enemy)");
        appliedModifiers.push(modifier);
      }
    }

    return appliedModifiers;
  }

  /**
   * Apply the first modifier that matches `modifierType`
   * @param modifierType The type of modifier to apply; must extend {@linkcode PersistentModifier}
   * @param player Whether to search the player (`true`) or the enemy (`false`); Defaults to `true`
   * @param args The list of arguments needed to invoke `modifierType.apply`
   * @returns the first modifier that matches `modifierType` and was applied; return `null` if none matched
   */
  applyModifier<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    player = true,
    ...args: Parameters<T["apply"]>
  ): T | null {
    const modifiers = this.getModifierList(player).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    for (const modifier of combinePenPalGiftEffects(modifiers)) {
      if (modifier.apply(...args)) {
        console.log("Applied", modifier.type.name, player ? "" : "(enemy)");
        return modifier;
      }
    }

    return null;
  }

  applyEnemyModifierForPokemon<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    pokemon: Pokemon,
    ...args: Parameters<T["apply"]>
  ): T | null {
    return this.applyEnemyModifierForLane(
      modifierType,
      this.getVsEnemyModifierLaneForPokemon(pokemon),
      ...args,
    );
  }

  applyEnemyModifierForLane<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    playerIndex: PlayerIndex | undefined,
    ...args: Parameters<T["apply"]>
  ): T | null {
    const modifiers = this.getEnemyModifierListForLane(playerIndex).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    for (const modifier of combinePenPalGiftEffects(modifiers)) {
      if (modifier.apply(...args)) {
        console.log("Applied", modifier.type.name, "(enemy)");
        return modifier;
      }
    }

    return null;
  }

  applyModifierForPlayer<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    playerIndex: PlayerIndex,
    ...args: Parameters<T["apply"]>
  ): T | null {
    const modifiers = this.getPlayerModifiers(playerIndex).filter(
      (m): m is T => m instanceof modifierType && m.shouldApply(...args),
    );
    for (const modifier of combinePenPalGiftEffects(modifiers)) {
      if (modifier.apply(...args)) {
        console.log("Applied", modifier.type.name);
        return modifier;
      }
    }

    return null;
  }

  applyModifierForPokemon<T extends PersistentModifier>(
    modifierType: Constructor<T>,
    pokemon: Pokemon,
    ...args: Parameters<T["apply"]>
  ): T | null {
    const playerIndex = pokemon.isPlayer() ? this.getPlayerIndexForPokemon(pokemon) : undefined;
    if (pokemon.isPlayer() && playerIndex !== undefined) {
      return this.applyModifierForPlayer(modifierType, playerIndex, ...args);
    }
    return this.applyModifier(modifierType, pokemon.isPlayer(), ...args);
  }

  triggerPokemonFormChange(
    pokemon: Pokemon,
    formChangeTriggerType: Constructor<SpeciesFormChangeTrigger>,
    delayed = false,
    modal = false,
    component?: FusionComponent,
    onFormChange?: (formChange: SpeciesFormChange) => void,
  ): boolean {
    if (
      speciesDataRegistry.hasFormChanges(pokemon.species.speciesId)
      || (pokemon.isFusion()
        && pokemon.fusionSpecies
        && speciesDataRegistry.hasFormChanges(pokemon.fusionSpecies.speciesId))
    ) {
      // in case this is NECROZMA, determine which forms this
      const includeBodyFormChanges = component !== "donor";
      const includeFusionFormChanges = component !== "body";
      const matchingFormChangeOpts = [
        ...(includeBodyFormChanges && speciesDataRegistry.hasFormChanges(pokemon.species.speciesId)
          ? speciesDataRegistry
              .getFormChanges(pokemon.species.speciesId)
              .filter(fc => fc.findTrigger(formChangeTriggerType) && fc.canChange(pokemon))
          : []),
        ...(includeFusionFormChanges
        && pokemon.isFusion()
        && pokemon.fusionSpecies
        && speciesDataRegistry.hasFormChanges(pokemon.fusionSpecies.speciesId)
          ? speciesDataRegistry
              .getFormChanges(pokemon.fusionSpecies.speciesId)
              .filter(fc => pokemon.canApplyFusionFormChange(fc, formChangeTriggerType))
          : []),
      ];
      let matchingFormChange: SpeciesFormChange | null;
      if (pokemon.hasSpecies(SpeciesId.NECROZMA) && matchingFormChangeOpts.length > 1) {
        const playerIndex = pokemon.isPlayer() ? this.getPlayerIndexForPokemon(pokemon) : undefined;
        // Ultra Necrozma is changing its form back, so we need to figure out into which form it devolves.
        const formChangeItemModifiers = (
          this.findModifiers(
            m => m instanceof PokemonFormChangeItemModifier && m.pokemonId === pokemon.id,
            pokemon.isPlayer(),
            playerIndex,
          ) as PokemonFormChangeItemModifier[]
        )
          .filter(m => m.active)
          .map(m => m.formChangeItem);

        matchingFormChange = formChangeItemModifiers.includes(FormChangeItem.N_LUNARIZER)
          ? matchingFormChangeOpts[0]
          : formChangeItemModifiers.includes(FormChangeItem.N_SOLARIZER)
            ? matchingFormChangeOpts[1]
            : null;
      } else {
        matchingFormChange = matchingFormChangeOpts[0];
      }
      if (matchingFormChange) {
        if (onFormChange) {
          onFormChange(matchingFormChange);
          return true;
        }
        let phase: Phase;
        if (pokemon.isPlayer() && !matchingFormChange.quiet) {
          phase = this.phaseManager.create(
            "FormChangePhase",
            pokemon,
            matchingFormChange,
            modal,
            this.getPlayerIndexForPokemon(pokemon) ?? this.activePlayerIndex,
          );
        } else {
          phase = this.phaseManager.create("QuietFormChangePhase", pokemon, matchingFormChange);
        }
        if (pokemon.isPlayer() && !matchingFormChange.quiet && modal) {
          this.phaseManager.overridePhase(phase);
        } else if (delayed) {
          this.phaseManager.pushPhase(phase);
        } else {
          this.phaseManager.unshiftPhase(phase);
        }
        return true;
      }
    }

    return false;
  }

  triggerPokemonBattleAnim(
    pokemon: Pokemon,
    battleAnimType: PokemonAnimType,
    fieldAssets?: Phaser.GameObjects.Sprite[],
    delayed = false,
  ): boolean {
    const phaseManager = this.phaseManager;
    const phase: Phase = phaseManager.create("PokemonAnimPhase", battleAnimType, pokemon, fieldAssets);
    if (delayed) {
      phaseManager.pushPhase(phase);
    } else {
      phaseManager.unshiftPhase(phase);
    }
    return true;
  }

  validateAchvs<T extends Achv>(achvType: Constructor<T>, ...args: NonNullable<Parameters<T["validate"]>[0]>): void {
    this.validateAchvsForPlayer(achvType, this.activePlayerIndex, ...args);
  }

  validateAchvsForPlayer<T extends Achv>(
    achvType: Constructor<T>,
    playerIndex: PlayerIndex,
    ...args: NonNullable<Parameters<T["validate"]>[0]>
  ): void {
    const filteredAchvs = Object.values(achvs).filter(a => a instanceof achvType);
    for (const achv of filteredAchvs) {
      this.validateAchvForPlayer(achv, playerIndex, args);
    }
  }

  validateAchv<T extends Achv>(achv: T, args?: Parameters<T["validate"]>[0]): boolean {
    return this.validateAchvForPlayer(achv, this.activePlayerIndex, args);
  }

  validateAchvForPlayer<T extends Achv>(
    achv: T,
    playerIndex: PlayerIndex,
    args?: Parameters<T["validate"]>[0],
  ): boolean {
    const gameData = this.getPlayerGameData(playerIndex);
    if (
      (!Object.hasOwn(gameData.achvUnlocks, achv.id) || activeOverrides.ACHIEVEMENTS_REUNLOCK_OVERRIDE)
      && achv.validate(args)
    ) {
      gameData.achvUnlocks[achv.id] = Date.now();
      this.ui.achvBar.showAchv(achv);
      if (Object.hasOwn(vouchers, achv.id)) {
        this.validateVoucherForPlayer(vouchers[achv.id], playerIndex);
      }
      return true;
    }

    return false;
  }

  validateVoucher(voucher: Voucher, args?: unknown[]): boolean {
    return this.validateVoucherForPlayer(voucher, this.activePlayerIndex, args);
  }

  validateVoucherForPlayer(voucher: Voucher, playerIndex: PlayerIndex, args?: unknown[]): boolean {
    const gameData = this.getPlayerGameData(playerIndex);
    if (!Object.hasOwn(gameData.voucherUnlocks, voucher.id) && voucher.validate(args)) {
      gameData.voucherUnlocks[voucher.id] = Date.now();
      this.ui.achvBar.showAchv(voucher);
      gameData.voucherCounts[voucher.voucherType]++;
      this.savePlayerSystemSaveLocal(playerIndex);
      return true;
    }

    return false;
  }

  public updateGameInfo(): void {
    const variantMap = {
      [0]: "Normal",
      [1]: "Rare",
      [2]: "Epic",
    };
    const gameInfo = {
      //! Make sure to update this in accordance with semver when the output is changed
      // cf https://semver.org/
      gameInfoVersion: "2.0.0",
      playTime: this.sessionPlayTime ?? 0,
      gameMode: this.currentBattle ? this.gameMode.getName() : "Title",
      biome: this.currentBattle ? getBiomeName(this.arena.biomeId) : "",
      wave: this.currentBattle?.waveIndex ?? 0,
      party:
        this.party?.map(p => ({
          name: p.name,
          nickname: p.nickname ? decodeNickname(p.nickname, p.name) : "",
          gender: capitalizeFirstLetterOnly(Gender[p.gender]),
          form: p.getFormKey(),
          // Does not include temporary changes, such as those from Transform, Forest's Curse, etc
          // Ignores Tera type
          types: p
            .getTypes({ includeTeraType: false, bypassSummonData: true, ignoreThirdType: true })
            .map(pType => capitalizeFirstLetterOnly(PokemonType[pType])),
          // Includes temporary changes, such as those from Transform, Forest's Curse, etc
          // Ignores Tera type
          tempTypes:
            p.summonData.types.length > 0 || p.summonData.addedType
              ? p.getTypes({ includeTeraType: false }).map(pType => capitalizeFirstLetterOnly(PokemonType[pType]))
              : [],
          teraType: capitalizeFirstLetterOnly(PokemonType[p.getTeraType()]),
          isTerastallized: p.isTerastallized,
          level: p.level,
          currentHP: p.hp,
          maxHP: p.getMaxHp(),
          status: p.status?.effect ? capitalizeFirstLetterOnly(StatusEffect[p.status.effect]) : "",
          // the pokemon's actual moveset
          moveset: p.getMoveset(true).map(move => move.getName()),
          // the pokemon's temporary moveset, e.g. from Transform
          // biome-ignore lint/style/useExplicitLengthCheck: doubles as a null check
          tempMoveset: p.summonData.moveset?.length ? p.getMoveset().map(move => move.getName()) : [],
          // the pokemon's actual ability
          ability: p.getAbility(true).name,
          // the pokemon's temporary ability, e.g. from Transform or Skill Swap
          tempAbility: p.summonData.ability ? p.getAbility().name : "",
          passiveAbility: p.getPassiveAbility().name,
          isPassiveEnabled: p.hasPassive(),
          nature: capitalizeFirstLetterOnly(Nature[p.getNature()]),
          baseStats: {
            atk: p.getStat(Stat.ATK),
            def: p.getStat(Stat.DEF),
            spAtk: p.getStat(Stat.SPATK),
            spDef: p.getStat(Stat.SPDEF),
            speed: p.getStat(Stat.SPD),
          },
          // e.g. from Transform
          tempStats: p.summonData.stats.some(v => v > 0)
            ? {
                atk: p.getStat(Stat.ATK, false),
                def: p.getStat(Stat.DEF, false),
                spAtk: p.getStat(Stat.SPATK, false),
                spDef: p.getStat(Stat.SPDEF, false),
                speed: p.getStat(Stat.SPD, false),
              }
            : {},
          statStages: {
            atk: p.getStatStage(Stat.ATK),
            def: p.getStatStage(Stat.DEF),
            spAtk: p.getStatStage(Stat.SPATK),
            spDef: p.getStatStage(Stat.SPDEF),
            speed: p.getStatStage(Stat.SPD),
            acc: p.getStatStage(Stat.ACC),
            eva: p.getStatStage(Stat.EVA),
          },
          shiny: p.isShiny(),
          variant: p.isShiny() ? variantMap[p.getVariant()] : "N/A",
          isFusion: p.isFusion(),
        })) ?? [],
    };
    // TODO: Don't store it here
    (window as any).gameInfo = gameInfo;
  }

  /**
   * This function retrieves the sprite and audio keys for active Pokemon.
   * Active Pokemon include both enemy and player Pokemon of the current wave.
   * Note: Questions on garbage collection go to `@frutescens`
   * @returns a string array of active sprite and audio keys that should not be deleted
   */
  getActiveKeys(): string[] {
    const keys: string[] = [];
    const playerPokemon: PlayerPokemon[] = this.twoPlayerMode
      ? this.getActivePlayerIndexes().flatMap(playerIndex => this.getPlayerParty(playerIndex))
      : this.getPlayerParty();
    let activePokemon: (PlayerPokemon | EnemyPokemon)[] = playerPokemon.concat(this.getEonFluteGuests());
    activePokemon = activePokemon.concat(this.getEnemyParty());
    for (const p of activePokemon) {
      keys.push(p.getSpriteKey(true));
      if (p.isPlayer()) {
        keys.push(p.getBattleSpriteKey(true, true));
      }
      keys.push(p.species.getCryKey(p.formIndex));
      if (p.fusionSpecies) {
        keys.push(p.fusionSpecies.getCryKey(p.fusionFormIndex));
      }
    }
    return keys;
  }

  private getMewGauntletNextSpeciesId(activePlayerPokemon: Pokemon[], usedSpeciesIds: SpeciesId[]): SpeciesId {
    const MEW_GAUNTLET_OPTIONS = [
      SpeciesId.MEWTWO,
      SpeciesId.LUGIA,
      SpeciesId.HO_OH,
      SpeciesId.KYOGRE,
      SpeciesId.GROUDON,
      SpeciesId.RAYQUAZA,
      SpeciesId.DIALGA,
      SpeciesId.PALKIA,
      SpeciesId.GIRATINA,
      SpeciesId.RESHIRAM,
      SpeciesId.ZEKROM,
      SpeciesId.KYUREM,
      SpeciesId.XERNEAS,
      SpeciesId.YVELTAL,
      SpeciesId.ZYGARDE,
      SpeciesId.SOLGALEO,
      SpeciesId.LUNALA,
      SpeciesId.ZACIAN,
      SpeciesId.ZAMAZENTA,
      SpeciesId.CALYREX,
      SpeciesId.KORAIDON,
      SpeciesId.MIRAIDON,
      SpeciesId.TERAPAGOS,
      SpeciesId.MARSHADOW,
      SpeciesId.JIRACHI,
    ];

    const usedSpeciesIdSet = new Set(usedSpeciesIds);
    const availableOptions = MEW_GAUNTLET_OPTIONS.filter(speciesId => !usedSpeciesIdSet.has(speciesId));

    if (availableOptions.length === 0) {
      return SpeciesId.MEWTWO;
    }
    const scoredOptions = availableOptions.map(speciesId => {
      const species = speciesDataRegistry.getSpecies(speciesId);
      const types = [species.type1, species.type2].filter(type => type !== null);

      const score = activePlayerPokemon.reduce((total, playerPokemon) => {
        const playerTypes = playerPokemon.getTypes({
          includeTeraType: false,
          returnOriginalTypesIfStellar: true,
          ignoreThirdType: true,
        });
        const bestMultiplier = Math.max(
          ...types.map(type =>
            playerTypes.reduce((multiplier, playerType) => multiplier * getTypeDamageMultiplier(type, playerType), 1),
          ),
        );
        return total + bestMultiplier;
      }, 0);
      return { speciesId, score };
    });
    const bestScore = Math.max(...scoredOptions.map(option => option.score));
    const bestOptions = scoredOptions.filter(option => option.score === bestScore);

    return bestOptions[randSeedInt(bestOptions.length)].speciesId;
  }
  //return availableOptions[randSeedInt(availableOptions.length)];
  /**
   * Initialized the 2nd phase of the final boss (e.g. form-change for Eternatus)
   * @param pokemon The (enemy) pokemon
   */
  initFinalBossPhaseTwo(pokemon: Pokemon): void {
    if (!this.currentBattle.isClassicFinalBoss || !pokemon.isEnemy() || !pokemon.isBoss()) {
      this.phaseManager.shiftPhase();
      return;
    }

    if (isUnownRealFinalBossWave(this.currentBattle.waveIndex, this.gameMode.modeId)) {
      this.phaseManager.shiftPhase();
      return;
    }

    if (this.currentBattle.mewtwoFinalBossState) {
      this.phaseManager.shiftPhase();
      return;
    }

    const unownTeaserState = this.currentBattle.unownTeaserState;
    if (unownTeaserState?.pokemonId === pokemon.id) {
      this.initUnownTeaserNextGlyph(pokemon);
      return;
    }

    if (pokemon.bossSegmentIndex >= 1) {
      this.phaseManager.shiftPhase();
      return;
    }

    const mewGauntletState = this.currentBattle.mewGauntletState;
    if (mewGauntletState?.pokemonId === pokemon.id) {
      this.initMewGauntletNextPhase(pokemon);
      return;
    }
    if (isClassicFinalBossPhaseTwo(pokemon)) {
      this.phaseManager.shiftPhase();
      return;
    }

    audioManager.fadeOutBgm(2000, true);
    this.ui.showDialogue(
      getClassicFinalBossDialogue(pokemon.species.speciesId).firstStageWin,
      pokemon.species.name,
      undefined,
      () => {
        switch (pokemon.species.speciesId) {
          case SpeciesId.ETERNATUS: {
            const finalBossMBH = getModifierType(modifierTypes.MINI_BLACK_HOLE).newModifier(
              pokemon,
            ) as TurnHeldItemTransferModifier;
            finalBossMBH.setTransferrableFalse();
            this.addEnemyModifier(finalBossMBH, false, true);
            pokemon.generateAndPopulateMoveset(false, 1);
            this.setFieldScale(0.75);
            this.triggerPokemonFormChange(pokemon, SpeciesFormChangeManualTrigger, false);
            break;
          }
          case SpeciesId.NECROZMA: {
            const currentFormKey = pokemon.species.forms[pokemon.formIndex]?.formKey ?? "";
            const ultraFormIndex = pokemon.species.forms.findIndex(form => form.formKey === "ultra");
            if (ultraFormIndex < 0) {
              this.phaseManager.shiftPhase();
              return;
            }
            const finalBossMBH = getModifierType(modifierTypes.MINI_BLACK_HOLE).newModifier(
              pokemon,
            ) as TurnHeldItemTransferModifier;
            finalBossMBH.setTransferrableFalse();
            this.addEnemyModifier(finalBossMBH, false, true);
            pokemon.getStatStages().fill(0);
            pokemon.generateAndPopulateMoveset(false, ultraFormIndex);
            this.setFieldScale(0.75);
            this.phaseManager.unshiftNew(
              "QuietFormChangePhase",
              pokemon,
              new SpeciesFormChange({
                speciesId: SpeciesId.NECROZMA,
                preFormKey: currentFormKey,
                evoFormKey: "ultra",
                trigger: new SpeciesFormChangeManualTrigger(),
                quiet: true,
              }),
            );
            break;
          }
          case SpeciesId.ARCEUS: {
            const currentFormKey = pokemon.species.forms[pokemon.formIndex]?.formKey ?? "";
            const legendFormIndex = pokemon.species.forms.findIndex(form => form.formKey === "legend");
            if (legendFormIndex < 0) {
              this.phaseManager.shiftPhase();
              return;
            }
            pokemon.getStatStages().fill(0);
            pokemon.generateAndPopulateMoveset(false, legendFormIndex);
            this.setFieldScale(0.75);
            this.phaseManager.unshiftNew(
              "QuietFormChangePhase",
              pokemon,
              new SpeciesFormChange({
                speciesId: SpeciesId.ARCEUS,
                preFormKey: currentFormKey,
                evoFormKey: "legend",
                trigger: new SpeciesFormChangeManualTrigger(),
                quiet: true,
              }),
            );
            break;
          }
          default:
            this.phaseManager.shiftPhase();
            return;
        }

        if (!this.twoPlayerMode) {
          this.currentBattle.double = true;
          const availablePartyMembers = this.getPlayerParty().filter(p => p.isAllowedInBattle());
          if (availablePartyMembers.length > 1) {
            this.phaseManager.pushNew("ToggleDoublePositionPhase", true);
            if (!availablePartyMembers[1].isOnField()) {
              this.phaseManager.pushNew("SummonPhase", 1);
              this.phaseManager.pushNew("PostSummonPhase", 1);
            }
          }
        }

        this.phaseManager.shiftPhase();
      },
    );
  }

  private initUnownTeaserNextGlyph(pokemon: Pokemon): void {
    const unownTeaserState = this.currentBattle.unownTeaserState;
    if (!unownTeaserState || unownTeaserState.pokemonId !== pokemon.id) {
      this.phaseManager.shiftPhase();
      return;
    }

    const nextFormKey = unownTeaserState.formKeys[unownTeaserState.glyphIndex + 1];
    if (!nextFormKey) {
      this.phaseManager.shiftPhase();
      return;
    }

    unownTeaserState.glyphIndex++;
    pokemon.getStatStages().fill(0);
    pokemon.findAndRemoveTags(() => true);
    pokemon.resetStatus(false, true, false, false);

    void pokemon
      .changeForm(
        new SpeciesFormChange({
          speciesId: SpeciesId.UNOWN,
          preFormKey: pokemon.getFormKey(),
          evoFormKey: nextFormKey,
          trigger: new SpeciesFormChangeManualTrigger(),
          quiet: true,
        }),
      )
      .then(() => {
        const enemyPokemon = pokemon as EnemyPokemon;
        enemyPokemon.generateAndPopulateMoveset(false, enemyPokemon.formIndex);
        enemyPokemon.bossSegments = 1;
        enemyPokemon.bossSegmentIndex = 0;
        enemyPokemon.initBattleInfo();
        enemyPokemon.cry();

        this.phaseManager.unshiftNew(
          "PokemonHealPhase",
          enemyPokemon.getBattlerIndex(),
          enemyPokemon.getMaxHp(),
          { showFullHpMessage: false, skipAnim: false, revive: false, healStatus: true },
        );
        this.phaseManager.shiftPhase();
      });
  }

  private initMewGauntletNextPhase(pokemon: Pokemon): void {
    const mewGauntletState = this.currentBattle.mewGauntletState;
    if (!mewGauntletState || mewGauntletState.pokemonId !== pokemon.id) {
      this.phaseManager.shiftPhase();
      return;
    }
    if (mewGauntletState.phase >= 7) {
      this.phaseManager.shiftPhase();
      return;
    }

    const activePlayerPokemon = this.getPlayerField().filter(pokemon => pokemon && !pokemon.isFainted());

    const nextSpeciesId =
      mewGauntletState.phase === 6
        ? SpeciesId.MEW
        : this.getMewGauntletNextSpeciesId(activePlayerPokemon, mewGauntletState.usedSpeciesIds);

    mewGauntletState.phase++;
    mewGauntletState.usedSpeciesIds.push(nextSpeciesId);
    this.phaseManager.unshiftNew("QuietSpeciesChangePhase", pokemon, nextSpeciesId);
    this.phaseManager.shiftPhase();
  }

  /**
   * Updates Exp and level values for Player's party, adding new level up phases as required
   * @param expValue raw value of exp to split among participants, OR the base multiplier to use with waveIndex
   * @param pokemonDefeated If true, will increment Macho Brace stacks and give the party Pokemon friendship increases
   * @param useWaveIndexMultiplier Default `false`. If true, will multiply expValue by a scaling waveIndex multiplier. Not needed if expValue is already scaled by level/wave
   * @param participantIds - A `Set` containing the IDs of all Pokemon that will share the EXP earned.
   * If omitted, will default to the current battle's participants.
   */
  applyPartyExp(
    expValue: number,
    pokemonDefeated: boolean,
    useWaveIndexMultiplier = false,
    participantIds = this.currentBattle.playerParticipantIds,
    playerIndex?: PlayerIndex,
  ): void {
    if (this.twoPlayerMode && playerIndex === undefined) {
      const previousPlayerIndex = this.activePlayerIndex;
      for (const expPlayerIndex of this.getBattleParticipantPlayerIndexes()) {
        this.setActivePlayerIndex(expPlayerIndex);
        this.applyPartyExp(expValue, pokemonDefeated, useWaveIndexMultiplier, participantIds, expPlayerIndex);
      }
      this.setActivePlayerIndex(previousPlayerIndex);
      return;
    }

    const expPlayerIndex = playerIndex ?? this.activePlayerIndex;
    if (this.twoPlayerMode) {
      this.setActivePlayerIndex(expPlayerIndex);
    }

    // TODO: make this code actually not insane
    const party = this.getPlayerParty(expPlayerIndex);
    const expShareModifier = this.findModifierForPlayer(
      m => m instanceof ExpShareModifier,
      expPlayerIndex,
    ) as ExpShareModifier;
    const expBalanceModifier = this.findModifierForPlayer(
      m => m instanceof ExpBalanceModifier,
      expPlayerIndex,
    ) as ExpBalanceModifier;
    const multipleParticipantExpBonusModifier = this.findModifierForPlayer(
      m => m instanceof MultipleParticipantExpBonusModifier,
      expPlayerIndex,
    ) as MultipleParticipantExpBonusModifier;
    const nonFaintedPartyMembers = party.filter(p => p.hp);
    const expPartyMembers = nonFaintedPartyMembers.filter(p => p.level < this.getMaxExpLevel());
    const partyMemberExp: number[] = [];
    // EXP value calculation is based off Pokemon.getExpValue
    if (useWaveIndexMultiplier) {
      expValue = Math.floor((expValue * this.currentBattle.waveIndex) / 5 + 1);
    }

    if (participantIds.size > 0) {
      if (
        this.currentBattle.battleType === BattleType.TRAINER
        || this.currentBattle.mysteryEncounter?.encounterMode === MysteryEncounterMode.TRAINER_BATTLE
      ) {
        expValue = Math.floor(expValue * 1.5);
      } else if (this.currentBattle.isBattleMysteryEncounter() && this.currentBattle.mysteryEncounter) {
        expValue = Math.floor(expValue * this.currentBattle.mysteryEncounter.expMultiplier);
      }
      for (const partyMember of nonFaintedPartyMembers) {
        const pId = partyMember.id;
        const participated = participantIds.has(pId);
        if (participated && pokemonDefeated) {
          partyMember.addFriendship(FRIENDSHIP_GAIN_FROM_BATTLE);
          const machoBraceModifier = partyMember.getHeldItems().find(m => m instanceof PokemonIncrementingStatModifier);
          if (machoBraceModifier && machoBraceModifier.stackCount < machoBraceModifier.getMaxStackCount()) {
            machoBraceModifier.stackCount++;
            this.updateModifiers(true, true, expPlayerIndex);
            partyMember.updateInfo();
          }
        }
        if (!expPartyMembers.includes(partyMember)) {
          continue;
        }
        if (!participated && !expShareModifier) {
          partyMemberExp.push(0);
          continue;
        }
        let expMultiplier = 0;
        if (participated) {
          expMultiplier += 1 / participantIds.size;
          if (participantIds.size > 1 && multipleParticipantExpBonusModifier) {
            expMultiplier += multipleParticipantExpBonusModifier.getStackCount() * 0.2;
          }
        } else if (expShareModifier) {
          expMultiplier += (expShareModifier.getStackCount() * 0.2) / participantIds.size;
        }
        if (partyMember.pokerus) {
          expMultiplier *= 1.5;
        }
        if (activeOverrides.XP_MULTIPLIER_OVERRIDE !== null) {
          expMultiplier = activeOverrides.XP_MULTIPLIER_OVERRIDE;
        }
        const pokemonExp = new NumberHolder(expValue * expMultiplier);
        this.applyModifiersForPlayer(PokemonExpBoosterModifier, expPlayerIndex, partyMember, pokemonExp);
        partyMemberExp.push(Math.floor(pokemonExp.value));
      }

      if (expBalanceModifier) {
        let totalLevel = 0;
        let totalExp = 0;
        expPartyMembers.forEach((expPartyMember, epm) => {
          totalExp += partyMemberExp[epm];
          totalLevel += expPartyMember.level;
        });

        const medianLevel = Math.floor(totalLevel / expPartyMembers.length);

        const recipientExpPartyMemberIndexes: number[] = [];
        expPartyMembers.forEach((expPartyMember, epm) => {
          if (expPartyMember.level <= medianLevel) {
            recipientExpPartyMemberIndexes.push(epm);
          }
        });

        const splitExp = Math.floor(totalExp / recipientExpPartyMemberIndexes.length);

        expPartyMembers.forEach((_partyMember, pm) => {
          partyMemberExp[pm] = Phaser.Math.Linear(
            partyMemberExp[pm],
            recipientExpPartyMemberIndexes.indexOf(pm) > -1 ? splitExp : 0,
            0.2 * expBalanceModifier.getStackCount(),
          );
        });
      }

      for (let pm = 0; pm < expPartyMembers.length; pm++) {
        const exp = partyMemberExp[pm];

        if (exp) {
          const partyMemberIndex = party.indexOf(expPartyMembers[pm]);
          this.phaseManager.unshiftPhase(
            expPartyMembers[pm].isOnField()
              ? this.phaseManager.create("ExpPhase", partyMemberIndex, exp, expPlayerIndex)
              : this.phaseManager.create("ShowPartyExpBarPhase", partyMemberIndex, exp, expPlayerIndex),
          );
        }
      }
    }
  }

  /**
   * Determine whether a wave should randomly generate a {@linkcode MysteryEncounter}.
   * Currently, the only modes that MEs are allowed in are Classic and Challenge.
   * Additionally, MEs cannot spawn outside of waves 10-180 in those modes
   * @param battleType - The {@linkcode BattleType} of the newly created battle
   * @param waveIndex - The wave number of the newly spawned wave
   * @returns Whether a Mystery Encounter should be generated.
   */
  private isWaveMysteryEncounter(battleType: BattleType, waveIndex: number): boolean {
    if (getDailyMysteryEncounter(waveIndex) != null) {
      return true;
    }

    if (this.isDebugForcedMysteryEncounterWave(battleType, waveIndex)) {
      return true;
    }

    if (!this.isMysteryEncounterValidForWave(battleType, waveIndex)) {
      return false;
    }

    if (this.arena.biomeId === BiomeId.SECRET_GARDEN) {
      return this.getForcedMysteryEncounterTypeForWave(battleType, waveIndex) != null;
    }

    if (this.isScheduledContestHallMysteryEncounterWave(battleType, waveIndex)) {
      return true;
    }

    if (this.isScheduledGtsMalfunctionMysteryEncounterWave(battleType, waveIndex)) {
      return true;
    }

    if (this.isScheduledDejaVuMysteryEncounterWave(battleType, waveIndex)) {
      return true;
    }

    if (this.mysteryEncounterSaveData.frequency === 0 && activeOverrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE === null) {
      return false;
    }

    const [lowestMysteryEncounterWave, highestMysteryEncounterWave] = this.gameMode.getMysteryEncounterLegalWaves();
    // Base spawn weight is BASE_MYSTERY_ENCOUNTER_SPAWN_WEIGHT/256, and increases
    // by the run's frequency/256 for each eligible wild floor without an encounter.
    const sessionEncounterRate = this.mysteryEncounterSaveData.encounterSpawnChance;
    const encounteredEvents = this.mysteryEncounterSaveData.encounteredEvents;

    // MEs can only spawn 3 or more waves after the previous ME, barring overrides
    const canSpawn =
      activeOverrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE !== null
      || encounteredEvents.length === 0
      || waveIndex > 3 + encounteredEvents.at(-1)!.waveIndex; // Bang on `at()` is justified due to the check for length === 0
    if (!canSpawn) {
      return false;
    }

    // If total number of encounters is lower than expected for the run, slightly favor a new encounter spawn (reverse as well)
    // Reduces occurrence of runs with total encounters significantly different from the run's target.
    // Favored rate changes can never exceed 50%. So if base rate is 15/256 and favored rate would add 200/256, result will be (15 + 128)/256
    const expectedEncountersByFloor =
      (this.mysteryEncounterSaveData.encounterTarget / (highestMysteryEncounterWave - lowestMysteryEncounterWave))
      * (waveIndex - lowestMysteryEncounterWave);
    const currentRunDiffFromAvg = expectedEncountersByFloor - encounteredEvents.length;
    const favoredEncounterRate =
      sessionEncounterRate
      + Math.min(currentRunDiffFromAvg * ANTI_VARIANCE_WEIGHT_MODIFIER, MYSTERY_ENCOUNTER_SPAWN_MAX_WEIGHT / 2);

    const successRate = activeOverrides.MYSTERY_ENCOUNTER_RATE_OVERRIDE ?? favoredEncounterRate;

    let roll = 0;
    // Always rolls the check on the same offset to ensure no RNG changes from reloading session
    this.executeWithSeedOffset(() => {
      roll = randSeedInt(MYSTERY_ENCOUNTER_SPAWN_MAX_WEIGHT);
    }, waveIndex * 3000);
    return roll < successRate;
  }

  private getForcedMysteryEncounterTypeForWave(
    battleType: BattleType,
    waveIndex: number,
  ): MysteryEncounterType | undefined {
    if (this.isDebugForcedMysteryEncounterWave(battleType, waveIndex)) {
      const encounterType = DEBUG_FORCED_MYSTERY_ENCOUNTERS[waveIndex]!;
      this.seedDebugForcedMysteryEncounterState(encounterType);
      return encounterType;
    }
    const overrideEncounterType = activeOverrides.MYSTERY_ENCOUNTER_OVERRIDE;
    if (
      overrideEncounterType != null
      && Object.hasOwn(allMysteryEncounters, overrideEncounterType)
      && this.gameMode.hasMysteryEncounters
      && battleType === BattleType.WILD
      && !this.gameMode.isBoss(waveIndex)
      && !this.gameMode.isFixedBattle(waveIndex)
      && !this.gameMode.isWaveFinal(waveIndex)
      && waveIndex % 10 !== 1
      && this.isMysteryEncounterEnabled(overrideEncounterType)
    ) {
      return overrideEncounterType;
    }

    if (
      this.arena.biomeId === BiomeId.SECRET_GARDEN
      && this.isMysteryEncounterValidForWave(battleType, waveIndex)
      && this.isSecretGardenPokePoachersAvailable()
    ) {
      return MysteryEncounterType.POKE_POACHERS;
    }
    if (this.isScheduledContestHallMysteryEncounterWave(battleType, waveIndex)) {
      return;
    }
    if (this.isScheduledGtsMalfunctionMysteryEncounterWave(battleType, waveIndex)) {
      return MysteryEncounterType.GTS_MALFUNCTION;
    }
    if (this.isScheduledDejaVuMysteryEncounterWave(battleType, waveIndex)) {
      return MysteryEncounterType.DEJA_VU;
    }
    if (isJollyRocketAvailable() && this.isMysteryEncounterValidForWave(battleType, waveIndex)
      && this.isMysteryEncounterEnabled(MysteryEncounterType.JOLLY_ROCKET)
      && this.isMysteryEncounterAllowedInMultiplayer(MysteryEncounterType.JOLLY_ROCKET)) {
      return MysteryEncounterType.JOLLY_ROCKET;
    }
    const type = this.mysteryEncounterSaveData.scheduledEncounter;
    if (type == null || waveIndex < FIRST_RESERVED_ENCOUNTER_WAVE
      || !this.isMysteryEncounterValidForWave(battleType, waveIndex)
      || this.gameMode.isFixedBattle(waveIndex) || this.gameMode.isWaveFinal(waveIndex)
      || this.isDebugForcedMysteryEncounterWave(battleType, waveIndex)
      || this.arena.biomeId === BiomeId.SECRET_GARDEN
      || !mysteryEncountersByBiome.get(this.arena.biomeId)?.includes(type)
      || this.mysteryEncounterSaveData.encounteredEvents.some(event => event.type === type)
      || timedEventManager.getEventMysteryEncountersDisabled().includes(type)
      || !this.isMysteryEncounterAllowedInMultiplayer(type)) {
      return;
    }
    const candidate = allMysteryEncounters[type];
    if (!candidate || candidate.disallowedGameModes?.includes(this.gameMode.modeId)
      || candidate.disallowedChallenges?.some(challenge => this.gameMode.hasChallenge(challenge))) {
      return;
    }
    // Checking party requirements can select a random participant. Don't advance the battle RNG
    // or modify the encounter template while checking whether to replace this wild wave.
    let eligible = false;
    this.executeWithSeedOffset(() => {
      eligible = new MysteryEncounter(candidate).meetsRequirements(waveIndex);
    }, waveIndex * 3000 + 1);
    return eligible ? type : undefined;
  }

  private isSecretGardenPokePoachersAvailable(): boolean {
    const encounterType = MysteryEncounterType.POKE_POACHERS;
    const encounter = allMysteryEncounters[encounterType];
    if (
      !encounter
      || !this.isMysteryEncounterEnabled(encounterType)
      || timedEventManager.getEventMysteryEncountersDisabled().includes(encounterType)
      || !encounter.meetsRequirements()
    ) {
      return false;
    }

    const maxAllowedEncounters = encounter.maxAllowedEncounters ?? 0;
    return (
      maxAllowedEncounters <= 0
      || this.mysteryEncounterSaveData.encounteredEvents.filter(event => event.type === encounterType).length
        < maxAllowedEncounters
    );
  }

  private isScheduledContestHallMysteryEncounterWave(battleType: BattleType, waveIndex: number): boolean {
    return (
      battleType === BattleType.WILD
      && this.isMysteryEncounterEnabled(MysteryEncounterType.CONTEST_HALL)
      && isContestHallScheduledEncounterDue(waveIndex)
    );
  }

  private isScheduledGtsMalfunctionMysteryEncounterWave(battleType: BattleType, waveIndex: number): boolean {
    const encounterType = MysteryEncounterType.GTS_MALFUNCTION;
    const encounter = allMysteryEncounters[encounterType];
    const maxAllowedEncounters = encounter?.maxAllowedEncounters ?? 0;
    const previousEncounters = this.mysteryEncounterSaveData.encounteredEvents.filter(
      event => event.type === encounterType,
    ).length;

    return (
      battleType === BattleType.WILD
      && !!encounter
      && this.twoPlayerMode
      && this.isMysteryEncounterEnabled(encounterType)
      && !timedEventManager.getEventMysteryEncountersDisabled().includes(encounterType)
      && this.isMysteryEncounterValidForWave(battleType, waveIndex)
      && waveIndex >= getGtsMalfunctionTargetWave()
      && (maxAllowedEncounters <= 0 || previousEncounters < maxAllowedEncounters)
      && this.getActivePlayerIndexes().every(playerIndex => this.getPokemonAllowedInBattle(playerIndex).length >= 2)
    );
  }

  private isScheduledDejaVuMysteryEncounterWave(battleType: BattleType, waveIndex: number): boolean {
    const encounterType = MysteryEncounterType.DEJA_VU;
    const encounter = allMysteryEncounters[encounterType];
    return (
      battleType === BattleType.WILD
      && !!encounter
      && this.isMysteryEncounterEnabled(encounterType)
      && !timedEventManager.getEventMysteryEncountersDisabled().includes(encounterType)
      && this.isMysteryEncounterValidForWave(battleType, waveIndex)
      && !!getDueDejaVuSchedule(this, waveIndex)
    );
  }

  private isDebugForcedMysteryEncounterWave(battleType: BattleType, waveIndex: number): boolean {
    const encounterType = DEBUG_FORCED_MYSTERY_ENCOUNTERS[waveIndex];
    return (
      encounterType != null
      && this.gameMode.hasMysteryEncounters
      && battleType === BattleType.WILD
      && !this.gameMode.isBoss(waveIndex)
      && !this.gameMode.isFixedBattle(waveIndex)
      && !this.gameMode.isWaveFinal(waveIndex)
      && this.isMysteryEncounterEnabled(
        encounterType,
        DEBUG_FORCED_MYSTERY_ENCOUNTER_BYPASS_REQUIREMENTS,
      )
      && !this.mysteryEncounterSaveData.encounteredEvents.some(
        event => event.type === encounterType,
      )
      && this.getActivePlayerIndexes().every(playerIndex => this.getPokemonAllowedInBattle(playerIndex).length > 0)
    );
  }

  private seedDebugForcedMysteryEncounterState(encounterType: MysteryEncounterType): void {
    if (encounterType === MysteryEncounterType.JOLLY_ROCKET) {
      const winter = this.seasonalEncounters.winter;
      winter.active = true;
      winter.resolved = false;
      winter.gifts = 4;
    }
    if (DEBUG_FORCED_MYSTERY_ENCOUNTER_PLAYER_MONEY == null) {
      return;
    }

    this.getActivePlayerIndexes().forEach(playerIndex => {
      this.setPlayerMoney(DEBUG_FORCED_MYSTERY_ENCOUNTER_PLAYER_MONEY, playerIndex);
    });
  }

  /**
   * Returns if a wave COULD spawn a {@linkcode MysteryEncounter}.
   * @param battleType - The {@linkcode BattleType} of the newly created battle
   * @param waveIndex - The wave number of the newly spawned wave
   * @returns Whether an ME can legally spawn on the given wave.
   * @see {@linkcode BattleScene.isWaveMysteryEncounter} - Function that rolls for ME creation on new wave start
   */
  public isMysteryEncounterValidForWave(battleType: BattleType, waveIndex: number): boolean {
    const [lowestMysteryEncounterWave, highestMysteryEncounterWave] = this.gameMode.getMysteryEncounterLegalWaves();
    return (
      this.gameMode.hasMysteryEncounters
      && battleType === BattleType.WILD
      && !this.gameMode.isBoss(waveIndex)
      && waveIndex % 10 !== 1
      && isBetween(waveIndex, lowestMysteryEncounterWave, highestMysteryEncounterWave)
      && this.isFarawayIslandTreasureAvailable()
    );
  }

  public getMysteryEncounterCompatibilityContext(): MysteryEncounterCompatibilityContext {
    return {
      twoPlayerMode: this.twoPlayerMode,
      twoPlayerVsMode: this.twoPlayerVsMode,
      multiplayerPlayerCount: this.multiplayerPlayerCount,
      twoPlayerPartySize: this.twoPlayerPartySize,
    };
  }

  public getMysteryEncounterCompatibilityMode(): MysteryEncounterCompatibilityMode {
    return getMysteryEncounterCompatibilityMode(this.getMysteryEncounterCompatibilityContext());
  }

  public getMysteryEncounterVsVariant(
    encounterType: MysteryEncounterType | undefined = this.currentBattle?.mysteryEncounter?.encounterType,
  ): MysteryEncounterVsVariant | undefined {
    return getMysteryEncounterVsVariant(this.getMysteryEncounterCompatibilityContext(), encounterType);
  }

  private getMultiplayerMysteryEncounterAllowlist(): readonly MysteryEncounterType[] {
    return getMysteryEncounterCompatibilityAllowlist(this.getMysteryEncounterCompatibilityContext());
  }

  private isMysteryEncounterAllowedInMultiplayer(encounterType: MysteryEncounterType): boolean {
    return !this.twoPlayerMode || this.getMultiplayerMysteryEncounterAllowlist().includes(encounterType);
  }

  private isFarawayIslandTreasureAvailable(): boolean {
    if (this.arena.biomeId !== BiomeId.FARAWAY_ISLAND) {
      return true;
    }

    const encounterType = MysteryEncounterType.FARAWAY_ISLAND_TREASURE;
    const encounter = allMysteryEncounters[encounterType];
    if (!encounter || !this.isMysteryEncounterEnabled(encounterType)) {
      return false;
    }

    const previousTreasureEncounters = this.mysteryEncounterSaveData.encounteredEvents.filter(
      event => event.type === encounterType,
    ).length;
    return previousTreasureEncounters < (encounter.maxAllowedEncounters ?? 0);
  }

  private isMysteryEncounterEnabled(encounterType: MysteryEncounterType, canBypass = false): boolean {
    return (
      this.isMysteryEncounterAllowedInMultiplayer(encounterType)
      && (canBypass || this.mysteryEncounterSaveData?.scheduledEncounter === encounterType
        || isMysteryEncounterEnabledBySettings(encounterType))
    );
  }

  /** Instantiate an already selected encounter; restoring it is not another spawn. */
  getMysteryEncounter(encounterType: MysteryEncounterType, templateOnly = false): MysteryEncounter {
    const template = allMysteryEncounters[encounterType];
    if (templateOnly) {
      return template;
    }
    const encounter = new MysteryEncounter(template);
    encounter.populateDialogueTokensFromRequirements();
    return encounter;
  }

  private rollMysteryEncounterType(waveIndex: number, forcedType?: MysteryEncounterType): MysteryEncounterType | undefined {
    let type: MysteryEncounterType | undefined;
    this.executeWithSeedOffset(() => {
      type = this.selectMysteryEncounterType(waveIndex, forcedType);
    }, waveIndex * 16);
    return type;
  }

  private selectMysteryEncounterType(waveIndex: number, forcedType?: MysteryEncounterType): MysteryEncounterType | undefined {
    const override = activeOverrides.MYSTERY_ENCOUNTER_OVERRIDE;
    if (override != null && Object.hasOwn(allMysteryEncounters, override) && this.isMysteryEncounterEnabled(override)) {
      return override;
    }
    const daily = getDailyMysteryEncounter(waveIndex);
    if (daily != null && this.isMysteryEncounterEnabled(daily)) {
      return daily;
    }
    if (forcedType != null) {
      return forcedType;
    }

    if (
      this.isMysteryEncounterEnabled(MysteryEncounterType.CONTEST_HALL)
      && isContestHallScheduledEncounterDue(waveIndex)
    ) {
      const contestHallEncounter = allMysteryEncounters[MysteryEncounterType.CONTEST_HALL];
      if (contestHallEncounter.meetsRequirements(waveIndex)) {
        return MysteryEncounterType.CONTEST_HALL;
      }
    }

    const forcedDebugType = DEBUG_FORCED_MYSTERY_ENCOUNTERS[waveIndex];
    const forcedDebugEncounter = forcedDebugType == null ? undefined : allMysteryEncounters[forcedDebugType];
    if (
      forcedDebugEncounter
      && this.isDebugForcedMysteryEncounterWave(BattleType.WILD, waveIndex)
      && (DEBUG_FORCED_MYSTERY_ENCOUNTER_BYPASS_REQUIREMENTS || forcedDebugEncounter.meetsRequirements(waveIndex))
    ) {
      this.seedDebugForcedMysteryEncounterState(forcedDebugEncounter.encounterType);
      return forcedDebugEncounter.encounterType;
    }

    // See Enum values for base tier weights
    const tierWeights = [
      MysteryEncounterTier.COMMON,
      MysteryEncounterTier.GREAT,
      MysteryEncounterTier.ULTRA,
      MysteryEncounterTier.ROGUE,
    ];

    // Adjust tier weights by previously encountered events to lower odds of only Common/Great in run
    // biome-ignore format: biome sucks at formatting this line
    for (const seenEncounterData of this.mysteryEncounterSaveData.encounteredEvents) {
      if (seenEncounterData.tier === MysteryEncounterTier.COMMON) {
        tierWeights[0] -= 6;
      } else if (seenEncounterData.tier === MysteryEncounterTier.GREAT) {
        tierWeights[1] -= 4;
      }
    }

    const totalWeight = tierWeights.reduce((a, b) => a + b);
    const tierValue = randSeedInt(totalWeight);
    const commonThreshold = totalWeight - tierWeights[0];
    const greatThreshold = totalWeight - tierWeights[0] - tierWeights[1];
    const ultraThreshold = totalWeight - tierWeights[0] - tierWeights[1] - tierWeights[2];
    let tier: MysteryEncounterTier | null =
      tierValue > commonThreshold
        ? MysteryEncounterTier.COMMON
        : tierValue > greatThreshold
          ? MysteryEncounterTier.GREAT
          : tierValue > ultraThreshold
            ? MysteryEncounterTier.ULTRA
            : MysteryEncounterTier.ROGUE;

    if (activeOverrides.MYSTERY_ENCOUNTER_TIER_OVERRIDE != null) {
      tier = activeOverrides.MYSTERY_ENCOUNTER_TIER_OVERRIDE;
    }

    let availableEncounters: MysteryEncounter[] = [];
    const previousEncounter = this.mysteryEncounterSaveData.encounteredEvents.at(-1)?.type ?? null; // TODO: This being `null` is a bit weird
    const disabledEncounters = timedEventManager.getEventMysteryEncountersDisabled();
    const biomeMysteryEncounters =
      mysteryEncountersByBiome.get(this.arena.biomeId)?.filter(enc => !disabledEncounters.includes(enc)) ?? [];
    // If no valid encounters exist at tier, checks next tier down, continuing until there are some encounters available
    while (availableEncounters.length === 0 && tier !== null) {
      availableEncounters = biomeMysteryEncounters
        .filter(encounterType => {
          if (!this.isMysteryEncounterEnabled(encounterType)) {
            return false;
          }
          const encounterCandidate = allMysteryEncounters[encounterType];
          if (!encounterCandidate) {
            return false;
          }
          if (
            timedEventManager.getMysteryEncounterTierForEvent(encounterType, encounterCandidate.encounterTier) !== tier
          ) {
            return false;
          }
          const disallowedGameModes = encounterCandidate.disallowedGameModes;
          if (
            disallowedGameModes
            && disallowedGameModes.length > 0
            && disallowedGameModes.includes(this.gameMode.modeId)
          ) {
            return false;
          }
          if (encounterCandidate.disallowedChallenges?.some(challenge => this.gameMode.hasChallenge(challenge))) {
            return false;
          }
          if (!encounterCandidate.meetsRequirements(waveIndex)) {
            return false;
          }
          if (previousEncounter !== null && encounterType === previousEncounter) {
            return false;
          }
          const cap = encounterCandidate.maxAllowedEncounters;
          return cap <= 0 || this.mysteryEncounterSaveData.encounteredEvents.filter(e => e.type === encounterType).length < cap;
        })
        .flatMap(m => Array.from({ length: getJingleBellEncounterWeight(m) }, () => allMysteryEncounters[m]));
      // Decrement tier
      if (tier === MysteryEncounterTier.ROGUE) {
        tier = MysteryEncounterTier.ULTRA;
      } else if (tier === MysteryEncounterTier.ULTRA) {
        tier = MysteryEncounterTier.GREAT;
      } else if (tier === MysteryEncounterTier.GREAT) {
        tier = MysteryEncounterTier.COMMON;
      } else {
        tier = null; // Ends loop
      }
    }

    return availableEncounters.length
      ? availableEncounters[randSeedInt(availableEncounters.length)].encounterType
      : undefined;
  }
}
