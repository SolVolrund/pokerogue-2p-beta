import { JollyEncounterState, isJollySeason } from "#data/jolly-encounters";
import { SeasonalEncounterState } from "#data/seasonal-encounters";
import { describe, expect, it, vi } from "vitest";

describe("Jolly seasonal state", () => {
  it("uses normal seasonal odds in development too", () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("MODE", "development");
    try {
      const state = new JollyEncounterState({ active: true });
      expect(state.getChance()).toBe(2);
      expect(state.roll(11, () => 99)).toBe(false);
      expect(state.getChance()).toBe(3);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it.each([
    ["2026-11-30T23:59:59Z", false], ["2026-12-01T00:00:00Z", true],
    ["2026-12-31T23:59:59Z", true], ["2027-01-01T00:00:00Z", false],
  ])("uses December UTC: %s", (date, expected) => expect(isJollySeason(new Date(date))).toBe(expected));
  it("uses Halloween's increasing chance and three eligible battle cooldown", () => {
    const state = new JollyEncounterState({ active: true });
    for (let wave = 11; wave < 50; wave++) {
      expect(state.getChance()).toBe(Math.min(2 + wave - 11, 25));
      expect(state.roll(wave, () => 99)).toBe(false);
    }
    expect(state.roll(50, () => 0)).toBe(true);
    expect(state.getChance()).toBe(2);
    const roll = vi.fn(() => 0);
    for (const wave of [51, 53, 57]) expect(state.roll(wave, roll)).toBe(false);
    expect(roll).not.toHaveBeenCalled();
    expect(state.roll(58, roll)).toBe(true);
  });
  it("persists independently and does not reroll or reward twice", () => {
    const state = new SeasonalEncounterState({ active: true, winter: new JollyEncounterState({ active: true }) });
    state.winter.roll(52, () => 0);
    expect(state.winter.grantGift(52)).toBe(true);
    const restored = new SeasonalEncounterState(JSON.parse(JSON.stringify(state)));
    const reroll = vi.fn();
    expect(restored.winter.roll(52, reroll)).toBe(true);
    expect(reroll).not.toHaveBeenCalled();
    expect(restored.winter.grantGift(52)).toBe(false);
    expect(restored.winter.gifts).toBe(1);
    expect(restored.lastHauntingWave).toBe(0);
  });
  it("caps shared gifts and keeps encounters after resolution without giving more gifts", () => {
    const state = new JollyEncounterState({ active: true });
    for (let wave = 11; wave <= 51; wave++) if (state.roll(wave, () => 0)) state.grantGift(wave);
    expect(state.gifts).toBe(4);
    state.resolve();
    state.battlesUntilEligible = 0;
    expect(state.roll(52, () => 0)).toBe(true);
    expect(state.grantGift(52)).toBe(false);
  });
  it("leaves old runs inactive and sanitizes counters", () => {
    expect(new SeasonalEncounterState().winter.active).toBe(false);
    const state = new JollyEncounterState({ gifts: 900, misses: -1, battlesUntilEligible: 900 });
    expect([state.gifts, state.misses, state.battlesUntilEligible]).toEqual([4, 0, 3]);
  });
});
