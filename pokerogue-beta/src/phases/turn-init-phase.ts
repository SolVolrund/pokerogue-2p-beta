import { globalScene } from "#app/global-scene";
import { BattlerIndex } from "#enums/battler-index";
import { BattleType } from "#enums/battle-type";
import { TurnInitEvent } from "#events/battle-scene";
import type { PlayerPokemon } from "#field/pokemon";
import {
  handleMysteryEncounterBattleStartEffects,
  handleMysteryEncounterBattleFailed,
  handleMysteryEncounterTurnStartEffects,
} from "#mystery-encounters/encounter-phase-utils";
import { FieldPhase } from "#phases/field-phase";
import type { PlannedFight } from "#phases/private-fight-phase";
import { isUnownCrystalBossRushWave } from "#utils/classic-final-boss-utils";
import { reformHordePlayers } from "#utils/horde-battle";
import { isPrivateEncounterBattle, isPrivateTrainerEncounterBattle, isPrivateWildEncounterBattle } from "#utils/private-encounter-battle";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import i18next from "i18next";

export class TurnInitPhase extends FieldPhase {
  public readonly phaseName = "TurnInitPhase";
  async start() {
    super.start();

    let queuedVsModeVictory = false;

    globalScene.getPlayerField().forEach(p => {
      if (queuedVsModeVictory) {
        return;
      }

      // If this pokemon is in play and evolved into something illegal under the current challenge, force a switch
      if (p.isOnField() && !p.isAllowedInBattle()) {
        globalScene.phaseManager.queueMessage(
          i18next.t("challenges:illegalEvolution", { pokemon: p.name }),
          null,
          true,
        );

        const playerIndex = globalScene.getPlayerIndexForPokemon(p) ?? globalScene.getPlayerIndexForFieldSlot(p.getFieldIndex());
        const activePartySlotCount = globalScene.getPlayerActiveSlotCount(playerIndex);
        const allowedPokemon = globalScene.getPokemonAllowedInBattle(playerIndex);

        if (allowedPokemon.length === 0 && globalScene.queueVsModeVictoryIfDecided()) {
          queuedVsModeVictory = true;
          return;
        } else if (allowedPokemon.length === 0 && globalScene.areAllActivePlayersOutOfUsablePokemon()) {
          // If no active player has legal Pokemon left, game over.
          globalScene.phaseManager.clearPhaseQueue();
          globalScene.phaseManager.unshiftNew("GameOverPhase");
        } else if (
          allowedPokemon.length === 0
          && globalScene.currentBattle.mysteryEncounter
          && globalScene.areAllPlayerFieldOwnersOutOfUsablePokemon()
        ) {
          globalScene.phaseManager.clearPhaseQueue(true);
          handleMysteryEncounterBattleFailed();
        } else if (
          allowedPokemon.length >= activePartySlotCount
          || (globalScene.currentBattle.double && allowedPokemon.length > 0 && !allowedPokemon[0].isActive(true))
        ) {
          // If there is at least one pokemon in the back that is legal to switch in, force a switch.
          p.switchOut();
        } else {
          // If there are no pokemon in the back but we're not game overing, just hide the pokemon.
          // This should only happen in double battles.
          p.leaveField();
        }
        if (!globalScene.twoPlayerMode && allowedPokemon.length === 1 && globalScene.currentBattle.double) {
          globalScene.phaseManager.unshiftNew("ToggleDoublePositionPhase", true);
        }
      }
    });

    if (queuedVsModeVictory) {
      this.end();
      return;
    }

    globalScene.eventTarget.dispatchEvent(new TurnInitEvent());

    handleMysteryEncounterBattleStartEffects();

    // If true, will skip remainder of current phase (and not queue CommandPhases etc.)
    if (handleMysteryEncounterTurnStartEffects()) {
      this.end();
      return;
    }

    if (globalScene.queueEonFluteDismissalsForRevivedPlayers()) {
      this.end();
      return;
    }

    if (globalScene.currentBattle.horde) {
      await reformHordePlayers();
    }
    const plans = canPlanPrivateTurn() ? new Map<number, PlannedFight>() : undefined;
    if (plans) globalScene.phaseManager.pushNew("PrivateFightPhase", plans);
    globalScene.getField().forEach((pokemon, i) => {
      if (pokemon?.isActive()) {
        if (pokemon.isPlayer()) {
          globalScene.currentBattle.addParticipant(pokemon as PlayerPokemon);
          pokemon.refreshAccessoryOutfitSprites();
        }

        pokemon.resetTurnData();

        if (pokemon.isPlayer()) {
          globalScene.phaseManager.pushNew("CommandPhase", globalScene.getFieldIndexForBattlerIndex(i), plans);
        } else {
          globalScene.phaseManager.pushNew("EnemyCommandPhase", globalScene.getFieldIndexForBattlerIndex(i), plans);
        }
      }
    });

    globalScene.phaseManager.pushNew("TurnStartPhase");

    this.end();
  }
}

