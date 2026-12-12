import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { MECHA_TYRANITAR_MOVES } from "#balance/mecha-tyranitar";
import { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PartyMemberStrength } from "#enums/party-member-strength";
import { SpeciesFormKey } from "#enums/species-form-key";
import { SpeciesId as S } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType as T } from "#enums/trainer-type";
import { WeatherType } from "#enums/weather-type";
import type { CustomModifierSettings } from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import { showEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import {
  initBattleWithEnemyConfig,
  leaveEncounterWithoutBattle,
  loadCustomMovesForEncounter,
  transitionMysteryEncounterIntroVisuals,
  type EnemyPartyConfig,
} from "#mystery-encounters/encounter-phase-utils";
import { getMysteryEncounterPlayerIndexes } from "#mystery-encounters/encounter-player-utils";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { EncounterSceneRequirement } from "#mystery-encounters/mystery-encounter-requirements";
import { canUsePrivateRewards } from "#phases/private-reward-phase";
import { trainerConfigs } from "#trainers/trainer-config";
import { getWavePartyTemplate, TrainerPartyTemplate } from "#trainers/trainer-party-template";
import { randSeedInt, randSeedItem } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";
import { MoveId } from "#enums/move-id";

const ns = "mysteryEncounters/jollyRocket";
const jessiePool = [
  S.LICKITUNG,
  S.WOBBUFFET,
  S.WURMPLE,
  S.SEVIPER,
  S.YANMA,
  S.WOOBAT,
  S.FRILLISH,
  S.PUMPKABOO,
  S.MIMIKYU,
];
const jamesPool = [
  S.GROWLITHE,
  S.MAGIKARP,
  S.WEEPINBELL,
  S.CACNEA,
  S.CHIMECHO,
  S.MIME_JR,
  S.CARNIVINE,
  S.YAMASK,
  S.AMOONGUSS,
  S.INKAY,
  S.MAREANIE,
  S.MORPEKO,
];
const meowthPool = [S.BEWEAR, S.ROTOM, S.PELIPPER];

export function isJollyRocketAvailable(): boolean {
  const winter = globalScene.seasonalEncounters.winter;
  return (
    winter.active
    && !winter.resolved
    && winter.gifts > 0
    && globalScene.arena.biomeId === BiomeId.SNOWY_FOREST
    && globalScene.gameMode.hasTrainers
    && !globalScene.gameMode.isDaily
    && !globalScene.twoPlayerVsMode
  );
}

class JollyRocketRequirement extends EncounterSceneRequirement {
  meetsRequirement(): boolean {
    return isJollyRocketAvailable();
  }
  getDialogueToken(): [string, string] {
    return ["speaker", `${ns}:jessie`];
  }
}

export function getJollyBossPartySize(): number {
  return getWavePartyTemplate(...[3, 4, 5, 6].map(size => new TrainerPartyTemplate(size, PartyMemberStrength.STRONG)))
    .size;
}

function buildTrainer(type: T, owner: TrainerSlot) {
  const size = getJollyBossPartySize();
  const roots =
    type === T.JOLLY_MEOWTH
      ? [S.MECHA_TYRANITAR, S.MEOWTH, S.DELIBIRD]
      : [type === T.JOLLY_JESSIE ? S.EKANS : S.KOFFING];
  const pool = [...(type === T.JOLLY_MEOWTH ? meowthPool : type === T.JOLLY_JESSIE ? jessiePool : jamesPool)];
  while (roots.length < size) roots.push(pool.splice(randSeedInt(pool.length), 1)[0]);
  const config = trainerConfigs[type]
    .clone()
    .setPartyTemplates(new TrainerPartyTemplate(size, PartyMemberStrength.STRONG));
  roots.forEach((root, index) =>
    config.setPartyMemberFunc(index, (level, strength) => {
      if (root === S.MECHA_TYRANITAR) {
        const levelCap = globalScene.getMaxExpLevel();
        if (levelCap < Number.MAX_SAFE_INTEGER) level = levelCap;
      }
      const fixed = [S.MECHA_TYRANITAR, S.MEOWTH, S.DELIBIRD].includes(root);
      const evolutionRoot = root === S.WURMPLE && level >= 7 ? S.CASCOON : root;
      let species =
        fixed || (root === S.WURMPLE && level < 7)
          ? root
          : getPokemonSpecies(evolutionRoot).getTrainerSpeciesForLevel(level, true, strength);
      if (root === S.WURMPLE && species === S.SILCOON) species = S.CASCOON;
      if (root === S.WURMPLE && species === S.BEAUTIFLY) species = S.DUSTOX;
      return globalScene.addEnemyPokemon(getPokemonSpecies(species), level, owner, false, false, undefined, pokemon => {
        pokemon.jolly = true;
        if (root === S.GROWLITHE) pokemon.nickname = "Growlie";
        if (
          root === S.KOFFING
          && pokemon.getSpeciesForm().getAbility(pokemon.abilityIndex) === AbilityId.NEUTRALIZING_GAS
        ) {
          pokemon.abilityIndex = 0; // Levitate keeps James from suppressing his allies' defenses.
        }
        if (root === S.MECHA_TYRANITAR) {
          pokemon.passive = true;
          pokemon.friendship = 0;
          pokemon.moveset = MECHA_TYRANITAR_MOVES.map(move => new PokemonMove(move));
        } else if (root === S.DELIBIRD) {
          pokemon.customPokemonData.ability = AbilityId.POLAR_WINDS;
          pokemon.customPokemonData.passive = AbilityId.GIFT_GIVER;
          pokemon.passive = true;
        } else if (root === S.MEOWTH && globalScene.currentBattle.waveIndex >= 100) {
          const form = pokemon.species.forms.findIndex(f => f.formKey === SpeciesFormKey.GIGANTAMAX);
          if (form >= 0) pokemon.formIndex = form;
        }
      });
    }),
  );
  config.victoryMessages = [i18next.t(`${ns}:victory`)];
  return config;
}

export function createJollyRocketParty(): EnemyPartyConfig {
  const players = getMysteryEncounterPlayerIndexes().length;
  let config!: EnemyPartyConfig;
  globalScene.executeWithSeedOffset(() => {
    // Enemy slots 0/1/2 are left/right/centre; owners stay aligned with those slots.
    const types =
      players === 3
        ? [T.JOLLY_JESSIE, T.JOLLY_JAMES, T.JOLLY_MEOWTH]
        : players === 2
          ? [T.JOLLY_MEOWTH, randSeedItem([T.JOLLY_JESSIE, T.JOLLY_JAMES])]
          : [T.JOLLY_MEOWTH];
    const owners = [TrainerSlot.TRAINER, TrainerSlot.TRAINER_PARTNER, TrainerSlot.TRAINER_PARTNER_2];
    const configs = types.map((type, index) => buildTrainer(type, owners[index]));
    config = {
      trainerConfig: configs[0],
      partnerTrainerConfig: configs[1],
      partnerTrainerConfig2: configs[2],
      female: false,
      partnerFemale: false,
      partnerFemale2: false,
      battlerCountOverride: players,
      doubleBattle: players > 1,
      onPartyGenerated: party => {
        globalScene.currentBattle.trainer!.jolly = true;
        for (const pokemon of party) {
          if (pokemon.species.speciesId === S.MECHA_TYRANITAR) {
            pokemon.passive = true;
            pokemon.moveset = MECHA_TYRANITAR_MOVES.map(move => new PokemonMove(move));
            pokemon.setBoss(
              true,
              globalScene.getEncounterBossSegments(
                globalScene.currentBattle.waveIndex,
                pokemon.level,
                pokemon.species,
                true,
              ),
            );
          }
          if (pokemon.species.speciesId === S.DELIBIRD) pokemon.passive = true;
          pokemon.setJolly(true);
          pokemon.calculateStats();
          pokemon.hp = pokemon.getMaxHp();
        }
      },
    };
  }, globalScene.currentBattle.waveIndex * 31);
  return config;
}

export function declineJollyRocket(): void {
  globalScene.seasonalEncounters.winter.gifts = 0;
  globalScene.updateModifiers(true);
}

export async function awardJollyRocketGifts(battleWon: boolean): Promise<void> {
  const encounter = globalScene.currentBattle.mysteryEncounter!;
  if (!battleWon || globalScene.seasonalEncounters.winter.resolved) return;
  const winter = globalScene.seasonalEncounters.winter;
  const gifts = winter.gifts;
  winter.gifts = 0;
  winter.resolve();
  globalScene.updateModifiers(true);
  encounter.onRewards = undefined;
  await showEncounterText(`${ns}:opened`);
  const players = getMysteryEncounterPlayerIndexes();
  for (let gift = 0; gift < gifts; gift++) {
    const settings: CustomModifierSettings = {
      offerJingleBell: gift === 0,
      fillRemaining: true,
      allowBonusRewards: false,
      rerollMultiplier: -1,
      rewardSeedOffset: (gift + 1) * 100000,
    };
    if (canUsePrivateRewards(true)) {
      globalScene.phaseManager.unshiftNew("PrivateRewardPhase", undefined, 0, false, {
        key: `jolly-gift:${globalScene.currentBattle.waveIndex}:${gift}`,
        settings: Object.fromEntries(players.map(owner => [owner, settings])),
      });
    } else {
      for (const owner of players)
        globalScene.phaseManager.unshiftNew("SelectModifierPhase", 0, undefined, settings, false, owner);
    }
  }
}

export const JollyRocketEncounter = MysteryEncounterBuilder.withEncounterType(MysteryEncounterType.JOLLY_ROCKET)
  .withEncounterTier(MysteryEncounterTier.ULTRA)
  .withMaxAllowedEncounters(0)
  .withSceneWaveRangeRequirement(...CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES)
  .withSceneRequirement(new JollyRocketRequirement())
  .withTwoPlayerSharedDecision("unanimousHumanYes")
  .withAutoHideIntroVisuals(false)
  .withCatchAllowed(false)
  .withFleeAllowed(false)
  .withIntroSpriteConfigs([
    { spriteKey: "jessie_by_pixelheim", fileRoot: "trainer", x: -35, hasShadow: true },
    { spriteKey: "james_by_pixelheim", fileRoot: "trainer", x: 35, hasShadow: true },
    { spriteKey: "jolly_meowth", fileRoot: "trainer", x: 0, y: 6, hasShadow: true },
  ])
  .withIntroDialogue(
    Array.from({ length: 13 }, (_, index) => ({
      text: `${ns}:intro.${index + 1}`,
      speaker: `${ns}:${index === 10 ? "meowth" : index === 12 ? "james" : index === 11 || index % 2 === 0 ? "jessie" : "james"}`,
    })),
  )
  .withOnInit(() => {
    globalScene.currentBattle.mysteryEncounter!.onRewards = awardJollyRocketGifts;
    loadCustomMovesForEncounter([MoveId.PRESENT, ...MECHA_TYRANITAR_MOVES]);
    return true;
  })
  .setLocalizationKey(ns)
  .withTitle(`${ns}:title`)
  .withDescription(`${ns}:description`)
  .withQuery(`${ns}:query`)
  .withRewards(() => false)
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
      .withDialogue({ buttonLabel: `${ns}:accept`, buttonTooltip: `${ns}:acceptTip` })
      .withOptionPhase(async () => {
        await transitionMysteryEncounterIntroVisuals(true, true, 500);
        await initBattleWithEnemyConfig(createJollyRocketParty());
        globalScene.arena.trySetWeather(WeatherType.DIAMOND_DUST);
      })
      .build(),
  )
  .withOption(
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
      .withDialogue({
        buttonLabel: `${ns}:decline`,
        buttonTooltip: `${ns}:declineTip`,
        selected: [{ text: `${ns}:declined`, speaker: `${ns}:jessie` }],
      })
      .withOptionPhase(async () => {
        declineJollyRocket();
        await transitionMysteryEncounterIntroVisuals(true, true, 500);
        leaveEncounterWithoutBattle();
      })
      .build(),
  )
  .build();
