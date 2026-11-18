import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import { ModifierTier } from "#enums/modifier-tier";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { SpeciesFormKey } from "#enums/species-form-key";
import { SpeciesId as S } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType as T } from "#enums/trainer-type";
import type { EnemyPokemon } from "#field/pokemon";
import type { PokemonHeldItemModifierType } from "#modifiers/modifier-type";
import { generateModifierType, initBattleWithEnemyConfig, leaveEncounterWithoutBattle,
  transitionMysteryEncounterIntroVisuals, type EnemyPartyConfig } from "#mystery-encounters/encounter-phase-utils";
import { getMysteryEncounterPlayerIndexes } from "#mystery-encounters/encounter-player-utils";
import { getSpriteKeysFromSpecies } from "#mystery-encounters/encounter-pokemon-utils";
import { MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { trainerConfigs } from "#trainers/trainer-config";
import { randSeedInt, randSeedItem } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";

const ns = "mysteryEncounters/palletExhibition";
const starterPools = [
  [S.CHARMANDER, S.CYNDAQUIL, S.CHIMCHAR, S.TEPIG, S.LITTEN],
  [S.SQUIRTLE, S.TOTODILE, S.OSHAWOTT, S.FROAKIE],
  [S.BULBASAUR, S.CHIKORITA, S.TREECKO, S.TURTWIG, S.SNIVY, S.ROWLET],
] as const;
const companions = [T.MISTY, T.BROCK, T.IRIS, T.CILAN, T.CLEMONT] as const;
type Companion = (typeof companions)[number];

function pickCompanions(players: number): Companion[] {
  if (players === 1) return [];
  const first = randSeedItem(companions);
  if (players === 2) return [first];
  if (randSeedInt(2) === 0) return randSeedInt(2) ? [T.MISTY, T.BROCK] : [T.IRIS, T.CILAN];
  return [first, randSeedItem(companions.filter(other => other !== first))];
}

function partnerCapFormIndex(): number {
  return getPokemonSpecies(S.PIKACHU).forms.findIndex(form => form.formKey === "partner-cap");
}

function prepareExhibitionParty(party: EnemyPokemon[]): void {
  const ash = party.filter(mon => mon.trainerSlot === TrainerSlot.TRAINER);
  for (const mon of party) mon.friendship = 255;
  for (const mon of ash) mon.passive = true;
  // Pick a Pokemon first, then one of its forms, so Charizard's extra forms don't weight the roll.
  for (const tier of [ash.slice(1, 4), ash.slice(4, 5), ash.slice(5)]) {
    const eligible = tier.map(mon => ({ mon, forms: mon.species.forms.map((f, index) => ({ key: f.formKey, index }))
      .filter(f => f.key.startsWith(SpeciesFormKey.MEGA) || f.key === SpeciesFormKey.GIGANTAMAX) }))
      .filter(entry => entry.forms.length);
    if (eligible.length) {
      const { mon, forms } = randSeedItem(eligible);
      mon.formIndex = randSeedItem(forms).index;
      break;
    }
  }

  for (const mon of ash) {
    mon.calculateStats();
    mon.hp = mon.getMaxHp();
    mon.generateName();
    mon.getBattleInfo().initInfo(mon);
  }
}

function buildParty(players: number): EnemyPartyConfig {
  const roots = [S.PIKACHU, ...starterPools.map(pool => randSeedItem<S>(pool)),
    randSeedItem([S.RIOLU, S.MELTAN, S.MUNCHLAX, S.GASTLY]), S.DRATINI];
  const trainerConfig = trainerConfigs[T.ASH_KETCHUM].clone();
  roots.forEach((root, index) => trainerConfig.setPartyMemberFunc(index, (level, strength) => {
    const species = index === 0 ? S.PIKACHU : getPokemonSpecies(root).getTrainerSpeciesForLevel(level, true, strength);
    return globalScene.addEnemyPokemon(getPokemonSpecies(species), level, TrainerSlot.TRAINER,
      false, false, undefined, pokemon => {
        if (index === 0) pokemon.formIndex = partnerCapFormIndex();
      });
  }));
  trainerConfig.setGenModifiersFunc(party => {
    const pikachu = party[0];
    if (!pikachu) return [];
    return [
      generateModifierType(modifierTypes.EVIOLITE),
      generateModifierType(modifierTypes.RARE_SPECIES_STAT_BOOSTER, ["LIGHT_BALL"]),
    ].filter((type): type is PokemonHeldItemModifierType => type !== null).map(type => {
      const modifier = type.newModifier(pikachu);
      modifier.isTransferable = false;
      return modifier;
    });
  });
  const configs = pickCompanions(players).map(id => trainerConfigs[id].clone());
  trainerConfig.victoryMessages = [i18next.t(`${ns}:defeated`)];
  return {
    trainerConfig, female: false, partnerTrainerConfig: configs[0], partnerTrainerConfig2: configs[1],
    onPartyGenerated: prepareExhibitionParty,
    battlerCountOverride: players, doubleBattle: players > 1,
  };
}

export function createPalletExhibitionParty(): EnemyPartyConfig {
  const battle = globalScene.currentBattle;
  let party!: EnemyPartyConfig;
  globalScene.executeWithSeedOffset(() => {
    party = buildParty(getMysteryEncounterPlayerIndexes().length);
  }, battle.waveIndex);
  return party;
}

export const PalletExhibitionEncounter = MysteryEncounterBuilder.withEncounterType(MysteryEncounterType.PALLET_EXHIBITION)
  .withEncounterTier(MysteryEncounterTier.ULTRA)
  .withMaxAllowedEncounters(1)
  .withSceneWaveRangeRequirement(...CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES)
  .withTwoPlayerSharedDecision("unanimousHumanYes")
  .withAutoHideIntroVisuals(false)
  .withIntroSpriteConfigs([{ spriteKey: "ash_ketchum", fileRoot: "trainer", hasShadow: true }])
  .withOnInit(() => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    encounter.spriteConfigs[1] = {
      ...getSpriteKeysFromSpecies(S.PIKACHU, false, partnerCapFormIndex()),
      isPokemon: true, hasShadow: true, repeat: true,
    };
    return true;
  })
  .withIntroDialogue([{ text: `${ns}:intro` }, { text: `${ns}:greeting`, speaker: `${ns}:speaker` }])
  .setLocalizationKey(ns)
  .withTitle(`${ns}:title`)
  .withDescription(`${ns}:description`)
  .withQuery(`${ns}:query`)
  .withRewards(() => {
    if (globalScene.currentBattle.mysteryEncounter?.encounterMode !== MysteryEncounterMode.TRAINER_BATTLE) {
      return false;
    }
    const cap = modifierTypes.PARTNER_CAP();
    for (const player of getMysteryEncounterPlayerIndexes()) {
      const eligible = globalScene.getPlayerParty(player).some(p => cap.selectFilter!(p) === null);
      globalScene.phaseManager.unshiftNew("SelectModifierPhase", 0, undefined, {
        guaranteedModifierTypeFuncs: eligible ? [modifierTypes.PARTNER_CAP] : [],
        guaranteedModifierTiers: [ModifierTier.MASTER],
        forcedModifierTier: ModifierTier.ROGUE,
        fillRemaining: true,
        allowLuckUpgrades: false,
        allowBonusRewards: false,
        rerollMultiplier: -1,
      }, false, player);
    }
    return true;
  })
  .withOption(MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
    .withDialogue({ buttonLabel: `${ns}:accept`, buttonTooltip: `${ns}:acceptTip`,
      selected: [{ text: `${ns}:accepted`, speaker: `${ns}:speaker` }] })
    .withOptionPhase(async () => {
      await transitionMysteryEncounterIntroVisuals(true, true, 500);
      await initBattleWithEnemyConfig(createPalletExhibitionParty());
    }).build())
  .withOption(MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
    .withDialogue({ buttonLabel: `${ns}:decline`, buttonTooltip: `${ns}:declineTip`,
      selected: [{ text: `${ns}:declined`, speaker: `${ns}:speaker` }] })
    .withOptionPhase(async () => {
      await transitionMysteryEncounterIntroVisuals(true, true, 500);
      leaveEncounterWithoutBattle();
    }).build())
  .build();
