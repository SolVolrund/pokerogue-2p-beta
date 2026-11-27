import { globalScene } from "#app/global-scene";
import type { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { SettingType } from "#system/settings";
import { getFinalBossSettings } from "#system/settings-bosses";
import { AbstractSettingsUiHandler } from "#ui/abstract-settings-ui-handler";
import { FINAL_BOSS_SPECIES, getDefeatedFinalBosses, getEnabledFinalBosses } from "#utils/final-boss-settings";

export class SettingsBossesUiHandler extends AbstractSettingsUiHandler {
  private defeated: SpeciesId[] = [];

  constructor() {
    super(SettingType.BOSSES, UiMode.SETTINGS_BOSSES);
    this.title = "Bosses";
    this.localStorageKey = "settings";
    this.settings = getFinalBossSettings();
    this.rowsToDisplay = this.settings.length;
  }

  override show(args: any[]): boolean {
    this.defeated = getDefeatedFinalBosses(globalScene.getPlayerGameData(0));
    const shown = super.show(args);
    this.updateSettingsScroll();
    return shown;
  }

  protected override getOptionCount(index: number): number {
    return this.defeated.includes(FINAL_BOSS_SPECIES[index]) ? 2 : 1;
  }

  override setOptionCursor(index: number, cursor: number, save?: boolean): boolean {
    if (index === -1) index = this.cursor;
    if (save && cursor === 1) {
      const key = this.settings[index]?.key;
      if (!key || this.getOptionCount(index) < 2) return false;
      const settings = JSON.parse(localStorage.getItem(this.localStorageKey) ?? "{}");
      const enabled = getEnabledFinalBosses({ ...settings, [key]: cursor },
        globalScene.getPlayerGameData(0), globalScene.twoPlayerVsMode);
      if (!enabled.length) {
        globalScene.ui.playError();
        return false;
      }
    }
    return super.setOptionCursor(index, cursor, save);
  }
}
