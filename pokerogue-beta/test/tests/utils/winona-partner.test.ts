import type { PlayerIndex } from "#app/battle-scene";
import { getGameMode } from "#app/game-mode";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { Challenges } from "#enums/challenges";
import { GameModes } from "#enums/game-modes";
import { Nature } from "#enums/nature";
import {
  getPlayerTrainerSpriteBackTextureKey,
  getPlayerTrainerSpriteFrontTextureKey,
  PlayerTrainerSprite,
} from "#enums/player-trainer-sprite";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import { getChallengesForPlayer } from "#utils/challenge-utils";
import {
  createComputerPartnerStarter,
  getComputerPartnerProfile,
  getComputerPartnerReplacementScores,
  isComputerPartnerCandidateAllowed,
  isComputerPartnerKey,
  isComputerPartnerStarterAce,
} from "#utils/computer-partner-profile";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Winona CPU partner", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  const profile = getComputerPartnerProfile("winona");
  const pool = [
    SpeciesId.SWABLU,
    SpeciesId.TAILLOW,
    SpeciesId.WINGULL,
    SpeciesId.SKARMORY,
    SpeciesId.TROPIUS,
    SpeciesId.HOOTHOOT,
    SpeciesId.MURKROW,
    SpeciesId.SIGILYPH,
    SpeciesId.RAYQUAZA,
  ];

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, true, 3);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.setComputerPartnerKey(1, "winona");
    game.scene.setComputerPartnerKey(2, "gardenia");
  });

  function addPokemon(speciesId: SpeciesId, owner: PlayerIndex = 1) {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(speciesId), 100);
    game.scene.getPlayerParty(owner).push(pokemon);
    return pokemon;
  }

  it("requires a Flying clear, including past clears, rather than merely defeating Winona", () => {
    expect(game.scene.gameData.isComputerPartnerUnlocked("winona")).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GRASS = 1;
    expect(game.scene.gameData.isComputerPartnerUnlocked("winona")).toBe(false);
    expect(game.scene.gameData.unlockComputerPartner("winona")).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_FLYING = 1;
    expect(game.scene.gameData.isComputerPartnerUnlocked("winona")).toBe(true);
  });

  it("uses the six standard team-building targets and an Adamant Swablu Ace", () => {
    expect(profile.roles).toEqual(["ace", "special", "physical", "bulk", "speed", "balanced"]);
    expect(profile.starterSpeciesId).toBe(SpeciesId.SWABLU);
    expect(profile.starterNature).toBe(Nature.ADAMANT);
    expect(profile.monotype).toBe(PokemonType.FLYING);
    expect(profile.signatureMoves).toBeUndefined();
  });

  it("keeps the nine-species pool within the usual budget, always starting with Swablu", () => {
    expect(profile.startingStarters?.map(starter => starter.speciesId)).toEqual(pool);
    for (let roll = 0; roll < 12; roll++) {
      const starters = createComputerPartnerStarter(profile, undefined, 6, 1);
      expect(starters[0].speciesId).toBe(SpeciesId.SWABLU);
      expect(starters.length).toBeGreaterThan(1);
      expect(starters.length).toBeLessThanOrEqual(6);
      expect(starters.every(starter => pool.includes(starter.speciesId))).toBe(true);
      expect(starters.map((starter, index) => isComputerPartnerStarterAce(profile, starter, index))).toEqual(
        starters.map((_, index) => index === 0),
      );
      const cost = starters.reduce(
        (sum, starter) =>
          sum + speciesDataRegistry.getStarterCost(getPokemonSpecies(starter.speciesId).getRootSpeciesId(true)),
        0,
      );
      expect(cost).toBeLessThanOrEqual(10);
    }
  });

  it.each([
    SpeciesId.TAILLOW,
    SpeciesId.WINGULL,
  ])("starts with pre-evolution %i without forcing an evolution", speciesId => {
    const starters = createComputerPartnerStarter(
      {
        ...profile,
        startingStarters: profile.startingStarters!.filter(starter =>
          [SpeciesId.SWABLU, speciesId].includes(starter.speciesId),
        ),
      },
      undefined,
      6,
      1,
    );
    expect(starters.map(starter => starter.speciesId)).toEqual([SpeciesId.SWABLU, speciesId]);
    expect(starters[1].evolveAtJoin).not.toBe(true);
    expect(isComputerPartnerStarterAce(profile, starters[1], 1)).toBe(false);
  });

  it("accepts Flying recruits and eligible pre-evolutions, but rejects unrelated Pokemon", () => {
    for (const speciesId of [...pool, SpeciesId.BAGON]) {
      expect(isComputerPartnerCandidateAllowed(profile, getPokemonSpecies(speciesId), 1)).toBe(true);
    }
    for (const speciesId of [SpeciesId.ABRA, SpeciesId.HIPPOPOTAS]) {
      expect(isComputerPartnerCandidateAllowed(profile, getPokemonSpecies(speciesId), 1)).toBe(false);
    }
    const swablu = addPokemon(SpeciesId.SWABLU);
    expect(getComputerPartnerReplacementScores(profile, [swablu], getPokemonSpecies(SpeciesId.ABRA))).toEqual([]);
  });

  it("keeps each trainer's restrictions independent and requires a usable Flying Pokemon", () => {
    expect(addPokemon(SpeciesId.ABRA, 0).isAllowedInBattle()).toBe(true);
    const swablu = addPokemon(SpeciesId.SWABLU);
    expect(swablu.isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.BAGON).isAllowedInBattle()).toBe(false);
    expect(addPokemon(SpeciesId.BUDEW, 2).isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.SWABLU, 2).isAllowedInBattle()).toBe(false);
    swablu.hp = 0;
    expect(game.scene.getPokemonAllowedInBattle(1)).toEqual([]);
    expect(game.scene.gameMode.hasChallenge(Challenges.SINGLE_TYPE)).toBe(false);
    expect(getChallengesForPlayer(1)).toEqual([]);
    expect(getChallengesForPlayer(1, true)).toHaveLength(1);
  });

  it.each([0, 1, 2] as const)("uses Winona's native-size sprite and type rules in CPU slot %i", playerIndex => {
    game.scene.computerPartnerPlayerIndexes = [0, 1, 2];
    game.scene.setComputerPartnerKey(playerIndex, "winona");
    expect(game.scene.getTrainerSprite(playerIndex)).toBe(PlayerTrainerSprite.WINONA);
    const setScale = vi.spyOn(game.scene.getPlayerTrainerBackSprite(playerIndex), "setScale");
    game.scene.getPlayerTrainerBackSprite(playerIndex);
    expect(setScale).toHaveBeenCalledWith(1);
    expect(getPlayerTrainerSpriteBackTextureKey(PlayerTrainerSprite.WINONA, true)).toBe("winona_back_pb");
    expect(getPlayerTrainerSpriteFrontTextureKey(PlayerTrainerSprite.WINONA)).toBe("winona");
    expect(addPokemon(SpeciesId.SWABLU, playerIndex).isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.ABRA, playerIndex).isAllowedInBattle()).toBe(false);
  });

  it("saves Winona's unlock and candy progress separately from other trainers", () => {
    expect(isComputerPartnerKey("winona")).toBe(true);
    game.scene.gameData.achvUnlocks.MONO_FLYING = 1;
    game.scene.gameData.addComputerPartnerStarterCandy("winona", SpeciesId.SWABLU, 5);
    const copy = GameData.fromRawSystem(game.scene.gameData.getSystemSaveDataString(), false);
    expect(copy.isComputerPartnerUnlocked("winona")).toBe(true);
    expect(copy.getComputerPartnerStarterProgressEntry("winona", SpeciesId.SWABLU).candyCount).toBe(5);
    expect(copy.getComputerPartnerStarterProgressEntry("gardenia", SpeciesId.SWABLU).candyCount).toBe(0);
  });
});
