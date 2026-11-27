import type { PlayerIndex } from "#app/battle-scene";
import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import { Challenges } from "#enums/challenges";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import type { DestinyKnotModifierType } from "#modifiers/modifier-type";
import { showEncounterDialogue, showEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import { leaveEncounterWithoutBattle } from "#mystery-encounters/encounter-phase-utils";
import { getMysteryEncounterPlayerIndexes } from "#mystery-encounters/encounter-player-utils";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { EncounterSceneRequirement } from "#mystery-encounters/mystery-encounter-requirements";
import { storeRewardInBag } from "#utils/item-bag";
import { isModifierAllowedByItemSettings } from "#utils/item-settings-utils";
import { canStoreThread, THREAD_COLORS } from "#utils/soul-bond";

const namespace = "mysteryEncounters/tyingTheKnot";

function getRecipients(): PlayerIndex[] {
  return getMysteryEncounterPlayerIndexes().filter(owner => globalScene.getPlayerParty(owner).length > 0);
}

class MissingThreadsRequirement extends EncounterSceneRequirement {
  override meetsRequirement(): boolean {
    return (
      isModifierAllowedByItemSettings("DESTINY_KNOT")
      && getRecipients().some(owner => THREAD_COLORS.some(color => canStoreThread(owner, color)))
    );
  }

  override getDialogueToken(): [string, string] {
    return ["missingThreads", "true"];
  }
}

/** Co-op shares a pair limit; VS inventories have independent pair limits. */
function distributeThreads(): Map<PlayerIndex, number> {
  const received = new Map<PlayerIndex, number>();
  if (!isModifierAllowedByItemSettings("DESTINY_KNOT")) {
    return received;
  }
  const owners = getRecipients();
  const groups = globalScene.twoPlayerVsMode ? owners.map(owner => [owner]) : [owners];
  for (const group of groups) {
    if (group.length === 0) {
      continue;
    }
    let cursor = 0;
    for (const color of THREAD_COLORS) {
      // The ownership guard includes held, bagged, and temporarily removed Threads.
      for (let copy = 0; copy < 2 && canStoreThread(group[0], color); copy++) {
        const owner = group[cursor % group.length];
        const generator = modifierTypes.DESTINY_KNOT();
        generator.id = "DESTINY_KNOT";
        const type = generator.generateType(globalScene.getPlayerParty(owner), [color]) as DestinyKnotModifierType;
        if (!storeRewardInBag(owner, type)) {
          break;
        }
        received.set(owner, (received.get(owner) ?? 0) + 1);
        cursor++;
      }
    }
  }
  return received;
}

function buildOption(celebrate: boolean) {
  const key = celebrate ? "celebrate" : "decline";
  return MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
    .withDialogue({
      buttonLabel: `${namespace}:${key}.label`,
      buttonTooltip: `${namespace}:${key}.tooltip`,
      selected: [{ text: `${namespace}:${key}.ty`, speaker: `${namespace}:ty` }],
    })
    .withOptionPhase(async () => {
      const encounter = globalScene.currentBattle.mysteryEncounter!;
      encounter.misc ??= {};
      if (celebrate && !encounter.misc.favorsDistributed) {
        const received = distributeThreads();
        // Commit once before any dialogue can suspend or re-enter this outcome.
        encounter.misc.favorsDistributed = true;
        for (const [owner, quantity] of received) {
          encounter.setDialogueToken("playerName", globalScene.getPlayerDisplayName(owner));
          encounter.setDialogueToken("quantity", String(quantity));
          await showEncounterText(`${namespace}:${quantity === 1 ? "receivedOne" : "received"}`);
        }
      }
      await showEncounterDialogue(`${namespace}:${key}.gabby`, `${namespace}:gabby`);
      await showEncounterText(`${namespace}:${key}.outro`);
      leaveEncounterWithoutBattle();
    })
    .build();
}

export const TyingTheKnotEncounter = MysteryEncounterBuilder.withEncounterType(MysteryEncounterType.TYING_THE_KNOT)
  .withEncounterTier(MysteryEncounterTier.ROGUE)
  .withMaxAllowedEncounters(1)
  .withDisallowedChallenges(Challenges.SOUL_LINK)
  .withSceneWaveRangeRequirement(...CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES)
  .withSceneRequirement(new MissingThreadsRequirement())
  .withTwoPlayerSharedDecision("unanimousHumanYes")
  .withIntroSpriteConfigs([
    // Leave headroom for the raised pose and move the shadow with the feet.
    { spriteKey: "gabby_and_ty", fileRoot: "mystery-encounters", hasShadow: true, repeat: true, y: 11, yShadow: 10 },
  ])
  .withAutoHideIntroVisuals(false)
  .withIntroDialogue([
    { text: `${namespace}:intro` },
    { text: `${namespace}:introGabby1`, speaker: `${namespace}:gabby` },
    { text: `${namespace}:introTy1`, speaker: `${namespace}:ty` },
    { text: `${namespace}:introGabby2`, speaker: `${namespace}:gabby` },
    { text: `${namespace}:introTy2`, speaker: `${namespace}:ty` },
  ])
  .setLocalizationKey(namespace)
  .withTitle(`${namespace}:title`)
  .withDescription(`${namespace}:description`)
  .withQuery(`${namespace}:query`)
  .withOption(buildOption(true))
  .withOption(buildOption(false))
  .build();
