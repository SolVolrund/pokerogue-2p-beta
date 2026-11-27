import { PrivateRewardExchange, type PrivateRewardController, rewardDigest } from "#utils/private-rewards";
import { describe, expect, it, vi } from "vitest";

function fixture() {
  const send = vi.fn();
  const exchange = new PrivateRewardExchange(send);
  const controller: PrivateRewardController = {
    ready: vi.fn(),
    result: vi.fn(),
    error: vi.fn(),
    review: vi.fn(() => ({ accepted: true, digest: "before" })),
    apply: vi.fn(async () => ({ terminal: false, digest: "after" })),
  };
  exchange.enabled = true;
  exchange.open("reward:test", controller);
  const receive = (type: string, data = {}) => exchange.receive({ type, key: "reward:test", ...data });
  const propose = () =>
    receive("reward-propose", { sequence: 1, playerIndex: 1, action: { kind: "skip", revision: 0 } });
  return { exchange, send, controller, receive, propose };
}

describe("Private reward client exchange", () => {
  it("accepts the observer pause sentinel only with negotiated support", async () => {
    for (const [enabled, kind, revision, accepted] of [
      [true, "pause", 0, true], [false, "pause", 0, false], [true, "skip", 0, false], [true, "pause", 1, false],
    ] as const) {
      const f = fixture();
      f.exchange.observersEnabled = enabled;
      const action = { kind, revision };
      await f.receive("reward-propose", { sequence: 1, playerIndex: -1, action });
      expect(f.controller.review).toHaveBeenCalledTimes(accepted ? 1 : 0);
      if (accepted) {
        await f.receive("reward-commit", { sequence: 1 });
        expect(f.controller.apply).toHaveBeenCalledWith(-1, action);
      } else expect(f.controller.error).toHaveBeenCalledOnce();
    }
  });
  it("reviews before committing and ignores duplicate commit/result packets", async () => {
    const f = fixture();
    await f.receive("reward-ready");
    await f.propose();
    expect(f.controller.apply).not.toHaveBeenCalled();
    expect(f.send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "reward-review", accepted: true }));
    await f.receive("reward-commit", { sequence: 1 });
    await f.receive("reward-commit", { sequence: 1 });
    expect(f.controller.apply).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "reward-applied", digest: "after" }));
    await f.receive("reward-result", { sequence: 1, accepted: true, terminal: false });
    await f.receive("reward-result", { sequence: 1, accepted: true, terminal: false });
    expect(f.controller.result).toHaveBeenCalledOnce();
    expect(f.controller.result).toHaveBeenCalledWith(1, true, false);
  });

  it("never applies an agreed rejection", async () => {
    const f = fixture();
    vi.mocked(f.controller.review).mockReturnValue({ accepted: false, digest: "before" });
    await f.propose();
    await f.receive("reward-result", { sequence: 1, accepted: false, terminal: false });
    expect(f.controller.apply).not.toHaveBeenCalled();
    expect(f.controller.result).toHaveBeenCalledWith(1, false, false);
  });

  it("ignores messages for another session and fails on nonsequential proposals", async () => {
    const f = fixture();
    await f.receive("reward-ready", { key: "other" });
    expect(f.controller.ready).not.toHaveBeenCalled();
    await f.receive("reward-propose", { sequence: 2, playerIndex: 1, action: { kind: "skip", revision: 0 } });
    expect(f.controller.error).toHaveBeenCalledOnce();
  });

  it("does not commit a vetoed choice", async () => {
    const f = fixture();
    vi.mocked(f.controller.review).mockReturnValue({ accepted: false, digest: "before" });
    await f.propose();
    await f.receive("reward-commit", { sequence: 1 });
    expect(f.controller.apply).not.toHaveBeenCalled();
    expect(f.controller.error).toHaveBeenCalledOnce();
    expect(f.controller.error).toHaveBeenCalledWith("Unapproved reward commit");
  });

  it("preserves the relay's disconnect reason instead of hiding a pre-purchase disagreement", async () => {
    const f = fixture();
    await f.propose();
    const reason = "Reward states disagree. Resume together from the last save.";
    f.exchange.close(reason);
    f.exchange.close();
    expect(f.controller.error).toHaveBeenCalledExactlyOnceWith(reason);
    expect(f.controller.apply).not.toHaveBeenCalled();
  });

  it("cleans up on disconnect and does not acknowledge an in-flight application", async () => {
    const f = fixture();
    const pending = Promise.withResolvers<{ terminal: boolean; digest: string }>();
    vi.mocked(f.controller.apply).mockReturnValue(pending.promise);
    await f.propose();
    const applying = f.receive("reward-commit", { sequence: 1 });
    f.exchange.close();
    pending.resolve({ terminal: false, digest: "after" });
    await applying;
    expect(f.exchange.enabled).toBe(false);
    expect(f.controller.error).toHaveBeenCalledOnce();
    expect(f.send.mock.calls.some(([m]) => m.type === "reward-applied")).toBe(false);
  });

  it("closes terminal sessions and allows the paused reward phase to reopen with a new key", async () => {
    const f = fixture();
    await f.propose();
    await f.receive("reward-commit", { sequence: 1 });
    await f.receive("reward-result", { sequence: 1, accepted: true, terminal: true });
    expect(() => f.exchange.submit({ kind: "skip", revision: 1 })).toThrow();
    f.exchange.open("reward:retry", f.controller);
    await f.receive("reward-ready");
    expect(f.controller.ready).not.toHaveBeenCalled();
    expect(f.send).toHaveBeenLastCalledWith({ type: "reward-open", key: "reward:retry" });
  });

  it("hashes deterministic snapshots and detects changed quantities", () => {
    expect(rewardDigest({ money: 100, medicines: [2] })).toBe(rewardDigest({ money: 100, medicines: [2] }));
    expect(rewardDigest({ money: 100, medicines: [2] })).not.toBe(rewardDigest({ money: 100, medicines: [1] }));
  });
});
