import { timedEventManager } from "#app/global-event-manager";
import { globalScene } from "#app/global-scene";
import { canUsePrivateRewards } from "#phases/private-reward-phase";
import { modifierTypes } from "#data/data-lists";
import { BattleType } from "#enums/battle-type";
import type { BattlerIndex } from "#enums/battler-index";
import { ClassicFixedBossWaves } from "#enums/fixed-boss-waves";
import { SpeciesId } from "#enums/species-id";
import { handleMysteryEncounterVictory } from "#mystery-encounters/encounter-phase-utils";
import { PokemonPhase } from "#phases/pokemon-phase";
import type { ModifierTypeFunc } from "#types/modifier-types";
import { isUnownRealFinalBossWave } from "#utils/classic-final-boss-utils";

export class VictoryPhase extends PokemonPhase {
  public readonly phaseName = "VictoryPhase";

  /** If true, indicates that the phase is intended for EXP purposes only, and not to continue a battle to next phase */
  private readonly isExpOnly: boolean;

  constructor(battlerIndex: BattlerIndex | number, isExpOnly = false) {
    super(battlerIndex);

    this.isExpOnly = isExpOnly;
  }

  public override start(): void {
    super.start();

    const defeatedPokemon = this.getPokemon() as ReturnType<typeof this.getPokemon> | undefined;
    const isMysteryEncounter = globalScene.currentBattle.isBattleMysteryEncounter();
    if (!defeatedPokemon) {
      console.warn("[VictoryPhase] Missing defeated Pokemon; skipping victory EXP.", {
        battlerIndex: this.battlerIndex,
        isExpOnly: this.isExpOnly,
        isMysteryEncounter,
      });
      if (isMysteryEncounter) {
        handleMysteryEncounterVictory(false, this.isExpOnly);
      }
      this.end();
      return;
    }

    // update Pokemon defeated count except for MEs that disable it
    if (!isMysteryEncounter || !globalScene.currentBattle.mysteryEncounter?.preventGameStatsUpdates) {
      globalScene.gameData.gameStats.pokemonDefeated++;
    }

    const expValue = defeatedPokemon.getExpValue();
    globalScene.applyPartyExp(expValue, true);

    if (isMysteryEncounter) {
      handleMysteryEncounterVictory(false, this.isExpOnly);
      this.end();
      return;
    }

    const defeatedUnownFinalBoss =
      isUnownRealFinalBossWave(globalScene.currentBattle.waveIndex, globalScene.gameMode.modeId)
      && defeatedPokemon.id === globalScene.currentBattle.unownFinalBossState?.bossPokemonId;
    const pendingMewtwoFinalBoss = this.hasPendingMewtwoFinalBoss(defeatedPokemon.id);

    // TODO: clean this up a bit - this shouldn't use `.find`; invert conditional and use early return
    if (
      (
        defeatedUnownFinalBoss
        || !globalScene
          .getEnemyParty()
          .find(p => (globalScene.currentBattle.battleType === BattleType.WILD ? p.isOnField() : !p?.isFainted()))
      )
      && !pendingMewtwoFinalBoss
      && (!globalScene.currentBattle.greatHauntState
        || defeatedPokemon.id === globalScene.currentBattle.greatHauntState.marowakId)
      && !globalScene.phaseManager.hasPhaseOfType("TrainerVictoryPhase") // temporary hotfix
      && !globalScene.phaseManager.hasPhaseOfType("BattleEndPhase")
    ) {
      globalScene.phaseManager.pushNew("BattleEndPhase", true);
      if (globalScene.currentBattle.battleType === BattleType.TRAINER) {
        globalScene.phaseManager.pushNew("TrainerVictoryPhase");
      }

      if (globalScene.currentBattle.rocketHqFloor) {
        // TrainerVictoryPhase still grants trainer money and Giovanni's HQ rewards.
        globalScene.phaseManager.pushNew("NewBattlePhase");
        this.end();
        return;
      }

      if (globalScene.seasonalEncounters.tower) {
        // Tower floors grant ordinary rewards, never main-wave milestone rewards or route advances.
        if (canUsePrivateRewards()) globalScene.phaseManager.pushNew("PrivateRewardPhase");
        else for (const player of globalScene.getActivePlayerIndexes()) {
          globalScene.phaseManager.pushNew("SelectModifierPhase", undefined, undefined, undefined, false, player);
        }
        globalScene.phaseManager.pushNew("NewBattlePhase");
        this.end();
        return;
      }

      const gameMode = globalScene.gameMode;
      const currentWaveIndex = globalScene.currentBattle.waveIndex;
      const defeatedFinalBoss = globalScene.getEnemyParty().find(pokemon => pokemon.isBoss());
      const isFinalWave =
        gameMode.isWaveFinal(currentWaveIndex) || isUnownRealFinalBossWave(currentWaveIndex, gameMode.modeId);
      const shouldContinueToUnownCrystalGauntlet =
        gameMode.isWaveFinal(currentWaveIndex) && defeatedFinalBoss?.species.speciesId === SpeciesId.UNOWN;

      if (gameMode.isEndless || !isFinalWave || shouldContinueToUnownCrystalGauntlet) {
        globalScene.phaseManager.pushNew("EggLapsePhase");
        if (this.shouldQueueEnemyPlayerTokenReward(currentWaveIndex)) {
          globalScene.phaseManager.pushNew("EnemyPlayerTokenRewardPhase");
        }
        if (gameMode.isClassic) {
          if (currentWaveIndex === ClassicFixedBossWaves.EVIL_BOSS_2) {
            // Award the Lock Capsule before the shop so it can be used immediately.
            this.pushModifierReward(modifierTypes.LOCK_CAPSULE);
          }
          for (const reward of timedEventManager.getFixedBattleEventRewards(currentWaveIndex)) {
            this.pushModifierReward(modifierTypes[reward], true);
          }
        }
        if (currentWaveIndex % 10) {
          if (canUsePrivateRewards()) {
            globalScene.phaseManager.pushNew(
              "PrivateRewardPhase",
              undefined,
              undefined,
              false,
              undefined,
              gameMode.getFixedBattle(currentWaveIndex)?.customModifierRewardSettings,
            );
          } else if (globalScene.twoPlayerMode) {
            globalScene.getActivePlayerIndexes().forEach(playerIndex => {
              globalScene.phaseManager.pushNew(
                "SelectModifierPhase",
                undefined,
                undefined,
                gameMode.getFixedBattle(currentWaveIndex)?.customModifierRewardSettings,
                false,
                playerIndex,
              );
            });
          } else {
            globalScene.phaseManager.pushNew(
              "SelectModifierPhase",
              undefined,
              undefined,
              gameMode.getFixedBattle(currentWaveIndex)?.customModifierRewardSettings,
            );
          }
        } else if (gameMode.isDaily) {
          this.pushModifierReward(modifierTypes.EXP_CHARM);
          if (currentWaveIndex > 10 && !gameMode.isWaveFinal(currentWaveIndex)) {
            this.pushModifierReward(modifierTypes.GOLDEN_POKEBALL);
          }
        } else {
          const superExpWave = gameMode.isEndless ? 10 : globalScene.offsetGym ? 0 : 20;
          if (gameMode.isEndless && currentWaveIndex === 10) {
            this.pushModifierReward(modifierTypes.EXP_SHARE);
          }
          if (gameMode.isClassic && currentWaveIndex === 10) {
            this.pushModifierReward(modifierTypes.EXP_CHARM);
          }
          if (currentWaveIndex <= 750 && (currentWaveIndex <= 500 || currentWaveIndex % 30 === superExpWave)) {
            this.pushModifierReward(
              currentWaveIndex % 30 !== superExpWave || currentWaveIndex > 250
                ? modifierTypes.EXP_CHARM
                : modifierTypes.SUPER_EXP_CHARM,
            );
          }
          if (currentWaveIndex <= 150 && !(currentWaveIndex % 50)) {
            this.pushModifierReward(modifierTypes.GOLDEN_POKEBALL);
          }
          if (gameMode.isEndless && !(currentWaveIndex % 50)) {
            this.pushModifierReward(
              currentWaveIndex % 250 ? modifierTypes.VOUCHER_PLUS : modifierTypes.VOUCHER_PREMIUM,
            );
            globalScene.phaseManager.pushNew("AddEnemyBuffModifierPhase");
          }
        }

        if (gameMode.hasRandomBiomes || globalScene.isNewBiome()) {
          globalScene.phaseManager.pushNew("SelectBiomePhase");
        }

        globalScene.phaseManager.pushNew("NewBattlePhase");
      } else {
        globalScene.currentBattle.classicFinalBossSpeciesId = defeatedFinalBoss?.species.speciesId;
        if (globalScene.twoPlayerVsMode) {
          const survivingPlayerIndexes = globalScene.getVsModeSurvivingPlayerIndexes();
          const winnerPlayerIndex =
            survivingPlayerIndexes.length === 1
              ? survivingPlayerIndexes[0]
              : survivingPlayerIndexes.length === 0
                ? globalScene.resolvePlayerTieBreak(globalScene.getActivePlayerIndexes())
                : undefined;

          if (winnerPlayerIndex !== undefined) {
            globalScene.phaseManager.pushNew("VsModeVictoryPhase", winnerPlayerIndex);
          } else {
            globalScene.phaseManager.pushNew("VsModeSuddenDeathPhase", survivingPlayerIndexes);
          }
          this.end();
          return;
        }

        globalScene.currentBattle.battleType = BattleType.CLEAR;
        globalScene.score += gameMode.getClearScoreBonus();
        globalScene.updateScoreText();
        globalScene.phaseManager.pushNew("GameOverPhase", true);
      }
    }

    this.end();
  }

  private pushModifierReward(modifierTypeFunc: ModifierTypeFunc, substituteFullStack = false): void {
    if (globalScene.twoPlayerMode) {
      globalScene.getActivePlayerIndexes().forEach(playerIndex => {
        globalScene.phaseManager.pushNew("ModifierRewardPhase", modifierTypeFunc, playerIndex, substituteFullStack);
      });
      return;
    }

    globalScene.phaseManager.pushNew("ModifierRewardPhase", modifierTypeFunc, undefined, substituteFullStack);
  }

  private shouldQueueEnemyPlayerTokenReward(waveIndex: number): boolean {
    return globalScene.twoPlayerEnemyPlayerMode && [3, 6, 9].includes(waveIndex % 10);
  }

  private hasPendingMewtwoFinalBoss(defeatedPokemonId: number): boolean {
    const state = globalScene.currentBattle.mewtwoFinalBossState;
    if (!state) {
      return false;
    }

    if (state.stage < 3) {
      return true;
    }

    return state.lanes.some(lane => {
      if (lane.bossPokemonId === undefined || lane.bossPokemonId === defeatedPokemonId) {
        return false;
      }
      return !globalScene.getPokemonById(lane.bossPokemonId)?.isFainted();
    });
  }
}
