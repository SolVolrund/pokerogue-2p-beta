import { SpeciesId } from "#enums/species-id";
import { Unlockables } from "#enums/unlockables";

export const FINAL_BOSS_SPECIES: readonly SpeciesId[] = [
  SpeciesId.ETERNATUS,
  SpeciesId.NECROZMA,
  SpeciesId.ARCEUS,
  SpeciesId.MEW,
  SpeciesId.UNOWN,
  SpeciesId.MEWTWO,
];

const legacyVictoryUnlocks: Partial<Record<SpeciesId, Unlockables>> = {
  [SpeciesId.ETERNATUS]: Unlockables.MINI_BLACK_HOLE,
  [SpeciesId.NECROZMA]: Unlockables.GAMMA_RAY_BURST,
  [SpeciesId.MEW]: Unlockables.OLD_SEA_MAP,
  [SpeciesId.UNOWN]: Unlockables.UNOWN_BOX,
  [SpeciesId.MEWTWO]: Unlockables.BERSERK_GENE,
};

export interface FinalBossProgress {
  defeatedFinalBosses?: unknown;
  unlocks?: Partial<Record<Unlockables, boolean>>;
}

export function getDefeatedFinalBosses(progress: FinalBossProgress = {}): SpeciesId[] {
  const defeated = Array.isArray(progress.defeatedFinalBosses) ? progress.defeatedFinalBosses : [];
  return FINAL_BOSS_SPECIES.filter(species => {
    const unlock = legacyVictoryUnlocks[species];
    return defeated.includes(species) || (unlock !== undefined && progress.unlocks?.[unlock] === true);
  });
}

export function isFinalBossCompatible(species: SpeciesId, vsMode: boolean): boolean {
  return !vsMode || species !== SpeciesId.UNOWN;
}

export function normalizeFinalBossPool(value: unknown, vsMode = false): SpeciesId[] {
  const eligible = FINAL_BOSS_SPECIES.filter(species => isFinalBossCompatible(species, vsMode));
  const selected = Array.isArray(value) ? eligible.filter(species => value.includes(species)) : [];
  // Old saves have no pool; malformed or mode-incompatible pools must still allow a finale.
  return selected.length ? selected : eligible;
}

export function getFinalBossSettingKey(species: SpeciesId): string {
  return `FINAL_BOSS_${SpeciesId[species]}`;
}

export function getEnabledFinalBosses(
  settings: Record<string, unknown>, progress: FinalBossProgress, vsMode = false,
): SpeciesId[] {
  const defeated = getDefeatedFinalBosses(progress);
  return FINAL_BOSS_SPECIES.filter(species => isFinalBossCompatible(species, vsMode)
    && (!defeated.includes(species) || settings[getFinalBossSettingKey(species)] !== 1));
}

export function getNewRunFinalBossPool(progress: FinalBossProgress, vsMode = false): SpeciesId[] {
  let settings: Record<string, unknown> = {};
  try {
    const saved = JSON.parse(localStorage.getItem("settings") ?? "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) settings = saved;
  } catch { /* Invalid preferences use the default boss pool. */ }
  return normalizeFinalBossPool(getEnabledFinalBosses(settings, progress, vsMode), vsMode);
}
