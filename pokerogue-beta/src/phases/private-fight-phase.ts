import { globalScene } from "#app/global-scene";
import type { PlayerIndex } from "#app/battle-scene";
import { Phase } from "#app/phase";
import { MAX_TERAS_PER_ARENA } from "#app/constants";
import { allMoves } from "#data/data-lists";
import { canTerastallize } from "#utils/pokemon-utils";
import { getZMoveForPokemonMove } from "#utils/z-move-utils";
import { BattlerIndex } from "#enums/battler-index";
import { MoveTarget } from "#enums/move-target";
import { BattlerTagType } from "#enums/battler-tag-type";
import { UiMode } from "#enums/ui-mode";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { EnemyCommandPhase } from "#phases/enemy-command-phase";
import { Command } from "#enums/command";
import { HORDE_ENEMY_COUNT } from "#data/horde-battle";
import { PartyOption, PartyUiMode } from "#ui/party-ui-handler";
import { getMoveTargets } from "#moves/move-utils";
import type { PrivateAutoPick, PrivateFieldPick, PrivateFightPick, PrivateMedicinePick, PrivateSwitchPick, PrivateTurnPick } from "#utils/private-turn";
import { CommandPhase } from "#phases/command-phase";
import { MoveId } from "#enums/move-id";
import i18next from "i18next";
import { applyWindowAppearance } from "#ui/ui-theme";

type MovePlan = { cursor: number; targets: BattlerIndex[]; randomMove?: MoveId; command?: Command.TERA | Command.Z_MOVE };
export type PlannedFight = MovePlan | { cursor: number; baton: boolean } | PrivateMedicinePick | PrivateFieldPick | PrivateAutoPick
  | { kind: "ball"; ball: number; target: BattlerIndex };
type Option = { pick: PrivateFightPick; plan: MovePlan };

type Actor = PlayerPokemon | EnemyPokemon;
function switchPlan(actor: Actor, pick: PrivateSwitchPick) {
  const scene = globalScene;
  if (actor.isEnemy()) {
    const option = !pick.baton && new EnemyCommandPhase(actor.getFieldIndex()).getSwitchOptions(actor).find(p => p.pokemon.id === pick.reserve);
    return option && pick.actor === actor.id ? { cursor: option.partyIndex, baton: false } : undefined;
  }
  const owner = scene.getPlayerIndexForPokemon(actor);
  if (owner === undefined || pick.actor !== actor.id) return;
  const party = scene.getPlayerParty(owner);
  const cursor = party.findIndex(p => p.id === pick.reserve);
  if (cursor < scene.getPlayerActiveSlotCount(owner) || !party[cursor].isAllowedInBattle()
    || scene.getPlayerField().includes(party[cursor])
    || scene.isPlayerSwitchReserved(owner, cursor, actor.getFieldIndex())
    || actor.getTag(BattlerTagType.COMMANDED)?.getSourcePokemon()?.isActive(true)) return;
  if (pick.baton ? !scene.findModifierForPlayer(m => m.is("SwitchEffectTransferModifier")
    && m.pokemonId === actor.id && m.isEffectActive(actor), owner) : actor.isTrapped()) return;
  return { cursor, baton: pick.baton };
}

/** Generate the same legal choices on every client before anyone picks. */
function optionsFor(pokemon: Actor, special?: PrivateFightPick["special"]): Option[] {
  return pokemon.getMoveset().flatMap((entry, slot) => {
    const moveId = special === "z" ? getZMoveForPokemonMove(pokemon, entry, false, false)?.moveId : entry.moveId;
    if (!moveId) return [];
    const move = allMoves[moveId];
    const random = move.moveTarget === MoveTarget.RANDOM_NEAR_ENEMY;
    if ((!globalScene.uiInputs.privateDeferredMovesEnabled && (random || move.hasAttr("VariableTargetAttr")))
      || !pokemon.trySelectMove(slot)[0]) return [];
    // Never roll a random target until CommandPhase replays this slot in shared field order.
    const { targets, multiple } = random ? { targets: [], multiple: false } : getMoveTargets(pokemon, moveId, undefined, special === "tera");
    // As in CommandPhase, a usable move with no legal target is still a fight command.
    return (multiple || !targets.length ? [targets] : targets.map(t => [t])).map(selected => ({
      pick: { actor: pokemon.id, slot, move: moveId, target: multiple ? null : (selected[0] ?? null), ...(special && { special }) },
      plan: { cursor: slot, targets: selected, ...(random && { randomMove: moveId }), ...(special && { command: special === "tera" ? Command.TERA as const : Command.Z_MOVE as const }) },
    }));
  });
}

