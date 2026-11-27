import type { MultiplayerPlayerCount, PlayerIndex, PokeballCounts } from "#app/battle-scene";
import type { Tutorial } from "#app/tutorial";
import type { HordeBattleState } from "#data/horde-battle";
import type { AlphTileCounts } from "#data/alph/alph-tiles";
import type { AlphLegendaryHelperId } from "#data/alph/legendary-helpers";
import type { VsEnemyTokenPurchaseState } from "#data/vs-enemy-tokens";
import type { BattleType } from "#enums/battle-type";
import type { GameModes } from "#enums/game-modes";
import type { MoveId } from "#enums/move-id";
import type { MysteryEncounterType } from "#enums/mystery-encounter-type";
import type { Nature } from "#enums/nature";
import type { PlayerGender } from "#enums/player-gender";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { MysteryEncounterSaveData } from "#mystery-encounters/mystery-encounter-save-data";
import type { PokemonAccessoryOutfitItem } from "#data/pokemon-accessory-anchors";
import type { Variant } from "#sprites/variant";
import type { ArenaData } from "#system/arena-data";
import type { ChallengeData } from "#system/challenge-data";
import type { EggData } from "#system/egg-data";
import type { GameStats } from "#system/game-stats";
import type { ModifierData } from "#system/modifier-data";
import type { PokemonData } from "#system/pokemon-data";
import type { TrainerData } from "#system/trainer-data";
import type { ComputerPartnerKey, ComputerPartnerRolePreferences } from "#utils/computer-partner-profile";
import type { MewtwoFinalBossState, UnownFinalBossState } from "#utils/classic-final-boss-utils";
import type { AceEvSpread } from "#data/ace-evs";
import type { SerializedDailyRunConfig } from "./daily-run";
import type { DexData } from "./dex-data";
import type { RunPlayerAppearances } from "#utils/player-card";

export interface SystemSaveData {
  trainerId: number;
  secretId: number;
  playerDisplayName?: string;
  playerCharacterId?: string;
  localGuestCharacterIds?: [string, string];
  gender: PlayerGender;
  dexData: DexData;
  starterData: StarterData;
  gameStats: GameStats;
  unlocks: Unlocks;
  achvUnlocks: AchvUnlocks;
  voucherUnlocks: VoucherUnlocks;
  computerPartnerUnlocks?: Partial<Record<ComputerPartnerKey, number>>;
  defeatedFinalBosses?: SpeciesId[];
  computerPartnerProgress?: Partial<Record<ComputerPartnerKey, ComputerPartnerProgressData>>;
  dejaVuGhosts?: Partial<Record<string, DejaVuGhostData>>;
  voucherCounts: VoucherCounts;
  eggs: EggData[];
  eggGenerationCount?: number;
  gameVersion: string;
  timestamp: number;
  eggPity: number[];
  unlockPity: number[];
}

export interface ComputerPartnerDexProgressEntry {
  caughtAttr: bigint;
  natureAttr: number;
  caughtCount: number;
  hatchedCount: number;
  ivs: number[];
  spindaPidDigitMasks?: number[];
}

export interface ComputerPartnerStarterProgressEntry {
  /** Same-species egg shiny/variant pity. Absent in legacy partner profiles. */
  pity?: [number, number];
  eggMoves: number;
  candyCount: number;
  friendship: number;
  abilityAttr: number;
  passiveAttr: number;
  valueReduction: number;
  aceEvTotal?: number | undefined;
  aceEvs?: AceEvSpread | undefined;
  upgradePurchases?: number | undefined;
}

export interface ComputerPartnerProgressData {
  dexData: Partial<Record<SpeciesId, ComputerPartnerDexProgressEntry>>;
  starterData: Partial<Record<SpeciesId, ComputerPartnerStarterProgressEntry>>;
  eggPurchases: number;
}

export interface DejaVuGhostPokemonData {
  pokemon: PokemonData;
  heldItems: ModifierData[];
}

export interface DejaVuGhostData {
  mode: GameModes;
  runKey?: string;
  waveIndex: number;
  timestamp: number;
  playerGender: PlayerGender;
  party: DejaVuGhostPokemonData[];
}

export interface BagMedicineData {
  typeId: string;
  quantity: number;
}

export interface BagTmData {
  moveId: MoveId;
  quantity: number;
}

export interface PlayerSessionSaveData {
  ballDesign?: import("#data/ball-design").BallDesign | undefined;
  bagTms?: BagTmData[];
  bagMedicines?: BagMedicineData[];
  bagItems?: ModifierData[];
  lastCrystalRecruitmentWave?: number;
  lastCloneBallAllowanceWave?: number;
  party: PokemonData[];
  modifiers: ModifierData[];
  pokeballCounts: PokeballCounts;
  money: number;
  alphTiles?: AlphTileCounts;
  alphLegendaryHelpersUsed?: AlphLegendaryHelperId[];
}