export function canPlanPrivateTurn(): boolean {
  const scene = globalScene;
  const battle = scene.currentBattle;
  const tower = scene.seasonalEncounters.tower;
  if (battle.greatHauntState || (tower && (tower.boss || scene.twoPlayerVsMode || !scene.uiInputs?.privateTowerFightsEnabled))) return false;
  const horde = battle.horde;
  if (horde && (!scene.uiInputs?.privateHordeFightsEnabled || scene.twoPlayerVsMode
    || scene.currentBattle.battleType !== BattleType.WILD || scene.currentBattle.isClassicFinalBoss
    || horde.playerCount !== scene.multiplayerPlayerCount)) return false;
  if (scene.twoPlayerEnemyPlayerMode) {
    const enabled = scene.privateTurnSelection && scene.twoPlayerMode && scene.uiInputs?.privateEpSeats === scene.multiplayerPlayerCount + 1
      && !scene.getActivePlayerIndexes().some(p => scene.isComputerPartnerPlayer(p))
      && !scene.twoPlayerVsMode;
    if (!enabled) return false;
    if (battle.mysteryEncounter) {
      const owners = scene.getPlayerFieldOwners();
      return scene.uiInputs.privateDeferredMovesEnabled && !battle.isClassicFinalBoss
        && ((scene.uiInputs.privateEpTrainerEncountersEnabled && isPrivateTrainerEncounterBattle(battle))
          || (scene.uiInputs.privateEpWildEncountersEnabled && isPrivateWildEncounterBattle(battle)))
        && owners.length > 0 && new Set(owners).size === owners.length
        && owners.every(owner => scene.getActivePlayerIndexes().includes(owner));
    }
    return battle.battleType === BattleType.WILD || (battle.battleType === BattleType.TRAINER && !!battle.trainer);
  }
  if (!scene.privateTurnSelection || !scene.twoPlayerMode
    || scene.uiInputs?.privateFightSeats !== scene.multiplayerPlayerCount) return false;
  const players = scene.getActivePlayerIndexes();
  if (![2, 3].includes(players.length) || players.some(p => scene.isComputerPartnerPlayer(p))) return false;
  if (battle.mysteryEncounter?.misc?.shinyBadgeDuelActive) return players.length === 2;
  if (scene.twoPlayerVsMode && (!scene.isVsLaneBattle() || players.some(p =>
    p !== scene.twoPlayerLocalInputSeat && !scene.privateVsLanePeers.has(p)))) return false;
  if (isPrivateEncounterBattle(battle)) {
    const owners = scene.getPlayerFieldOwners();
    return !scene.twoPlayerVsMode && !battle.isClassicFinalBoss
      && (battle.mysteryEncounter!.encounterMode !== MysteryEncounterMode.TRAINER_BATTLE || scene.uiInputs.privateTrainerFightsEnabled)
      && scene.uiInputs.privateDeferredMovesEnabled
      && owners.length > 0 && new Set(owners).size === owners.length
      && owners.every(owner => players.includes(owner));
  }
  // Finales may have fewer enemies than player slots. Only selection is private;
  // their command replay, bonus attacks and scripted transitions stay shared.
  if (battle.isClassicFinalBoss) {
    return !scene.twoPlayerVsMode && !tower && !horde && !battle.mysteryEncounter
      && battle.battleType === BattleType.WILD && scene.uiInputs.privateDeferredMovesEnabled
      && players.every(p => p === scene.twoPlayerLocalInputSeat || scene.privateFinalBossPeers.has(p));
  }
  if (!battle.double || battle.mysteryEncounter
    || (!horde && battle.getBattlerCount() !== players.length)) return false;
  if (battle.battleType === BattleType.TRAINER) return !!battle.trainer && scene.uiInputs.privateTrainerFightsEnabled;
  if (battle.battleType !== BattleType.WILD) return false;
  if (!scene.getEnemyField().some(p => p?.isBoss())) return true;

  // Only regular end-of-biome bosses use the co-op draft; scripted encounters keep their own flow.
  const { gameMode } = scene;
  const { waveIndex } = battle;
  return !scene.twoPlayerVsMode && !tower && !horde && gameMode.isBoss(waveIndex)
    && !gameMode.isFixedBattle(waveIndex) && !gameMode.isWaveFinal(waveIndex) && !gameMode.isEndlessBoss(waveIndex)
    && !isUnownCrystalBossRushWave(waveIndex, gameMode.modeId)
    && players.every(p => p === scene.twoPlayerLocalInputSeat || scene.privateBiomeBossPeers.has(p));
}