export class PrivateFightPhase extends Phase {
  public readonly phaseName = "PrivateFightPhase";
  // Never change the cursor memory used for replaying ordinary shared input.
  public readonly cursors = { command: 0, move: 0 };
  public readonly bagCursors = { ball: 0, medicine: 0 };
  private actor: Actor;
  private localPicks: PrivateTurnPick[] = [];
  private choices: Option[];
  private submit: (pick: PrivateTurnPick | null) => void;
  public pausing = false;

  constructor(private readonly plans: Map<number, PlannedFight>, private readonly attempt = 0) { super(); }

  getPokemon(): Actor { return this.actor; }
  getFieldIndex(): number { return this.actor.getFieldIndex(); }

  chooseFight(): void {
    if (globalScene.uiInputs.privateDeferredMovesEnabled && this.actor.isPlayer() && CommandPhase.shouldAutoSelectFightMove(this.actor)) {
      this.submit({ kind: "autoFight", actor: this.actor.id });
    } else globalScene.ui.setMode(UiMode.FIGHT, this.getFieldIndex());
  }

  chooseRun(): void {
    const reason = CommandPhase.getRunBlock();
    const block = reason ? i18next.t(reason) : CommandPhase.getTrapMessage(this.actor, false);
    if (!block) return this.confirmNormalMenus(UiMode.COMMAND);
    const ui = globalScene.ui;
    ui.setMode(UiMode.MESSAGE);
    ui.showText(block, null, () => {
      if (!this.pausing && globalScene.phaseManager.getCurrentPhase() === this) {
        ui.clearText();
        ui.setMode(UiMode.COMMAND, this.getFieldIndex());
      }
    }, null, true);
  }

  chooseFieldAction(pick: PrivateFieldPick): boolean {
    if (pick.actor !== this.actor.id || !(pick.kind === "pass"
      ? CommandPhase.hasFieldOptions(this.actor.isEnemy()) : CommandPhase.canReposition(this.actor, pick.position))) return false;
    if (globalScene.uiInputs.privateFieldActionsEnabled || globalScene.twoPlayerEnemyPlayerMode) this.submit(pick);
    else this.confirmNormalMenus(UiMode.COMMAND);
    return true;
  }

  handleMedicineCommand(typeId: string, targetId: number, moveIndex?: number): boolean {
    if (!this.validMedicine(this.actor, typeId, targetId, moveIndex) || !this.canReserveMedicine(this.actor, typeId)) return false;
    this.submit({ kind: "medicine", actor: this.actor.id, typeId, targetId, ...(moveIndex !== undefined ? { moveIndex } : {}) });
    return true;
  }

  chooseBall(ball: number): boolean {
    if (!this.actor.isPlayer()) return false;
    const ui = globalScene.ui;
    if (this.localPicks.length && !this.canReserveBall(this.actor, ball, this.localPicks)) {
      ui.playError();
      return false;
    }
    const { targets, reason } = CommandPhase.getBallOptions(this.getFieldIndex(), ball);
    const back = () => {
      ui.setMode(UiMode.COMMAND, this.getFieldIndex());
      ui.setModeWithoutClear(UiMode.BALL);
    };
    if (!targets.length) {
      if (reason) {
        ui.setMode(UiMode.MESSAGE);
        ui.showText(i18next.t(reason), null, back, null, true);
      } else ui.playError();
      return false;
    }
    const select = (indices: BattlerIndex[]) => {
      if (!indices.length) return back();
      const target = globalScene.getField()[indices[0]];
      if (target && targets.includes(indices[0])) this.submit({ kind: "ball", actor: this.actor.id, ball, targetId: target.id });
    };
    if (targets.length === 1) select(targets);
    else ui.setMode(UiMode.TARGET_SELECT, this.getFieldIndex(), MoveId.NONE, select, undefined, targets, this.actor);
    return true;
  }

