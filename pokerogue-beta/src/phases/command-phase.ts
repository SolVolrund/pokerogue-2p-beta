import type { TurnCommand } from "#app/battle";
import { PokemonPpRestoreModifierType } from "#modifiers/modifier-type";
import { getAvailableBattleMedicineCount } from "#utils/battle-medicine";
import { choosePartnerMedicine } from "#utils/battle-medicine-ai";
import { canUseBagMedicine, getBagMedicineType } from "#utils/item-bag";
import type { PlayerIndex } from "#app/battle-scene";
import { MAX_TERAS_PER_ARENA } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { getGreatHauntCaptureBlock } from "#utils/great-haunt-utils";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { getPokemonNameWithAffix } from "#app/messages";
import { TrappedTag } from "#data/battler-tags";
import { getDailyEventSeedBoss } from "#data/daily-seed/daily-run";
import { isDailyFinalBoss } from "#data/daily-seed/daily-seed-utils";
import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { AiType } from "#enums/ai-type";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattleType } from "#enums/battle-type";
import type { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { BiomeId } from "#enums/biome-id";
import { Command } from "#enums/command";
import { Challenges } from "#enums/challenges";
import { FieldPosition } from "#enums/field-position";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { isIgnorePP, isVirtual, MoveUseMode } from "#enums/move-use-mode";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { PokeballType } from "#enums/pokeball";
import { UiMode } from "#enums/ui-mode";
import type { EnemyPokemon, PlayerPokemon, Pokemon } from "#field/pokemon";
import { BerserkGeneModifier } from "#modifiers/modifier";
import { getMoveTargets } from "#moves/move-utils";
import { FieldPhase } from "#phases/field-phase";
import type { PlannedFight } from "#phases/private-fight-phase";
import type { MoveTargetSet } from "#types/move-target-set";
import type { TurnMove } from "#types/turn-move";
import type { OptionSelectConfig, OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import { getAiEmergencyRepositionTarget } from "#utils/ai-targeting";
import { getRepositionPositions } from "#utils/horde-battle";
import { getPlannerRepositionPlan } from "#utils/battle-planner-ai";
import { hasPlannerRepositionCommand, queuePlannerReposition, type PlannerRepositionPlan } from "#utils/planner-reposition";
import { getCloneBallBattleBlockMessage, getCloneBallTargets, getComputerPartnerCloneTarget } from "#utils/clone-ball";
import { getComputerPartnerImprovedSwitchIndex, isComputerPartnerFieldIndex } from "#utils/computer-partner-ai";
import { getZMoveForPokemonMove, shouldSpendZMoveForTurnMove } from "#utils/z-move-utils";
import {
  type ComputerPartnerCaptureDecisionOptions,
  estimateComputerPartnerMoveDamageRatio,
  getComputerPartnerCaptureDecision,
  getComputerPartnerCaptureDecisionsFromInterests,
  isComputerPartnerMoveSafeForCaptureTarget,
} from "#utils/computer-partner-capture-ai";
import { getComputerPartnerProfile } from "#utils/computer-partner-profile";
import { isUnownCrystalGauntletWave } from "#utils/classic-final-boss-utils";
import { canSpeciesTera } from "#utils/pokemon-utils";
import i18next from "i18next";

const CAPTURE_CLAIM_BALL_TYPES = [
  PokeballType.POKEBALL,
  PokeballType.GREAT_BALL,
  PokeballType.ULTRA_BALL,
  PokeballType.ROGUE_BALL,
  PokeballType.MASTER_BALL,
] as const;

type ComputerPartnerRepositionConsent = "always" | "never";

interface ComputerPartnerRepositionRequest {
  requesterPlayerIndex: PlayerIndex;
  targetPlayerIndex: PlayerIndex;
  targetPosition: FieldPosition;
}

export class CommandPhase extends FieldPhase {
  public readonly phaseName = "CommandPhase";
  protected fieldIndex: number;

  /**
   * Whether the command phase is handling a switch command
   */
  private isSwitch = false;

  constructor(fieldIndex: number, private readonly privatePlans?: Map<number, PlannedFight>) {
    super();

    this.fieldIndex = fieldIndex;
  }

  private getBattlerIndex(): number {
    return globalScene.getPlayerBattlerIndex(this.fieldIndex);
  }

  private getPreviousFieldBattlerIndex(): number {
    return globalScene.getPlayerBattlerIndex(this.fieldIndex - 1);
  }

  private getTurnCommand(): TurnCommand | null {
    return globalScene.currentBattle.turnCommands[this.getBattlerIndex()];
  }

  private setTurnCommand(command: TurnCommand | null): void {
    globalScene.currentBattle.turnCommands[this.getBattlerIndex()] = command;
  }

  private setPreTurnCommand(command: TurnCommand | null): void {
    globalScene.currentBattle.preTurnCommands[this.getBattlerIndex()] = command;
  }

  private setActiveCommandPlayer(): void {
    if (!globalScene.twoPlayerMode) {
      return;
    }

    if (this.isComputerPartnerCommand() || this.isEonFluteGuestCommand()) {
      return;
    }

    const playerIndex = globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    globalScene.waitForPlayerInput(playerIndex);
  }

  private isComputerPartnerCommand(): boolean {
    return isComputerPartnerFieldIndex(this.fieldIndex);
  }

  private isEonFluteGuestCommand(): boolean {
    const pokemon = globalScene.getPlayerPokemonForFieldSlot(this.fieldIndex);
    return !!pokemon && globalScene.isEonFluteGuest(pokemon);
  }

  private shouldComputerPartnerSwitch(): number | undefined {
    if (globalScene.isVsLaneBattle() || !globalScene.plannerAiEnabled) {
      return;
    }

    const playerPokemon = this.getPokemon();

    if (playerPokemon.getMoveQueue().length > 0 || playerPokemon.isTrapped()) {
      return;
    }

    const switchMultiplier =
      1
      - (globalScene.currentBattle.computerPartnerSwitchCounter
        ? Math.pow(0.1, 1 / globalScene.currentBattle.computerPartnerSwitchCounter)
        : 0);

    return getComputerPartnerImprovedSwitchIndex(this.fieldIndex, switchMultiplier);
  }

  private getComputerPartnerRepositionPlan(): PlannerRepositionPlan | undefined {
    if (globalScene.isVsLaneBattle() || !globalScene.plannerAiEnabled) {
      return;
    }
    const playerPokemon = this.getPokemon();
    // Capture reservations take precedence over planning a different ally attack.
    if (
      globalScene
        .getPlayerField(true)
        .some(
          p =>
            this.getComputerPartnerBlockedCaptureTargets(globalScene.getPlayerIndexForFieldSlot(p.getFieldIndex()))
              .length > 0,
        )
    ) {
      return;
    }
    return getPlannerRepositionPlan(
      playerPokemon,
      pokemon =>
        pokemon === playerPokemon
        || (pokemon.isPlayer()
          && (isComputerPartnerFieldIndex(pokemon.getFieldIndex()) || globalScene.isEonFluteGuest(pokemon))),
    );
  }

  private getComputerPartnerRepositionRequest(
    requesterPlayerIndex: PlayerIndex,
    targetPosition: FieldPosition,
  ): ComputerPartnerRepositionRequest | undefined {
    const fieldOwners = globalScene.getPlayerFieldOwners();
    for (let fieldSlot = 0; fieldSlot < fieldOwners.length; fieldSlot++) {
      const pokemon = globalScene.getPlayerPokemonForFieldSlot(fieldSlot);
      if (!pokemon?.isAllowedInBattle() || pokemon.isFainted() || pokemon.fieldPosition !== targetPosition) {
        continue;
      }

      const targetPlayerIndex = globalScene.getPlayerIndexForFieldSlot(fieldSlot);
      if (targetPlayerIndex === requesterPlayerIndex || globalScene.isComputerPartnerPlayer(targetPlayerIndex)) {
        return;
      }

      return {
        requesterPlayerIndex,
        targetPlayerIndex,
        targetPosition,
      };
    }
  }

  private getComputerPartnerRepositionConsentKey(request: ComputerPartnerRepositionRequest): string {
    return `${request.requesterPlayerIndex}:${request.targetPlayerIndex}`;
  }

  private getComputerPartnerRepositionConsent(
    request: ComputerPartnerRepositionRequest,
  ): ComputerPartnerRepositionConsent | undefined {
    return globalScene.currentBattle.computerPartnerRepositionConsent[
      this.getComputerPartnerRepositionConsentKey(request)
    ];
  }

  private setComputerPartnerRepositionConsent(
    request: ComputerPartnerRepositionRequest,
    consent: ComputerPartnerRepositionConsent,
  ): void {
    globalScene.currentBattle.computerPartnerRepositionConsent[
      this.getComputerPartnerRepositionConsentKey(request)
    ] = consent;
  }

  private queueComputerPartnerRepositionCommand(playerIndex: PlayerIndex, targetPosition: FieldPosition): void {
    this.setTurnCommand({
      command: Command.REPOSITION,
      cursor: targetPosition,
      playerIndex,
    });
    this.end();
  }

  private promptComputerPartnerRepositionConsent(
    request: ComputerPartnerRepositionRequest,
    onAllowed: () => void,
    onDenied: () => void,
  ): void {
    const partnerName = getComputerPartnerProfile(
      globalScene.getComputerPartnerKey(request.requesterPlayerIndex),
    ).name;
    const options: OptionSelectItem[] = [
      {
        label: "Yes",
        handler: () => {
          globalScene.ui.setModeWithoutClear(UiMode.MESSAGE);
          onAllowed();
          return true;
        },
      },
      {
        label: "No",
        handler: () => {
          globalScene.ui.setModeWithoutClear(UiMode.MESSAGE);
          onDenied();
          return true;
        },
      },
      {
        label: "Always!",
        handler: () => {
          this.setComputerPartnerRepositionConsent(request, "always");
          globalScene.ui.setModeWithoutClear(UiMode.MESSAGE);
          onAllowed();
          return true;
        },
      },
      {
        label: "Stop Asking!",
        handler: () => {
          this.setComputerPartnerRepositionConsent(request, "never");
          globalScene.ui.setModeWithoutClear(UiMode.MESSAGE);
          onDenied();
          return true;
        },
      },
    ];
    const config: OptionSelectConfig = {
      options,
      maxOptions: options.length,
      noCancel: true,
    };

    globalScene.waitForPlayerInput(request.targetPlayerIndex);
    globalScene.ui.showText(
      `${partnerName} wants to switch with you.`,
      null,
      () => globalScene.ui.setMode(UiMode.OPTION_SELECT, config),
      0,
      true,
    );
  }

  private handleComputerPartnerCaptureCommand(playerPokemon: PlayerPokemon): boolean {
    const playerIndex = globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    const cloneTarget = getComputerPartnerCloneTarget(playerIndex);
    if (cloneTarget) {
      this.setTurnCommand({
        command: Command.BALL,
        cursor: PokeballType.CLONE_BALL,
        playerIndex,
        targets: [cloneTarget.getBattlerIndex()],
        cloneTargetId: cloneTarget.id,
      });
      this.end();
      return true;
    }
    if (!this.canComputerPartnerCaptureInCurrentBattle()) {
      return false;
    }

    if (!globalScene.canPlayerUsePokeballs(playerIndex) || this.shouldSkipComputerPartnerCaptureCommand(playerIndex)) {
      return false;
    }

    const blockedTargetIds = this.getComputerPartnerBlockedCaptureTargetIds(playerIndex);
    const claimedTargetIds = this.getComputerPartnerClaimedCaptureTargetIds(playerIndex);
    const captureDecisionOptions: ComputerPartnerCaptureDecisionOptions = {
      partyLimit: globalScene.getPlayerPartyLimit(playerIndex),
      plannedDamageRatios: this.getQueuedCaptureDamageRatios(playerPokemon.getBattlerIndex()),
      playerIndex,
      ...(claimedTargetIds.length > 0
        ? {
            allowedBossTargetIds: claimedTargetIds,
            forceThrowTargetIds: claimedTargetIds,
            preferredTargetIds: claimedTargetIds,
          }
        : {}),
    };
    const captureDecision =
      globalScene.currentBattle.battleType === BattleType.WILD
        ? this.getCachedComputerPartnerCaptureDecision(
            playerIndex,
            playerPokemon,
            blockedTargetIds,
            captureDecisionOptions,
          )
        : getComputerPartnerCaptureDecision(
            globalScene.getComputerPartnerKey(playerIndex),
            globalScene.getPlayerParty(playerIndex),
            playerPokemon,
            this.getVsModeCaptureTargetsForPokemon(playerPokemon),
            globalScene.getPlayerPokeballCounts(playerIndex),
            blockedTargetIds,
            globalScene.getComputerPartnerRolePreferences(playerIndex),
            captureDecisionOptions,
          );

    if (!captureDecision) {
      return false;
    }

    if (captureDecision.shouldThrow) {
      this.setTurnCommand({
        command: Command.BALL,
        cursor: captureDecision.ballType,
        playerIndex,
        targets: [captureDecision.target.getBattlerIndex()],
        captureTargetId: captureDecision.target.id,
      });
      this.end();
      return true;
    }

    if (captureDecision.weakeningMoveIndex !== undefined) {
      const weakeningMove = playerPokemon.getMoveset()[captureDecision.weakeningMoveIndex];
      if (weakeningMove && !weakeningMove.isOutOfPp()) {
        this.setTurnCommand({
          command: Command.FIGHT,
          cursor: captureDecision.weakeningMoveIndex,
          move: {
            move: weakeningMove.moveId,
            targets: [captureDecision.target.getBattlerIndex()],
            useMode: MoveUseMode.NORMAL,
          },
        });
        this.end();
        return true;
      }
    }

    return false;
  }

  private getCachedComputerPartnerCaptureDecision(
    playerIndex: PlayerIndex,
    playerPokemon: PlayerPokemon,
    blockedTargetIds: number[],
    options?: ComputerPartnerCaptureDecisionOptions,
  ) {
    const enemyField = this.getVsModeCaptureTargetsForPokemon(playerPokemon);
    const cachedInterests = globalScene.currentBattle.computerPartnerCaptureInterests.find(
      entry => entry.playerIndex === playerIndex,
    )?.interests;

    if (cachedInterests === undefined) {
      return getComputerPartnerCaptureDecision(
        globalScene.getComputerPartnerKey(playerIndex),
        globalScene.getPlayerParty(playerIndex),
        playerPokemon,
        enemyField,
        globalScene.getPlayerPokeballCounts(playerIndex),
        blockedTargetIds,
        globalScene.getComputerPartnerRolePreferences(playerIndex),
        options,
      );
    }

    return getComputerPartnerCaptureDecisionsFromInterests(
      playerPokemon,
      cachedInterests,
      enemyField,
      globalScene.getPlayerPokeballCounts(playerIndex),
      blockedTargetIds,
      options,
    )[0];
  }

  private getVsModeCaptureTargetsForPokemon(playerPokemon: PlayerPokemon): EnemyPokemon[] {
    const enemyField = globalScene.getEnemyField();
    if (!globalScene.isVsLaneBattle()) {
      return enemyField;
    }

    const fieldIndex = playerPokemon.getFieldIndex();
    return enemyField.filter(target => target.getFieldIndex() === fieldIndex);
  }

  static shouldAutoSkipClearedVsModeLane(playerPokemon: PlayerPokemon): boolean {
    return globalScene.isVsLaneBattle() && !playerPokemon.status?.isPostTurn()
      && !globalScene.getEnemyField().some(target => target.getFieldIndex() === playerPokemon.getFieldIndex()
        && target.isActive(true) && !target.isFainted());
  }

  private queueSkippedFightCommand(): void {
    this.setTurnCommand({
      command: Command.FIGHT,
      move: { move: MoveId.NONE, targets: [], useMode: MoveUseMode.NORMAL },
      skip: true,
    });
  }

  private canComputerPartnerCaptureInCurrentBattle(): boolean {
    const battle = globalScene.currentBattle;
    if (battle.battleType === BattleType.WILD) {
      return (
        !battle.isClassicFinalBoss
        && !isUnownCrystalGauntletWave(battle.waveIndex, globalScene.gameMode.modeId)
        && globalScene.arena.biomeId !== BiomeId.END
      );
    }

    return (
      battle.isBattleMysteryEncounter()
      && !!battle.mysteryEncounter?.catchAllowed
      && battle.mysteryEncounter.encounterMode !== MysteryEncounterMode.TRAINER_BATTLE
    );
  }

  private shouldSkipComputerPartnerCaptureCommand(playerIndex: PlayerIndex): boolean {
    const battle = globalScene.currentBattle;
    if (battle.battleType === BattleType.WILD && battle.computerPartnerWildCaptureDisabled) {
      return true;
    }

    return !this.hasUsableCaptureBall(playerIndex);
  }

  private getComputerPartnerClaimedCaptureTargetIds(playerIndex: PlayerIndex): number[] {
    return globalScene.currentBattle.computerPartnerCaptureClaims
      .filter(claim => claim.playerIndex === playerIndex)
      .map(claim => claim.targetId);
  }

  private hasUsableCaptureBall(playerIndex: PlayerIndex): boolean {
    const pokeballCounts = globalScene.getPlayerPokeballCounts(playerIndex);
    return CAPTURE_CLAIM_BALL_TYPES.some(ballType => (pokeballCounts[ballType] ?? 0) > 0);
  }

  private getComputerPartnerBlockedCaptureTargetIds(playerIndex: PlayerIndex): number[] {
    if (globalScene.isVsLaneBattle()) {
      return [];
    }

    const battle = globalScene.currentBattle;
    const activeTargetIds = new Set(
      globalScene
        .getEnemyField()
        .filter(pokemon => pokemon.isActive(true) && !pokemon.isFainted())
        .map(pokemon => pokemon.id),
    );

    battle.computerPartnerCaptureClaims = battle.computerPartnerCaptureClaims.filter(claim =>
      activeTargetIds.has(claim.targetId),
    );

    if (battle.computerPartnerCaptureClaims.length > 0) {
      return [
        ...new Set(
          battle.computerPartnerCaptureClaims
            .filter(claim => claim.playerIndex !== playerIndex && this.hasUsableCaptureBall(claim.playerIndex))
            .map(claim => claim.targetId),
        ),
      ];
    }

    const reservedTargetIds =
      battle.computerPartnerReservedCaptureTargetIds.length > 0
        ? battle.computerPartnerReservedCaptureTargetIds
        : battle.computerPartnerReservedCaptureTargetId === undefined
          ? []
          : [battle.computerPartnerReservedCaptureTargetId];
    if (reservedTargetIds.length === 0) {
      return [];
    }

    const activeReservedTargetIds = reservedTargetIds.filter(targetId => activeTargetIds.has(targetId));
    battle.computerPartnerReservedCaptureTargetIds = activeReservedTargetIds;
    battle.computerPartnerReservedCaptureTargetId = activeReservedTargetIds[0];
    return activeReservedTargetIds;
  }

  private getComputerPartnerBlockedCaptureTargets(playerIndex: PlayerIndex): EnemyPokemon[] {
    const blockedTargetIds = new Set(this.getComputerPartnerBlockedCaptureTargetIds(playerIndex));
    if (blockedTargetIds.size === 0) {
      return [];
    }

    return globalScene.getEnemyField().filter(pokemon => blockedTargetIds.has(pokemon.id));
  }

  private isUnsafeForReservedCaptureTarget(
    playerPokemon: PlayerPokemon,
    turnMove: TurnMove,
    reservedTargets: EnemyPokemon[],
    plannedDamageRatios = this.getQueuedCaptureDamageRatios(playerPokemon.getBattlerIndex()),
  ): boolean {
    const unsafeTargets = reservedTargets.filter(reservedTarget =>
      turnMove.targets.includes(reservedTarget.getBattlerIndex()),
    );
    if (unsafeTargets.length === 0) {
      return false;
    }

    const pokemonMove = playerPokemon.getMoveset().find(move => move.moveId === turnMove.move);
    if (!pokemonMove) {
      return false;
    }

    return unsafeTargets.some(
      reservedTarget =>
        !isComputerPartnerMoveSafeForCaptureTarget(
          playerPokemon,
          reservedTarget,
          pokemonMove.getMove(),
          plannedDamageRatios.get(reservedTarget.id) ?? 0,
        ),
    );
  }

  private getReservedCaptureSafeMove(
    playerPokemon: PlayerPokemon,
    reservedTargets: EnemyPokemon[],
    plannedDamageRatios = this.getQueuedCaptureDamageRatios(playerPokemon.getBattlerIndex()),
  ): TurnMove | undefined {
    const enemyBattlerIndexes = new Set(globalScene.getEnemyField().map(pokemon => pokemon.getBattlerIndex()));
    const reservedBattlerIndexes = new Set(reservedTargets.map(pokemon => pokemon.getBattlerIndex()));

    for (const pokemonMove of playerPokemon.getMoveset()) {
      if (pokemonMove.isOutOfPp()) {
        continue;
      }

      const targets = playerPokemon.getNextTargets(pokemonMove.moveId);
      const targetsOnlyEnemies = targets.length > 0 && targets.every(target => enemyBattlerIndexes.has(target));
      const turnMove: TurnMove = {
        move: pokemonMove.moveId,
        targets,
        useMode: MoveUseMode.NORMAL,
      };
      if (
        targetsOnlyEnemies
        && !this.isUnsafeForReservedCaptureTarget(playerPokemon, turnMove, reservedTargets, plannedDamageRatios)
      ) {
        return turnMove;
      }

      const targetSet = getMoveTargets(playerPokemon, pokemonMove.moveId);
      if (targetSet.multiple) {
        continue;
      }

      const fallbackTarget = targetSet.targets.find(
        target => !reservedBattlerIndexes.has(target) && enemyBattlerIndexes.has(target),
      );
      if (fallbackTarget !== undefined) {
        return {
          move: pokemonMove.moveId,
          targets: [fallbackTarget],
          useMode: MoveUseMode.NORMAL,
        };
      }
    }

    return;
  }

  private protectReservedCaptureTargets(
    playerIndex: PlayerIndex,
    playerPokemon: PlayerPokemon,
    turnMove: TurnMove,
  ): TurnMove {
    if (globalScene.isVsLaneBattle()) {
      return turnMove;
    }

    const reservedTargets = this.getComputerPartnerBlockedCaptureTargets(playerIndex);
    const plannedDamageRatios = this.getQueuedCaptureDamageRatios(playerPokemon.getBattlerIndex());
    if (
      reservedTargets.length === 0
      || !this.isUnsafeForReservedCaptureTarget(playerPokemon, turnMove, reservedTargets, plannedDamageRatios)
    ) {
      return turnMove;
    }

    return (
      this.getReservedCaptureSafeMove(playerPokemon, reservedTargets, plannedDamageRatios) ?? {
        move: MoveId.NONE,
        targets: [],
        useMode: MoveUseMode.NORMAL,
      }
    );
  }

  private upgradeComputerPartnerZMove(
    playerIndex: PlayerIndex,
    playerPokemon: PlayerPokemon,
    turnMove: TurnMove,
  ): TurnMove {
    if (
      turnMove.move === MoveId.NONE
      || turnMove.useMode !== MoveUseMode.NORMAL
      || this.getComputerPartnerBlockedCaptureTargets(playerIndex).length > 0
      || !globalScene.arena.isPlayerZMoveReady(playerIndex)
    ) {
      return turnMove;
    }

    const sourceMove = playerPokemon.getMoveset().find(move => move.moveId === turnMove.move);
    const zMoveSelection = sourceMove ? getZMoveForPokemonMove(playerPokemon, sourceMove) : undefined;
    if (!zMoveSelection || !shouldSpendZMoveForTurnMove(playerPokemon, turnMove, zMoveSelection)) {
      return turnMove;
    }

    return {
      ...turnMove,
      move: zMoveSelection.moveId,
      targets: playerPokemon.getNextTargets(zMoveSelection.moveId),
      zMove: {
        sourceMove: zMoveSelection.sourceMoveId,
        ...(zMoveSelection.power !== undefined ? { power: zMoveSelection.power } : {}),
      },
    };
  }

  private shouldComputerPartnerTera(
    playerIndex: PlayerIndex,
    playerPokemon: PlayerPokemon,
    turnMove: TurnMove,
  ): boolean {
    if (
      turnMove.move === MoveId.NONE
      || turnMove.zMove
      || playerPokemon.isTerastallized
      || this.getComputerPartnerBlockedCaptureTargets(playerIndex).length > 0
      || !canSpeciesTera(playerPokemon)
      || !this.isPlayerTeraChargeAvailable(playerIndex)
    ) {
      return false;
    }

    const move = allMoves[turnMove.move];
    if (move && [MoveCategory.PHYSICAL, MoveCategory.SPECIAL].includes(move.category)) {
      const targets = this.getOpposingTargetsForComputerPartnerTeraCheck(playerPokemon, turnMove.targets);
      if (targets.length > 0) {
        const normalKos = this.countEstimatedComputerPartnerMoveKos(playerPokemon, move, targets, false);
        const teraKos = this.countEstimatedComputerPartnerMoveKos(playerPokemon, move, targets, true);
        if (teraKos > normalKos) {
          return true;
        }
      }
    }

    const normalIncoming = this.estimateIncomingDamageForComputerPartnerTeraCheck(playerPokemon, false);
    if (normalIncoming < playerPokemon.hp) {
      return false;
    }

    const teraIncoming = this.estimateIncomingDamageForComputerPartnerTeraCheck(playerPokemon, true);
    return teraIncoming < playerPokemon.hp;
  }

  private isPlayerTeraChargeAvailable(playerIndex: PlayerIndex): boolean {
    const currentTeras = globalScene.arena.getPlayerTerasUsed(playerIndex);
    const plannedTeras = globalScene.getPlayerFieldOwners().reduce<number>((count, owner, fieldSlot) => {
      if (owner !== playerIndex || fieldSlot === this.fieldIndex) {
        return count;
      }

      const battlerIndex = globalScene.getPlayerBattlerIndex(fieldSlot);
      return count + +(globalScene.currentBattle.preTurnCommands[battlerIndex]?.command === Command.TERA);
    }, 0);

    return currentTeras + plannedTeras < MAX_TERAS_PER_ARENA;
  }

  private getOpposingTargetsForComputerPartnerTeraCheck(
    playerPokemon: PlayerPokemon,
    targetIndexes: readonly number[],
  ): EnemyPokemon[] {
    const opponents = playerPokemon.getOpponents();
    return targetIndexes
      .map(targetIndex => globalScene.getField()[targetIndex])
      .filter((target): target is EnemyPokemon => !!target && opponents.includes(target));
  }

  private countEstimatedComputerPartnerMoveKos(
    playerPokemon: PlayerPokemon,
    move: (typeof allMoves)[MoveId],
    targets: readonly EnemyPokemon[],
    terastallized: boolean,
  ): number {
    return this.withTemporaryComputerPartnerTera(playerPokemon, terastallized, () =>
      targets.filter(target => this.estimateComputerPartnerMoveDamage(playerPokemon, target, move) >= target.hp).length,
    );
  }

  private estimateIncomingDamageForComputerPartnerTeraCheck(
    playerPokemon: PlayerPokemon,
    terastallized: boolean,
  ): number {
    return this.withTemporaryComputerPartnerTera(playerPokemon, terastallized, () =>
      playerPokemon.getOpponents().reduce((total, opponent) => {
        const strongestHit = opponent
          .getMoveset()
          .map(pokemonMove => pokemonMove.getMove())
          .filter(move => [MoveCategory.PHYSICAL, MoveCategory.SPECIAL].includes(move.category))
          .reduce((bestDamage, move) => {
            return Math.max(bestDamage, this.estimateComputerPartnerMoveDamage(opponent, playerPokemon, move));
          }, 0);

        return total + strongestHit;
      }, 0),
    );
  }

  private estimateComputerPartnerMoveDamage(
    source: Pokemon,
    target: Pokemon,
    move: (typeof allMoves)[MoveId],
  ): number {
    if (![MoveCategory.PHYSICAL, MoveCategory.SPECIAL].includes(move.category)) {
      return 0;
    }

    const isCritical = move.hasAttr("CritOnlyAttr") || !!source.getTag(BattlerTagType.ALWAYS_CRIT);
    return target.getAttackDamage({
      source,
      move,
      ignoreAbility: !target.isPlayer() && !target.waveData.abilityRevealed,
      ignoreSourceAbility: source.isPlayer() ? false : !source.waveData.abilityRevealed,
      ignoreAllyAbility: !target.getAllies().some(ally => ally.waveData.abilityRevealed),
      ignoreSourceAllyAbility: source.isPlayer() ? false : !source.getAllies().some(ally => ally.waveData.abilityRevealed),
      isCritical,
      simulated: true,
    }).damage;
  }

  private withTemporaryComputerPartnerTera<T>(
    playerPokemon: PlayerPokemon,
    terastallized: boolean,
    callback: () => T,
  ): T {
    const previousTerastallized = playerPokemon.isTerastallized;
    playerPokemon.isTerastallized = terastallized;
    try {
      return callback();
    } finally {
      playerPokemon.isTerastallized = previousTerastallized;
    }
  }

  private queueComputerPartnerFightCommand(nextMove: TurnMove, shouldTera = false): void {
    if (nextMove.zMove) {
      this.setPreTurnCommand({
        command: Command.Z_MOVE,
        targets: [this.getBattlerIndex()],
      });
    } else if (shouldTera) {
      this.setPreTurnCommand({
        command: Command.TERA,
        targets: [this.getBattlerIndex()],
      });
    }

    this.setTurnCommand({
      command: Command.FIGHT,
      move: nextMove,
      skip: nextMove.move === MoveId.NONE,
    });
  }

  static shouldAutoSelectFightMove(playerPokemon: PlayerPokemon): boolean {
    return playerPokemon.isShadowPokemon()
      || playerPokemon.getActiveHeldItems().some(item => item instanceof BerserkGeneModifier);
  }

  private getAutoSelectedFightMove(playerPokemon: PlayerPokemon): TurnMove {
    const previousAiType = playerPokemon.aiType;
    const previousAiCommandInProgress = globalScene.aiCommandInProgress;

    playerPokemon.aiType = globalScene.plannerAiEnabled ? AiType.PLANNER : AiType.SMART;
    globalScene.aiCommandInProgress = true;
    try {
      return playerPokemon.getNextMove();
    } finally {
      playerPokemon.aiType = previousAiType;
      globalScene.aiCommandInProgress = previousAiCommandInProgress;
    }
  }

  public handleAutoSelectedFightCommand(): boolean {
    const playerPokemon = this.getPokemon();
    if (!CommandPhase.shouldAutoSelectFightMove(playerPokemon)) {
      return false;
    }

    this.queueComputerPartnerFightCommand(this.getAutoSelectedFightMove(playerPokemon));
    this.end();
    return true;
  }

  private getQueuedCaptureDamageRatios(excludedBattlerIndex: number): Map<number, number> {
    const plannedDamageRatios = new Map<number, number>();
    const enemyTargetsByBattlerIndex = new Map<number, EnemyPokemon>(
      globalScene
        .getEnemyField()
        .filter(pokemon => pokemon.isActive(true) && !pokemon.isFainted())
        .map(pokemon => [pokemon.getBattlerIndex(), pokemon] as const),
    );

    for (const [battlerIndexString, turnCommand] of Object.entries(globalScene.currentBattle.turnCommands)) {
      const damageEntries = this.getQueuedCaptureDamageEntries(
        battlerIndexString,
        turnCommand,
        excludedBattlerIndex,
        enemyTargetsByBattlerIndex,
      );
      for (const [targetId, damageRatio] of damageEntries) {
        plannedDamageRatios.set(targetId, (plannedDamageRatios.get(targetId) ?? 0) + damageRatio);
      }
    }

    return plannedDamageRatios;
  }

  private getQueuedCaptureDamageEntries(
    battlerIndexString: string,
    turnCommand: TurnCommand | null,
    excludedBattlerIndex: number,
    enemyTargetsByBattlerIndex: ReadonlyMap<number, EnemyPokemon>,
  ): [number, number][] {
    if (!turnCommand || turnCommand.command !== Command.FIGHT || !turnCommand.move || turnCommand.skip) {
      return [];
    }

    const battlerIndex = Number(battlerIndexString);
    if (battlerIndex === excludedBattlerIndex) {
      return [];
    }

    const attacker = globalScene.getField()[battlerIndex];
    const move = allMoves[turnCommand.move.move];
    if (!attacker?.isPlayer() || !move) {
      return [];
    }

    return (turnCommand.targets ?? turnCommand.move.targets).flatMap(targetIndex => {
      const target = enemyTargetsByBattlerIndex.get(targetIndex);
      if (!target) {
        return [];
      }

      const damageRatio = estimateComputerPartnerMoveDamageRatio(attacker as PlayerPokemon, target, move);
      return damageRatio > 0 ? ([[target.id, damageRatio]] as [number, number][]) : [];
    });
  }

  private handleComputerPartnerCommand(): boolean {
    const playerPokemon = this.getPokemon();
    const playerIndex = globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);

    if (hasPlannerRepositionCommand(playerPokemon)) {
      this.end();
      return true;
    }

    if (this.handleComputerPartnerCaptureCommand(playerPokemon)) {
      return true;
    }

    return this.continueComputerPartnerCommand(playerPokemon, playerIndex);
  }

  private continueComputerPartnerCommand(
    playerPokemon: PlayerPokemon,
    playerIndex: PlayerIndex,
    skipOptionalReposition = false,
  ): boolean {
    const emergencyTarget = skipOptionalReposition ? undefined : getAiEmergencyRepositionTarget(playerPokemon);
    const reposition =
      skipOptionalReposition || emergencyTarget !== undefined ? undefined : this.getComputerPartnerRepositionPlan();
    const repositionTarget = emergencyTarget ?? reposition?.targetPosition;
    if (repositionTarget !== undefined) {
      const requester = reposition
        ? globalScene.getPlayerIndexForFieldSlot(reposition.actor.getFieldIndex())
        : playerIndex;
      const commit = () => {
        if (reposition) {
          queuePlannerReposition(reposition);
          this.end();
        } else {
          this.queueComputerPartnerRepositionCommand(playerIndex, repositionTarget);
        }
      };
      const repositionRequest = this.getComputerPartnerRepositionRequest(requester, repositionTarget);
      if (!repositionRequest) {
        commit();
        return true;
      }
      switch (this.getComputerPartnerRepositionConsent(repositionRequest)) {
        case "always":
          commit();
          break;
        case "never":
          return this.continueComputerPartnerCommand(playerPokemon, playerIndex, true);
        default:
          this.promptComputerPartnerRepositionConsent(repositionRequest, commit, () =>
            this.continueComputerPartnerCommand(playerPokemon, playerIndex, true),
          );
          break;
      }
      return true;
    }

    const switchIndex = this.shouldComputerPartnerSwitch();

    if (switchIndex !== undefined) {
      this.setTurnCommand({
        command: Command.POKEMON,
        cursor: switchIndex,
        args: [false],
      });
      globalScene.currentBattle.computerPartnerSwitchCounter++;
      this.end();
      return true;
    }

    const previousAiType = playerPokemon.aiType;
    playerPokemon.aiType = globalScene.plannerAiEnabled ? AiType.PLANNER : AiType.SMART;
    globalScene.aiCommandInProgress = true;
    try {
      const planned = this.protectReservedCaptureTargets(playerIndex, playerPokemon, playerPokemon.getNextMove());
      const medicine =
        !globalScene.currentBattle.mysteryEncounter?.skipToFightInput
        && choosePartnerMedicine(playerPokemon, planned, playerIndex);
      if (medicine && this.handleMedicineCommand(medicine.typeId, medicine.targetId)) {
        return true;
      }
      const nextMove = this.upgradeComputerPartnerZMove(playerIndex, playerPokemon, planned);
      this.queueComputerPartnerFightCommand(
        nextMove,
        this.shouldComputerPartnerTera(playerIndex, playerPokemon, nextMove),
      );
    } finally {
      playerPokemon.aiType = previousAiType;
      globalScene.aiCommandInProgress = false;
    }

    globalScene.currentBattle.computerPartnerSwitchCounter = Math.max(
      globalScene.currentBattle.computerPartnerSwitchCounter - 1,
      0,
    );

    this.end();
    return true;
  }

  private handleEonFluteGuestCommand(playerPokemon: PlayerPokemon): boolean {
    if (hasPlannerRepositionCommand(playerPokemon)) {
      this.end();
      return true;
    }
    const playerIndex = globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    const previousAiType = playerPokemon.aiType;

    const emergencyPosition = getAiEmergencyRepositionTarget(playerPokemon);
    if (emergencyPosition !== undefined) {
      this.setTurnCommand({
        command: Command.REPOSITION,
        cursor: emergencyPosition,
        playerIndex,
      });
      this.end();
      return true;
    }

    const reposition = this.getComputerPartnerRepositionPlan();
    if (reposition) {
      queuePlannerReposition(reposition);
      this.end();
      return true;
    }

    playerPokemon.aiType = globalScene.plannerAiEnabled ? AiType.PLANNER : AiType.SMART;
    globalScene.aiCommandInProgress = true;
    try {
      const nextMove = this.upgradeComputerPartnerZMove(
        playerIndex,
        playerPokemon,
        this.protectReservedCaptureTargets(playerIndex, playerPokemon, playerPokemon.getNextMove()),
      );
      this.queueComputerPartnerFightCommand(
        nextMove,
        this.shouldComputerPartnerTera(playerIndex, playerPokemon, nextMove),
      );
    } finally {
      playerPokemon.aiType = previousAiType;
      globalScene.aiCommandInProgress = false;
    }

    this.end();
    return true;
  }

  /**
   * Resets the cursor to the position of {@linkcode Command.FIGHT} if any of the following are true
   * - The setting to remember the last action is not enabled
   * - This is the first turn of a mystery encounter, trainer battle, or the END biome
   * - The cursor is currently on the POKEMON command
   */
  private resetCursorIfNeeded(): void {
    const commandUiHandler = globalScene.ui.handlers[UiMode.COMMAND];
    const { arena, commandCursorMemory, currentBattle } = globalScene;
    const { battleType, turn } = currentBattle;
    const { biomeId } = arena;

    // If one of these conditions is true, we always reset the cursor to Command.FIGHT
    const cursorResetEvent =
      battleType === BattleType.MYSTERY_ENCOUNTER || battleType === BattleType.TRAINER || biomeId === BiomeId.END;

    if (!commandUiHandler) {
      return;
    }
    if (
      (turn === 1 && (!commandCursorMemory || cursorResetEvent))
      || commandUiHandler.getCursor() === Command.POKEMON
    ) {
      commandUiHandler.setCursor(Command.FIGHT);
    }
  }

  /**
   * Submethod of {@linkcode start} that validates field index logic for nonzero field indices.
   * Must only be called if the field index is nonzero.
   */
  private handleFieldIndexLogic(): void {
    // If we somehow are attempting to check the right pokemon but there's only one pokemon out
    // Switch back to the center pokemon. This can happen rarely in double battles with mid turn switching
    // TODO: Prevent this from happening in the first place
    if (!globalScene.twoPlayerMode && globalScene.getPlayerField().filter(p => p.isActive()).length === 1) {
      this.fieldIndex = FieldPosition.CENTER;
      return;
    }

    const allyCommand = globalScene.currentBattle.turnCommands[this.getPreviousFieldBattlerIndex()];
    if (allyCommand?.command === Command.RUN || (!globalScene.twoPlayerMode && allyCommand?.command === Command.BALL)) {
      this.setTurnCommand({
        command: allyCommand?.command,
        skip: true,
      });
    }
  }

  /**
   * Submethod of {@linkcode start} that sets the turn command to skip if this pokemon
   * is commanding its ally via {@linkcode AbilityId.COMMANDER}.
   */
  private checkCommander(): void {
    // If the Pokemon has applied Commander's effects to its ally, skip this command
    if (
      globalScene.currentBattle?.double
      && this.getPokemon().isCommandingDondozo()
    ) {
      this.setTurnCommand({
        command: Command.FIGHT,
        move: { move: MoveId.NONE, targets: [], useMode: MoveUseMode.NORMAL },
        skip: true,
      });
    }
  }

  /** Both drafting and replay ignore the same stale queue entries; only replay removes them. */
  static firstUsableQueuedMoveIndex(pokemon: PlayerPokemon): number {
    return pokemon.getMoveQueue().findIndex(q => q.move === MoveId.NONE || isVirtual(q.useMode)
      || pokemon.getMoveset().find(m => m.moveId === q.move)?.isUsable(pokemon, isIgnorePP(q.useMode), true)[0]);
  }

  /**
   * Attempt to execute the first usable move in this Pokemon's move queue
   * @returns Whether a queued move was successfully set to be executed.
   */
  private tryExecuteQueuedMove(): boolean {
    const playerPokemon = this.getPokemon();
    const moveQueue = playerPokemon.getMoveQueue();
    const first = CommandPhase.firstUsableQueuedMoveIndex(playerPokemon);
    if (first !== 0 && moveQueue.length) moveQueue.splice(0, first < 0 ? moveQueue.length : first);

    if (moveQueue.length === 0) {
      return false;
    }

    const queuedMove = moveQueue[0];
    if (queuedMove.move === MoveId.NONE) {
      this.handleCommand(Command.FIGHT, -1);
      return true;
    }
    const moveIndex = playerPokemon.getMoveset().findIndex(m => m.moveId === queuedMove.move);
    if (!isVirtual(queuedMove.useMode) && moveIndex === -1) {
      globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
    } else {
      this.handleCommand(Command.FIGHT, moveIndex, queuedMove.useMode, queuedMove);
    }

    return true;
  }

  public override start(): void {
    super.start();

    if (CommandPhase.shouldAutoSkipClearedVsModeLane(this.getPokemon())) {
      this.queueSkippedFightCommand();
      this.end();
      return;
    }

    this.setActiveCommandPlayer();
    globalScene.updateGameInfo();
    this.resetCursorIfNeeded();

    if (this.fieldIndex) {
      this.handleFieldIndexLogic();
    }

    this.checkCommander();

    if (this.getTurnCommand()?.skip) {
      this.end();
      return;
    }

    if (this.tryExecuteQueuedMove()) {
      return;
    }

    const planned = this.privatePlans?.get(this.getPokemon().id);
    if (planned) {
      if ("kind" in planned && planned.kind === "autoFight") {
        if (this.handleAutoSelectedFightCommand()) return;
      } else if ("kind" in planned && planned.kind === "pass") {
        if (CommandPhase.hasFieldOptions() && this.passTurn()) return;
      } else if ("kind" in planned && planned.kind === "reposition") {
        if (this.handleCommand(Command.REPOSITION, planned.position)) return;
      } else if ("kind" in planned && planned.kind === "medicine") {
        if (this.handleMedicineCommand(planned.typeId, planned.targetId, planned.moveIndex)) return;
      } else if ("baton" in planned) {
        if (this.handleCommand(Command.POKEMON, planned.cursor, planned.baton)) return;
      } else if ("kind" in planned ? this.handleBallCommand(planned.ball, planned.target)
        : this.handleFightCommand(planned.command ?? Command.FIGHT, planned.cursor, MoveUseMode.NORMAL, undefined, planned.targets, planned.randomMove)) {
        this.end();
        return;
      }
      // Reopen the native menus if an earlier command invalidated a reservation.
      this.privatePlans?.clear();
      globalScene.setPrivateBattleModifierBar(false);
    }

    if (this.isEonFluteGuestCommand() && this.handleEonFluteGuestCommand(this.getPokemon())) {
      return;
    }

    if (this.isComputerPartnerCommand() && this.handleComputerPartnerCommand()) {
      return;
    }

    if (
      globalScene.currentBattle.isBattleMysteryEncounter()
      && globalScene.currentBattle.mysteryEncounter?.skipToFightInput
    ) {
      if (this.handleAutoSelectedFightCommand()) {
        return;
      }
      globalScene.ui.clearText();
      globalScene.ui.setMode(UiMode.FIGHT, this.fieldIndex);
    } else {
      globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
    }
  }

  /**
   * Submethod of {@linkcode handleFightCommand} responsible for queuing the provided error message when the move cannot be used
   * @param msg - The reason why the move cannot be used
   */
  private queueFightErrorMessage(msg: string): void {
    const ui = globalScene.ui;
    ui.setMode(UiMode.MESSAGE);
    ui.showText(
      msg,
      null,
      () => {
        ui.clearText();
        ui.setMode(UiMode.FIGHT, this.fieldIndex);
      },
      null,
      true,
    );
  }

  /**
   * Helper method for {@linkcode handleFightCommand} that returns the moveID for the phase
   * based on the move passed in or the cursor.
   *
   * Does not check if the move is usable or not, that should be handled by the caller.
   */
  private computeMoveId(playerPokemon: PlayerPokemon, cursor: number, move: TurnMove | undefined): MoveId {
    return move?.move ?? (cursor > -1 ? playerPokemon.getMoveset()[cursor]?.moveId : MoveId.NONE);
  }

  /**
   * Process the logic for executing a fight-related command
   *
   * @remarks
   * - Validates whether the move can be used, using struggle if not
   * - Constructs the turn command and inserts it into the battle's turn commands
   *
   * @param command - The command to handle (FIGHT, TERA, or Z_MOVE)
   * @param cursor - The index that the cursor is placed on, or -1 if no move can be selected.
   * @param ignorePP - Whether to ignore PP when checking if the move can be used.
   * @param move - The move to force the command to use, if any.
   */
  private handleFightCommand(
    command: Command.FIGHT | Command.TERA | Command.Z_MOVE,
    cursor: number,
    useMode: MoveUseMode = MoveUseMode.NORMAL,
    move?: TurnMove,
    plannedTargets?: BattlerIndex[],
    randomMove?: MoveId,
  ): boolean {
    const playerPokemon = this.getPokemon();
    const ignorePP = isIgnorePP(useMode);
    if (plannedTargets && command === Command.TERA && (!canSpeciesTera(playerPokemon)
      || !this.isPlayerTeraChargeAvailable(globalScene.getPlayerIndexForFieldSlot(this.fieldIndex)))) return false;
    const [canUse, reason] = cursor === -1 ? [true, ""] : playerPokemon.trySelectMove(cursor, ignorePP);

    // Ternary here ensures we don't compute struggle conditions unless necessary
    const useStruggle = canUse
      ? false
      : cursor > -1 && !playerPokemon.getMoveset().some(m => m.isUsable(playerPokemon, ignorePP, true)[0]);

    if (!canUse && !useStruggle) {
      this.queueFightErrorMessage(reason);
      return false;
    }

    const sourcePokemonMove = cursor > -1 ? playerPokemon.getMoveset()[cursor] : undefined;
    const zMoveSelection =
      !useStruggle && command === Command.Z_MOVE && sourcePokemonMove
        ? getZMoveForPokemonMove(playerPokemon, sourcePokemonMove)
        : undefined;

    if (command === Command.Z_MOVE && !zMoveSelection) {
      this.queueFightErrorMessage(i18next.t("battle:noUsableZMove"));
      return false;
    }

    const playerIndex = globalScene.getPlayerIndexForPokemon(playerPokemon) ?? 0;
    if (command === Command.Z_MOVE) {
      const remainingRechargeWaves = globalScene.arena.getPlayerZMoveRechargeWavesRemaining(playerIndex);
      if (remainingRechargeWaves > 0) {
        this.queueFightErrorMessage(i18next.t("battle:zRingRecharging", { waves: remainingRechargeWaves }));
        return false;
      }

      const plannedZMoves = globalScene.getPlayerFieldOwners().reduce<number>((count, owner, fieldSlot) => {
        if (owner !== playerIndex || fieldSlot === this.fieldIndex) {
          return count;
        }

        const battlerIndex = globalScene.getPlayerBattlerIndex(fieldSlot);
        return count + +(globalScene.currentBattle.preTurnCommands[battlerIndex]?.command === Command.Z_MOVE);
      }, 0);
      if (plannedZMoves > 0) {
        this.queueFightErrorMessage(i18next.t("battle:noUsableZMove"));
        return false;
      }
    }

    const moveId = useStruggle ? MoveId.STRUGGLE : (zMoveSelection?.moveId ?? this.computeMoveId(playerPokemon, cursor, move));
    if (randomMove !== undefined && (useStruggle || moveId !== randomMove)) return false;

    const turnCommand: TurnCommand = {
      command: Command.FIGHT,
      cursor,
      move: {
        move: moveId,
        targets: [],
        useMode,
        ...(zMoveSelection
          ? {
              zMove: {
                sourceMove: zMoveSelection.sourceMoveId,
                ...(zMoveSelection.power !== undefined ? { power: zMoveSelection.power } : {}),
              },
            }
          : {}),
      },
      args: [useMode, move],
    };
    const preTurnCommand: TurnCommand = {
      command,
      targets: [this.getBattlerIndex()],
      skip: command === Command.FIGHT,
    };

    const moveTargets: MoveTargetSet =
      move === undefined
        ? getMoveTargets(playerPokemon, moveId, undefined, command === Command.TERA)
        : {
            targets: move.targets,
            multiple: move.targets.length > 1,
          };

    if (moveId === MoveId.NONE) {
      turnCommand.targets = [this.getBattlerIndex()];
    }

    console.log(
      "Move:",
      MoveId[moveId],
      "Move targets:",
      moveTargets,
      "\nPlayer Pokemon:",
      getPokemonNameWithAffix(playerPokemon),
    );

    if (plannedTargets && turnCommand.move) {
      if (randomMove !== undefined) plannedTargets = moveTargets.targets;
      // Never replay targets for a move that became Struggle, or for a slot no longer in range.
      const expectedCount = moveTargets.multiple ? moveTargets.targets.length : Math.min(1, moveTargets.targets.length);
      if (useStruggle || plannedTargets.length !== expectedCount || !plannedTargets.every(t => moveTargets.targets.includes(t))) return false;
      turnCommand.move.targets = plannedTargets;
      this.setPreTurnCommand(preTurnCommand);
      this.setTurnCommand(turnCommand);
      return true;
    }

    if (moveTargets.targets.length > 1 && moveTargets.multiple) {
      globalScene.phaseManager.unshiftNew("SelectTargetPhase", this.fieldIndex);
    }

    if (turnCommand.move && (moveTargets.targets.length <= 1 || moveTargets.multiple)) {
      turnCommand.move.targets = moveTargets.targets;
    } else if (
      turnCommand.move
      && playerPokemon.getTag(BattlerTagType.CHARGING)
      && playerPokemon.getMoveQueue().length > 0
    ) {
      turnCommand.move.targets = playerPokemon.getMoveQueue()[0].targets;
    } else {
      globalScene.phaseManager.unshiftNew("SelectTargetPhase", this.fieldIndex);
    }

    this.setPreTurnCommand(preTurnCommand);
    this.setTurnCommand(turnCommand);

    return true;
  }

  /**
   * Set the mode in preparation to show the text, and then show the text.
   * Only works for parameterless i18next keys.
   * @param key - The i18next key for the text to show
   */
  private queueShowText(key: string): void {
    globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
    globalScene.ui.setMode(UiMode.MESSAGE);

    globalScene.ui.showText(
      i18next.t(key),
      null,
      () => {
        globalScene.ui.showText("", 0);
        globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
      },
      null,
      true,
    );
  }

  /**
   * Checks whether the battle allows an ordinary ball without opening a message or queuing a command.
   *
   * @remarks
   * The pokeball may not be thrown if any of the following are true:
   * - It is a trainer battle
   * - The player is in the {@linkcode BiomeId.END | End} biome and
   *   - it is not classic mode; or
   *   - the player has not caught the target before and the player is still missing more than one starter
   * - The player is in a mystery encounter that disallows catching the pokemon
   * @returns The denial message key, or undefined when throwing is allowed.
   */
  private static getBallBattleBlockMessage(): string | undefined {
    const { arena, currentBattle, gameData, gameMode } = globalScene;
    const { battleType } = currentBattle;
    const { biomeId } = arena;
    const { isClassic, isEndless, isDaily } = gameMode;
    const { dexData } = gameData;

    const isClassicFinalBoss = gameMode.isBattleClassicFinalBoss(globalScene.currentBattle.waveIndex);
    const isEndlessMinorBoss = gameMode.isEndlessMinorBoss(globalScene.currentBattle.waveIndex);
    const isFullFreshStart = gameMode.isFullFreshStartChallenge();
    const someUncaughtSpeciesOnField = globalScene
      .getEnemyField()
      .some(p => p.isActive() && !dexData[p.species.speciesId].caughtAttr);
    const missingMultipleStarters =
      gameData.getStarterCount(d => !!d.caughtAttr) < speciesDataRegistry.getAllStarters().length - 1;
    const isCatchableDailyBoss = isDailyFinalBoss() && (getDailyEventSeedBoss()?.catchable ?? false);
    const isUnownCrystalGauntlet =
      battleType === BattleType.WILD && isUnownCrystalGauntletWave(currentBattle.waveIndex, gameMode.modeId);

    if (isUnownCrystalGauntlet) {
      return "battle:noPokeballForce";
    } else if (biomeId === BiomeId.END && battleType === BattleType.WILD) {
      if (
        (isClassic && !isClassicFinalBoss && someUncaughtSpeciesOnField)
        || (isFullFreshStart && !isClassicFinalBoss)
        || (isEndless && !isEndlessMinorBoss)
      ) {
        // Uncatchable paradox mons in classic and endless
        return "battle:noPokeballForce";
      } else if (
        (isClassic && isClassicFinalBoss && missingMultipleStarters)
        || (isFullFreshStart && isClassicFinalBoss)
        || (isEndless && isEndlessMinorBoss)
        || (isDaily && !isCatchableDailyBoss)
      ) {
        // Uncatchable final boss in classic, endless and daily
        return "battle:noPokeballForceFinalBoss";
      }
    } else if (battleType === BattleType.TRAINER) {
      return "battle:noPokeballTrainer";
    } else if (currentBattle.isBattleMysteryEncounter() && !currentBattle.mysteryEncounter!.catchAllowed) {
      return "battle:noPokeballMysteryEncounter";
    }
  }

  /**
   * Checks whether the selected ball can be thrown at a specific target.
   * @param targetPokemon - The Pokemon being targeted by the ball
   * @param pokeballType - The selected ball type
   * @returns The locale key for the denial message, or `undefined` when the target is valid
   */
  private static getBallTargetBlockMessage(targetPokemon: EnemyPokemon, pokeballType: PokeballType): string | undefined {
    const hauntBlock = getGreatHauntCaptureBlock(targetPokemon, pokeballType);
    if (hauntBlock) {
      return hauntBlock;
    }
    if (pokeballType === PokeballType.CLONE_BALL) {
      return;
    }

    const isChallengeActive = globalScene.gameMode.hasAnyChallenges();
    const isFinalBoss = globalScene.gameMode.isBattleClassicFinalBoss(globalScene.currentBattle.waveIndex);
    const isCatchableDailyBoss = isDailyFinalBoss() && (getDailyEventSeedBoss()?.catchable ?? false);

    if (
      !targetPokemon.isBoss()
      || targetPokemon.bossSegmentIndex < 1 // TODO: Decouple this hardcoded exception for wonder guard and just check the target...
      || targetPokemon.hasAbility(AbilityId.WONDER_GUARD, false, true)
    ) {
      return;
    }

    // When facing the final boss, it must be weakened unless a Master Ball is used AND no challenges are active.
    // The message is customized for the final boss.
    if (
      isFinalBoss
      && (pokeballType < PokeballType.MASTER_BALL || (pokeballType === PokeballType.MASTER_BALL && isChallengeActive))
    ) {
      return "battle:noPokeballForceFinalBossCatchable";
    }

    // When facing any other boss, Master Ball can always be used, and we use the standard message.
    if (isCatchableDailyBoss || pokeballType < PokeballType.MASTER_BALL) {
      return "battle:noPokeballStrong";
    }

    return;
  }

  /** Both menu paths preview the same legal targets without spending or reserving inventory. */
  static getBallOptions(fieldIndex: number, cursor: number): { targets: BattlerIndex[]; reason?: string } {
    const isCloneBall = cursor === PokeballType.CLONE_BALL;
    const playerIndex = globalScene.getPlayerIndexForFieldSlot(fieldIndex);
    if (!globalScene.canPlayerUsePokeballs(playerIndex, cursor)) {
      return { targets: [] };
    }
    const targets = isCloneBall
      ? getCloneBallTargets(playerIndex).map(p => p.getBattlerIndex())
      : globalScene.getEnemyField()
          .filter(p => p.isActive(true))
          .filter(p => !globalScene.isVsLaneBattle() || p.getFieldIndex() === fieldIndex)
          .map(p => p.getBattlerIndex());

    const reason = isCloneBall ? getCloneBallBattleBlockMessage() : this.getBallBattleBlockMessage();
    if (reason) return { targets: [], reason };

    if (!isCloneBall && targets.length > 1 && !globalScene.twoPlayerMode) {
      return { targets: [], reason: "battle:noPokeballMulti" };
    }

    if (globalScene.getPlayerPokeballCounts(playerIndex)[cursor] > 0) {
      const validTargets = targets.filter(target => {
        const targetPokemon = globalScene.getField()[target] as EnemyPokemon | undefined;
        return targetPokemon && !this.getBallTargetBlockMessage(targetPokemon, cursor);
      });

      if (validTargets.length === 0) {
        const firstTarget = targets
          .map(target => globalScene.getField()[target] as EnemyPokemon | undefined)
          .find(targetPokemon => !!targetPokemon);
        return {
          targets: [],
          reason: firstTarget
            ? (this.getBallTargetBlockMessage(firstTarget, cursor) ?? "battle:noPokeballStrong")
            : "battle:noPokeballStrong",
        };
      }
      return { targets: validTargets };
    }
    return { targets: [] };
  }

  private handleBallCommand(cursor: number, plannedTarget?: BattlerIndex): boolean {
    const { targets, reason } = CommandPhase.getBallOptions(this.fieldIndex, cursor);
    if (targets.length && (plannedTarget === undefined || targets.includes(plannedTarget))) {
      const validTargets = plannedTarget === undefined ? targets : [plannedTarget];
      this.setTurnCommand({
        command: Command.BALL,
        cursor,
        playerIndex: globalScene.getPlayerIndexForFieldSlot(this.fieldIndex),
        ...(cursor === PokeballType.CLONE_BALL
          ? { cloneTargetId: globalScene.getField()[validTargets[0]].id }
          : { captureTargetId: globalScene.getField()[validTargets[0]].id }),
      });
      this.getTurnCommand()!.targets = validTargets;
      if (validTargets.length > 1) {
        globalScene.phaseManager.unshiftNew("SelectTargetPhase", this.fieldIndex, validTargets);
      }
      if (!globalScene.twoPlayerMode && this.fieldIndex) {
        globalScene.currentBattle.turnCommands[this.getPreviousFieldBattlerIndex()]!.skip = true;
      }
      return true;
    }
    if (reason) this.queueShowText(reason);
    return false;
  }

  /**
   * Submethod of {@linkcode tryLeaveField} to handle the logic for effects that prevent the pokemon from leaving the field
   * due to trapping abilities or effects.
   *
   * This method queues the proper messages in the case of trapping abilities or effects.
   *
   * @returns Whether the pokemon is currently trapped
   */
  private handleTrap(): boolean {
    const playerPokemon = this.getPokemon();
    const trappedAbMessages: string[] = [];
    const isSwitch = this.isSwitch;
    if (!playerPokemon.isTrapped(trappedAbMessages)) {
      return false;
    }
    if (trappedAbMessages.length > 0) {
      if (isSwitch) {
        globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
          globalScene.ui.showText(
            trappedAbMessages[0],
            null,
            () => {
              globalScene.ui.showText("", 0);
              if (isSwitch) {
                globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
              }
            },
            null,
            true,
          );
        });
      }
    } else {
      const trapTag = playerPokemon.getTag(TrappedTag);
      const fairyLockTag = globalScene.arena.getTagOnSide(ArenaTagType.FAIRY_LOCK, ArenaTagSide.PLAYER);

      if (!isSwitch) {
        globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
        globalScene.ui.setMode(UiMode.MESSAGE);
      }
      if (trapTag) {
        this.showNoEscapeText(trapTag, false);
      } else if (fairyLockTag) {
        this.showNoEscapeText(fairyLockTag, false);
      }
    }

    return true;
  }

  /**
   * Common helper method that attempts to have the pokemon leave the field.
   * Checks for trapping abilities and effects.
   *
   * @param cursor - The index of the option that the cursor is on
   * @returns Whether the pokemon is able to leave the field, indicating the command phase should end
   */
  private tryLeaveField(cursor?: number, isBatonSwitch = false): boolean {
    const currentBattle = globalScene.currentBattle;
    const playerPokemon = this.getPokemon();

    // A Pokemon under the Commander effect (Dondozo with Tatsugiri) cannot switch out or flee.
    const commandedTag = playerPokemon.getTag(BattlerTagType.COMMANDED);
    const isCommanded = commandedTag?.getSourcePokemon()?.isActive(true);

    if (isCommanded) {
      if (this.isSwitch) {
        globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
          globalScene.ui.showText(
            i18next.t("battle:noEscapeForce"),
            null,
            () => {
              globalScene.ui.showText("", 0);
              globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
            },
            null,
            true,
          );
        });
      }
      return false;
    }

    if (isBatonSwitch || !this.handleTrap()) {
      this.setTurnCommand(
        this.isSwitch
          ? {
              command: Command.POKEMON,
              cursor,
              args: [isBatonSwitch],
            }
          : {
              command: Command.RUN,
            },
      );
      if (!this.isSwitch && this.fieldIndex) {
        currentBattle.turnCommands[this.getPreviousFieldBattlerIndex()]!.skip = true;
      }
      return true;
    }

    return false;
  }

  /** Battle-wide no-escape rule, independent of the active Pokemon's trapping effects. */
  static getRunBlock(): string | undefined {
    const { currentBattle, arena } = globalScene;
    const mysteryEncounterFleeAllowed = currentBattle.mysteryEncounter?.fleeAllowed ?? true;
    if (arena.biomeId === BiomeId.END || globalScene.seasonalEncounters.tower || !mysteryEncounterFleeAllowed) {
      return "battle:noEscapeForce";
    }
    if (
      currentBattle.battleType === BattleType.TRAINER
      || currentBattle.mysteryEncounter?.encounterMode === MysteryEncounterMode.TRAINER_BATTLE
    ) {
      return "battle:noEscapeTrainer";
    }
  }

  private handleRunCommand(): boolean {
    const block = CommandPhase.getRunBlock();
    if (!block) return this.tryLeaveField();
    this.queueShowText(block);
    return false;
  }

  static hasFieldOptions(enemy = false): boolean {
    const battle = globalScene.currentBattle;
    if (!battle || globalScene.isVsLaneBattle()) return false;
    return enemy ? battle.getBattlerCount() > 2
      : battle.horde ? battle.horde.playerCount > 1 : globalScene.getBattleFieldSlotCount() > 2;
  }

  static canReposition(pokemon: Pokemon, position: FieldPosition): boolean {
    return CommandPhase.hasFieldOptions(pokemon.isEnemy()) && pokemon.fieldPosition !== position && getRepositionPositions(pokemon).includes(position);
  }

  private handleRepositionCommand(targetPosition: FieldPosition): boolean {
    if (!CommandPhase.canReposition(this.getPokemon(), targetPosition)) {
      return false;
    }

    this.setTurnCommand({
      command: Command.REPOSITION,
      cursor: targetPosition,
      playerIndex: globalScene.getPlayerIndexForFieldSlot(this.fieldIndex),
    });
    return true;
  }

  private static trapTagText(tag: { sourceId?: number | undefined; sourceMove?: MoveId | undefined }, isSwitch: boolean): string {
    const source = tag.sourceId !== undefined && globalScene.getPokemonById(tag.sourceId);
    return i18next.t("battle:noEscapePokemon", {
      pokemonName: source ? getPokemonNameWithAffix(source) : "",
      moveName: tag.sourceMove ? allMoves[tag.sourceMove].name : "",
      escapeVerb: i18next.t(isSwitch ? "battle:escapeVerbSwitch" : "battle:escapeVerbFlee"),
    });
  }

  static getTrapMessage(pokemon: Pokemon, isSwitch: boolean): string | undefined {
    const messages: string[] = [];
    if (!pokemon.isTrapped(messages)) return;
    if (messages.length) return messages[0];
    const tag = pokemon.getTag(TrappedTag) ?? globalScene.arena.getTagOnSide(ArenaTagType.FAIRY_LOCK,
      pokemon.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY);
    return tag ? CommandPhase.trapTagText(tag, isSwitch) : i18next.t("battle:noEscapeForce");
  }

  private showNoEscapeText(tag: any, isSwitch: boolean): void {
    globalScene.ui.showText(
      CommandPhase.trapTagText(tag, isSwitch),
      null,
      () => {
        globalScene.ui.showText("", 0);
        if (!isSwitch) {
          globalScene.ui.setMode(UiMode.COMMAND, this.fieldIndex);
        }
      },
      null,
      true,
    );
  }

  // Overloads for handleCommand to provide a more specific signature for the different options
  /**
   * Process the command phase logic based on the selected command
   *
   * @param command - The kind of command to handle
   * @param cursor - The index of option that the cursor is on, or -1 if no option is selected
   * @param useMode - The mode to use for the move, if applicable. For switches, a boolean that specifies whether the switch is a Baton switch.
   * @param move - For {@linkcode Command.FIGHT}, the move to use
   * @returns Whether the command was successful
   */
  handleCommand(
    command: Command.FIGHT | Command.TERA | Command.Z_MOVE,
    cursor: number,
    useMode?: MoveUseMode,
    move?: TurnMove,
  ): boolean;
  handleCommand(command: Command.POKEMON, cursor: number, useBaton: boolean): boolean;
  handleCommand(command: Command.REPOSITION, cursor: FieldPosition): boolean;
  handleCommand(command: Command.BALL | Command.RUN, cursor: number): boolean;
  handleCommand(command: Command, cursor: number, useMode?: boolean | MoveUseMode, move?: TurnMove): boolean;

  public handleCommand(
    command: Command,
    cursor: number,
    useMode: boolean | MoveUseMode = false,
    move?: TurnMove,
  ): boolean {
    let success = false;

    switch (command) {
      case Command.TERA:
      case Command.Z_MOVE:
      case Command.FIGHT:
        success = this.handleFightCommand(command, cursor, typeof useMode === "boolean" ? undefined : useMode, move);
        break;
      case Command.BALL:
        success = this.handleBallCommand(cursor);
        break;
      case Command.POKEMON:
        if (globalScene.isPlayerSwitchReserved(
          globalScene.getPlayerIndexForFieldSlot(this.fieldIndex), cursor, this.fieldIndex,
        )) {
          return false;
        }
        this.isSwitch = true;
        success = this.tryLeaveField(cursor, typeof useMode === "boolean" ? useMode : undefined);
        this.isSwitch = false;
        break;
      case Command.REPOSITION:
        success = this.handleRepositionCommand(cursor);
        break;
      case Command.RUN:
        success = this.handleRunCommand();
    }

    if (success) {
      this.end();
    }

    return success;
  }

  static canQueueMedicine(fieldIndex: number, typeId: string, targetId: number, moveIndex?: number): boolean {
    const playerIndex = globalScene.getPlayerIndexForFieldSlot(fieldIndex);
    const item = globalScene.getPlayerBagMedicines(playerIndex).find(entry => entry.typeId === typeId);
    const target = globalScene.getPlayerParty(playerIndex).find(pokemon => pokemon.id === targetId);
    return !!item && !!target && canUseBagMedicine(playerIndex, target, item, moveIndex)
      && !(target.isFainted() && globalScene.gameMode.hasChallenge(Challenges.HARDCORE))
      && (getBagMedicineType(item) instanceof PokemonPpRestoreModifierType) === (moveIndex !== undefined)
      && getAvailableBattleMedicineCount(playerIndex, typeId, globalScene.getPlayerBattlerIndex(fieldIndex)) > 0;
  }

  public handleMedicineCommand(typeId: string, targetId: number, moveIndex?: number): boolean {
    const playerIndex = globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    if (!CommandPhase.canQueueMedicine(this.fieldIndex, typeId, targetId, moveIndex)) {
      globalScene.ui.playError();
      return false;
    }
    this.setPreTurnCommand(null);
    this.setTurnCommand({
      command: Command.MEDICINE,
      playerIndex,
      medicine: { typeId, targetId, ...(moveIndex === undefined ? {} : { moveIndex }) },
    });
    this.end();
    return true;
  }

  public passTurn(): boolean {
    this.setTurnCommand({
      command: Command.FIGHT,
      move: { move: MoveId.NONE, targets: [], useMode: MoveUseMode.NORMAL },
      skip: true,
    });
    this.end();
    return true;
  }

  cancel() {
    if (this.fieldIndex) {
      for (let fieldIndex = 0; fieldIndex <= this.fieldIndex; fieldIndex++) {
        const battlerIndex = globalScene.getPlayerBattlerIndex(fieldIndex);
        if (globalScene.currentBattle.turnCommands[battlerIndex]?.command === Command.MEDICINE) {
          globalScene.currentBattle.turnCommands[battlerIndex] = null;
        }
        globalScene.phaseManager.unshiftNew("CommandPhase", fieldIndex);
      }
      this.end();
    }
  }

  getFieldIndex(): number {
    return this.fieldIndex;
  }

  getPokemon(): PlayerPokemon {
    const pokemon = globalScene.getPlayerPokemonForFieldSlot(this.fieldIndex);
    if (!pokemon) {
      throw new Error(`No player Pokemon found for field slot ${this.fieldIndex}`);
    }
    return pokemon;
  }

  end() {
    globalScene.ui.setMode(UiMode.MESSAGE).then(() => super.end());
  }
}
