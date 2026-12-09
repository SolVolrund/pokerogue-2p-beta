import { HAUNTING_BASE_CHANCE, HAUNTING_CHANCE_INCREMENT, HAUNTING_MAX_CHANCE, HAUNTING_BATTLE_GAP } from "#data/seasonal-encounters";

export const MAX_JOLLY_GIFTS = 4;

export function isJollySeason(date = new Date()): boolean {
  return date.getUTCMonth() === 11;
}

/** Shared seasonal state and per-player recruitment history for this run. */
export class JollyEncounterState {
  active = false;
  resolved = false;
  gifts = 0;
  misses = 0;
  battlesUntilEligible = 0;
  lastProcessedWave = 0;
  lastJollyWave = 0;
  lastRewardedWave = 0;
  delibirdRecruited: boolean[] = [false, false, false];

  constructor(data?: Partial<JollyEncounterState>) {
    this.active = data?.active === true;
    this.resolved = data?.resolved === true;
    this.delibirdRecruited = [0, 1, 2].map(owner => data?.delibirdRecruited?.[owner] === true);
    for (const key of ["gifts", "misses", "battlesUntilEligible", "lastProcessedWave", "lastJollyWave", "lastRewardedWave"] as const) {
      const value = data?.[key];
      this[key] = typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
    }
    this.gifts = Math.min(this.gifts, MAX_JOLLY_GIFTS);
    this.misses = Math.min(this.misses, HAUNTING_MAX_CHANCE - HAUNTING_BASE_CHANCE);
    this.battlesUntilEligible = Math.min(this.battlesUntilEligible, HAUNTING_BATTLE_GAP);
  }

  getChance(): number {
    return Math.min(HAUNTING_BASE_CHANCE + this.misses * HAUNTING_CHANCE_INCREMENT, HAUNTING_MAX_CHANCE);
  }

  roll(wave: number, rollPercent: () => number): boolean {
    if (!this.active || wave < this.lastProcessedWave) return false;
    if (wave === this.lastProcessedWave) return wave > 0 && this.lastJollyWave === wave;
    this.lastProcessedWave = wave;
    if (this.battlesUntilEligible > 0) {
      this.battlesUntilEligible--;
      return false;
    }
    if (rollPercent() < this.getChance()) {
      this.misses = 0;
      this.battlesUntilEligible = HAUNTING_BATTLE_GAP;
      this.lastJollyWave = wave;
      return true;
    }
    this.misses = Math.min(this.misses + 1, HAUNTING_MAX_CHANCE - HAUNTING_BASE_CHANCE);
    return false;
  }

  grantGift(wave: number): boolean {
    if (this.resolved || wave <= this.lastRewardedWave || wave !== this.lastJollyWave) return false;
    this.lastRewardedWave = wave;
    if (this.gifts >= MAX_JOLLY_GIFTS) return false;
    this.gifts++;
    return true;
  }

  resolve(): void {
    this.resolved = true;
  }
}
