import type { PlayerIndex } from "#app/battle-scene";
import * as Opponents from "#data/contests/contest-opponents";
import { ContestRank } from "#data/contests/contest-opponents";
import { createContestStateForRank } from "#data/contests/contest-setup";
import { CONTEST_TYPES, ContestType } from "#data/contests/contest-type";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Contest opponent setup", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
  });

  function players(count: number) {
    return ([0, 1, 2] as PlayerIndex[]).slice(0, count).map(playerIndex => ({ playerIndex }));
  }

  const scenarios = Object.values(ContestRank).flatMap(rank =>
    CONTEST_TYPES.flatMap(contestType => [1, 2, 3].map(playerCount => ({ rank, contestType, playerCount }))),
  );

  it.each(scenarios)("fills four places for $rank $contestType with $playerCount players", ({
    rank,
    contestType,
    playerCount,
  }) => {
    const state = createContestStateForRank({ rank, contestType, playerContestants: players(playerCount) });
    expect(state.contestants).toHaveLength(4);
    expect(state.turnOrder).toHaveLength(4);
    expect(new Set(state.turnOrder).size).toBe(4);
    const npcs = state.contestants.slice(playerCount);
    expect(npcs).toHaveLength(4 - playerCount);
    const allowed = Opponents.getContestOpponents({ rank, includePostGame: rank === ContestRank.GRAND });
    for (const npc of npcs) {
      expect(npc.rank).toBe(rank);
      expect(npc.contestMoves).toHaveLength(4);
      expect(
        allowed.some(
          entry => entry.coordinatorName === npc.coordinatorName && entry.pokemonSpecies === npc.pokemonSpecies,
        ),
      ).toBe(true);
    }
  });

  it("keeps Grand opponents available in the fallback pool", () => {
    const getOpponents = Opponents.getContestOpponents;
    vi.spyOn(Opponents, "getContestOpponents").mockImplementation(options =>
      options?.contestType ? [] : getOpponents(options),
    );
    const state = createContestStateForRank({ rank: ContestRank.GRAND, contestType: ContestType.BEAUTY });
    expect(state.contestants).toHaveLength(4);
    expect(state.contestants.slice(1).every(npc => npc.rank === ContestRank.GRAND)).toBe(true);
  });

  it.each([0, 1])("rejects an underfilled contest with only %i eligible opponents", count => {
    vi.spyOn(Opponents, "getContestOpponents").mockReturnValue(
      Opponents.contestOpponents.filter(opponent => opponent.rank === ContestRank.GRAND).slice(0, count),
    );
    expect(() => createContestStateForRank({ rank: ContestRank.GRAND, contestType: ContestType.BEAUTY })).toThrow(
      `Cannot start grand beauty contest: expected 3 opponents, found ${count}.`,
    );
  });

  it("selects the same Grand opponents for peers with the same seed", () => {
    game.scene.seed = "grand-festival-opponents";
    const options = { rank: ContestRank.GRAND, contestType: ContestType.BEAUTY, playerContestants: players(3) };
    const first = createContestStateForRank(options);
    const second = createContestStateForRank(options);
    expect(second.contestants).toEqual(first.contestants);
    expect(second.bgmKey).toBe(first.bgmKey);
  });
});
