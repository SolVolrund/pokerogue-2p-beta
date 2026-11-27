import { SpeciesId } from "#enums/species-id";
import { SettingType, type Setting } from "#system/settings";
import { FINAL_BOSS_SPECIES, getFinalBossSettingKey } from "#utils/final-boss-settings";
import i18next from "i18next";

export function getFinalBossSettings(): Setting[] {
  return FINAL_BOSS_SPECIES.map(species => ({
    key: getFinalBossSettingKey(species),
    label: i18next.t(`pokemon:${SpeciesId[species].toLowerCase()}`),
    options: [
      { value: "On", label: i18next.t("settings:on") },
      { value: "Off", label: i18next.t("settings:off") },
    ],
    default: 0,
    type: SettingType.BOSSES,
  }));
}
