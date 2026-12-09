import { globalScene } from "#app/global-scene";
import type { CustomModifierSettings } from "#modifiers/modifier-type";
import { canUsePrivateRewards } from "#phases/private-reward-phase";

/** Combine successful post-battle rolls without granting rewards to the other seats. */
export function queueGiftGiverRewards(): void {
  const battle = globalScene.currentBattle;
  const owners = [...battle.giftGiverRewardOwners].sort((a, b) => a - b);
  battle.giftGiverRewardOwners.clear();
  if (!owners.length || globalScene.phaseManager.hasPhaseOfType("GameOverPhase")) return;

  const settings: CustomModifierSettings = {
    fillRemaining: true,
    allowBonusRewards: false,
    rewardSeedOffset: 600000,
  };
  if (canUsePrivateRewards(true)) {
    globalScene.phaseManager.unshiftNew("PrivateRewardPhase", undefined, 0, false, {
      key: `gift-giver:${battle.waveIndex}`,
      settings: Object.fromEntries(owners.map(owner => [owner, settings])),
    });
  } else {
    for (const owner of owners) {
      globalScene.phaseManager.unshiftNew("SelectModifierPhase", 0, undefined, settings, false, owner);
    }
  }
}