  chooseSwitch(reserve: number, baton: boolean): boolean {
    const pick: PrivateSwitchPick = { kind: "switch", actor: this.actor.id, reserve, baton };
    if (!switchPlan(this.actor, pick) || this.localPicks.some(p => "kind" in p && p.kind === "switch" && p.reserve === reserve)) return false;
    this.submit(pick);
    return true;
  }

  getSwitchBlock(baton: boolean): string | undefined {
    if (this.actor.getTag(BattlerTagType.COMMANDED)?.getSourcePokemon()?.isActive(true)) return i18next.t("battle:noEscapeForce");
    return baton ? undefined : CommandPhase.getTrapMessage(this.actor, true);
  }

  private validMedicine(actor: Actor, typeId: string, targetId: number, moveIndex?: number) {
    return actor.isEnemy() ? moveIndex === undefined && new EnemyCommandPhase(actor.getFieldIndex()).canQueueMedicine(typeId, targetId)
      : CommandPhase.canQueueMedicine(actor.getFieldIndex(), typeId, targetId, moveIndex);
  }

  private canReservePick(actor: Actor, pick: PrivateTurnPick, previous: PrivateTurnPick[]): boolean {
    if (actor.id !== pick.actor) return false;
    if (!("kind" in pick)) return !pick.special || (actor.isPlayer() && this.canReserveSpecial(actor, pick.special, previous));
    switch (pick.kind) {
      case "medicine": return this.canReserveMedicine(actor, pick.typeId, previous);
      case "switch": return !previous.some(p => "reserve" in p && p.reserve === pick.reserve);
      case "ball": return actor.isPlayer() && this.canReserveBall(actor, pick.ball, previous);
      default: return true;
    }
  }

  canReserveSpecial(actor: PlayerPokemon, special: NonNullable<PrivateFightPick["special"]>, previous = this.localPicks): boolean {
    const scene = globalScene;
    const owner = scene.getPlayerIndexForPokemon(actor);
    if (owner === undefined) return false;
    const command = special === "tera" ? Command.TERA : Command.Z_MOVE;
    const reserved = previous.filter(p => !("kind" in p) && p.special === special).length
      + scene.getPlayerFieldOwners().filter((p, slot) => p === owner && slot !== actor.getFieldIndex()
        && scene.currentBattle.preTurnCommands[scene.getPlayerBattlerIndex(slot)]?.command === command).length;
    return special === "tera" ? canTerastallize(actor) && scene.arena.getPlayerTerasUsed(owner) + reserved < MAX_TERAS_PER_ARENA
      : !reserved && scene.arena.isPlayerZMoveReady(owner);
  }

  private canReserveBall(actor: PlayerPokemon, ball: number, previous: PrivateTurnPick[]): boolean {
    const owner = globalScene.getPlayerIndexForFieldSlot(actor.getFieldIndex());
    return previous.filter(p => "ball" in p && p.ball === ball).length < (globalScene.getPlayerPokeballCounts(owner)[ball] ?? 0);
  }

  private canReserveMedicine(actor: Actor, typeId: string, previous = this.localPicks): boolean {
    const scene = globalScene;
    const medicines = previous.filter(p => "kind" in p && p.kind === "medicine");
    if (actor.isEnemy()) {
      const trainer = scene.currentBattle.trainer;
      return !!trainer && !medicines.some(p => {
        const other = scene.getEnemyField().find(e => e.id === p.actor);
        return other && trainer.getMedicineOwner(other) === trainer.getMedicineOwner(actor);
      });
    }
    return medicines.filter(p => "typeId" in p && p.typeId === typeId).length
      < (scene.getPlayerBagMedicines(scene.getPlayerIndexForFieldSlot(actor.getFieldIndex())).find(p => p.typeId === typeId)?.quantity ?? 0);
  }

  canUseEnemyCommand(command: Command): boolean {
    return new EnemyCommandPhase(this.getFieldIndex()).canUseCommand(command)
      && (command !== Command.BALL || this.canReserveMedicine(this.actor, ""));
  }

  openEnemyParty(): void {
    const ui = globalScene.ui;
    void ui.setMode(UiMode.PARTY, PartyUiMode.ENEMY_SWITCH, this.getFieldIndex(), (index: number, option: PartyOption) => {
      const target = globalScene.getEnemyParty()[index];
      if (option !== PartyOption.SEND_OUT || !target || !this.chooseSwitch(target.id, false)) {
        void ui.setMode(UiMode.COMMAND, this.getFieldIndex());
      }
    });
  }

