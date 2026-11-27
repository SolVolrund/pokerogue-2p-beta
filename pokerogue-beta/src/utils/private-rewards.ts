import type { RewardFusionChoices } from "#utils/private-reward-fusion";
import type { AlphTileCharacter } from "#data/alph/alph-tiles";
import type { DowsingGroup } from "#enums/dowsing-group";

export type PrivateRewardAlphAction = { kind: "alph-spell"; revision: number; characters: AlphTileCharacter[]; passive?: boolean };
export type PrivateMoveEditAction =
  | { kind: "swap-moves"; revision: number; pokemonId: number; movesKey: string; from: number; to: number }
  | { kind: "delete-move"; revision: number; pokemonId: number; movesKey: string; from: number };
export type PrivateRewardTradeAction =
  | { kind: "trade-offer"; revision: number; targetOwner: number; pokemonId: number; targetId: number; pokemonKey: string; targetKey: string }
  | { kind: "trade-answer"; revision: number; offerId: string; accept: boolean }
  | { kind: "trade-cancel"; revision: number; offerId: string };

export type PrivateRewardFormAction =
  | { kind: "pen-pal-form"; revision: number; pokemonId: number; reveal: boolean }
  | { kind: "set-form-item"; revision: number; pokemonId: number; item: number; active: boolean }
  | { kind: "select-form"; revision: number; pokemonId: number; item: number; formIndex: number }
  | { kind: "select-z-crystal"; revision: number; pokemonId: number; crystal: string };

export type RewardItemSelection = { index: number; key: string; quantity: number };
export type PrivateInventoryAction =
  | { kind: "manage-item"; revision: number; operation: "transfer" | "discard" | "deposit" | "withdraw";
      pokemonId: number; targetId?: number; items: RewardItemSelection[] }
  | { kind: "bag-medicine"; revision: number; pokemonId: number; typeId: string; moveIndex?: number }
  | { kind: "bag-tm"; revision: number; pokemonId: number; moveId: number };

export type PrivateRewardAction = PrivateRewardFormAction | PrivateInventoryAction | PrivateRewardAlphAction | PrivateRewardTradeAction | PrivateMoveEditAction
  | { kind: "release-fainted"; revision: number; pokemonId: number }
  | { kind: "alph-tile"; revision: number; option: number }
  | { kind: "dowsing"; revision: number; group: DowsingGroup; item?: number | string }
  | { kind: "unsplice" | "release"; revision: number; pokemonId: number }
  | { kind: "skip" | "reroll" | "lock" | "handoff" | "pause"; revision: number }
  | { kind: "progress"; revision: number; pokemonId: number }
  | { kind: "learn"; revision: number; pokemonId: number; moveIndex: number }
  | { kind: "evolve"; revision: number; pokemonId: number; evolve: boolean; pause: boolean }
  | { kind: "rename"; revision: number; pokemonId: number; nickname: string }
  | { kind: "set-evolution-paused"; revision: number; pokemonId: number; paused: boolean }
  | { kind: "pick" | "buy"; revision: number; option: number; pokemonId?: number; moveIndex?: number; rememberMoveId?: number; bag?: true;
      fusion?: { donorId: number; choices: RewardFusionChoices }; targetOwner?: number };

export interface PrivateRewardController {
  review(player: number, action: PrivateRewardAction): { accepted: boolean; digest: string };
  apply(player: number, action: PrivateRewardAction): Promise<{ terminal: boolean; digest: string }>;
  ready(): void;
  result(player: number, accepted: boolean, terminal: boolean): void;
  error(reason?: string): void;
}

/** The relay serializes transactions, but clients own all game rules and state validation. */
export class PrivateRewardExchange {
  enabled = false;
  observersEnabled = false;
  progressionEnabled = false;
  itemsEnabled = false;
  formsEnabled = false;
  penPalFormsEnabled = false;
  fusionEnabled = false;
  partyActionsEnabled = false;
  inventoryEnabled = false;
  alphDowsingEnabled = false;
  tradeEnabled = false;
  teamEditEnabled = false;
  moveEditEnabled = false;
  hardcoreReleaseEnabled = false;
  private session:
    | {
        key: string;
        controller: PrivateRewardController;
        sequence: number;
        transaction?: {
          sequence: number;
          player: number;
          action: PrivateRewardAction;
          accepted: boolean;
          applied?: boolean;
        };
      }
    | undefined;
  constructor(private readonly send: (message: Record<string, unknown>) => void) {}

