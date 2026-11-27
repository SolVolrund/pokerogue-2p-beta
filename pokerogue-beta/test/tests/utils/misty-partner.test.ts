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

describe("Misty CPU partner", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  const profile = getComputerPartnerProfile("misty");
  const pool = [
    SpeciesId.STARYU,
    SpeciesId.PSYDUCK,
    SpeciesId.WOOPER,
    SpeciesId.LAPRAS,
    SpeciesId.BUIZEL,
    SpeciesId.FEEBAS,
    SpeciesId.CHINCHOU,
    SpeciesId.SLOWPOKE,
    SpeciesId.SQUIRTLE,
    SpeciesId.GOLDEEN,
    SpeciesId.FRILLISH,
    SpeciesId.DUCKLETT,
    SpeciesId.TIRTOUGA,
    SpeciesId.SEEL,
    SpeciesId.MAGIKARP,
    SpeciesId.HORSEA,
    SpeciesId.POLIWAG,
  ];

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, true, 3);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.setComputerPartnerKey(1, "misty");
    game.scene.setComputerPartnerKey(2, "gardenia");
  });

  function addPokemon(speciesId: SpeciesId, owner: PlayerIndex = 1) {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(speciesId), 100);
    game.scene.getPlayerParty(owner).push(pokemon);
    return pokemon;
  }

  it("requires a Water clear, including past clears, rather than merely defeating Misty", () => {
    expect(game.scene.gameData.isComputerPartnerUnlocked("misty")).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GRASS = 1;
    expect(game.scene.gameData.isComputerPartnerUnlocked("misty")).toBe(false);
    expect(game.scene.gameData.unlockComputerPartner("misty")).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_WATER = 1;
    expect(game.scene.gameData.isComputerPartnerUnlocked("misty")).toBe(true);
  });

  it("uses the six standard team-building targets and a Timid Staryu Ace", () => {
    expect(profile.roles).toEqual(["ace", "special", "physical", "bulk", "speed", "balanced"]);
    expect(profile.starterSpeciesId).toBe(SpeciesId.STARYU);
    expect(profile.starterNature).toBe(Nature.TIMID);
    expect(profile.monotype).toBe(PokemonType.WATER);
    expect(profile.signatureMoves).toBeUndefined();
  });

  it("keeps the seventeen-species pool within the usual budget, always starting with Staryu", () => {
    expect(profile.startingStarters?.map(starter => starter.speciesId)).toEqual(pool);
    for (let roll = 0; roll < 12; roll++) {
      const starters = createComputerPartnerStarter(profile, undefined, 6, 1);
      expect(starters[0].speciesId).toBe(SpeciesId.STARYU);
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
    SpeciesId.PSYDUCK,
    SpeciesId.WOOPER,
  ])("starts with pre-evolution %i without forcing an evolution", speciesId => {
    const starters = createComputerPartnerStarter(
      {
        ...profile,
        startingStarters: profile.startingStarters!.filter(starter =>
          [SpeciesId.STARYU, speciesId].includes(starter.speciesId),
        ),
      },
      undefined,
      6,
      1,
    );
    expect(starters.map(starter => starter.speciesId)).toEqual([SpeciesId.STARYU, speciesId]);
    expect(starters[1].evolveAtJoin).not.toBe(true);
    expect(isComputerPartnerStarterAce(profile, starters[1], 1)).toBe(false);
  });

  it("accepts Water recruits and eligible pre-evolutions, but rejects unrelated Pokemon", () => {
    for (const speciesId of [...pool, SpeciesId.AZURILL]) {
      expect(isComputerPartnerCandidateAllowed(profile, getPokemonSpecies(speciesId), 1)).toBe(true);
    }
    for (const speciesId of [SpeciesId.ABRA, SpeciesId.HIPPOPOTAS]) {
      expect(isComputerPartnerCandidateAllowed(profile, getPokemonSpecies(speciesId), 1)).toBe(false);
    }
    const staryu = addPokemon(SpeciesId.STARYU);
    expect(getComputerPartnerReplacementScores(profile, [staryu], getPokemonSpecies(SpeciesId.ABRA))).toEqual([]);
  });

  it("keeps each trainer's restrictions independent and requires a usable Water Pokemon", () => {
    expect(addPokemon(SpeciesId.ABRA, 0).isAllowedInBattle()).toBe(true);
    const staryu = addPokemon(SpeciesId.STARYU);
    expect(staryu.isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.AZURILL).isAllowedInBattle()).toBe(false);
    expect(addPokemon(SpeciesId.BUDEW, 2).isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.STARYU, 2).isAllowedInBattle()).toBe(false);
    staryu.hp = 0;
    expect(game.scene.getPokemonAllowedInBattle(1)).toEqual([]);
    expect(game.scene.gameMode.hasChallenge(Challenges.SINGLE_TYPE)).toBe(false);
    expect(getChallengesForPlayer(1)).toEqual([]);
    expect(getChallengesForPlayer(1, true)).toHaveLength(1);
  });

  it.each([0, 1, 2] as const)("uses Misty's native-size sprite and type rules in CPU slot %i", playerIndex => {
    game.scene.computerPartnerPlayerIndexes = [0, 1, 2];
    game.scene.setComputerPartnerKey(playerIndex, "misty");
    expect(game.scene.getTrainerSprite(playerIndex)).toBe(PlayerTrainerSprite.MISTY);
    const setScale = vi.spyOn(game.scene.getPlayerTrainerBackSprite(playerIndex), "setScale");
    game.scene.getPlayerTrainerBackSprite(playerIndex);
    expect(setScale).toHaveBeenCalledWith(1);
    expect(getPlayerTrainerSpriteBackTextureKey(PlayerTrainerSprite.MISTY, true)).toBe("misty_back_pb");
    expect(getPlayerTrainerSpriteFrontTextureKey(PlayerTrainerSprite.MISTY)).toBe("misty");
    expect(addPokemon(SpeciesId.STARYU, playerIndex).isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.ABRA, playerIndex).isAllowedInBattle()).toBe(false);
  });

  it("saves Misty's unlock and candy progress separately from other trainers", () => {
    expect(isComputerPartnerKey("misty")).toBe(true);
    game.scene.gameData.achvUnlocks.MONO_WATER = 1;
    game.scene.gameData.addComputerPartnerStarterCandy("misty", SpeciesId.STARYU, 5);
    const copy = GameData.fromRawSystem(game.scene.gameData.getSystemSaveDataString(), false);
    expect(copy.isComputerPartnerUnlocked("misty")).toBe(true);
    expect(copy.getComputerPartnerStarterProgressEntry("misty", SpeciesId.STARYU).candyCount).toBe(5);
    expect(copy.getComputerPartnerStarterProgressEntry("gardenia", SpeciesId.STARYU).candyCount).toBe(0);
  });
});