  confirmNormalMenus(back: UiMode.COMMAND | UiMode.FIGHT, command = Command.FIGHT): void {
    const ui = globalScene.ui;
    ui.setMode(UiMode.MESSAGE);
    ui.showText("Use normal menus for this action? Everyone will choose again.", 0);
    ui.setModeWithoutClear(UiMode.CONFIRM, () => this.submit(null), () => this.restoreMenu(back, command));
  }

  private restoreMenu(mode: UiMode.COMMAND | UiMode.FIGHT, command: Command) {
    return mode === UiMode.FIGHT && command !== Command.FIGHT
      ? globalScene.ui.setMode(mode, this.getFieldIndex(), command) : globalScene.ui.setMode(mode, this.getFieldIndex());
  }

  chooseMove(slot: number, command = Command.FIGHT): boolean {
    const entry = this.actor.getMoveset()[slot];
    if (!entry) return false;
    const ui = globalScene.ui;
    const explain = (reason: string) => {
      ui.setMode(UiMode.MESSAGE);
      ui.showText(reason, null, () => {
        if (this.pausing || globalScene.phaseManager.getCurrentPhase() !== this) return;
        ui.clearText();
        this.restoreMenu(UiMode.FIGHT, command);
      }, null, true);
      return false;
    };
    const [usable, reason] = this.actor.trySelectMove(slot);
    if (!usable) return explain(reason);
    const special = command === Command.Z_MOVE ? "z" : command === Command.TERA ? "tera" : undefined;
    if (special && (!globalScene.uiInputs.privateSpecialMovesEnabled || !this.actor.isPlayer()
      || !this.canReserveSpecial(this.actor, special))) return false;
    if (special === "z" && !getZMoveForPokemonMove(this.actor, entry, false, false)) return explain(i18next.t("battle:noUsableZMove"));
    const matches = (special ? optionsFor(this.actor, special) : this.choices).filter(option => option.pick.slot === slot);
    if (!matches.length) {
      this.confirmNormalMenus(UiMode.FIGHT, command);
      return true;
    }
    const confirm = (option: Option) => {
      const target = globalScene.getField()[option.plan.targets[0]];
      const tag = target && this.actor.getTargetRestrictingTag(option.pick.move, target);
      if (tag) return explain(tag.selectionDeniedText(this.actor, option.pick.move));
      this.submit(option.pick);
      return true;
    };
    if (matches.length === 1 && matches[0].plan.targets.length <= 1) return confirm(matches[0]);

    const move = allMoves[matches[0].pick.move];
    const ally = move.allyTargetDefault && matches.find(o => {
      const target = globalScene.getField()[o.plan.targets[0]];
      return target && this.actor.isAlly(target);
    });
    ui.setMode(UiMode.TARGET_SELECT, this.getFieldIndex(), move.id, (targets: BattlerIndex[]) => {
      if (!targets.length) {
        this.restoreMenu(UiMode.FIGHT, command);
        return;
      }
      const option = matches.find(o => targets.length === o.plan.targets.length && targets.every((t, i) => t === o.plan.targets[i]));
      if (!option || !confirm(option)) ui.playError();
    }, ally ? ally.plan.targets : undefined, undefined, this.actor, special === "tera");
    return true;
  }

