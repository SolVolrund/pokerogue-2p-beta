import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { Battle } from "#app/battle";
import type { PlayerIndex } from "#app/battle-scene";
import { getGameMode } from "#app/game-mode";
import { allAbilities } from "#data/data-lists";
import { FusionOptions } from "#data/fusion-options";
import { CustomPokemonData } from "#data/pokemon-data";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { BattleEndPhase } from "#phases/battle-end-phase";
import { GameManager } from "#test/framework/game-manager";
import * as Common from "#utils/common";
import { queueGiftGiverRewards } from "#utils/gift-giver";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Gift Giver", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaser);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.currentBattle = new Battle(game.scene.gameMode, {
      waveIndex: 52,
      battleType: BattleType.WILD,
      double: false,
    });
    for (const owner of [0, 1, 2] as const) {
      game.scene.getPlayerParty(owner).push(game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.BULBASAUR), 35));
    }
  });

  function addHolder(owner: PlayerIndex) {
    const bird = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.DELIBIRD), 35);
    bird.customPokemonData.passive = AbilityId.GIFT_GIVER;
    bird.passive = true;
    game.scene.getPlayerParty(owner).push(bird);
    return bird;
  }

  it("retains the previous passive's numeric save slot", () => {
    expect(AbilityId.GIFT_GIVER).toBe(AbilityId.POLAR_WINDS + 1);
    expect(allAbilities[AbilityId.GIFT_GIVER].name).toBe("Gift Giver");
  });

  it.each([0, 4, 5, 99])("uses an exact 5%% threshold (roll=%s)", roll => {
    const bird = addHolder(1);
    const random = vi.spyOn(Common, "randSeedInt").mockReturnValue(roll);
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true });
    expect(random).toHaveBeenCalledExactlyOnceWith(100);
    expect(game.scene.currentBattle.giftGiverRewardOwners.has(1)).toBe(roll < 5);
  });

  it("does not stack extra holders, normal abilities, or repeated checks after a failed roll", () => {
    const first = addHolder(0);
    const second = addHolder(0);
    second.customPokemonData.ability = AbilityId.GIFT_GIVER;
    const random = vi.spyOn(Common, "randSeedInt").mockReturnValueOnce(99).mockReturnValue(0);
    for (const bird of [first, second, first]) applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true });
    expect(random).toHaveBeenCalledTimes(1);
    expect(game.scene.currentBattle.giftGiverRewardOwners.size).toBe(0);
  });

  it("requires victory, a living holder, and an enabled passive; ignores simulations and enemies", () => {
    const bird = addHolder(1);
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.DELIBIRD), 35, TrainerSlot.NONE);
    enemy.customPokemonData.passive = AbilityId.GIFT_GIVER;
    enemy.passive = true;
    const random = vi.spyOn(Common, "randSeedInt").mockReturnValue(0);
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: false });
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true, simulated: true });
    bird.hp = 0;
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true });
    bird.hp = bird.getMaxHp();
    bird.passive = false;
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true });
    applyAbAttrs("PostBattleAbAttr", { pokemon: enemy, victory: true });
    expect(random).not.toHaveBeenCalled();
    expect(game.scene.currentBattle.giftGiverCheckedOwners.size).toBe(0);
  });

  it("rolls deterministically per owner without advancing the shared RNG", () => {
    const birds = [addHolder(0), addHolder(1), addHolder(2)];
    const state = Phaser.Math.RND.state();
    birds.forEach(pokemon => applyAbAttrs("PostBattleAbAttr", { pokemon, victory: true }));
    const results = [...game.scene.currentBattle.giftGiverRewardOwners];
    expect(Phaser.Math.RND.state()).toBe(state);
    game.scene.currentBattle.giftGiverCheckedOwners.clear();
    game.scene.currentBattle.giftGiverRewardOwners.clear();
    birds.forEach(pokemon => applyAbAttrs("PostBattleAbAttr", { pokemon, victory: true }));
    expect([...game.scene.currentBattle.giftGiverRewardOwners]).toEqual(results);
    expect(Phaser.Math.RND.state()).toBe(state);
  });

  it.each(["body", "donor"] as const)("works when retained as a fusion's %s passive", source => {
    const bird = addHolder(0);
    bird.fusionSpecies = getPokemonSpecies(SpeciesId.BULBASAUR);
    bird.fusionOptions = new FusionOptions({ passiveSource: source, donorPassive: true });
    if (source === "donor") {
      bird.fusionCustomPokemonData = new CustomPokemonData({ passive: AbilityId.GIFT_GIVER });
      bird.customPokemonData.passive = AbilityId.BALL_FETCH;
    }
    vi.spyOn(Common, "randSeedInt").mockReturnValue(0);
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true });
    expect(game.scene.currentBattle.giftGiverRewardOwners.has(0)).toBe(true);
  });

  it.each([false, true])("rewards only successful owners and cannot queue twice (private=%s)", privateMode => {
    const birds = [addHolder(0), addHolder(1), addHolder(2)];
    game.scene.privateTurnSelection = privateMode;
    game.scene.twoPlayerLocalInputSeat = 0;
    vi.spyOn(game.scene.uiInputs, "privateRewardsEnabled", "get").mockReturnValue(true);
    vi.spyOn(Common, "randSeedInt").mockReturnValueOnce(0).mockReturnValueOnce(99).mockReturnValueOnce(4);
    const queued = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    birds.forEach(pokemon => applyAbAttrs("PostBattleAbAttr", { pokemon, victory: true }));
    queueGiftGiverRewards();
    const rewards = queued.mock.calls.filter(call => ["PrivateRewardPhase", "SelectModifierPhase"].includes(call[0]));
    if (privateMode) {
      expect(rewards).toHaveLength(1);
      const settings = (rewards[0][4] as { settings: Record<string, unknown> }).settings;
      expect(Object.keys(settings)).toEqual(["0", "2"]);
      expect(settings["0"]).not.toHaveProperty("offerJingleBell");
    } else {
      expect(rewards).toHaveLength(2);
      expect(rewards.map(call => call[5])).toEqual([0, 2]);
    }
    const count = queued.mock.calls.length;
    queueGiftGiverRewards();
    birds.forEach(pokemon => applyAbAttrs("PostBattleAbAttr", { pokemon, victory: true }));
    queueGiftGiverRewards();
    expect(queued).toHaveBeenCalledTimes(count);
  });

  it("does not offer rewards after game over", () => {
    const bird = addHolder(0);
    game.scene.phaseManager.unshiftNew("GameOverPhase", true);
    const random = vi.spyOn(Common, "randSeedInt").mockReturnValue(0);
    applyAbAttrs("PostBattleAbAttr", { pokemon: bird, victory: true });
    expect(random).not.toHaveBeenCalled();
  });
});

describe("Gift Giver battle integration", () => {
  let phaser: Phaser.Game;
  beforeAll(() => {
    phaser = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  it.each([false, true])("checks an unfainted bench holder only after victory (victory=%s)", async victory => {
    const game = new GameManager(phaser);
    game.override
      .battleStyle("single")
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .ability(AbilityId.BALL_FETCH)
      .moveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR, SpeciesId.DELIBIRD);
    const bird = game.scene.getPlayerParty()[1];
    bird.customPokemonData.passive = AbilityId.GIFT_GIVER;
    bird.passive = true;
    expect(bird.isOnField()).toBe(false);
    vi.spyOn(Common, "randSeedInt").mockReturnValue(0);
    const queued = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    vi.spyOn(BattleEndPhase.prototype, "end").mockImplementation(() => {});
    new BattleEndPhase(victory).start();
    const rewards = queued.mock.calls.filter(
      call =>
        call[0] === "SelectModifierPhase"
        && (call[3] as { rewardSeedOffset?: number } | undefined)?.rewardSeedOffset === 600000,
    );
    expect(rewards).toHaveLength(victory ? 1 : 0);
    if (victory) expect(rewards[0][5]).toBe(0);
  });
});
