import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { initializeTrainerMedicine } from "#utils/enemy-trainer-medicine";
import type { PlayerIndex } from "#app/battle-scene";
import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { audioManager } from "#app/global-audio-manager";
import { queueMultiplayerOpeningSwitches } from "#phases/check-switch-phase";
import { globalScene } from "#app/global-scene";
import { prepareJollyRocketParty } from "#utils/jolly-encounter-utils";
import { applyTowerPokemonIdentity, resolveTowerSpecies, rollTowerWildEntry } from "#utils/pokemon-tower-utils";
import { WeatherType } from "#enums/weather-type";
import { getPokemonNameWithAffix } from "#app/messages";
import { activeOverrides } from "#app/overrides";
import { handleTutorial, Tutorial } from "#app/tutorial";
import { initEncounterAnims, loadEncounterAnimAssets } from "#data/battle-anims";
import { modifierTypes } from "#data/data-lists";
import { getCharVariantFromDialogue, getClassicFinalBossDialogue, getUnownRealFinalBossDialogue } from "#data/dialogue";
import { getNatureName } from "#data/nature";
import { PokemonBattleData, PokemonSummonData } from "#data/pokemon-data";
import { getTypeDamageMultiplier } from "#data/type";
import { BattleType } from "#enums/battle-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BiomeId } from "#enums/biome-id";
import { FieldPosition } from "#enums/field-position";
import { createGreatHauntBoss, ensureGreatHauntBossBulk } from "#utils/great-haunt-utils";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { PlayerGender } from "#enums/player-gender";
import { getPlayerTrainerSpriteName } from "#enums/player-trainer-sprite";
import type { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { getTrainerSlotForFieldIndex, TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { EncounterPhaseEvent } from "#events/battle-scene";
import { DEFAULT_CRYSTAL_COLOR, type EnemyPokemon, type PlayerPokemon, type Pokemon } from "#field/pokemon";
import {
  BaseStatModifier,
  BoostBugSpawnModifier,
  IvScannerModifier,
  overrideHeldItems,
  overrideModifiers,
  PokemonHeldItemModifier,
  TurnHeldItemTransferModifier,
} from "#modifiers/modifier";
import { ModifierTypeGenerator, regenerateModifierPoolThresholds } from "#modifiers/modifier-type";
import { getEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import { doTrainerExclamation } from "#mystery-encounters/encounter-phase-utils";
import { getGoldenBugNetSpecies } from "#mystery-encounters/encounter-pokemon-utils";
import { BattlePhase } from "#phases/battle-phase";
import { achvs } from "#system/achv";
import { PokemonData } from "#system/pokemon-data";
import { isPenPalBoundItem, queuePenPalReveals } from "#utils/pen-pal-identity";
import type { OptionSelectConfig, OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import { applyClassicFinalBossBulkBonus } from "#utils/classic-final-boss-bulk";
import {
  CLASSIC_FINAL_BOSS_MULTIPLAYER_SCALING_STATS,
  CLASSIC_FINAL_BOSS_VITAMIN_STACKS_PER_EXTRA_PLAYER,
  createUnownFinalBossState,
  getUnownTeaserFormKeys,
  getNextUnownFinalBossHelperSpeciesId,
  getUnownFinalBossFieldIndex,
  getUnownFinalBossHelperSlot,
  isUnownCrystalBossRushWave,
  isUnownCrystalGauntletWave,
  isUnownRealFinalBossWave,
  UNOWN_REAL_FINAL_BOSS_SEGMENTS,
  UNOWN_TEASER_CODES,
} from "#utils/classic-final-boss-utils";
import { randSeedInt, randSeedItem } from "#utils/common";
import {
  type ComputerPartnerCaptureDecision,
  getComputerPartnerCaptureDecisionsFromInterests,
  getComputerPartnerCaptureInterests,
} from "#utils/computer-partner-capture-ai";
import { getComputerPartnerProfile } from "#utils/computer-partner-profile";
import { applyPersistentFieldBlessing } from "#utils/field-blessings";
import { getModifierType } from "#utils/modifier-utils";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";

interface ComputerPartnerCaptureCallout {
  playerIndex: PlayerIndex;
  partnerName: string;
  decisions: ComputerPartnerCaptureDecision[];
}

interface ComputerPartnerCaptureAnnouncement {
  message: string;
  callouts: ComputerPartnerCaptureCallout[];
  decisions: ComputerPartnerCaptureDecision[];
}

export class EncounterPhase extends BattlePhase {
  // Union type is necessary as this is subclassed, and typescript will otherwise complain
  public readonly phaseName: "EncounterPhase" | "NextEncounterPhase" | "NewBiomeEncounterPhase" = "EncounterPhase";

  private loaded: boolean;

  constructor(loaded = false) {
    super();

    this.loaded = loaded;
  }

  private getClassicFinalBossArceusFormIndex(enemyPokemon: Pokemon): number {
    const playerParty = this.getLivingPlayerSidePokemon();
    const candidates = enemyPokemon.species.forms
      .map((form, formIndex) => ({ form, formIndex }))
      .filter(({ form }) => form.formKey !== "legend");

    if (playerParty.length === 0 || candidates.length === 0) {
      return enemyPokemon.species.forms.findIndex(form => form.formKey === "normal");
    }

    const scoredCandidates = candidates.map(candidate => {
      const arceusType = candidate.form.type1;
      const weaknessCount = playerParty.filter(pokemon =>
        this.canPokemonHitSingleTypeSuperEffectively(pokemon, arceusType),
      ).length;
      const superEffectiveCount = playerParty.filter(pokemon =>
        this.canSingleTypeHitPokemonSuperEffectively(arceusType, pokemon),
      ).length;

      return { ...candidate, weaknessCount, superEffectiveCount };
    });

    const fewestWeaknesses = Math.min(...scoredCandidates.map(candidate => candidate.weaknessCount));
    const leastWeakCandidates = scoredCandidates.filter(candidate => candidate.weaknessCount === fewestWeaknesses);
    const mostSuperEffective = Math.max(...leastWeakCandidates.map(candidate => candidate.superEffectiveCount));
    const bestCandidates = leastWeakCandidates.filter(
      candidate => candidate.superEffectiveCount === mostSuperEffective,
    );

    return bestCandidates[randSeedInt(bestCandidates.length)].formIndex;
  }

  private applyClassicFinalBossMultiplayerScaling(enemyPokemon: Pokemon): void {
    const isUnownTeaserBoss =
      enemyPokemon.hasSpecies(SpeciesId.UNOWN)
      && !isUnownRealFinalBossWave(globalScene.currentBattle.waveIndex, globalScene.gameMode.modeId);

    if (
      !globalScene.twoPlayerMode
      || !globalScene.currentBattle.isClassicFinalBoss
      || !enemyPokemon.isBoss()
      || isUnownTeaserBoss
    ) {
      return;
    }

    const extraPlayerCount = Math.max(0, globalScene.getPlayerFieldOwners().length - 1);
    const stackCount = extraPlayerCount * CLASSIC_FINAL_BOSS_VITAMIN_STACKS_PER_EXTRA_PLAYER;
    if (!stackCount) {
      return;
    }

    const vitaminTypeGenerator = getModifierType(modifierTypes.BASE_STAT_BOOSTER);
    if (!(vitaminTypeGenerator instanceof ModifierTypeGenerator)) {
      return;
    }

    for (const stat of CLASSIC_FINAL_BOSS_MULTIPLAYER_SCALING_STATS) {
      const vitaminType = vitaminTypeGenerator.generateType(globalScene.getEnemyParty(), [stat]);
      const vitamin = vitaminType?.newModifier(enemyPokemon);
      if (vitamin instanceof BaseStatModifier) {
        vitamin.stackCount = stackCount;
        void globalScene.addEnemyModifier(vitamin, true, true);
      }
    }

    enemyPokemon.calculateStats();
    enemyPokemon.hp = enemyPokemon.getMaxHp();
  }

  private copyHeldItemsToEnemyClone(sourcePokemon: PlayerPokemon, targetPokemon: EnemyPokemon): void {
    for (const item of sourcePokemon.getHeldItems()) {
      if (isPenPalBoundItem(item)) continue;
      const clonedItem = item.clone();
      if (clonedItem instanceof PokemonHeldItemModifier) {
        clonedItem.pokemonId = targetPokemon.id;
        clonedItem.isTransferable = false;
        void globalScene.addEnemyModifier(clonedItem, true, true);
      }
    }
  }

  private createMewtwoFinalBossClone(sourcePokemon: PlayerPokemon, trainerSlot: TrainerSlot): EnemyPokemon {
    const dataSource = new PokemonData(sourcePokemon);
    dataSource.penPal = undefined;
    dataSource.id = randSeedInt(4294967296);
    dataSource.player = false;
    dataSource.level = sourcePokemon.level;
    dataSource.exp = sourcePokemon.exp;
    dataSource.levelExp = sourcePokemon.levelExp;
    dataSource.hp = sourcePokemon.getMaxHp();
    dataSource.stats = sourcePokemon.stats.slice();
    dataSource.ivs = sourcePokemon.ivs.slice();
    dataSource.status = null;
    dataSource.boss = false;
    dataSource.bossSegments = 0;
    dataSource.trainerSlot = trainerSlot;
    dataSource.summonData = new PokemonSummonData();
    dataSource.battleData = new PokemonBattleData();
    dataSource.summonDataSpeciesFormIndex = 0;

    const clone = globalScene.addEnemyPokemon(
      getPokemonSpecies(dataSource.species),
      sourcePokemon.level,
      trainerSlot,
      false,
      false,
      dataSource,
      undefined,
      false,
      true,
    );
    clone.bossSegments = 0;
    clone.bossSegmentIndex = 0;
    clone.level = sourcePokemon.level;
    clone.exp = sourcePokemon.exp;
    clone.stats = sourcePokemon.stats.slice();
    clone.ivs = sourcePokemon.ivs.slice();
    clone.hp = clone.getMaxHp();
    clone.status = null;
    this.copyHeldItemsToEnemyClone(sourcePokemon, clone);
    return clone;
  }

  private initMewtwoFinalBossCloneParty(): void {
    const battle = globalScene.currentBattle;
    if (battle.mewtwoFinalBossState) {
      return;
    }

    const playerIndexes = globalScene.twoPlayerMode ? globalScene.getActivePlayerIndexes() : [globalScene.activePlayerIndex];
    const reserveClones: EnemyPokemon[] = [];
    if (globalScene.twoPlayerMode && playerIndexes.length > 1) {
      battle.playerFieldOwners = playerIndexes;
      battle.double = true;
      battle.enemyLevels = new Array(playerIndexes.length).fill(battle.getLevelForWave());
    }
    battle.enemyParty = [];
    battle.mewtwoFinalBossState = {
      stage: 1,
      lanes: playerIndexes.map((playerIndex, fieldIndex) => ({
        fieldIndex,
        playerIndex,
        trainerSlot: getTrainerSlotForFieldIndex(fieldIndex),
        clonePokemonIds: [],
      })),
    };
    battle.classicFinalBossSpeciesId = SpeciesId.MEWTWO;

    for (const lane of battle.mewtwoFinalBossState.lanes) {
      const playerParty = globalScene.getPlayerParty(lane.playerIndex);
      const sourceParty = playerParty.filter(pokemon => pokemon.isAllowedInBattle());
      const fallbackParty = sourceParty.length > 0 ? sourceParty : playerParty.filter(pokemon => !pokemon.isFainted());
      const clones = fallbackParty.length > 0 ? fallbackParty : playerParty.slice(0, 1);

      clones.forEach((sourcePokemon, partyIndex) => {
        const clone = this.createMewtwoFinalBossClone(sourcePokemon, lane.trainerSlot);
        lane.clonePokemonIds.push(clone.id);
        if (partyIndex === 0) {
          battle.enemyParty[lane.fieldIndex] = clone;
        } else {
          reserveClones.push(clone);
        }
      });
    }

    battle.enemyParty.push(...reserveClones);
  }

  private getLivingPlayerSidePokemon(): Pokemon[] {
    const playerIndexes: PlayerIndex[] = globalScene.twoPlayerMode
      ? globalScene.getActivePlayerIndexes()
      : [globalScene.activePlayerIndex];

    return playerIndexes
      .flatMap(playerIndex => globalScene.getPlayerParty(playerIndex))
      .filter(pokemon => !pokemon.isFainted());
  }

  private getAchievementPlayerIndexes(): PlayerIndex[] {
    return (globalScene.twoPlayerMode ? globalScene.getActivePlayerIndexes() : [globalScene.activePlayerIndex]).filter(
      playerIndex => !globalScene.isComputerPartnerPlayer(playerIndex),
    );
  }

  private canPokemonHitSingleTypeSuperEffectively(pokemon: Pokemon, targetType: PokemonType): boolean {
    return pokemon.getMoveset().some(pokemonMove => {
      const move = pokemonMove.getMove();
      if (move.category === MoveCategory.STATUS) {
        return false;
      }

      const moveType = pokemon.getMoveType(move, true);
      return getTypeDamageMultiplier(moveType, targetType) > 1;
    });
  }

  private canSingleTypeHitPokemonSuperEffectively(attackType: PokemonType, pokemon: Pokemon): boolean {
    const multiplier = pokemon
      .getTypes({ includeTeraType: false, returnOriginalTypesIfStellar: true, ignoreThirdType: true })
      .reduce((total, type) => total * getTypeDamageMultiplier(attackType, type), 1);

    return multiplier > 1;
  }

  start() {
    super.start();

    globalScene.updateGameInfo();

    globalScene.initSession();

    globalScene.eventTarget.dispatchEvent(new EncounterPhaseEvent());

    // Failsafe if players somehow skip floor 200 in classic mode
    if (
      globalScene.gameMode.isClassic
      && globalScene.currentBattle.waveIndex > 200
      && !isUnownCrystalGauntletWave(globalScene.currentBattle.waveIndex, globalScene.gameMode.modeId)
    ) {
      globalScene.phaseManager.unshiftNew("GameOverPhase");
    }

    const loadEnemyAssets: Promise<void>[] = [];

    const battle = globalScene.currentBattle;

    if (this.loaded && battle.battleType === BattleType.WILD && !battle.enemyParty.length && battle.enemyLevels?.length) {
      this.loaded = false;
    }

    // Generate and Init Mystery Encounter
    const encounterType = battle.mysteryEncounterType;
    if (battle.isBattleMysteryEncounter() && !battle.mysteryEncounter && encounterType != null) {
      globalScene.executeWithSeedOffset(() => {
        battle.mysteryEncounter = globalScene.getMysteryEncounter(encounterType);
      }, battle.waveIndex * 16);
    }
    const mysteryEncounter = battle.mysteryEncounter;
    if (mysteryEncounter) {
      // If ME has an onInit() function, call it
      // Usually used for calculating rand data before initializing anything visual
      // Also prepopulates any dialogue tokens from encounter/option requirements
      globalScene.executeWithSeedOffset(() => {
        if (mysteryEncounter.onInit) {
          mysteryEncounter.onInit();
        }
        mysteryEncounter.populateDialogueTokensFromRequirements();
      }, battle.waveIndex);

      // Add any special encounter animations to load
      if (mysteryEncounter.encounterAnimations && mysteryEncounter.encounterAnimations.length > 0) {
        loadEnemyAssets.push(
          initEncounterAnims(mysteryEncounter.encounterAnimations).then(() => loadEncounterAnimAssets(true)),
        );
      }

      // Add intro visuals for mystery encounter
      mysteryEncounter.initIntroVisuals();
      globalScene.field.add(mysteryEncounter.introVisuals!);
    }

    let totalBst = 0;
    const isUnownRealFinalBoss = isUnownRealFinalBossWave(battle.waveIndex, globalScene.gameMode.modeId);
    const unownFinalBossFieldIndex = getUnownFinalBossFieldIndex(battle.getBattlerCount());
    if (isUnownRealFinalBoss && !battle.unownFinalBossState) {
      battle.unownFinalBossState = createUnownFinalBossState(battle.getBattlerCount());
    }

    if (!this.loaded && battle.trainer?.jollyRocket) prepareJollyRocketParty();

    battle.enemyLevels?.every((level, e) => {
      if (battle.isBattleMysteryEncounter()) {
        // Skip enemy loading for MEs, those are loaded elsewhere
        return false;
      }
      const unownFinalBossHelperSlot = getUnownFinalBossHelperSlot(battle.unownFinalBossState, e);
      if (!this.loaded) {
        if (battle.greatHauntState && !battle.enemyParty[e]) {
          battle.enemyParty[e] = createGreatHauntBoss(true);
        } else if (battle.battleType === BattleType.TRAINER && !battle.trainer?.jollyRocket) {
          battle.enemyParty[e] = battle.trainer?.genPartyMember(e)!; // TODO:: is the bang correct here?
        } else if (!battle.enemyParty[e]) {
          const towerEntry = globalScene.seasonalEncounters.tower ? rollTowerWildEntry() : undefined;
          const helperSpeciesId = unownFinalBossHelperSlot
            ? getNextUnownFinalBossHelperSpeciesId(unownFinalBossHelperSlot)
            : undefined;
          let enemySpecies = battle.horde && e > 0
            ? battle.enemyParty[0].species
            : towerEntry
            ? getPokemonSpecies(resolveTowerSpecies(towerEntry, level))
            : isUnownRealFinalBoss && e === unownFinalBossFieldIndex
              ? getPokemonSpecies(SpeciesId.UNOWN)
              : helperSpeciesId !== undefined
                ? getPokemonSpecies(helperSpeciesId)
                : globalScene.randomSpecies(battle.waveIndex, level, true);
          // If player has golden bug net, rolls 10% chance to replace non-boss wave wild species from the golden bug net bug pool
          if (
            !isUnownRealFinalBoss
            && !(battle.horde && e > 0)
            && !towerEntry
            && globalScene.findModifier(m => m instanceof BoostBugSpawnModifier)
            && !globalScene.gameMode.isBoss(battle.waveIndex)
            && globalScene.arena.biomeId !== BiomeId.END
            && randSeedInt(10) === 0
          ) {
            enemySpecies = getGoldenBugNetSpecies(level);
          }
          if (
            battle.isClassicFinalBoss
            && activeOverrides.ENEMY_SPECIES_OVERRIDE
            && !unownFinalBossHelperSlot
          ) {
            enemySpecies = getPokemonSpecies(activeOverrides.ENEMY_SPECIES_OVERRIDE);
          }
          if (
            battle.isClassicFinalBoss
            && enemySpecies.speciesId === SpeciesId.MEWTWO
            && !unownFinalBossHelperSlot
          ) {
            this.initMewtwoFinalBossCloneParty();
          } else {
            battle.enemyParty[e] = globalScene.addEnemyPokemon(
              enemySpecies,
              level,
              TrainerSlot.NONE,
              !battle.horde && !towerEntry && !unownFinalBossHelperSlot && !!globalScene.getEncounterBossSegments(battle.waveIndex, level, enemySpecies),
              false,
              undefined,
              towerEntry ? pokemon => applyTowerPokemonIdentity(pokemon, towerEntry) : undefined,
            );
          }
          if (unownFinalBossHelperSlot) {
            unownFinalBossHelperSlot.pokemonId = battle.enemyParty[e].id;
          }
          if (globalScene.currentBattle.isClassicFinalBoss && !battle.mewtwoFinalBossState) {
            battle.enemyParty[e].ivs.fill(31);
          }
          const playerPokemonForEncounterSync = globalScene.twoPlayerMode
            ? globalScene.getPlayerFieldOwners().map(playerIndex => globalScene.getPlayerParty(playerIndex)[0])
            : globalScene.getPlayerParty().slice(0, globalScene.getBattleFieldSlotCount());
          playerPokemonForEncounterSync.reverse().forEach(playerPokemon => {
            if (playerPokemon) {
              applyAbAttrs("SyncEncounterNatureAbAttr", { pokemon: playerPokemon, target: battle.enemyParty[e] });
            }
          });
        }
      }
      const enemyPokemon = globalScene.getEnemyParty()[e];
      if (battle.trainer?.haunted || globalScene.seasonalEncounters.tower) {
        enemyPokemon.setHaunted();
      } else if (battle.trainer?.jolly) {
        enemyPokemon.setJolly();
      }
      if (unownFinalBossHelperSlot) {
        unownFinalBossHelperSlot.pokemonId ??= enemyPokemon.id;
      }
      if (isUnownCrystalBossRushWave(battle.waveIndex, globalScene.gameMode.modeId) || unownFinalBossHelperSlot) {
        enemyPokemon.setCrystalized(true, DEFAULT_CRYSTAL_COLOR);
      }

      if (e < battle.getBattlerCount()) {
        enemyPokemon.setX(-66 + enemyPokemon.getFieldPositionOffset()[0]);
        enemyPokemon.fieldSetup(true);
      }

      if (!this.loaded) {
        globalScene.gameData.setPokemonSeen(
          enemyPokemon,
          true,
          battle.battleType === BattleType.TRAINER
            || battle?.mysteryEncounter?.encounterMode === MysteryEncounterMode.TRAINER_BATTLE,
        );
      }

      if (enemyPokemon.species.speciesId === SpeciesId.ETERNATUS && !unownFinalBossHelperSlot) {
        if (battle.isClassicFinalBoss) {
          enemyPokemon.setBoss();
        } else if (!(battle.waveIndex % 1000)) {
          enemyPokemon.formIndex = 1;
          enemyPokemon.updateScale();
        }
      }
      if (enemyPokemon.species.speciesId === SpeciesId.NECROZMA && battle.isClassicFinalBoss && !unownFinalBossHelperSlot) {
        const phaseOneFormKey = randSeedInt(2) ? "dawn-wings" : "dusk-mane";
        const phaseOneFormIndex = enemyPokemon.species.forms.findIndex(form => form.formKey === phaseOneFormKey);
        if (phaseOneFormIndex > -1) {
          enemyPokemon.formIndex = phaseOneFormIndex;
          enemyPokemon.updateScale();
          enemyPokemon.generateAndPopulateMoveset(false, phaseOneFormIndex);
        }
        enemyPokemon.setBoss();
      }
      if (enemyPokemon.species.speciesId === SpeciesId.ARCEUS && battle.isClassicFinalBoss && !unownFinalBossHelperSlot) {
        const phaseOneFormIndex = this.getClassicFinalBossArceusFormIndex(enemyPokemon);
        if (phaseOneFormIndex > -1) {
          enemyPokemon.formIndex = phaseOneFormIndex;
          enemyPokemon.updateScale();
          enemyPokemon.generateAndPopulateMoveset(false, phaseOneFormIndex);
        }
        enemyPokemon.setBoss();
      }
      if (enemyPokemon.species.speciesId === SpeciesId.MEW && battle.isClassicFinalBoss && !unownFinalBossHelperSlot) {
        battle.mewGauntletState = {
          pokemonId: enemyPokemon.id,
          phase: 1,
          usedSpeciesIds: [SpeciesId.MEW],
        };
        enemyPokemon.setBoss();
      }
      if (
        enemyPokemon.species.speciesId === SpeciesId.UNOWN
        && battle.isClassicFinalBoss
        && isUnownRealFinalBossWave(battle.waveIndex, globalScene.gameMode.modeId)
        && e === unownFinalBossFieldIndex
      ) {
        const schoolingFormIndex = enemyPokemon.species.forms.findIndex(form => form.formKey === "schooling");
        if (schoolingFormIndex > -1) {
          enemyPokemon.formIndex = schoolingFormIndex;
          enemyPokemon.calculateStats();
          enemyPokemon.customPokemonData.spriteScale = 0.75;
          enemyPokemon.updateScale();
          enemyPokemon.generateAndPopulateMoveset(false, schoolingFormIndex);
        }
        enemyPokemon.setBoss(true, UNOWN_REAL_FINAL_BOSS_SEGMENTS);
        battle.unownFinalBossState!.bossPokemonId = enemyPokemon.id;
      } else if (
        enemyPokemon.species.speciesId === SpeciesId.UNOWN
        && battle.isClassicFinalBoss
        && !isUnownRealFinalBoss
      ) {
        const code = randSeedItem(UNOWN_TEASER_CODES);
        const formKeys = getUnownTeaserFormKeys(code);
        const firstGlyphFormIndex = enemyPokemon.species.forms.findIndex(form => form.formKey === formKeys[0]);
        battle.unownTeaserState = {
          pokemonId: enemyPokemon.id,
          code,
          formKeys,
          glyphIndex: 0,
        };
        if (firstGlyphFormIndex > -1) {
          enemyPokemon.formIndex = firstGlyphFormIndex;
          enemyPokemon.updateScale();
          enemyPokemon.generateAndPopulateMoveset(false, firstGlyphFormIndex);
        }
        enemyPokemon.setBoss(true, 1);
      }

      totalBst += enemyPokemon.getSpeciesForm().baseTotal;

      loadEnemyAssets.push(enemyPokemon.loadAssets());

      const stats: string[] = [
        `HP: ${enemyPokemon.stats[0]} (${enemyPokemon.ivs[0]})`,
        ` Atk: ${enemyPokemon.stats[1]} (${enemyPokemon.ivs[1]})`,
        ` Def: ${enemyPokemon.stats[2]} (${enemyPokemon.ivs[2]})`,
        ` Spatk: ${enemyPokemon.stats[3]} (${enemyPokemon.ivs[3]})`,
        ` Spdef: ${enemyPokemon.stats[4]} (${enemyPokemon.ivs[4]})`,
        ` Spd: ${enemyPokemon.stats[5]} (${enemyPokemon.ivs[5]})`,
      ];
      const moveset: string[] = [];
      for (const move of enemyPokemon.getMoveset()) {
        moveset.push(move.getName());
      }

      console.log(
        `Pokemon: ${getPokemonNameWithAffix(enemyPokemon)}`,
        `| Species ID: ${enemyPokemon.species.speciesId}`,
        `| Level: ${enemyPokemon.level}`,
        `| Nature: ${getNatureName(enemyPokemon.nature, true, true, true)}`,
      );
      console.log(`Stats (IVs): ${stats}`);
      console.log(
        `Ability: ${enemyPokemon.getAbility().name}`,
        `| Passive Ability${enemyPokemon.hasPassive() ? "" : " (inactive)"}: ${enemyPokemon.getPassiveAbility().name}`,
        `${enemyPokemon.isBoss() ? `| Boss Bars: ${enemyPokemon.bossSegments}` : ""}`,
      );
      console.log("Moveset:", moveset);
      return true;
    });

    if (!this.loaded && battle.mewtwoFinalBossState) {
      for (let e = 1; e < battle.getBattlerCount(); e++) {
        const enemyPokemon = battle.enemyParty[e];
        if (!enemyPokemon) {
          continue;
        }

        enemyPokemon.setX(-66 + enemyPokemon.getFieldPositionOffset()[0]);
        enemyPokemon.fieldSetup(true);
        loadEnemyAssets.push(enemyPokemon.loadAssets());
      }
    }

    if (isUnownRealFinalBoss && battle.unownFinalBossState?.bossPokemonId !== undefined) {
      for (const helperSlot of battle.unownFinalBossState.helperSlots) {
        const helperPokemon = globalScene.getPokemonById(helperSlot.pokemonId ?? -1);
        if (helperPokemon?.isEnemy() && !helperPokemon.getTag(BattlerTagType.CURSED)) {
          helperPokemon.addTag(BattlerTagType.CURSED, 0, MoveId.CURSE, battle.unownFinalBossState.bossPokemonId);
        }
      }
    }

    for (const playerIndex of this.getAchievementPlayerIndexes()) {
      if (globalScene.getPlayerParty(playerIndex).filter(p => p.isShiny()).length === PLAYER_PARTY_MAX_SIZE) {
        globalScene.validateAchvForPlayer(achvs.SHINY_PARTY, playerIndex);
      }
    }

    if (battle.battleType === BattleType.TRAINER) {
      loadEnemyAssets.push(battle.trainer?.loadAssets().then(() => battle.trainer?.initSprite())!); // TODO: is this bang correct?
      initializeTrainerMedicine();
    } else if (battle.isBattleMysteryEncounter()) {
      if (battle.mysteryEncounter?.introVisuals) {
        loadEnemyAssets.push(
          battle.mysteryEncounter.introVisuals
            .loadAssets()
            .then(() => battle.mysteryEncounter!.introVisuals!.initSprite()),
        );
      }
      if (battle.mysteryEncounter?.loadAssets && battle.mysteryEncounter.loadAssets.length > 0) {
        loadEnemyAssets.push(...battle.mysteryEncounter.loadAssets);
      }
      // Load Mystery Encounter Exclamation bubble and sfx
      loadEnemyAssets.push(
        new Promise<void>(resolve => {
          globalScene
            .loadSe("GEN8- Exclaim", "battle_anims", "GEN8- Exclaim.wav")
            .loadImage("encounter_exclaim", "mystery-encounters");
          globalScene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
          if (!globalScene.load.isLoading()) {
            globalScene.load.start();
          }
        }),
      );
    } else {
      const overridedBossSegments = activeOverrides.ENEMY_HEALTH_SEGMENTS_OVERRIDE > 1;
      // In base single-player double battles, multiple bosses share one player's party resources,
      // so their health segments are scaled down. In multiplayer, each boss is effectively facing
      // its own full player party, so keep the solo boss segment count for each one.
      if (
        !overridedBossSegments
        && !isUnownRealFinalBoss
        && !globalScene.twoPlayerMode
        && battle.enemyParty.filter(p => p.isBoss()).length > 1
      ) {
        for (const enemyPokemon of battle.enemyParty) {
          // If the enemy pokemon is a boss and wasn't populated from data source, then update the number of segments
          if (enemyPokemon.isBoss() && !enemyPokemon.isPopulatedFromDataSource) {
            enemyPokemon.setBoss(
              true,
              Math.ceil(enemyPokemon.bossSegments * (enemyPokemon.getSpeciesForm().baseTotal / totalBst)),
            );
            enemyPokemon.initBattleInfo();
          }
        }
      }
    }

    Promise.all(loadEnemyAssets).then(() => {
      battle.enemyParty.every((enemyPokemon, e) => {
        if (battle.isBattleMysteryEncounter()) {
          return false;
        }
        if (e < battle.getBattlerCount()) {
          if (battle.battleType === BattleType.WILD) {
            for (const pokemon of globalScene.getField()) {
              applyAbAttrs("PreSummonAbAttr", { pokemon });
            }
            globalScene.field.add(enemyPokemon);
            battle.seenEnemyPartyMemberIds.add(enemyPokemon.id);
            const playerPokemon = globalScene.getPlayerPokemon();
            if (playerPokemon?.isOnField()) {
              globalScene.field.moveBelow(enemyPokemon as Pokemon, playerPokemon);
            }
            globalScene.updateFieldDepthOrder();
            enemyPokemon.tint(0, 0.5);
          } else if (battle.battleType === BattleType.TRAINER) {
            enemyPokemon.setVisible(false);
            globalScene.currentBattle.trainer?.tint(0, 0.5);
          }
          if (battle.greatHauntState && battle.greatHauntState.stage !== "clones") {
            if (this.loaded && ensureGreatHauntBossBulk(enemyPokemon)) {
              enemyPokemon.calculateStats();
            }
            enemyPokemon.setFieldPosition(FieldPosition.CENTER);
          } else if (battle.horde) {
            enemyPokemon.setFieldPosition(battle.horde.enemyPositions[e]);
          } else if (battle.double) {
            enemyPokemon.setFieldPosition(
              e === 2 ? FieldPosition.CENTER : e ? FieldPosition.RIGHT : FieldPosition.LEFT,
            );
          }
        }
        return true;
      });

      if (!this.loaded && battle.battleType !== BattleType.MYSTERY_ENCOUNTER) {
        // generate modifiers for MEs, overriding prior ones as applicable
        regenerateModifierPoolThresholds(
          globalScene.getEnemyField(),
          battle.battleType === BattleType.TRAINER ? ModifierPoolType.TRAINER : ModifierPoolType.WILD,
        );
        if (!battle.greatHauntState) {
          globalScene.generateEnemyModifiers();
        }
        overrideModifiers(false);

        for (const enemy of globalScene.getEnemyField()) {
          overrideHeldItems(enemy, false);
          if (battle.isClassicFinalBoss && enemy.isBoss()) {
            this.applyClassicFinalBossMultiplayerScaling(enemy);
            if (applyClassicFinalBossBulkBonus(enemy)) {
              enemy.hp = enemy.getMaxHp();
            }
          }
        }
      }

      if (battle.battleType === BattleType.TRAINER && globalScene.currentBattle.trainer) {
        globalScene.currentBattle.trainer.genAI(globalScene.getEnemyParty());
      }

      globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
        if (this.loaded) {
          this.doEncounter();
          globalScene.resetSeed();
        } else {
          // Set weather and terrain before session gets saved
          this.trySetWeatherIfNewBiome();
          this.trySetTerrainIfNewBiome();
          applyPersistentFieldBlessing();
          if (battle.trainer?.haunted || globalScene.seasonalEncounters.tower) {
            globalScene.arena.trySetWeather(WeatherType.MIASMA);
          } else if (battle.trainer?.jolly) {
            globalScene.arena.trySetWeather(WeatherType.DIAMOND_DUST);
          }
          // Game syncs to server on waves X1 and X6 (As of 1.2.0)
          globalScene.gameData
            .saveAll(true, battle.waveIndex % 5 === 1 || (globalScene.lastSavePlayTime ?? 0) >= 300)
            .then(success => {
              globalScene.disableMenu = false;
              if (!success) {
                return globalScene.reset(true);
              }
              this.doEncounter();
              globalScene.resetSeed();
            });
        }
      });
    });
  }

  private incrementMysteryEncounterChance(): void {
    if (globalScene.seasonalEncounters.tower) {
      return;
    }
    const { battleType, waveIndex } = globalScene.currentBattle;
    if (
      globalScene.isMysteryEncounterValidForWave(battleType, waveIndex)
      && !globalScene.currentBattle.isBattleMysteryEncounter()
    ) {
      // Increment ME spawn chance if an ME could have spawned but did not
      // Only do this AFTER session has been saved to avoid duplicating increments
      globalScene.mysteryEncounterSaveData.encounterSpawnChance += globalScene.mysteryEncounterSaveData.frequency;
    }
  }

  protected doEncounter(): void {
    audioManager.playBgm(undefined, true);
    globalScene.updateModifiers(false);
    globalScene.setFieldScale(1);

    for (const pokemon of globalScene.getPlayerParty()) {
      // Currently, a new wave is not considered a new battle if there is no arena reset
      // Therefore, we only reset wave data here
      if (pokemon) {
        pokemon.resetWaveData();
      }
    }
    for (const pokemon of globalScene.getEonFluteGuests()) {
      pokemon.resetWaveData();
    }

    const enemyField = globalScene.getEnemyField();
    const playerIndexes = globalScene.getPlayerFieldOwners();
    const hasPartnerTrainer = playerIndexes.length > 1;
    const playerTrainerSprites = playerIndexes.map(playerIndex => globalScene.getPlayerTrainerBackSprite(playerIndex));
    if (hasPartnerTrainer) {
      playerIndexes.forEach(playerIndex => {
        const trainerSprite = globalScene.getPlayerTrainerBackSprite(playerIndex);
        trainerSprite
          .setVisible(true)
          .setTexture(globalScene.getTrainerBackTextureKey(playerIndex))
          .setFrame(0)
          .setPosition(
            globalScene.getTrainerBackSpriteX(playerIndex, true) + 300,
            globalScene.getTrainerBackSpriteY(playerIndex),
          );
      });
    }

    const enemyTransitionTargets = [globalScene.arenaEnemy, globalScene.currentBattle.trainer, enemyField]
      .flat()
      .filter(target => target !== null);
    const playerTransitionTargets = [globalScene.arenaPlayer, playerTrainerSprites]
      .flat()
      .filter(target => target !== null);

    globalScene.tweens.add({
      targets: enemyTransitionTargets,
      x: (_target, _key, value) => value + 300,
      duration: 2000,
    });
    globalScene.tweens.add({
      targets: playerTransitionTargets,
      x: (_target, _key, value) => value - 300,
      duration: 2000,
      onComplete: () => {
        if (globalScene.currentBattle.isClassicFinalBoss) {
          this.displayFinalBossDialogue();
        } else {
          this.doEncounterCommon();
        }
      },
    });

    const encounterIntroVisuals = globalScene.currentBattle?.mysteryEncounter?.introVisuals;
    if (encounterIntroVisuals) {
      const enterFromRight = encounterIntroVisuals.enterFromRight;
      if (enterFromRight) {
        encounterIntroVisuals.x += 500;
      }
      globalScene.tweens.add({
        targets: encounterIntroVisuals,
        x: enterFromRight ? "-=200" : "+=300",
        duration: 2000,
      });
    }
  }

  getEncounterMessage(): string {
    const enemyField = globalScene.getEnemyField();
    if (globalScene.currentBattle.horde) {
      return i18next.t("battle:hordeAppeared", { pokemonName: enemyField[0].getNameToRender() });
    }

    if (globalScene.currentBattle.isClassicFinalBoss) {
      return i18next.t("battle:bossAppeared", {
        bossName: globalScene.currentBattle.mewtwoFinalBossState
          ? getPokemonSpecies(SpeciesId.MEWTWO).name
          : getPokemonNameWithAffix(enemyField[0]),
      });
    }

    if (globalScene.currentBattle.battleType === BattleType.TRAINER) {
      if (globalScene.currentBattle.double) {
        return i18next.t("battle:trainerAppearedDouble", {
          trainerName: globalScene.currentBattle.trainer?.getName(TrainerSlot.NONE, true),
        });
      }
      return i18next.t("battle:trainerAppeared", {
        trainerName: globalScene.currentBattle.trainer?.getName(TrainerSlot.NONE, true),
      });
    }

    if (enemyField.length === 1) {
      return i18next.t("battle:singleWildAppeared", {
        pokemonName: enemyField[0].getNameToRender(),
      });
    }

    if (enemyField.length > 2) {
      return `${enemyField[0].getNameToRender()}, ${enemyField[2].getNameToRender()} and ${enemyField[1].getNameToRender()} appeared!`;
    }

    return i18next.t("battle:multiWildAppeared", {
      pokemonName1: enemyField[0].getNameToRender(),
      pokemonName2: enemyField[1].getNameToRender(),
    });
  }

  getComputerPartnerCaptureAnnouncement(): ComputerPartnerCaptureAnnouncement | undefined {
    if (
      globalScene.twoPlayerVsMode
      || !globalScene.twoPlayerComputerPartner
      || globalScene.currentBattle.battleType !== BattleType.WILD
    ) {
      return;
    }

    globalScene.currentBattle.computerPartnerCaptureInterests = [];

    const capturableTargets = globalScene.getEnemyField().filter(pokemon => this.isCaptureReservationTarget(pokemon));
    if (capturableTargets.length === 0) {
      globalScene.currentBattle.computerPartnerWildCaptureDisabled = true;
      return;
    }

    const callouts: ComputerPartnerCaptureCallout[] = [];
    for (const playerIndex of globalScene
      .getActivePlayerIndexes()
      .filter(playerIndex => globalScene.isComputerPartnerPlayer(playerIndex))) {
      const partnerPokemon = globalScene
        .getPlayerField(true)
        .find(pokemon => globalScene.getPlayerIndexForPokemon(pokemon) === playerIndex);
      if (!partnerPokemon) {
        continue;
      }

      const interests = getComputerPartnerCaptureInterests(
        globalScene.getComputerPartnerKey(playerIndex),
        globalScene.getPlayerParty(playerIndex),
        globalScene.getEnemyField(),
        undefined,
        globalScene.getComputerPartnerRolePreferences(playerIndex),
        { partyLimit: globalScene.getPlayerPartyLimit(playerIndex), playerIndex },
      );
      globalScene.currentBattle.computerPartnerCaptureInterests.push({ playerIndex, interests });

      const captureDecisions = getComputerPartnerCaptureDecisionsFromInterests(
        partnerPokemon,
        interests,
        globalScene.getEnemyField(),
        globalScene.getPlayerPokeballCounts(playerIndex),
        undefined,
        { partyLimit: globalScene.getPlayerPartyLimit(playerIndex), playerIndex },
      );

      if (captureDecisions.length === 0) {
        continue;
      }

      const profile = getComputerPartnerProfile(globalScene.getComputerPartnerKey(playerIndex));
      callouts.push({
        playerIndex,
        partnerName: profile.name,
        decisions: captureDecisions,
      });
    }

    return {
      message: this.getComputerPartnerCapturePromptMessage(),
      callouts,
      decisions: this.getUniqueCaptureDecisions(callouts.flatMap(callout => callout.decisions)),
    };
  }

  showComputerPartnerCapturePrompt(announcement: ComputerPartnerCaptureAnnouncement, onComplete: () => void): void {
    const enemyField = globalScene.getEnemyField();
    const setCaptureClaims = (targetId?: number) => {
      const playerClaims = targetId === undefined ? [] : [{ playerIndex: 0 as PlayerIndex, targetId }];
      const partnerClaims = this.resolveComputerPartnerCaptureClaims(announcement.callouts, targetId);
      globalScene.currentBattle.computerPartnerWildCaptureDisabled =
        targetId === undefined && partnerClaims.length === 0;
      globalScene.currentBattle.computerPartnerCaptureClaims = [...playerClaims, ...partnerClaims];
      globalScene.currentBattle.computerPartnerReservedCaptureTargetId = targetId;
      globalScene.currentBattle.computerPartnerReservedCaptureTargetIds = targetId === undefined ? [] : [targetId];
      this.showComputerPartnerCaptureClaimMessage(partnerClaims, announcement.callouts, onComplete);
      return true;
    };
    if (globalScene.isCpuPlayersVsEnemyPlayerMode()) {
      setCaptureClaims();
      return;
    }

    const options: OptionSelectItem[] = announcement.decisions.map(decision => {
      const targetName = decision.target.getNameToRender();
      const sideLabel = this.getEnemyCapturePositionLabel(decision.targetIndex, enemyField);
      return {
        label: `Reserve ${sideLabel}${targetName}`,
        handler: () => setCaptureClaims(decision.target.id),
      };
    });
    const partnerTargetIds = new Set(announcement.decisions.map(decision => decision.target.id));
    enemyField
      .map((pokemon, targetIndex) => ({ pokemon, targetIndex }))
      .sort((a, b) => this.getCaptureTargetSortValue(a.targetIndex) - this.getCaptureTargetSortValue(b.targetIndex))
      .forEach(({ pokemon, targetIndex }) => {
        if (!this.isCaptureReservationTarget(pokemon) || partnerTargetIds.has(pokemon.id)) {
          return;
        }

        const targetName = pokemon.getNameToRender();
        const sideLabel = this.getEnemyCapturePositionLabel(targetIndex, enemyField);
        options.push({
          label: `Reserve ${sideLabel}${targetName}`,
          handler: () => setCaptureClaims(pokemon.id),
        });
      });
    options.push({
      label: "Go for it",
      handler: () => {
        return setCaptureClaims();
      },
    });

    const config: OptionSelectConfig = {
      options,
    };

    globalScene.waitForPlayerSideProgressionInput();
    globalScene.ui.showText(
      announcement.message,
      null,
      () => {
        globalScene.ui.setMode(UiMode.OPTION_SELECT, config);
      },
      0,
      true,
    );
  }

  private getComputerPartnerCapturePromptMessage(): string {
    const partnerNames = globalScene
      .getActivePlayerIndexes()
      .filter(playerIndex => globalScene.isComputerPartnerPlayer(playerIndex))
      .map(playerIndex => getComputerPartnerProfile(globalScene.getComputerPartnerKey(playerIndex)).name);
    if (partnerNames.length === 1) {
      return `${partnerNames[0]} follows your lead.`;
    }
    if (partnerNames.length > 1) {
      return `${partnerNames.slice(0, -1).join(", ")} and ${partnerNames[partnerNames.length - 1]} follow your lead.`;
    }

    const capturableTargets = globalScene.getEnemyField().filter(pokemon => this.isCaptureReservationTarget(pokemon));
    return capturableTargets.length === 1
      ? `Do you want to capture ${capturableTargets[0].getNameToRender()}?`
      : "Do you want to capture any of these Pokemon?";
  }

  private isCaptureReservationTarget(pokemon: Pokemon): boolean {
    if (!pokemon.isActive(true) || pokemon.isFainted()) {
      return false;
    }

    if (isUnownCrystalGauntletWave(globalScene.currentBattle.waveIndex, globalScene.gameMode.modeId)) {
      return false;
    }

    if (!pokemon.isBoss()) {
      return true;
    }

    return this.isReservableWildBossCaptureTarget();
  }

  private isReservableWildBossCaptureTarget(): boolean {
    const battle = globalScene.currentBattle;

    return (
      battle.battleType === BattleType.WILD
      && !battle.isClassicFinalBoss
      && !isUnownCrystalGauntletWave(battle.waveIndex, globalScene.gameMode.modeId)
      && globalScene.arena.biomeId !== BiomeId.END
    );
  }

  private showComputerPartnerCaptureClaimMessage(
    partnerClaims: Array<{ playerIndex: PlayerIndex; targetId: number }>,
    callouts: ComputerPartnerCaptureCallout[],
    onComplete: () => void,
  ): void {
    if (partnerClaims.length === 0) {
      onComplete();
      return;
    }

    const enemyField = globalScene.getEnemyField();
    const messages = partnerClaims
      .map(claim => {
        const callout = callouts.find(entry => entry.playerIndex === claim.playerIndex);
        const target = enemyField.find(pokemon => pokemon.id === claim.targetId);
        if (!callout || !target) {
          return;
        }
        return `${callout.partnerName} wants to catch ${target.getNameToRender()}.`;
      })
      .filter((message): message is string => !!message);
    if (messages.length === 0) {
      onComplete();
      return;
    }

    globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
      globalScene.ui.showText(messages.join("\n"), null, onComplete, null, true);
    });
  }

  private getUniqueCaptureDecisions(decisions: ComputerPartnerCaptureDecision[]): ComputerPartnerCaptureDecision[] {
    const uniqueDecisions = new Map<number, ComputerPartnerCaptureDecision>();
    for (const decision of decisions) {
      uniqueDecisions.set(decision.target.id, decision);
    }

    return [...uniqueDecisions.values()].sort(
      (a, b) => this.getCaptureTargetSortValue(a.targetIndex) - this.getCaptureTargetSortValue(b.targetIndex),
    );
  }

  private getEnemyCapturePositionLabel(targetIndex: number, enemyField = globalScene.getEnemyField()): string {
    if (enemyField.length <= 1) {
      return "";
    }

    if (enemyField.length > 2) {
      switch (targetIndex) {
        case 0:
          return "left ";
        case 2:
          return "center ";
        case 1:
          return "right ";
      }
    }

    return targetIndex === 0 ? "left " : "right ";
  }

  private getCaptureTargetSortValue(targetIndex: number): number {
    switch (targetIndex) {
      case 0:
        return 0;
      case 2:
        return 1;
      case 1:
        return 2;
      default:
        return targetIndex;
    }
  }

  private resolveComputerPartnerCaptureClaims(
    callouts: ComputerPartnerCaptureCallout[],
    excludedTargetId?: number,
  ): Array<{ playerIndex: PlayerIndex; targetId: number }> {
    const calloutsWithAvailableTargets = callouts.filter(callout =>
      callout.decisions.some(decision => decision.target.id !== excludedTargetId),
    );
    if (calloutsWithAvailableTargets.length === 0) {
      return [];
    }

    const startingPlayerIndex =
      calloutsWithAvailableTargets.length > 1
        ? globalScene.resolveAIReservationTieBreak(calloutsWithAvailableTargets.map(callout => callout.playerIndex))
        : calloutsWithAvailableTargets[0].playerIndex;
    const startingCalloutIndex = calloutsWithAvailableTargets.findIndex(
      callout => callout.playerIndex === startingPlayerIndex,
    );
    const reservationOrder =
      startingCalloutIndex < 0
        ? calloutsWithAvailableTargets
        : [
            ...calloutsWithAvailableTargets.slice(startingCalloutIndex),
            ...calloutsWithAvailableTargets.slice(0, startingCalloutIndex),
          ];
    const claimedTargetIds = new Set<number>(excludedTargetId === undefined ? [] : [excludedTargetId]);
    const claims: Array<{ playerIndex: PlayerIndex; targetId: number }> = [];

    for (const callout of reservationOrder) {
      const decision = callout.decisions.find(candidate => !claimedTargetIds.has(candidate.target.id));
      if (!decision) {
        continue;
      }

      claimedTargetIds.add(decision.target.id);
      claims.push({ playerIndex: callout.playerIndex, targetId: decision.target.id });
    }

    return claims;
  }

  doEncounterCommon(showEncounterMessage = true) {
    this.incrementMysteryEncounterChance();

    const enemyField = globalScene.getEnemyField();

    if (globalScene.currentBattle.battleType === BattleType.WILD) {
      for (const enemyPokemon of enemyField) {
        enemyPokemon.untint(100, "Sine.easeOut");
        enemyPokemon.cry();
        enemyPokemon.showInfo();
        if (enemyPokemon.isShiny()) {
          this.getAchievementPlayerIndexes().forEach(playerIndex =>
            globalScene.validateAchvForPlayer(achvs.SEE_SHINY, playerIndex),
          );
        }
      }
      globalScene.updateFieldScale();
      const showPartnerCaptureAnnouncement = () => {
        const partnerCaptureAnnouncement = this.getComputerPartnerCaptureAnnouncement();
        if (partnerCaptureAnnouncement) {
          this.showComputerPartnerCapturePrompt(partnerCaptureAnnouncement, () => this.end());
        } else {
          this.end();
        }
      };
      if (showEncounterMessage) {
        globalScene.ui.showText(this.getEncounterMessage(), null, showPartnerCaptureAnnouncement, 1500);
      } else {
        showPartnerCaptureAnnouncement();
      }
    } else if (globalScene.currentBattle.battleType === BattleType.TRAINER) {
      const trainer = globalScene.currentBattle.trainer;
      trainer?.untint(100, "Sine.easeOut");
      trainer?.playAnim();

      const doSummon = () => {
        globalScene.currentBattle.started = true;
        audioManager.playBgm(undefined);
        globalScene.pbTray.showPbTray(globalScene.getPlayerParty());
        globalScene.pbTrayEnemy.showPbTray(globalScene.getEnemyParty());
        const doTrainerSummon = () => {
          this.hideEnemyTrainer();
          const availablePartyMembers = globalScene.getEnemyParty().filter(p => !p.isFainted()).length;
          const summonCount = Math.min(availablePartyMembers, globalScene.currentBattle.getBattlerCount());
          for (let fieldIndex = summonCount - 1; fieldIndex >= 0; fieldIndex--) {
            globalScene.phaseManager.unshiftNew("SummonPhase", fieldIndex, false);
          }
          this.end();
        };
        if (showEncounterMessage) {
          globalScene.ui.showText(this.getEncounterMessage(), null, doTrainerSummon, 1500, true);
        } else {
          doTrainerSummon();
        }
      };

      const encounterMessages = trainer?.getEncounterMessages() ?? [];

      if (encounterMessages.length === 0) {
        doSummon();
      } else {
        let message = "";
        globalScene.executeWithSeedOffset(
          () => (message = randSeedItem(encounterMessages)),
          globalScene.currentBattle.waveIndex,
        );
        const showDialogueAndSummon = () => {
          globalScene.ui.showDialogue(message, trainer?.getName(TrainerSlot.NONE, true), null, () => {
            globalScene.charSprite.hide().then(() => globalScene.hideFieldOverlay(250).then(() => doSummon()));
          });
        };
        if (trainer?.config.hasCharSprite && !globalScene.ui.shouldSkipDialogue(message)) {
          globalScene
            .showFieldOverlay(500)
            .then(() =>
              globalScene.charSprite
                .showCharacter(trainer.getKey()!, getCharVariantFromDialogue(encounterMessages[0]))
                .then(() => showDialogueAndSummon()),
            ); // TODO: is this bang correct?
        } else {
          showDialogueAndSummon();
        }
      }
    } else if (globalScene.currentBattle.isBattleMysteryEncounter() && globalScene.currentBattle.mysteryEncounter) {
      const encounter = globalScene.currentBattle.mysteryEncounter;
      const introVisuals = encounter.introVisuals;
      introVisuals?.playAnim();

      if (encounter.onVisualsStart) {
        encounter.onVisualsStart();
      } else if (encounter.spriteConfigs && introVisuals) {
        // If the encounter doesn't have any special visual intro, show sparkle for shiny Pokemon
        introVisuals.playShinySparkles();
      }

      const doEncounter = () => {
        const doShowEncounterOptions = () => {
          globalScene.ui.clearText();
          globalScene.ui.getMessageHandler().hideNameText();

          globalScene.phaseManager.unshiftNew("MysteryEncounterPhase");
          this.end();
        };

        const introDialogue = encounter.dialogue.intro;
        if (showEncounterMessage && introDialogue) {
          const FIRST_DIALOGUE_PROMPT_DELAY = 750;
          let i = 0;
          const showNextDialogue = () => {
            const nextAction = i === introDialogue.length - 1 ? doShowEncounterOptions : showNextDialogue;
            const dialogue = introDialogue[i];
            const title = getEncounterText(dialogue?.speaker);
            const text = getEncounterText(dialogue.text)!;
            i++;
            if (title) {
              globalScene.ui.showDialogue(text, title, null, nextAction, 0, i === 1 ? FIRST_DIALOGUE_PROMPT_DELAY : 0);
            } else {
              globalScene.ui.showText(text, null, nextAction, i === 1 ? FIRST_DIALOGUE_PROMPT_DELAY : 0, true);
            }
          };

          if (introDialogue.length > 0) {
            showNextDialogue();
          }
        } else {
          doShowEncounterOptions();
        }
      };

      const encounterMessage = i18next.t("battle:mysteryEncounterAppeared");

      if (encounterMessage) {
        doTrainerExclamation();
        globalScene.ui.showDialogue(encounterMessage, "???", null, () => {
          globalScene.charSprite.hide().then(() => globalScene.hideFieldOverlay(250).then(() => doEncounter()));
        });
      } else {
        doEncounter();
      }
    }
  }

  end() {
    const enemyField = globalScene.getEnemyField();

    enemyField.forEach((enemyPokemon, e) => {
      if (enemyPokemon.isShiny(true)) {
        globalScene.phaseManager.unshiftNew("ShinySparklePhase", globalScene.getEnemyBattlerIndex(e));
      }
      /** This sets Eternatus' held item to be untransferrable, preventing it from being stolen */
      if (
        enemyPokemon.species.speciesId === SpeciesId.ETERNATUS
        && (globalScene.gameMode.isBattleClassicFinalBoss(globalScene.currentBattle.waveIndex)
          || globalScene.gameMode.isEndlessMajorBoss(globalScene.currentBattle.waveIndex))
      ) {
        const enemyMBH = globalScene.findModifier(
          m => m instanceof TurnHeldItemTransferModifier,
          false,
        ) as TurnHeldItemTransferModifier;
        if (enemyMBH) {
          globalScene.removeModifier(enemyMBH, true);
          enemyMBH.setTransferrableFalse();
          globalScene.addEnemyModifier(enemyMBH);
        }
      }
    });

    if (![BattleType.TRAINER, BattleType.MYSTERY_ENCOUNTER].includes(globalScene.currentBattle.battleType)) {
      enemyField.forEach((pokemon, index) => {
        const ivScannerModifier = globalScene.twoPlayerMode
          ? globalScene.findModifierForPlayer(m => m instanceof IvScannerModifier, (index % 2) as PlayerIndex)
          : globalScene.findModifier(m => m instanceof IvScannerModifier);
        if (ivScannerModifier) {
          globalScene.phaseManager.pushNew("ScanIvsPhase", pokemon.getBattlerIndex());
        }
      });
    }

    if (!this.loaded) {
      if (globalScene.twoPlayerMode) {
        const playerIndexes = globalScene.getPlayerFieldOwners();
        const availablePartyMembersByField = playerIndexes.map(playerIndex =>
          globalScene.getPokemonAllowedInBattle(playerIndex),
        );

        availablePartyMembersByField.forEach((availablePartyMembers, fieldIndex) => {
          const partyIndex = globalScene.getPlayerPartyIndexForFieldSlot(fieldIndex);
          if (availablePartyMembers[partyIndex] && !globalScene.getPlayerPokemonForFieldSlot(fieldIndex)?.isOnField()) {
            globalScene.phaseManager.pushNew("SummonPhase", fieldIndex);
          } else if (
            availablePartyMembers.length === 0
            && globalScene.hasEonFluteProtection(playerIndexes[fieldIndex])
          ) {
            globalScene.phaseManager.pushNew("EonFluteSummonPhase", playerIndexes[fieldIndex]);
          }
        });

        if (
          globalScene.currentBattle.battleType !== BattleType.TRAINER
          && (globalScene.currentBattle.waveIndex > 1 || !globalScene.gameMode.isDaily)
        ) {
          queueMultiplayerOpeningSwitches();
        }
      } else {
        const availablePartyMembers = globalScene.getPokemonAllowedInBattle();

        if (availablePartyMembers.length === 0) {
          if (globalScene.hasEonFluteProtection(0)) {
            globalScene.phaseManager.pushNew("EonFluteSummonPhase", 0);
          } else if (globalScene.areAllActivePlayersOutOfUsablePokemon()) {
            globalScene.phaseManager.unshiftNew("GameOverPhase");
          }
        } else if (!availablePartyMembers[0].isOnField()) {
          globalScene.phaseManager.pushNew("SummonPhase", 0);
        }

        const battlerCount = globalScene.getBattleFieldSlotCount();
        globalScene.phaseManager.pushNew("ToggleDoublePositionPhase", globalScene.currentBattle.double);
        for (let fieldIndex = 1; fieldIndex < Math.min(availablePartyMembers.length, battlerCount); fieldIndex++) {
          if (!availablePartyMembers[fieldIndex].isOnField()) {
            globalScene.phaseManager.pushNew("SummonPhase", fieldIndex);
          }
        }
        for (let fieldIndex = battlerCount; fieldIndex < availablePartyMembers.length; fieldIndex++) {
          if (availablePartyMembers[fieldIndex].isOnField()) {
            globalScene.phaseManager.pushNew("ReturnPhase", fieldIndex);
          }
        }

        if (
          globalScene.currentBattle.battleType !== BattleType.TRAINER
          && (globalScene.currentBattle.waveIndex > 1 || !globalScene.gameMode.isDaily)
        ) {
          if (availablePartyMembers.length > battlerCount) {
            for (let fieldIndex = 0; fieldIndex < battlerCount; fieldIndex++) {
              globalScene.phaseManager.pushNew("CheckSwitchPhase", fieldIndex, globalScene.currentBattle.double);
            }
          }
        }
      }
    }
    handleTutorial(Tutorial.ACCESS_MENU).then(() => {
      queuePenPalReveals();
      super.end();
    });

    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("encounter-generated");
    globalScene.phaseManager.pushNew("InitEncounterPhase");
  }

  protected displayFinalBossDialogue(): void {
    const { gameData, ui } = globalScene;
    const battle = globalScene.currentBattle;
    const isUnownRealFinalBoss = isUnownRealFinalBossWave(battle.waveIndex, globalScene.gameMode.modeId);
    const enemy =
      battle.mewtwoFinalBossState
        ? undefined
        : isUnownRealFinalBoss && battle.unownFinalBossState?.bossPokemonId !== undefined
        ? (globalScene.getPokemonById(battle.unownFinalBossState.bossPokemonId) ?? globalScene.getEnemyPokemon())
        : globalScene.getEnemyPokemon();

    ui.showText(
      this.getEncounterMessage(),
      null,
      () => {
        const localizationKey = (
          battle.mewtwoFinalBossState
            ? getClassicFinalBossDialogue(SpeciesId.MEWTWO)
            : isUnownRealFinalBoss && enemy?.species.speciesId === SpeciesId.UNOWN
            ? getUnownRealFinalBossDialogue()
            : getClassicFinalBossDialogue(enemy?.species.speciesId)
        ).encounter;
        if (ui.shouldSkipDialogue(localizationKey)) {
          // Logging mirrors logging found in dialogue-ui-handler
          console.log(`Dialogue ${localizationKey} skipped`);
          this.doEncounterCommon(false);
        } else {
          const count = 5643853 + gameData.gameStats.classicSessionsPlayed;
          // The line below checks if an English ordinal is necessary or not based on whether an entry for encounterLocalizationKey exists in the language or not.
          const ordinalUsed =
            !i18next.exists(localizationKey, { fallbackLng: [] }) || i18next.resolvedLanguage === "en"
              ? i18next.t("battleSpecDialogue:key", {
                  count,
                  ordinal: true,
                })
              : "";
          const cycleCount = count.toLocaleString() + ordinalUsed;
          const cycleCountNoOrdinal = count.toLocaleString();
          const genderIndex = gameData.gender ?? PlayerGender.UNSET;
          const genderStr = PlayerGender[genderIndex].toLowerCase();
          const encounterDialogue = i18next.t(localizationKey, {
            context: genderStr,
            cycleCount,
            cycleCountNoOrdinal,
            playerName: getPlayerTrainerSpriteName(globalScene.getTrainerSprite(0)),
          });
          if (!gameData.getSeenDialogues()[localizationKey]) {
            gameData.saveSeenDialogue(localizationKey);
          }
          ui.showDialogue(
            encounterDialogue,
            battle.mewtwoFinalBossState ? getPokemonSpecies(SpeciesId.MEWTWO).name : enemy?.species.name,
            null,
            () => {
              this.doEncounterCommon(false);
            },
          );
        }
      },
      1500,
      true,
    );
  }

  /**
   * Set biome weather if and only if this encounter is the start of a new biome.
   * @remarks
   * By using function overrides, this should happen if and only if this phase
   * is exactly a `NewBiomeEncounterPhase` or an `EncounterPhase` (to account for
   * Wave 1 of a Daily Run), but NOT `NextEncounterPhase` (which starts the next
   * wave in the same biome).
   */
  protected trySetWeatherIfNewBiome(): void {
    globalScene.arena.setBiomeWeather();
  }

  /**
   * Set biome terrain if and only if this encounter is the start of a new biome.
   * @remarks
   * By using function overrides, this should happen if and only if this phase
   * is exactly a `NewBiomeEncounterPhase` or an `EncounterPhase` (to account for
   * Wave 1 of a Daily Run), but NOT `NextEncounterPhase` (which starts the next
   * wave in the same biome).
   */
  protected trySetTerrainIfNewBiome(): void {
    globalScene.arena.setBiomeTerrain();
  }
}