export interface SessionSaveData {
  ballDesign?: import("#data/ball-design").BallDesign | undefined;
  bagTms?: BagTmData[];
  bagMedicines?: BagMedicineData[];
  bagItems?: ModifierData[];
  seasonalEncounters?: import("#data/seasonal-encounters").SeasonalEncounterState;
  playerAppearances?: RunPlayerAppearances;
  seed: string;
  playTime: number;
  gameMode: GameModes;
  dailyConfig?: SerializedDailyRunConfig;
  party: PokemonData[];
  enemyParty: PokemonData[];
  modifiers: ModifierData[];
  enemyModifiers: ModifierData[];
  vsEnemyModifiersByPlayer?: ModifierData[][];
  vsEnemyTokenPurchaseStateByPlayer?: Partial<Record<PlayerIndex, VsEnemyTokenPurchaseState>>;
  arena: ArenaData;
  pokeballCounts: PokeballCounts;
  money: number;
  alphTiles?: AlphTileCounts;
  alphLegendaryHelpersUsed?: AlphLegendaryHelperId[];
  unownCrystalMollyAppeared?: boolean;
  mewtwoFinalBossState?: MewtwoFinalBossState;
  greatHauntState?: import("#data/great-haunt").GreatHauntState;
  unownFinalBossState?: UnownFinalBossState;
  players?: PlayerSessionSaveData[];
  /** Next tie-break winner for each participant group, shared across voting situations. */
  playerDecisionTieBreakPriorities?: Partial<Record<string, PlayerIndex>>;
  twoPlayerMode?: boolean;
  multiplayerPlayerCount?: MultiplayerPlayerCount;
  twoPlayerPartySize?: 3 | 6;
  twoPlayerComputerPartner?: boolean;
  twoPlayerVsMode?: boolean;
  twoPlayerEnemyPlayerMode?: boolean;
  computerPartnerPlayerIndexes?: PlayerIndex[];
  computerPartnerKey?: ComputerPartnerKey;
  computerPartnerKeys?: Partial<Record<PlayerIndex, ComputerPartnerKey>>;
  computerPartnerRolePreferences?: Partial<Record<PlayerIndex, ComputerPartnerRolePreferences>>;
  score: number;
  waveIndex: number;
  // TODO: This enum being inside save data is basically useless, being inferrable from the presence or absence of `trainer` and `mysteryEncounterType`.
  // Remove this later on to reduce save size and improve clarity.
  battleType: Exclude<BattleType, BattleType.CLEAR>;
  wildBattlerCount?: 1 | 2 | 3 | undefined;
  horde?: HordeBattleState | undefined;
  // TODO: This being nullable NEEDS to be reflected in the type signature
  trainer: TrainerData;
  gameVersion: string;
  /** The player-chosen name of the run */
  name: string;
  timestamp: number;
  challenges: ChallengeData[];
  // TODO: Change default value to `undefined` to both save space and ease nullishness checks
  mysteryEncounterType: MysteryEncounterType | -1; // Only defined when current wave is ME,
  // TODO: This can be `undefined` - reflect that in the type signature
  mysteryEncounterSaveData: MysteryEncounterSaveData;
  finalBossPool?: SpeciesId[];
  /**
   * Counts the amount of pokemon fainted in your party during the current arena encounter.
   */
  playerFaints: number;
}

export interface Unlocks {
  [key: number]: boolean;
}

export interface AchvUnlocks {
  [key: string]: number;
}

export interface VoucherUnlocks {
  [key: string]: number;
}

export interface VoucherCounts {
  [type: string]: number;
}

export type StarterMoveset = [MoveId] | [MoveId, MoveId] | [MoveId, MoveId, MoveId] | [MoveId, MoveId, MoveId, MoveId];

export interface StarterFormMoveData {
  [key: number]: StarterMoveset;
}

export interface StarterMoveData {
  [key: number]: StarterMoveset | StarterFormMoveData;
}

export interface StarterAttributes {
  nature?: number | undefined;
  ability?: number | undefined;
  passiveIndex?: number | undefined;
  variant?: number | undefined;
  form?: number | undefined;
  female?: boolean | undefined;
  shiny?: boolean | undefined;
  favorite?: boolean | undefined;
  ace?: boolean | undefined;
  aceType?: PokemonType | undefined;
  accessoryOutfit?: PokemonAccessoryOutfitItem[] | undefined;
  aceEvTotal?: number | undefined;
  aceEvs?: AceEvSpread | undefined;
  nickname?: string | undefined;
  tera?: PokemonType | undefined;
  spindaPid?: number | undefined;
}

export interface DexAttrProps {
  shiny: boolean;
  female: boolean;
  variant: Variant;
  formIndex: number;
  /** Validated permanent Ace type, when checking a particular starter or party member. */
  aceType?: PokemonType | undefined;
}

export interface Starter {
  speciesId: SpeciesId;
  shiny: boolean;
  variant: Variant;
  formIndex: number;
  female?: boolean | undefined;
  abilityIndex: number;
  passiveIndex?: number | undefined;
  passive: boolean;
  nature: Nature;
  moveset?: StarterMoveset | undefined;
  pokerus: boolean;
  nickname?: string | undefined;
  teraType?: PokemonType | undefined;
  spindaPid?: number | undefined;
  ace?: boolean | undefined;
  aceType?: PokemonType | undefined;
  accessoryOutfit?: PokemonAccessoryOutfitItem[] | undefined;
  aceEvTotal?: number | undefined;
  aceEvs?: AceEvSpread | undefined;
  ivs: number[];
}

// TODO: What type of number does this store?
export type RunHistoryData = Record<number, RunEntry>;

export interface RunEntry {
  entry: SessionSaveData;
  isVictory: boolean;
  /** Automatically set to false at the moment - implementation TBD */
  isFavorite: boolean;
}

export interface StarterDataEntry {
  /** Same-species egg misses: [non-shiny eggs, shinies without a missing variant]. Absent in legacy saves. */
  pity?: [number, number];
  moveset: StarterMoveset | StarterFormMoveData | null;
  eggMoves: number;
  candyCount: number;
  friendship: number;
  abilityAttr: number;
  passiveAttr: number;
  valueReduction: number;
  classicWinCount: number;
}

export interface StarterData {
  [key: number]: StarterDataEntry;
}

// TODO: Rework into a bitmask
export type TutorialFlags = {
  [key in Tutorial]: boolean;
};

// TODO: Rework into a bitmask
export interface SeenDialogues {
  [key: string]: boolean;
}
