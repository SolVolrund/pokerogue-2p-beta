import { speciesDataRegistry } from "#app/global-species-data-registry";
import { AbilityId } from "#enums/ability-id";
import { SpeciesId } from "#enums/species-id";
import { describe, expect, it } from "vitest";
import cases from "./fixtures/passive-update-2026-11-26.json";

describe("Approved passive balance update", () => {
  it.each(cases as [string, string, string[]][])("checks %s form '%s'", (species, form, abilities) => {
    const id = SpeciesId[species as keyof typeof SpeciesId];
    const expected = abilities.map(ability => AbilityId[ability as keyof typeof AbilityId]);
    expect(speciesDataRegistry.getPassiveOptions(id, form)).toEqual(expected);
    for (let i = 0; i < expected.length; i++) {
      expect(speciesDataRegistry.getPassive(id, form, i)).toBe(expected[i]);
    }
  });
});