  override start(): void {
    super.start();
    const scene = globalScene;
    const active = scene.getPlayerField().filter(p => p?.isActive());
    const seat = scene.twoPlayerLocalInputSeat;
    const players = scene.getActivePlayerIndexes();
    const ep = scene.twoPlayerEnemyPlayerMode;
    const horde = scene.currentBattle.horde;
    const groups: Actor[][] = players.map(owner => active.filter(p => scene.getPlayerIndexForPokemon(p) === owner));
    if (ep) groups.push(scene.getEnemyField(true));
    const localSeat = seat === "ep" && ep ? players.length : typeof seat === "number" && players.includes(seat) ? seat : -1;
    const actors = groups.flat();
    const deferred = scene.uiInputs.privateDeferredMovesEnabled;
    const queued = new Set(actors.filter(p => deferred && (p.isPlayer()
      ? CommandPhase.firstUsableQueuedMoveIndex(p) >= 0 : p.getMoveQueue().length > 0)));
    const autoFighters = new Set(actors.filter(p => p.isPlayer() && CommandPhase.shouldAutoSelectFightMove(p)));
    const autoSkip = new Set(actors.filter(p => !ep && !scene.currentBattle.mysteryEncounter && p.isPlayer()
      && CommandPhase.shouldAutoSkipClearedVsModeLane(p)));
    if (localSeat < 0 || groups.some((group, i) => !group.length
      || group.length > (horde ? (ep && i === players.length ? HORDE_ENEMY_COUNT : 1) : ep ? 3 : 1))
      || (autoSkip.size && (!scene.uiInputs.privateFieldActionsEnabled || actors.length - autoSkip.size < 2))
      || actors.some(p => !autoSkip.has(p) && (
      (!deferred && (p.getMoveQueue().length || autoFighters.has(p))) || p.isCommandingDondozo() || (p.isPlayer() && scene.isEonFluteGuest(p))
      || scene.currentBattle.turnCommands[p.getBattlerIndex()]?.skip))) {
      scene.setPrivateBattleModifierBar(false);
      this.end();
      return;
    }
    const options = actors.map(p => autoSkip.has(p) || queued.has(p) ? [] : optionsFor(p));
    // Keep turn entry in sync with older clients, which only count moves with targets here.
    if (actors.every(p => autoSkip.has(p) || queued.has(p))
      || options.some((list, i) => !autoSkip.has(actors[i]) && !queued.has(actors[i])
        && !(deferred && autoFighters.has(actors[i]))
        && !(horde ? list.length : list.some(option => option.plan.randomMove || option.plan.targets.length)))) {
      scene.setPrivateBattleModifierBar(false);
      this.end();
      return;
    }
    const { waveIndex, turn } = scene.currentBattle;
    const battleSeed = scene.currentBattle.rocketHqFloor || scene.seasonalEncounters.tower ? scene.waveSeed : scene.seed;
    const key = (ep ? "ep:" : "") + (horde ? "horde:" : "")
      + JSON.stringify([battleSeed, waveIndex, turn, ...actors.map(p => p.id), this.attempt]);
    scene.waitForSharedInput();
    scene.setPrivateBattleModifierBar(true);
    applyWindowAppearance(seat === "ep" ? 4 : localSeat + 1);
    const ui = scene.ui;
    let locked = false;
    const current = () => !this.pausing && scene.phaseManager.getCurrentPhase() === this;
    this.localPicks = [];
    const localGroup = groups[localSeat];
    const showActor = () => {
      this.actor = localGroup[this.localPicks.length];
      this.choices = options[actors.indexOf(this.actor)];
      if (autoSkip.has(this.actor)) this.submit({ kind: "pass", actor: this.actor.id });
      else if (queued.has(this.actor)) this.submit({ kind: "autoFight", actor: this.actor.id });
      else void ui.setMode(UiMode.COMMAND, this.getFieldIndex());
    };
    this.submit = async (pick: PrivateTurnPick | null) => {
      if (locked || !current()) return;
      locked = true;
      await ui.setMode(UiMode.MESSAGE);
      if (!current()) return;
      if (pick && ep) {
        this.localPicks.push(pick);
        if (this.localPicks.length < localGroup.length) {
          locked = false;
          showActor();
          return;
        }
      }
      ui.showText("Choice locked. Waiting for the other players...", 0);
      try {
        let prepared: PlannedFight[] = [];
        const review = (candidates: PrivateTurnPick[]) => {
          if (!current() || candidates.length !== actors.length) return false;
          const chosen = candidates.map((p, i): PlannedFight | undefined => {
            const actor = actors[i];
            if (p.actor !== actor.id) return;
            // A cleared lane or forced move acknowledges the draft; its normal command phase still runs.
            if (autoSkip.has(actor)) return "kind" in p && p.kind === "pass" ? p : undefined;
            if (queued.has(actor)) return "kind" in p && p.kind === "autoFight" ? p : undefined;
            const autoFight = deferred && autoFighters.has(actor);
            if ("kind" in p) {
              if (p.kind === "autoFight") return autoFight ? p : undefined;
              if (p.kind === "pass" || p.kind === "reposition") {
                return (ep || scene.uiInputs.privateFieldActionsEnabled) && (p.kind === "pass"
                  ? CommandPhase.hasFieldOptions(actor.isEnemy()) : CommandPhase.canReposition(actor, p.position)) ? p : undefined;
              }
              if (p.kind === "switch") return switchPlan(actor, p);
              if (p.kind === "medicine") return this.validMedicine(actor, p.typeId, p.targetId, p.moveIndex) ? p : undefined;
              if (!actor.isPlayer()) return;
              const target = CommandPhase.getBallOptions(actor.getFieldIndex(), p.ball).targets.find(t => scene.getField()[t]?.id === p.targetId);
              return target === undefined ? undefined : { kind: "ball", ball: p.ball, target };
            }
            if (autoFight && !p.special) return;
            if (p.special && (!scene.uiInputs.privateSpecialMovesEnabled || !actor.isPlayer()
              || !this.canReserveSpecial(actor, p.special, []))) return;
            const legalOptions = p.special ? optionsFor(actor, p.special) : options[i];
            const plan = legalOptions.find(({ pick: legal }) => p.slot === legal.slot && p.move === legal.move && p.target === legal.target)?.plan;
            if (!plan || !plan.targets.length || plan.targets[0] === BattlerIndex.ATTACKER) return plan;
            const target = scene.getField()[plan.targets[0]];
            return target && !actor.getTargetRestrictingTag(p.move, target) ? plan : undefined;
          });
          // A peer cannot choose another player's actor or supply arbitrary battle commands.
          prepared = chosen.filter((plan): plan is PlannedFight => plan !== undefined);
          return prepared.length === actors.length;
        };
        const batch = ep ? await scene.uiInputs.submitPrivateEpFight(key, pick && this.localPicks, seats => {
          if (seats.length !== groups.length || !seats.every((picks, i) => picks.length === groups[i].length
            && picks.every((p, j) => this.canReservePick(groups[i][j], p, picks.slice(0, j))))) return false;
          return review(seats.flat());
        }) : await scene.uiInputs.submitPrivateFight(key, pick, review);
        if (!current()) return;
        if (batch) prepared.forEach((plan, i) => {
          if (!autoSkip.has(actors[i]) && !queued.has(actors[i])) this.plans.set(actors[i].id, plan);
        });
        else scene.setPrivateBattleModifierBar(false);
        ui.clearText();
        scene.uiInputs.dismissPrivateBattleInfo?.(UiMode.MESSAGE);
        applyWindowAppearance(5);
        scene.clearInputOwner();
        this.end();
      } catch {
        if (current()) ui.showText("Turn sync interrupted. Leave the lobby and resume together.", 0);
      }
    };
    scene.uiInputs.beginPrivateDraft(key, async (owner, openedAt) => {
      if (!current()) return;
      this.pausing = true;
      await ui.dismissPrivateDraft();
      if (scene.phaseManager.getCurrentPhase() !== this) return;
      this.plans.clear();
      scene.phaseManager.unshiftNew("PrivatePauseMenuPhase", owner, this.plans, this.attempt + 1, openedAt);
      this.end();
    });
    showActor();
  }
}

