import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { PartyUiMode } from "#enums/party-ui-mode";
import { UiMode } from "#enums/ui-mode";
import type { Pokemon } from "#field/pokemon";
import type { OptionSelectSettings } from "#mystery-encounters/encounter-phase-utils";
import type { MysteryEncounterOption } from "#mystery-encounters/mystery-encounter-option";
import { applyWindowAppearance } from "#ui/ui-theme";

export type RegistrationStep = {
  name: string;
  menu?: (seat: PlayerIndex) => OptionSelectSettings;
  openingSwitch?: (seat: PlayerIndex) => { question: string; fieldIndex: number };
  partyFilter?: (pokemon: Pokemon) => string | null;
  legal: (seat: PlayerIndex) => number[];
  legalOptions?: (seat: PlayerIndex) => number[];
  selectOption?: (seat: PlayerIndex, index: number, controls: {
    submit: (value: number) => void;
    back: () => void;
    current: () => boolean;
  }) => void;
  veto?: () => void;
  queueSequential: () => void;
} & ({ commit: (choices: number[]) => Promise<void | boolean> } | { queueCommit: (choices: number[]) => void });

/** Local menus only collect choices. Shared dialogue, RNG and rewards run after unanimous validation. */
export class PrivateRegistrationPhase extends Phase {
  readonly phaseName = "PrivateRegistrationPhase";
  readonly seat = globalScene.twoPlayerLocalInputSeat as PlayerIndex | "ep";
  locked = false;
  pausing = false;
  private selecting = false;
  private selectionRevision = 0;
  private key: string;

  get observer(): boolean { return this.seat === "ep"; }
  get canCancelParty(): boolean { return !this.observer && !!this.step.selectOption; }

  constructor(private readonly step: RegistrationStep, private readonly attempt = 0) { super(); }

  override start(): void {
    const scene = globalScene;
    const seat = this.seat;
    if (this.observer && !scene.uiInputs.privateMenuObserversEnabled) {
      this.step.queueSequential();
      this.end();
      return;
    }
    this.key = (this.step.veto ? "contest:unanimous:" : "contest:") + JSON.stringify([scene.seed, scene.currentBattle.waveIndex, this.step.name, this.attempt]);
    scene.waitForSharedInput();
    applyWindowAppearance(seat === "ep" ? 4 : seat + 1);
    scene.uiInputs.beginPrivateDraft(this.key, async (owner, openedAt) => {
      if (!this.current()) return;
      this.pausing = true;
      await scene.ui.dismissPrivateDraft();
      const resume = () => {
        if (scene.privateTurnSelection) scene.phaseManager.unshiftNew("PrivateRegistrationPhase", this.step, this.attempt + 1);
        else this.step.queueSequential();
      };
      scene.phaseManager.unshiftNew("PrivatePauseMenuPhase", owner, resume, this.attempt + 1, openedAt);
      this.end();
    }, this.step.veto ? async () => {
      if (!this.current()) return;
      this.pausing = true;
      await scene.ui.dismissPrivateDraft();
      scene.waitForPlayerSideProgressionInput(0);
      this.step.veto!();
      this.end();
    } : undefined);
    if (seat === "ep") {
      // The transport treats this as observer readiness, never as a player vote.
      void this.submit(-1);
      return;
    }
    if (this.step.openingSwitch) {
      if (this.step.legal(seat).length === 1) {
        void this.choose(-1);
        return;
      }
      const { question, fieldIndex } = this.step.openingSwitch(seat);
      scene.ui.showText(question, 0);
      scene.ui.setMode(UiMode.CONFIRM, () => {
        if (!this.current() || this.locked) return;
        scene.ui.setMode(UiMode.PARTY, PartyUiMode.POST_BATTLE_SWITCH, fieldIndex, (slot: number) => {
          void this.choose(slot === 6 ? -1 : scene.getPlayerParty(seat)[slot]?.id);
        });
      }, () => void this.choose(-1));
    } else if (this.step.menu) {
      scene.ui.setMode(UiMode.MYSTERY_ENCOUNTER, this.step.menu(seat));
    } else if (!this.step.legal(seat).includes(-1)) {
      scene.ui.setMode(UiMode.PARTY, PartyUiMode.SELECT, -1, (slot: number) => {
        const pokemon = scene.getPlayerParty(seat)[slot];
        if (pokemon) void this.choose(pokemon.id);
      }, this.step.partyFilter);
    } else void this.choose(-1);
  }

  handleOptionSelect(_option: MysteryEncounterOption, index: number): boolean {
    const seat = this.seat;
    if (seat === "ep") return false;
    const legalOptions = this.step.legalOptions ?? this.step.legal;
    if (!this.current() || this.locked || this.selecting || !legalOptions(seat).includes(index)) return false;
    if (this.step.selectOption) {
      this.selecting = true;
      const revision = ++this.selectionRevision;
      const current = () => this.current() && !this.locked && this.selecting && this.selectionRevision === revision;
      this.step.selectOption(seat, index, {
        submit: value => { if (current()) void this.choose(value); },
        current,
        back: () => {
          if (!current()) return;
          this.selecting = false;
          globalScene.ui.setMode(UiMode.MYSTERY_ENCOUNTER, this.step.menu!(seat));
        },
      });
      return true;
    }
    void this.choose(index);
    return true;
  }

  private current(): boolean {
    return !this.pausing && globalScene.phaseManager.getCurrentPhase() === this;
  }

  private async choose(value: number): Promise<void> {
    if (this.seat === "ep" || !this.current() || this.locked || !this.step.legal(this.seat).includes(value)) return;
    await this.submit(value);
  }

  private async submit(value: number): Promise<void> {
    if (!this.current() || this.locked) return;
    this.locked = true;
    const scene = globalScene;
    await scene.ui.setMode(UiMode.MESSAGE);
    if (!this.current()) return;
    scene.ui.showText(this.observer ? "Waiting for the players to choose..." : "Choice locked. Waiting for the other players...", 0);
    try {
      const players = scene.getActivePlayerIndexes();
      const choices = await scene.uiInputs.submitPrivateContest(this.key, value, picks =>
        this.current() && picks.length === players.length && players.every((p, i) => this.step.legal(p).includes(picks[i])));
      if (!this.current()) return;
      scene.ui.clearText();
      scene.waitForPlayerSideProgressionInput(0);
      const step = this.step;
      if (!choices) step.queueSequential();
      else if ("queueCommit" in step) step.queueCommit(choices);
      else scene.phaseManager.unshiftNew("MysteryEncounterOptionSelectedPhase", () => step.commit(choices));
      this.end();
    } catch {
      if (this.current()) scene.ui.showText("Choice sync interrupted. Leave the lobby and resume together.", 0);
    }
  }
}
