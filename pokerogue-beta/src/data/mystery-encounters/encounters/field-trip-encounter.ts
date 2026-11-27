import type { PlayerIndex } from "#app/battle-scene";
import { CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { activeOverrides } from "#app/overrides";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { MysteryEncounterTier } from "#enums/mystery-encounter-tier";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { type EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { showEncounterDialogue, showEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import { leaveEncounterWithoutBattle } from "#mystery-encounters/encounter-phase-utils";
import {
  getMysteryEncounterPlayerIndexes,
  getNextMysteryEncounterPlayerIndex,
  showMysteryEncounterPlayerMenu,
} from "#mystery-encounters/encounter-player-utils";
import { catchPokemon } from "#mystery-encounters/encounter-pokemon-utils";
import { type MysteryEncounter, MysteryEncounterBuilder } from "#mystery-encounters/mystery-encounter";
import { MysteryEncounterOptionBuilder } from "#mystery-encounters/mystery-encounter-option";
import { privatePartyBallot, withPrivateChoiceOwner } from "#mystery-encounters/private-party-ballot";
import { PokemonData } from "#system/pokemon-data";
import { updateWindowType } from "#ui/ui-theme";
import { randSeedInt, randSeedShuffle } from "#utils/common";
import { getBestComputerPartnerReplacementSlot, getComputerPartnerProfile } from "#utils/computer-partner-profile";
import { attachPenPal } from "#utils/pen-pal";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";

const namespace = "mysteryEncounters/fieldTrip";
const BABIES = [
  SpeciesId.PICHU,
  SpeciesId.CLEFFA,
  SpeciesId.IGGLYBUFF,
  SpeciesId.TOGEPI,
  SpeciesId.AZURILL,
  SpeciesId.BUDEW,
  SpeciesId.CHINGLING,
  SpeciesId.MUNCHLAX,
  SpeciesId.RIOLU,
];
const STUDENTS = ["Oliver", "Leo", "Sophie", "Mia", "Elliot", "Nora", "Emma", "Danny", "Aaron"];
const OPTION_INDEXES = [1, 2, 3, 4] as const;
type FieldTripOptionIndex = (typeof OPTION_INDEXES)[number];

interface FieldTripOffer {
  pokemon: PlayerPokemon;
  student: string;
  hiddenMew: boolean;
}

interface FieldTripChoice {
  playerIndex: PlayerIndex;
  optionIndex: FieldTripOptionIndex;
}

interface FieldTripData {
  offers: Partial<Record<PlayerIndex, FieldTripOffer[]>>;
  choices: FieldTripChoice[];
  skipSelectedDialogueOnce?: boolean;
}

function getFieldTripData(): FieldTripData {
  return globalScene.currentBattle.mysteryEncounter!.misc as FieldTripData;
}

function setFieldTripOfferTokens(playerIndex: PlayerIndex): void {
  const encounter = globalScene.currentBattle.mysteryEncounter!;
  getFieldTripData().offers[playerIndex]!.forEach((offer, index) => {
    encounter.setDialogueToken(`student${index + 1}`, offer.student);
    encounter.setDialogueToken(`pokemon${index + 1}`, offer.pokemon.getNameToRender());
  });
}

function chooseComputerPartnerFieldTripOption(playerIndex: PlayerIndex): FieldTripOptionIndex {
  const profile = getComputerPartnerProfile(globalScene.getComputerPartnerKey(playerIndex));
  const party = globalScene.getPlayerParty(playerIndex);
  const limit = globalScene.getPlayerPartyLimit(playerIndex);
  let bestScore = Number.NEGATIVE_INFINITY;
  let choice: FieldTripOptionIndex = 4;
  getFieldTripData().offers[playerIndex]!.forEach((offer, index) => {
    const score = getBestComputerPartnerReplacementSlot(profile, party, offer.pokemon, limit);
    if (score && score.candidateTeamScore > bestScore) {
      bestScore = score.candidateTeamScore;
      choice = OPTION_INDEXES[index];
    }
  });
  return choice;
}

async function storeFieldTripChoice(optionIndex: FieldTripOptionIndex, playerIndex: PlayerIndex): Promise<boolean> {
  const data = getFieldTripData();
  data.choices = data.choices.filter(choice => choice.playerIndex !== playerIndex);
  data.choices.push({ playerIndex, optionIndex });

  const next = getNextMysteryEncounterPlayerIndex(playerIndex);
  if (next != null) {
    setFieldTripOfferTokens(next);
    const result = await showMysteryEncounterPlayerMenu({
      playerIndex: next,
      overrideQuery: i18next.t(`${namespace}:query`),
      overrideOptions: buildFieldTripPlayerOptions(next),
      privateOwnerPlayerIndex: next,
      computerPartnerOption: {
        chooseOptionIndex: chooseComputerPartnerFieldTripOption,
        onOptionChosen: (option, owner) => storeFieldTripChoice(option as FieldTripOptionIndex, owner),
      },
    });
    return result ?? false;
  }

  data.skipSelectedDialogueOnce = true;
  globalScene.setActivePlayerIndex(0);
  updateWindowType(1);
  return true;
}

async function runFieldTripChoices(): Promise<boolean> {
  const encounter = globalScene.currentBattle.mysteryEncounter!;
  const data = getFieldTripData();
  try {
    for (const { playerIndex, optionIndex } of data.choices.toSorted((a, b) => a.playerIndex - b.playerIndex)) {
      if (globalScene.twoPlayerMode) {
        globalScene.waitForPlayerSideProgressionInput(
          globalScene.isComputerPartnerPlayer(playerIndex) ? 0 : playerIndex,
        );
      }
      globalScene.setActivePlayerIndex(playerIndex);
      updateWindowType(playerIndex + 1);
      if (optionIndex === 4) {
        await showEncounterText(`${namespace}:option.4.selected`);
        continue;
      }

      const offer = data.offers[playerIndex]![optionIndex - 1];
      encounter.setDialogueToken("student", offer.student);
      encounter.setDialogueToken("pokemon", offer.pokemon.getNameToRender());
      await showEncounterDialogue(`${namespace}:selectedDialogue`, `${namespace}:speaker`);

      const pokemonData = new PokemonData(offer.pokemon);
      pokemonData.player = false;
      const candidate = pokemonData.toPokemon() as EnemyPokemon;
      try {
        await catchPokemon(candidate, null, PokeballType.POKEBALL, true, true, playerIndex);
        // Capture can clone the offer or be declined at the party limit. Attach only to the actual recruit.
        const recruited = globalScene.getPlayerParty(playerIndex).find(pokemon => pokemon.id === candidate.id);
        if (recruited) {
          recruited.friendship = offer.pokemon.friendship;
          await attachPenPal(recruited, offer.student, offer.hiddenMew);
        }
      } finally {
        // This initialized preview never joins the field, so leaveField cannot destroy it.
        const enemyParty = globalScene.getEnemyParty();
        const index = enemyParty.indexOf(candidate);
        if (index !== -1) {
          enemyParty.splice(index, 1);
        }
        if (candidate.scene) {
          candidate.destroy();
        }
      }
    }
  } finally {
    for (const offers of Object.values(data.offers)) {
      for (const offer of offers) {
        offer.pokemon.destroy();
      }
    }
    if (globalScene.twoPlayerMode) {
      globalScene.waitForPlayerSideProgressionInput(0);
    }
    globalScene.setActivePlayerIndex(0);
    updateWindowType(1);
  }
  leaveEncounterWithoutBattle(true);
  return true;
}

function buildFieldTripPlayerOptions(playerIndex: PlayerIndex) {
  return OPTION_INDEXES.map(optionIndex =>
    MysteryEncounterOptionBuilder.newOptionWithMode(MysteryEncounterOptionMode.DEFAULT)
      .withHasDexProgress(optionIndex !== 4)
      .withDialogue({
        buttonLabel: `${namespace}:option.${optionIndex}.label`,
        buttonTooltip: `${namespace}:option.${optionIndex}.tooltip`,
      })
      .withPreOptionPhase(() => storeFieldTripChoice(optionIndex, playerIndex))
      .withOptionPhase(runFieldTripChoices)
      .build(),
  );
}

export const FieldTripEncounter: MysteryEncounter = MysteryEncounterBuilder.withEncounterType(
  MysteryEncounterType.FIELD_TRIP,
)
  .withEncounterTier(MysteryEncounterTier.COMMON)
  .withMaxAllowedEncounters(1)
  .withSceneWaveRangeRequirement(CLASSIC_MODE_MYSTERY_ENCOUNTER_WAVES[0], 100)
  .withPrivateOpeningBallot(
    privatePartyBallot<FieldTripChoice>({
      options: buildFieldTripPlayerOptions,
      prepareMenu: setFieldTripOfferTokens,
      choices: playerIndex => OPTION_INDEXES.map(optionIndex => ({ optionIndex, value: { playerIndex, optionIndex } })),
      accept: choices => Object.assign(getFieldTripData(), { choices, skipSelectedDialogueOnce: true }),
    }),
  )
  .withIntroSpriteConfigs([
    { spriteKey: "preschooler_m", fileRoot: "trainer", hasShadow: true },
    { spriteKey: "field_trip_teacher", fileRoot: "mystery-encounters", hasShadow: true },
    { spriteKey: "preschooler_f", fileRoot: "trainer", hasShadow: true },
  ])
  .withIntroDialogue([
    { text: `${namespace}:intro` },
    { text: `${namespace}:introDialogue`, speaker: `${namespace}:speaker` },
  ])
  .withAutoHideIntroVisuals(false)
  .setLocalizationKey(namespace)
  .withTitle(`${namespace}:title`)
  .withDescription(`${namespace}:description`)
  .withQuery(`${namespace}:query`)
  .withOnInit(() => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    const players = getMysteryEncounterPlayerIndexes();
    const babies = randSeedShuffle([...BABIES]);
    const students = randSeedShuffle([...STUDENTS]);
    // Keep normal RNG consumption so toggling the test does not change the offered Pokemon.
    const rolledMewIndex = randSeedInt(100) < 50 ? randSeedInt(players.length * 3) : -1;
    const forcedMewIndex = activeOverrides.FIELD_TRIP_MEW_SLOT_OVERRIDE;
    const hiddenMewIndex = forcedMewIndex !== null && forcedMewIndex < players.length * 3
      ? forcedMewIndex
      : rolledMewIndex;
    const wave = globalScene.currentBattle.waveIndex;
    const difficultyWave = globalScene.gameMode.getWaveForDifficulty(
      globalScene.seasonalEncounters.getTowerDifficultyWave() ?? wave,
    );
    // Normal wild level has a nonnegative random offset; use its minimum, even on boss waves.
    const level = Math.max(1, Math.round(1 + difficultyWave / 2 + (difficultyWave / 25) ** 2));
    const friendship = activeOverrides.FIELD_TRIP_FRIENDSHIP_OVERRIDE ?? Math.min(255, 50 + Math.floor(wave / 2));
    const data: FieldTripData = { offers: {}, choices: [] };
    players.forEach((playerIndex, playerOffset) => {
      data.offers[playerIndex] = withPrivateChoiceOwner(playerIndex, () =>
        Array.from({ length: 3 }, (_, index) => {
          const offerIndex = playerOffset * 3 + index;
          const pokemon = new PlayerPokemon(getPokemonSpecies(babies[offerIndex]), level);
          pokemon.generateAndPopulateMoveset();
          pokemon.friendship = friendship;
          return { pokemon, student: students[offerIndex], hiddenMew: offerIndex === hiddenMewIndex };
        }),
      );
    });
    encounter.misc = data;
    setFieldTripOfferTokens(players[0]);
    return true;
  })
  .withOption(buildFieldTripPlayerOptions(0)[0])
  .withOption(buildFieldTripPlayerOptions(0)[1])
  .withOption(buildFieldTripPlayerOptions(0)[2])
  .withOption(buildFieldTripPlayerOptions(0)[3])
  .build();
