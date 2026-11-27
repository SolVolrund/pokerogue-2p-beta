import { allAbilities, allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { type PermanentStat, Stat } from "#enums/stat";
import type { AlphLegendaryHelperId } from "#data/alph/legendary-helpers";

export const ALPH_STAT_SPELLS: Partial<Record<string, { stat: PermanentStat; label: string }>> = {
  HEALTH: { stat: Stat.HP, label: "HP" },
  PHATK: { stat: Stat.ATK, label: "Attack" },
  PHDEF: { stat: Stat.DEF, label: "Defense" },
  SPATK: { stat: Stat.SPATK, label: "Sp. Atk" },
  SPDEF: { stat: Stat.SPDEF, label: "Sp. Def" },
  SPEED: { stat: Stat.SPD, label: "Speed" },
};
export const ALPH_LEGENDARY_HELPER_SPELLS: Partial<Record<string, AlphLegendaryHelperId>> = {
  "PAPA!?": "papa", "MAMA!?": "mama", "UNCLE?": "uncle",
};
export const ALPH_UNOWN_SCHOOLING_SPELLS = new Set(["DEUSEXARCA", "DEUS_EX_ARCA"]);

export function getAlphMoveId(word: string): MoveId | undefined {
  const id = MoveId[word as keyof typeof MoveId];
  if (typeof id === "number" && id !== MoveId.NONE && allMoves[id] && !allMoves[id].name.endsWith(" (N)")) return id;
}

export function getAlphAbilityId(word: string): AbilityId | undefined {
  const id = AbilityId[word as keyof typeof AbilityId];
  if (typeof id === "number" && id !== AbilityId.NONE && id !== AbilityId.WONDER_GUARD
    && !word.startsWith("ABILITY_") && allAbilities[id]) return id;
}
