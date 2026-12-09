import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { globalScene } from "#app/global-scene";
import { BattleType } from "#enums/battle-type";
import { WeatherType } from "#enums/weather-type";
import { BerryPotModifier, PenPalLetterModifier, LapsingPersistentModifier, LapsingPokemonHeldItemModifier } from "#modifiers/modifier";
import { clearRollingMove } from "#moves/rolling-move";
import { BattlePhase } from "#phases/battle-phase";
import { canUsePrivateRewards } from "#phases/private-reward-phase";
import { restoreBattleRemovedHeldItems } from "#utils/battle-held-items";
import { advancePenPalDelivery } from "#utils/pen-pal";
import { queuePenPalReveals } from "#utils/pen-pal-identity";
import { queueGiftGiverRewards } from "#utils/gift-giver";

export class BattleEndPhase extends BattlePhase {
  public readonly phaseName = "BattleEndPhase";
  /** If true, will increment battles won */
  isVictory: boolean;

  constructor(isVictory: boolean) {
    super();

    this.isVictory = isVictory;
  }

  start() {
    super.start();
    globalScene.setPrivateBattleModifierBar(false);

    // cull any extra `BattleEnd` phases from the queue.
    this.isVictory ||= globalScene.phaseManager.hasPhaseOfType(
      "BattleEndPhase",
      (phase: BattleEndPhase) => phase.isVictory,
    );
    globalScene.phaseManager.removeAllPhasesOfType("BattleEndPhase");

    if ((globalScene.seasonalEncounters.tower || globalScene.currentBattle.trainer?.haunted) && globalScene.arena.weatherType === WeatherType.MIASMA) {
      globalScene.arena.trySetWeather(WeatherType.NONE);
    }

    globalScene.gameData.gameStats.battles++;
    if (globalScene.currentBattle.trainer?.jolly && globalScene.arena.weatherType === WeatherType.DIAMOND_DUST) {
      globalScene.arena.trySetWeather(WeatherType.NONE);
    }
    if (
      globalScene.gameMode.isEndless
      && globalScene.currentBattle.waveIndex + 1 > globalScene.gameData.gameStats.highestEndlessWave
    ) {
      globalScene.gameData.gameStats.highestEndlessWave = globalScene.currentBattle.waveIndex + 1;
    }

    if (this.isVictory) {
      globalScene.phaseManager.unshiftNew("HauntingRewardPhase");
      globalScene.currentBattle.addBattleScore();

      if (globalScene.currentBattle.trainer) {
        globalScene.gameData.gameStats.trainersDefeated++;
      }
    }

    // Endless graceful end
    if (globalScene.gameMode.isEndless && globalScene.currentBattle.waveIndex >= 5850) {
      globalScene.phaseManager.clearPhaseQueue();
      globalScene.phaseManager.unshiftNew("GameOverPhase", true);
    }

    // Loot is no longer held: stale holder IDs can block Pickup after another enemy is captured.
    // Borrowed items retain their ownership data for the separate recovery pass below.
    for (const item of globalScene.currentBattle.postBattleLoot) {
      if (!item.recoverableBattleTransfer) {
        item.pokemonId = -1;
      }
    }

    const playerIndexes = globalScene.twoPlayerMode
      ? globalScene.getBattleParticipantPlayerIndexes()
      : [globalScene.activePlayerIndex];
    for (const playerIndex of playerIndexes) {
      for (const pokemon of globalScene.getPlayerParty(playerIndex)) {
        clearRollingMove(pokemon);
      }
      for (const pokemon of globalScene.getPokemonAllowedInBattle(playerIndex)) {
        applyAbAttrs("PostBattleAbAttr", { pokemon, victory: this.isVictory });
      }
    }

    if (globalScene.currentBattle.moneyScattered) {
      globalScene.currentBattle.pickUpScatteredMoney();
    }

    globalScene.recoverBattleTransferredHeldItems(playerIndexes);
    for (const pokemon of [
      ...globalScene.getActivePlayerIndexes().flatMap(index => globalScene.getPlayerParty(index)),
      ...globalScene.getEonFluteGuests(),
      ...globalScene.getEnemyParty(),
    ]) {
      restoreBattleRemovedHeldItems(pokemon);
    }
    globalScene.clearEnemyHeldItemModifiers();
    for (const p of globalScene.getEnemyParty()) {
      try {
        p.destroy();
      } catch {
        console.warn("Unable to destroy stale pokemon object in BattleEndPhase:", p);
      }
    }

    for (const playerIndex of playerIndexes) {
      if (this.isVictory) {
        for (const letter of globalScene.findModifiersForPlayer(m => m instanceof PenPalLetterModifier, playerIndex)) {
          advancePenPalDelivery(letter as PenPalLetterModifier);
        }
        const berryPotModifiers = globalScene.findModifiersForPlayer(
          m => m instanceof BerryPotModifier,
          playerIndex,
        ) as BerryPotModifier[];
        for (const modifier of berryPotModifiers) {
          const pokemon = globalScene.getPokemonById(modifier.pokemonId);
          if (pokemon) {
            modifier.tryGrowBerry(pokemon);
          }
        }
      }

      const lapsingModifiers = globalScene.findModifiersForPlayer(
        m => m instanceof LapsingPersistentModifier || m instanceof LapsingPokemonHeldItemModifier,
        playerIndex,
      ) as (LapsingPersistentModifier | LapsingPokemonHeldItemModifier)[];
      for (const m of lapsingModifiers) {
        const args: unknown[] = [];
        if (m instanceof LapsingPokemonHeldItemModifier) {
          args.push(globalScene.getPokemonById(m.pokemonId));
        }
        if (!m.lapse(...args)) {
          globalScene.removeModifier(m, false, playerIndex);
        }
      }

      globalScene.updateModifiers(true, undefined, playerIndex);
    }

    const { currentBattle, phaseManager } = globalScene;
    if (
      !this.isVictory
      && currentBattle.battleType === BattleType.WILD
      && !currentBattle.successfulRun
      && !phaseManager.hasPhaseOfType("SelectModifierPhase")
      && !phaseManager.hasPhaseOfType("PrivateRewardPhase")
      && !phaseManager.hasPhaseOfType("GameOverPhase")
    ) {
      // Escaping wild enemies still leave the shop available, but no defeat means no free rewards.
      const rewardSettings =
        currentBattle.enemyFaints > 0
          ? undefined
          : { fillRemaining: false, rerollMultiplier: -1, allowBonusRewards: false };
      const rewardPlayers = globalScene.twoPlayerMode
        ? globalScene.getActivePlayerIndexes()
        : [globalScene.activePlayerIndex];
      if (canUsePrivateRewards()) {
        phaseManager.unshiftNew("PrivateRewardPhase", undefined, 0, currentBattle.enemyFaints === 0);
      } else for (const playerIndex of rewardPlayers) {
        phaseManager.unshiftNew("SelectModifierPhase", 0, undefined, rewardSettings, false, playerIndex);
      }
    }
    if (!phaseManager.hasPhaseOfType("GameOverPhase")) {
      queueGiftGiverRewards();
      queuePenPalReveals();
    }
    this.end();
  }
}
