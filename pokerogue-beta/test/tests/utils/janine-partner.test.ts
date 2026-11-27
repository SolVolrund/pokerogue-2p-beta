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

describe("Janine CPU partner", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  const profile = getComputerPartnerProfile("janine");
  const pool = [
    SpeciesId.VENONAT,
    SpeciesId.ZUBAT,
    SpeciesId.KOFFING,
    SpeciesId.SPINARAK,
    SpeciesId.CROAGUNK,
    SpeciesId.SKORUPI,
    SpeciesId.TENTACOOL,
    SpeciesId.EKANS,
    SpeciesId.BUDEW,
    SpeciesId.NIDORAN_F,
    SpeciesId.NIDORAN_M,
  ];

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, true, 3);
    game.scene.gameMode = getGameMode(GameModes.CLASSIC);
    game.scene.setComputerPartnerKey(1, "janine");
    game.scene.setComputerPartnerKey(2, "gardenia");
  });

  function addPokemon(speciesId: SpeciesId, owner: PlayerIndex = 1) {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(speciesId), 100);
    game.scene.getPlayerParty(owner).push(pokemon);
    return pokemon;
  }

  it("requires a Poison clear, including past clears, rather than merely defeating Janine", () => {
    expect(game.scene.gameData.isComputerPartnerUnlocked("janine")).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GRASS = 1;
    expect(game.scene.gameData.isComputerPartnerUnlocked("janine")).toBe(false);
    expect(game.scene.gameData.unlockComputerPartner("janine")).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_POISON = 1;
    expect(game.scene.gameData.isComputerPartnerUnlocked("janine")).toBe(true);
  });

  it("uses the six standard team-building targets and a Timid Venonat Ace", () => {
    expect(profile.roles).toEqual(["ace", "special", "physical", "bulk", "speed", "balanced"]);
    expect(profile.starterSpeciesId).toBe(SpeciesId.VENONAT);
    expect(profile.starterNature).toBe(Nature.TIMID);
    expect(profile.monotype).toBe(PokemonType.POISON);
    expect(profile.signatureMoves).toBeUndefined();
  });

  it("keeps the eleven-species pool within the usual budget, always starting with Venonat", () => {
    expect(profile.startingStarters?.map(starter => starter.speciesId)).toEqual(pool);
    for (let roll = 0; roll < 12; roll++) {
      const starters = createComputerPartnerStarter(profile, undefined, 6, 1);
      expect(starters[0].speciesId).toBe(SpeciesId.VENONAT);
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
    SpeciesId.ZUBAT,
    SpeciesId.KOFFING,
  ])("starts with pre-evolution %i without forcing an evolution", speciesId => {
    const starters = createComputerPartnerStarter(
      {
        ...profile,
        startingStarters: profile.startingStarters!.filter(starter =>
          [SpeciesId.VENONAT, speciesId].includes(starter.speciesId),
        ),
      },
      undefined,
      6,
      1,
    );
    expect(starters.map(starter => starter.speciesId)).toEqual([SpeciesId.VENONAT, speciesId]);
    expect(starters[1].evolveAtJoin).not.toBe(true);
    expect(isComputerPartnerStarterAce(profile, starters[1], 1)).toBe(false);
  });

  it("accepts Poison recruits and eligible pre-evolutions, but rejects unrelated Pokemon", () => {
    for (const speciesId of [...pool, SpeciesId.WURMPLE]) {
      expect(isComputerPartnerCandidateAllowed(profile, getPokemonSpecies(speciesId), 1)).toBe(true);
    }
    for (const speciesId of [SpeciesId.ABRA, SpeciesId.HIPPOPOTAS]) {
      expect(isComputerPartnerCandidateAllowed(profile, getPokemonSpecies(speciesId), 1)).toBe(false);
    }
    const venonat = addPokemon(SpeciesId.VENONAT);
    expect(getComputerPartnerReplacementScores(profile, [venonat], getPokemonSpecies(SpeciesId.ABRA))).toEqual([]);
  });

  it("keeps each trainer's restrictions independent and requires a usable Poison Pokemon", () => {
    expect(addPokemon(SpeciesId.ABRA, 0).isAllowedInBattle()).toBe(true);
    const venonat = addPokemon(SpeciesId.VENONAT);
    expect(venonat.isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.WURMPLE).isAllowedInBattle()).toBe(false);
    expect(addPokemon(SpeciesId.BUDEW, 2).isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.VENONAT, 2).isAllowedInBattle()).toBe(false);
    venonat.hp = 0;
    expect(game.scene.getPokemonAllowedInBattle(1)).toEqual([]);
    expect(game.scene.gameMode.hasChallenge(Challenges.SINGLE_TYPE)).toBe(false);
    expect(getChallengesForPlayer(1)).toEqual([]);
    expect(getChallengesForPlayer(1, true)).toHaveLength(1);
  });

  it.each([0, 1, 2] as const)("uses Janine's native-size sprite and type rules in CPU slot %i", playerIndex => {
    game.scene.computerPartnerPlayerIndexes = [0, 1, 2];
    game.scene.setComputerPartnerKey(playerIndex, "janine");
    expect(game.scene.getTrainerSprite(playerIndex)).toBe(PlayerTrainerSprite.JANINE);
    const setScale = vi.spyOn(game.scene.getPlayerTrainerBackSprite(playerIndex), "setScale");
    game.scene.getPlayerTrainerBackSprite(playerIndex);
    expect(setScale).toHaveBeenCalledWith(1);
    expect(getPlayerTrainerSpriteBackTextureKey(PlayerTrainerSprite.JANINE, true)).toBe("janine_back_pb");
    expect(getPlayerTrainerSpriteFrontTextureKey(PlayerTrainerSprite.JANINE)).toBe("janine");
    expect(addPokemon(SpeciesId.VENONAT, playerIndex).isAllowedInBattle()).toBe(true);
    expect(addPokemon(SpeciesId.ABRA, playerIndex).isAllowedInBattle()).toBe(false);
  });

  it("saves Janine's unlock and candy progress separately from other trainers", () => {
    expect(isComputerPartnerKey("janine")).toBe(true);
    game.scene.gameData.achvUnlocks.MONO_POISON = 1;
    game.scene.gameData.addComputerPartnerStarterCandy("janine", SpeciesId.VENONAT, 5);
    const copy = GameData.fromRawSystem(game.scene.gameData.getSystemSaveDataString(), false);
    expect(copy.isComputerPartnerUnlocked("janine")).toBe(true);
    expect(copy.getComputerPartnerStarterProgressEntry("janine", SpeciesId.VENONAT).candyCount).toBe(5);
    expect(copy.getComputerPartnerStarterProgressEntry("gardenia", SpeciesId.VENONAT).candyCount).toBe(0);
  });
});