/** Ordinary synchronized menu input, with the opening seat as its sole owner. */
export class PrivatePauseMenuPhase extends Phase {
  readonly phaseName = "PrivatePauseMenuPhase";
  private closing = false;
  private readonly previousPlayer = globalScene.activePlayerIndex;
  constructor(private readonly owner: PlayerIndex | "ep", private readonly plans: Map<number, PlannedFight> | (() => void),
    private readonly nextAttempt: number, readonly openedAt: number) { super(); }

  override start(): void {
    globalScene.setPrivateBattleModifierBar(false);
    if (this.owner === "ep") globalScene.waitForEnemyPlayerInput();
    else globalScene.waitForPlayerInput(this.owner);
    globalScene.uiInputs.broadcastTwoPlayerSettingsSnapshot();
    globalScene.ui.setMode(UiMode.MENU);
  }

  async resume(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    await globalScene.ui.setMode(UiMode.MESSAGE);
    globalScene.uiInputs.broadcastTwoPlayerSettingsSnapshot();
    globalScene.setActivePlayerIndex(this.previousPlayer);
    // With no private retry, the queued CommandPhases prompt each player normally.
    if (typeof this.plans === "function") {
      this.plans();
    } else if (globalScene.privateTurnSelection) {
      globalScene.phaseManager.unshiftNew("PrivateFightPhase", this.plans, this.nextAttempt);
    }
    this.end();
  }
}