  open(key: string, controller: PrivateRewardController): void {
    if (!this.enabled) throw new Error("Private rewards unavailable");
    this.session = { key, controller, sequence: 0 };
    this.send({ type: "reward-open", key });
  }

  submit(action: PrivateRewardAction): void {
    if (!this.session) throw new Error("No private reward session");
    this.send({ type: "reward-action", key: this.session.key, action });
  }

  async receive(message: Record<string, unknown>): Promise<void> {
    const session = this.session;
    if (!session || message.key !== session.key) return;
    try {
      if (message.type === "reward-ready") return session.controller.ready();
      if (message.type === "reward-propose") {
        if (
          !Number.isSafeInteger(message.sequence)
          || message.sequence !== session.sequence + 1
          || !Number.isSafeInteger(message.playerIndex)
          || (Number(message.playerIndex) < 0 && !(message.playerIndex === -1 && this.observersEnabled
            && (message.action as PrivateRewardAction)?.kind === "pause" && (message.action as PrivateRewardAction)?.revision === 0))
          || Number(message.playerIndex) > 2
          || !message.action
          || typeof message.action !== "object"
        )
          throw new Error("Invalid reward transaction");
        const player = Number(message.playerIndex);
        const action = message.action as PrivateRewardAction;
        const review = session.controller.review(player, action);
        session.transaction = { sequence: Number(message.sequence), player, action, accepted: review.accepted };
        session.sequence = Number(message.sequence);
        this.send({ type: "reward-review", key: session.key, sequence: message.sequence, ...review });
      } else if (message.type === "reward-commit") {
        const transaction = session.transaction;
        if (!transaction || message.sequence !== transaction.sequence || transaction.applied) return;
        if (!transaction.accepted) throw new Error("Unapproved reward commit");
        transaction.applied = true;
        const result = await session.controller.apply(transaction.player, transaction.action);
        if (this.session === session)
          this.send({ type: "reward-applied", key: session.key, sequence: message.sequence, ...result });
      } else if (message.type === "reward-result") {
        const transaction = session.transaction;
        if (!transaction || message.sequence !== transaction.sequence) return;
        if (message.accepted === true && !transaction.applied) throw new Error("Reward result before application");
        delete session.transaction;
        if (message.terminal) this.session = undefined;
        session.controller.result(transaction.player, message.accepted === true, message.terminal === true);
      }
    } catch (error) {
      console.warn("Private reward synchronization failed", error);
      this.session = undefined;
      session.controller.error(error instanceof Error ? error.message : "Reward transaction failed.");
    }
  }

  discard(): void {
    this.session = undefined;
  }

  close(reason = "Connection to the lobby was lost."): void {
    this.enabled = false;
    const session = this.session;
    this.session = undefined;
    if (session) {
      console.warn(
        "Private reward session closed",
        JSON.stringify({
          reason,
          key: session.key,
          sequence: session.sequence,
          transaction: session.transaction,
        }),
      );
      session.controller.error(reason);
    }
  }
}

/** Nicknames use the same UTF-8/base64 representation and 20-character limit as RenameForm. */
export function validRewardNickname(nickname: unknown): nickname is string {
  if (typeof nickname !== "string" || nickname.length > 80) return false;
  try {
    const text = decodeURIComponent(escape(atob(nickname)));
    return (
      text.length <= 20
      && text.trim() === text
      && !/[\x00-\x1f\x7f]/.test(text)
      && btoa(unescape(encodeURIComponent(text))) === nickname
    );
  } catch {
    return false;
  }
}

export function rewardDigest(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}:${hash >>> 0}`;
}
