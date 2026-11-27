import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { isSoulLinkEnabled } from "#utils/soul-bond";
import { assignSoulLinkThread } from "#utils/soul-link";
import i18next from "i18next";
import { Gender } from "#data/gender";
import { allMoves } from "#data/data-lists";
import { LearnMoveType } from "#enums/learn-move-type";
import { ChallengeType } from "#enums/challenge-type";
import { Challenges } from "#enums/challenges";
import type { PlayerPokemon } from "#field/pokemon";
import { getPlayerShopModifierTypeOptionsForWave, PokemonModifierType } from "#modifiers/modifier-type";
import type { Starter } from "#types/save-data";
import { chooseComputerPartnerMoveLearningDecision } from "#utils/computer-partner-move-ai";
import { applyChallenges, checkSpeciesValidForChallenge } from "#utils/challenge-utils";
import {
  type ComputerPartnerProfile,
  type ComputerPartnerStarter,
  type ComputerPartnerKey,
  createComputerPartnerStarter,
  getComputerPartnerProfile,
  isComputerPartnerStarterAce,
} from "#utils/computer-partner-profile";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { storeRewardInBag } from "#utils/item-bag";

const COMPUTER_PARTNER_JOIN_ITEMS = new Set([
  "EXP_CHARM", "SUPER_EXP_CHARM", "GOLDEN_EXP_CHARM", "EXP_SHARE",
  "HEALING_CHARM", "BERRY_POUCH", "MEGA_BRACELET", "DYNAMAX_BAND", "TERA_ORB", "Z_RING",
]);

export function canInviteComputerPartnerToRun(): boolean {
  return getNextComputerPartnerInviteIndex() != null;
}

export function getNextComputerPartnerInviteIndex(): PlayerIndex | undefined {
  if (!globalScene.twoPlayerMode) {
    return 1;
  }
  if (!globalScene.twoPlayerComputerPartner || globalScene.multiplayerPlayerCount >= 3) {
    return;
  }

  return 2;
}

export async function inviteComputerPartnerToRun(key: ComputerPartnerKey): Promise<void> {
  const playerIndex = getNextComputerPartnerInviteIndex();
  if (playerIndex == null) {
    return;
  }

  const profile = getComputerPartnerProfile(key);
  const hostGameData = globalScene.getPlayerGameData(0);
  const starters = createComputerPartnerStarter(profile, hostGameData.getComputerPartnerProgress(key), 6, playerIndex);

  if (starters.length === 0) {
    return;
  }
  if (isSoulLinkEnabled() && starters.length < 2) {
    globalScene.phaseManager.queueMessage(i18next.t("challenges:soulLink.cpuInviteUnavailable"));
    return;
  }

  hostGameData.saveSystemLocal();

  globalScene.configureTwoPlayerMode(true, 6, true, playerIndex === 2 ? 3 : 2);
  applyComputerPartnerIdentity(profile, playerIndex);

  const party = globalScene.getPlayerParty(playerIndex);
  party.splice(0, party.length);
  globalScene.getPlayerModifiers(playerIndex).splice(0);
  globalScene.getPlayerBag(playerIndex).splice(0);
  globalScene.getPlayerBagMedicines(playerIndex).splice(0);
  globalScene.getPlayerBagTms(playerIndex).splice(0);

  const loadPokemonAssets = starters.map((starter, index) => {
    const starterPokemon = createPartnerPokemon(
      starter,
      isComputerPartnerStarterAce(profile, starter, index),
      profile,
      index,
      playerIndex,
    );
    return starterPokemon.loadAssets();
  });

  await Promise.all(loadPokemonAssets);
  provisionComputerPartner(playerIndex);
  globalScene.setActivePlayerIndex(0);
}

function provisionComputerPartner(playerIndex: PlayerIndex): void {
  for (const modifier of globalScene.getPlayerModifiers(0)) {
    if (COMPUTER_PARTNER_JOIN_ITEMS.has(modifier.type.id)) {
      globalScene.addModifier(modifier.clone(), true, false, false, true, undefined, playerIndex);
    }
  }
  globalScene.updateModifiers(true, true, playerIndex);
  globalScene.setPlayerMoney(
    Math.max(globalScene.gameMode.getStartingMoney(), globalScene.getWaveMoneyAmount(6)),
    playerIndex,
  );

  const wave = globalScene.currentBattle.waveIndex;
  // Boss waves hide the shop; use its most recent stock without unlocking the next tier early.
  const options = getPlayerShopModifierTypeOptionsForWave(wave % 10 ? wave : Math.max(1, wave - 1), 0);
  for (const priorities of [
    ["FULL_RESTORE", "MAX_POTION", "HYPER_POTION", "SUPER_POTION", "POTION"],
    ["MAX_REVIVE", "REVIVE"],
  ]) {
    const type = priorities.map(id => options.find(option => option.type.id === id)?.type).find(Boolean);
    if (type instanceof PokemonModifierType) {
      for (let i = 0; i < 2; i++) {
        storeRewardInBag(playerIndex, type);
      }
    }
  }
}

