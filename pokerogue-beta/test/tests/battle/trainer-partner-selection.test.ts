import { Battle } from "#app/battle";
import { getGameMode } from "#app/game-mode";
import { BattleType } from "#enums/battle-type";
import { GameModes } from "#enums/game-modes";
import { TrainerType } from "#enums/trainer-type";
import { TrainerVariant } from "#enums/trainer-variant";
import { Trainer } from "#field/trainer";
import { TrainerData } from "#system/trainer-data";
import { GameManager } from "#test/framework/game-manager";
import {
  getRandomTwoPlayerTrainerPartner,
  getRandomTwoPlayerTrainerPartners,
  getTwoPlayerTrainerPartners,
} from "#trainers/two-player-trainer-partners";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Wave-specific trainer partners", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.seed = "trainer-repeat-audit";
    game.scene.currentBattle = new Battle(game.scene.gameMode, { waveIndex: 1, battleType: BattleType.WILD, double: false });
  });

  function choose(wave: number, lead: TrainerType, count = 2) {
    game.scene.resetSeed(wave);
    return getRandomTwoPlayerTrainerPartners(lead, count);
  }

  it("varies Elite Four backup pairs between waves instead of locking them for the run", () => {
    const leads = [TrainerType.SIDNEY, TrainerType.PHOEBE, TrainerType.GLACIA, TrainerType.DRAKE];
    const pairs = leads.map((lead, index) => {
      const pair = choose(182 + index * 2, lead);
      expect(new Set(pair).size).toBe(2);
      for (const partner of pair) expect(getTwoPlayerTrainerPartners(lead)).toContain(partner);
      return pair.join(",");
    });
    expect(new Set(pairs).size).toBeGreaterThan(1);
  });

  it("varies evil boss admins between waves, including repeated appearances of the same lead", () => {
    const early = choose(115, TrainerType.ROCKET_BOSS_GIOVANNI_1);
    expect(choose(165, TrainerType.ROCKET_BOSS_GIOVANNI_2)).not.toEqual(early);
    const pairs = [35, 66, 115, 165].map(wave => choose(wave, TrainerType.ROCKET_BOSS_GIOVANNI_1).join(","));
    expect(new Set(pairs).size).toBeGreaterThan(1);
  });

  it("repeats the same result on replay regardless of ambient RNG or previous battle", () => {
    const expected = choose(184, TrainerType.PHOEBE);
    Phaser.Math.RND.sow(["different-client-rng"]);
    game.scene.currentBattle.waveIndex = 183;
    expect(getRandomTwoPlayerTrainerPartners(TrainerType.PHOEBE, 2)).toEqual(expected);
    expect(choose(184, TrainerType.PHOEBE)).toEqual(expected);
    expect(choose(184, TrainerType.PHOEBE, 1)).toEqual(expected.slice(0, 1));
    expect(getRandomTwoPlayerTrainerPartner(TrainerType.PHOEBE)).toBe(expected[0]);
  });

  it("preserves the caller's RNG state and nested seed context", () => {
    game.scene.resetSeed(184);
    game.scene.executeWithSeedOffset(() => {
      const state = Phaser.Math.RND.state();
      const offset = game.scene.rngOffset;
      const override = game.scene.rngSeedOverride;
      getRandomTwoPlayerTrainerPartners(TrainerType.PHOEBE, 2);
      expect(Phaser.Math.RND.state()).toBe(state);
      expect(game.scene.rngOffset).toBe(offset);
      expect(game.scene.rngSeedOverride).toBe(override);
    }, 182 << 8);
  });

  it("allows unavoidable duplicates for one-partner pools and handles empty requests", () => {
    expect(choose(115, TrainerType.GUZMA)).toEqual([TrainerType.PLUMERIA, TrainerType.PLUMERIA]);
    expect(choose(115, TrainerType.GUZMA, 0)).toEqual([]);
    expect(choose(115, -1 as TrainerType)).toEqual([]);
    expect(getRandomTwoPlayerTrainerPartner(-1 as TrainerType)).toBeUndefined();
  });

  it("keeps two-member admin pools distinct in three-player battles", () => {
    const pair = choose(115, TrainerType.MAXIE);
    expect(new Set(pair)).toEqual(new Set([TrainerType.TABITHA, TrainerType.COURTNEY]));
  });

  it("preserves already-saved partner identities when restoring a trainer", () => {
    game.scene.resetSeed(115);
    const trainer = new Trainer(TrainerType.ROCKET_BOSS_GIOVANNI_1, TrainerVariant.DEFAULT);
    const data = new TrainerData(JSON.parse(JSON.stringify(new TrainerData(trainer))));
    game.scene.resetSeed(165);
    const restored = data.toTrainer();
    expect(restored.partnerTrainerType).toBe(trainer.partnerTrainerType);
    expect(restored.partnerTrainerType2).toBe(trainer.partnerTrainerType2);
  });

  it.each([66, 114, 115, 164, 165, 182, 184, 186, 188, 190])(
    "keeps the fixed lead choice unchanged by multiplayer partners at wave %i", wave => {
      const fixed = game.scene.gameMode.getFixedBattle(wave)!;
      const selectLead = (multiplayer: boolean) => {
        game.scene.configureTwoPlayerMode(multiplayer, 6, false, multiplayer ? 3 : 1);
        game.scene.resetSeed(wave);
        let trainer!: Trainer;
        game.scene.executeWithSeedOffset(() => { trainer = fixed.getTrainer(); }, (fixed.seedOffsetWaveIndex || wave) << 8);
        return trainer.config.trainerType;
      };
      expect(selectLead(true)).toBe(selectLead(false));
    },
  );
});
