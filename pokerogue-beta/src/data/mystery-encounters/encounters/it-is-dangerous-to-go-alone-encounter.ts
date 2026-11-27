import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { TrainerType } from "#enums/trainer-type";
import { leaveEncounterWithoutBattle } from "#mystery-encounters/encounter-phase-utils";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { EncounterSceneRequirement } from "#mystery-encounters/mystery-encounter-requirements";
import { trainerConfigs } from "#trainers/trainer-config";
import {
  COMPUTER_PARTNER_KEYS,
  getComputerPartnerProfile,
  type ComputerPartnerKey,
} from "#utils/computer-partner-profile";
import { canInviteComputerPartnerToRun, inviteComputerPartnerToRun } from "#utils/computer-partner-run";
import { randSeedShuffle } from "#utils/common";

const namespace = "mysteryEncounters/itIsDangerousToGoAlone";
const PARTNER_OPTIONS = 3;
const PARTNER_SPRITE_X = [-32, 0, 32];
const PARTNER_TRAINER_TYPES: Partial<Record<ComputerPartnerKey, TrainerType>> = {
  buck: TrainerType.BUCK,
  cheryl: TrainerType.CHERYL,
  marley: TrainerType.MARLEY,
  mira: TrainerType.MIRA,
  riley: TrainerType.RILEY,
  dawn_zorua: TrainerType.DAWN_ZORUA,
  bianca_latias: TrainerType.BIANCA_LATIAS,
  duplica_ditto: TrainerType.DUPLICA_DITTO,
  molly_hale: TrainerType.MOLLY_HALE,
  amber_two: TrainerType.AMBER_TWO,
  whitney: TrainerType.WHITNEY,
  sabrina: TrainerType.SABRINA,
  gardenia: TrainerType.GARDENIA,
  blaine: TrainerType.BLAINE,
  jasmine: TrainerType.JASMINE,
  brock: TrainerType.BROCK,
  acerola: TrainerType.ACEROLA,
  valerie: TrainerType.VALERIE,
  winona: TrainerType.WINONA,
  janine: TrainerType.JANINE,
  misty: TrainerType.MISTY,
};
const ELIGIBLE_PARTNER_KEYS = COMPUTER_PARTNER_KEYS.filter(
  key => key !== "alex" && (key === "joy" || PARTNER_TRAINER_TYPES[key] !== undefined),
);

class SoloPartnerOfferRequirement extends EncounterSceneRequirement {
  override meetsRequirement(): boolean {
    return globalScene.gameMode.isClassic && canInviteComputerPartnerToRun();
  }

  override getDialogueToken(): [string, string] {
    return ["soloMode", "true"];
  }
}

export const ItIsDangerousToGoAloneEncounter: MysteryEncounter = MysteryEncounterBuilder.withEncounterType(
  MysteryEncounterType.IT_IS_DANGEROUS_TO_GO_ALONE,
)
  .withEncounterTier(MysteryEncounterTier.GREAT)
  .withSceneWaveRangeRequirement(...CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES)
  .withSceneRequirement(new SoloPartnerOfferRequirement())
  .withMaxAllowedEncounters(2)
  .withIntroSpriteConfigs([])
  .withIntroDialogue([
    {
      text: `${namespace}:intro`,
    },
  ])
  .withOnInit(() => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    const existingPartnerKeys = globalScene
      .getActivePlayerIndexes()
      .filter(playerIndex => globalScene.isComputerPartnerPlayer(playerIndex))
      .map(playerIndex => globalScene.getComputerPartnerKey(playerIndex));
    const partnerKeys = randSeedShuffle(
      ELIGIBLE_PARTNER_KEYS.filter(
        key => !existingPartnerKeys.includes(key) && globalScene.gameData.isComputerPartnerUnlocked(key),
      ),
    ).slice(0, PARTNER_OPTIONS);

    encounter.misc = { partnerKeys };
    partnerKeys.forEach((key, index) => {
      const profile = getComputerPartnerProfile(key);
      encounter.setDialogueToken(`partner${index + 1}`, profile.name);
    });
    encounter.spriteConfigs = partnerKeys.map((key, index) => {
      const trainerType = PARTNER_TRAINER_TYPES[key]!;
      return {
        spriteKey: key === "joy" ? "joy" : trainerConfigs[trainerType].getSpriteKey(),
        fileRoot: "trainer",
        hasShadow: true,
        x: PARTNER_SPRITE_X[index],
        y: 4,
        yShadow: 4,
      };
    });

    return true;
  })
  .setLocalizationKey(namespace)
  .withTitle(`${namespace}:title`)
  .withDescription(`${namespace}:description`)
  .withQuery(`${namespace}:query`)
  .withSimpleOption(
    {
      buttonLabel: `${namespace}:option.1.label`,
      buttonTooltip: `${namespace}:option.1.tooltip`,
      selected: [
        {
          text: `${namespace}:option.1.selected`,
        },
      ],
    },
    async () => choosePartner(0),
  )
  .withSimpleOption(
    {
      buttonLabel: `${namespace}:option.2.label`,
      buttonTooltip: `${namespace}:option.2.tooltip`,
      selected: [
        {
          text: `${namespace}:option.2.selected`,
        },
      ],
    },
    async () => choosePartner(1),
  )
  .withSimpleOption(
    {
      buttonLabel: `${namespace}:option.3.label`,
      buttonTooltip: `${namespace}:option.3.tooltip`,
      selected: [
        {
          text: `${namespace}:option.3.selected`,
        },
      ],
    },
    async () => choosePartner(2),
  )
  .withSimpleOption(
    {
      buttonLabel: `${namespace}:option.4.label`,
      buttonTooltip: `${namespace}:option.4.tooltip`,
      selected: [
        {
          text: `${namespace}:option.4.selected`,
        },
      ],
    },
    async () => {
      leaveEncounterWithoutBattle(false);
    },
  )
  .build();

async function choosePartner(optionIndex: number): Promise<void> {
  const partnerKey = getEncounterPartnerKeys()[optionIndex];

  await inviteComputerPartnerToRun(partnerKey);
  leaveEncounterWithoutBattle(false);
}

function getEncounterPartnerKeys(): ComputerPartnerKey[] {
  const encounter = globalScene.currentBattle.mysteryEncounter!;
  return encounter.misc?.partnerKeys ?? [];
}