export function dismissComputerPartnerFromRun(playerIndex: PlayerIndex = 1): string {
  const profile = getComputerPartnerProfile(globalScene.getComputerPartnerKey(playerIndex));

  if (!globalScene.twoPlayerComputerPartner) {
    return profile.name;
  }

  globalScene.clearMysteryEncounterBattlePlayerFieldOwners();
  globalScene
    .getActivePlayerIndexes()
    .filter(partnerIndex => globalScene.isComputerPartnerPlayer(partnerIndex))
    .forEach(partnerIndex => {
      globalScene.getPlayerParty(partnerIndex).forEach(pokemon => {
        if (pokemon.isOnField()) {
          pokemon.leaveField(true, true, false);
        }
      });
      globalScene.players[partnerIndex].party.splice(0, globalScene.players[partnerIndex].party.length);
      globalScene.players[partnerIndex].modifiers.splice(0, globalScene.players[partnerIndex].modifiers.length);
    });
  globalScene.setActivePlayerIndex(0);
  globalScene.configureTwoPlayerMode(false);

  return profile.name;
}

function applyComputerPartnerIdentity(
  profile: ReturnType<typeof getComputerPartnerProfile>,
  playerIndex: PlayerIndex,
): void {
  globalScene.setComputerPartnerKey(playerIndex, profile.key);
}

function createPartnerPokemon(
  starter: ComputerPartnerStarter,
  isAce: boolean,
  profile: ComputerPartnerProfile,
  partyIndex: number,
  playerIndex: PlayerIndex,
): PlayerPokemon {
  const level = getComputerPartnerJoinLevel();
  let species = starter.evolveAtJoin
    ? getPokemonSpecies(getPokemonSpecies(starter.speciesId).getTrainerSpeciesForLevel(level, true))
    : getPokemonSpecies(starter.speciesId);
  if (!checkSpeciesValidForChallenge(species, {
    shiny: starter.shiny, female: !!starter.female, variant: starter.variant, formIndex: starter.formIndex,
    aceType: isAce ? profile.monotype : undefined,
  }, false, playerIndex)) {
    species = getPokemonSpecies(starter.speciesId);
  }
  const pokemon = globalScene.addPlayerPokemon(
    species,
    level,
    starter.abilityIndex,
    starter.formIndex,
    getStarterGender(starter),
    starter.shiny,
    starter.variant,
    starter.ivs,
    starter.nature,
  );

  pokemon.computerPartnerAce = isAce;
  // Move-learning scores need the owning trainer's Ace type during recruitment.
  globalScene.getPlayerParty(playerIndex).push(pokemon);
  pokemon.moveset = [];
  if (starter.moveset) {
    pokemon.tryPopulateMoveset(starter.moveset, true);
  }
  if (starter.passive) {
    pokemon.passive = true;
  }
  if (starter.crystalized) {
    pokemon.setCrystalized(true, starter.crystalColor);
  }
  if (starter.nickname) {
    pokemon.nickname = starter.nickname;
  }
  pokemon.teraType = starter.teraType ?? pokemon.species.type1;
  if (globalScene.gameMode.hasChallenge(Challenges.MOVESET_RANDOMIZER)) {
    applyChallenges(ChallengeType.STARTER_MODIFY, pokemon);
  }

  // Catch up on missed level-up/evolution moves without opening learning prompts.
  const context = { profile, role: isAce ? ("ace" as const) : (profile.roles[partyIndex] ?? "balanced") };
  for (const [, moveId] of pokemon.getLevelMoves(1, true, true)) {
    const currentMoves = pokemon.moveset.map(move => move.moveId);
    if (currentMoves.includes(moveId)) {
      continue;
    }
    const decision = chooseComputerPartnerMoveLearningDecision(
      pokemon,
      currentMoves,
      allMoves[moveId],
      LearnMoveType.LEARN_MOVE,
      context,
    );
    if (decision.shouldLearn) {
      pokemon.setMove(decision.replaceIndex, moveId);
    }
  }
  pokemon.setVisible(false);
  assignSoulLinkThread(pokemon);

  return pokemon;
}

function getStarterGender(starter: Starter): Gender {
  const species = getPokemonSpecies(starter.speciesId);

  if (species.malePercent === null) {
    return Gender.GENDERLESS;
  }
  if (species.malePercent === 0) {
    return Gender.FEMALE;
  }
  if (species.malePercent === 100) {
    return Gender.MALE;
  }

  return starter.female ? Gender.FEMALE : Gender.MALE;
}

function getComputerPartnerJoinLevel(): number {
  const party = globalScene.getPlayerParty(0);
  const activeParty = party.filter(pokemon => !pokemon.isFainted());
  const referenceParty = activeParty.length > 0 ? activeParty : party;

  if (referenceParty.length === 0) {
    return globalScene.gameMode.getStartingLevel();
  }

  const averageLevel = referenceParty.reduce((total, pokemon) => total + pokemon.level, 0) / referenceParty.length;
  return Math.max(globalScene.gameMode.getStartingLevel(), Math.round(averageLevel));
}
