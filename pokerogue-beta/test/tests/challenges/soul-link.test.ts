import { copyChallenge, SoulLinkChallenge } from "#data/challenge";
import { modifierTypes } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { Button } from "#enums/buttons";
import { ChallengeCategory } from "#enums/challenge-category";
import { Challenges } from "#enums/challenges";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { Pokemon } from "#field/pokemon";
import { DestinyKnotModifier } from "#modifiers/modifier";
import type { ModifierTypeGenerator } from "#modifiers/modifier-type";
import { TheExpertPokemonBreederEncounter } from "#mystery-encounters/the-expert-pokemon-breeder-encounter";
import { FaintPhase } from "#phases/faint-phase";
import { MiningPhase } from "#phases/mining-phase";
import { PrivateRewardPhase } from "#phases/private-reward-phase";
import { SelectStarterPhase } from "#phases/select-starter-phase";
import { ModifierData } from "#system/modifier-data";
import { GameManager } from "#test/framework/game-manager";
import type { Starter } from "#types/save-data";
import type { GameChallengesUiHandler } from "#ui/challenges-select-ui-handler";
import { PartyOption, type PartyUiHandler, PartyUiMode } from "#ui/party-ui-handler";
import type { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import { createCloneBallCopy, getCloneBallHeldItems, keepCloneBallCopy } from "#utils/clone-ball";
import { withHeldItemSuppressionForecast } from "#utils/held-item-suppression";
import { canDepositBagItem } from "#utils/item-bag";
import { isModifierAllowedByItemSettings } from "#utils/item-settings-utils";
import { getModifierType } from "#utils/modifier-utils";
import { canSwapPlayerPokemon, swapPlayerPokemon } from "#utils/pokemon-trade";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { getSoulBondPartner, getSoulLinkThreadColor, isDestinyKnot, THREAD_COLORS } from "#utils/soul-bond";
import { assignSoulLinkStarterThreads, assignSoulLinkThread, canReleaseSoulLinkPokemon } from "#utils/soul-link";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Soul Link challenge", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(async () => {
    game = new GameManager(phaserGame);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    await game.runToTitle();
    game.scene.newBattle();
    game.scene.gameMode.setChallengeValue(Challenges.SOUL_LINK, 1);
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  function add(owner: 0 | 1 | 2 = 0) {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    game.scene.getPlayerParty(owner).push(pokemon);
    pokemon.calculateStats();
    pokemon.hp = pokemon.getMaxHp();
    return pokemon;
  }
  function start(counts: number[]) {
    if (counts.length > 1) {
      game.scene.configureTwoPlayerMode(true, 6, false, counts.length as 2 | 3);
    }
    counts.forEach((count, owner) => {
      for (let i = 0; i < count; i++) {
        add(owner as 0 | 1 | 2);
      }
    });
    return assignSoulLinkStarterThreads();
  }

  it("registers and restores the Nuzlocke setting without changing existing IDs", () => {
    const challenge = new SoulLinkChallenge();
    challenge.value = 1;
    expect(challenge.category).toBe(ChallengeCategory.NUZLOCKE);
    expect(copyChallenge(JSON.parse(JSON.stringify(challenge)))).toBeInstanceOf(SoulLinkChallenge);
    expect(copyChallenge(challenge).value).toBe(1);
    expect(Challenges.SINGLE_GENERATION_P3).toBe(18);
  });

  it.each([[2], [2, 2], [2, 2, 2], [6, 6, 6]].map(counts => ({ counts })))("pairs starter counts $counts", ({
    counts,
  }) => {
    expect(start(counts)).toBe(true);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      const party = game.scene.getPlayerParty(owner);
      expect(party.every(p => p.isAllowedInBattle())).toBe(true);
      for (const pokemon of party) {
        const partner = getSoulBondPartner(pokemon)!;
        expect(partner).toBeDefined();
        expect(getSoulBondPartner(partner)).toBe(pokemon);
        if (counts.length > 1) {
          expect(game.scene.getPlayerIndexForPokemon(partner)).not.toBe(owner);
        }
      }
    }
  });

  it("pairs both starters across two players", () => {
    expect(start([2, 2])).toBe(true);
    const first = game.scene.getPlayerParty(0);
    const second = game.scene.getPlayerParty(1);
    expect(getSoulBondPartner(first[0])).toBe(second[0]);
    expect(getSoulBondPartner(first[1])).toBe(second[1]);
    expect(getSoulLinkThreadColor(first[0])).not.toBe(getSoulLinkThreadColor(first[1]));
  });

  it("forms a triangle with two starters per player", () => {
    expect(start([2, 2, 2])).toBe(true);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      const partnerOwners = game.scene
        .getPlayerParty(owner)
        .map(pokemon => game.scene.getPlayerIndexForPokemon(getSoulBondPartner(pokemon)!));
      expect(partnerOwners.sort()).toEqual(game.scene.getActivePlayerIndexes().filter(other => other !== owner));
    }
  });

  it.each(
    [
      [2, 3],
      [3, 2],
      [2, 6],
      [6, 2],
      [3, 6],
      [6, 3],
      [3, 3],
      [2, 2, 3],
      [2, 3, 2],
      [3, 2, 2],
      [6, 2, 2],
      [2, 6, 2],
      [2, 2, 6],
      [6, 3, 2],
      [3, 2, 6],
      [2, 6, 3],
      [5, 4, 3],
      [6, 6, 5],
    ].map(counts => ({ counts })),
  )("maximizes cross-player bonds for uneven starter counts $counts", ({ counts }) => {
    expect(start(counts)).toBe(true);
    const owners = game.scene.getActivePlayerIndexes();
    const all = owners.flatMap(owner => game.scene.getPlayerParty(owner));
    const crossPlayerHolders = all.filter(pokemon => {
      const partner = getSoulBondPartner(pokemon);
      return partner && game.scene.getPlayerIndexForPokemon(partner) !== game.scene.getPlayerIndexForPokemon(pokemon);
    });
    const expectedPairs = Math.min(Math.floor(all.length / 2), all.length - Math.max(...counts));
    expect(crossPlayerHolders).toHaveLength(expectedPairs * 2);
    expect(all.filter(pokemon => !getSoulBondPartner(pokemon))).toHaveLength(all.length % 2);
    expect(all.every(pokemon => getSoulLinkThreadColor(pokemon) !== undefined)).toBe(true);
    for (const owner of owners) {
      expect(game.scene.getPlayerParty(owner).some(pokemon => pokemon.isAllowedInBattle())).toBe(true);
    }
    for (const color of THREAD_COLORS) {
      expect(all.filter(pokemon => getSoulLinkThreadColor(pokemon) === color).length).toBeLessThanOrEqual(2);
    }
  });

  it("keeps VS bonds within each player's party", () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3, undefined, true);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      for (let i = 0; i < 3; i++) {
        add(owner);
      }
    }
    expect(assignSoulLinkStarterThreads()).toBe(true);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      const [first, second, odd] = game.scene.getPlayerParty(owner);
      expect(getSoulBondPartner(first)).toBe(second);
      expect(getSoulBondPartner(odd)).toBeUndefined();
      expect(odd.isAllowedInBattle()).toBe(false);
    }
  });

  it("leaves only one odd starter unavailable and lets a capture complete its bond", () => {
    expect(start([3, 3, 3])).toBe(true);
    const all = game.scene.getActivePlayerIndexes().flatMap(owner => game.scene.getPlayerParty(owner));
    expect(all.filter(p => !p.isAllowedInBattle())).toHaveLength(1);
    const waiting = all.find(p => !p.isAllowedInBattle())!;
    const recruit = add(1);
    assignSoulLinkThread(recruit);
    expect(getSoulBondPartner(recruit)).toBe(waiting);
    expect(waiting.isAllowedInBattle()).toBe(true);
  });

  it.each([[1], [2, 1], [2, 2, 1]].map(counts => ({ counts })))("rejects starter counts $counts", ({ counts }) => {
    expect(start(counts)).toBe(false);
    expect(game.scene.getActivePlayerIndexes().flatMap(owner => game.scene.getPlayerModifiers(owner))).toHaveLength(0);
  });

  it("does not reroll starter threads or advance shared RNG on retry", () => {
    expect(start([3, 3])).toBe(true);
    const colors = () =>
      game.scene
        .getActivePlayerIndexes()
        .flatMap(owner => game.scene.getPlayerParty(owner).map(getSoulLinkThreadColor));
    const before = colors();
    const rng = Phaser.Math.RND.state();
    expect(assignSoulLinkStarterThreads()).toBe(true);
    expect(colors()).toEqual(before);
    expect(Phaser.Math.RND.state()).toBe(rng);
  });

  it("does not advance shared RNG on initial cross-player assignment", () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      add(owner);
      add(owner);
    }
    const rng = Phaser.Math.RND.state();
    expect(assignSoulLinkStarterThreads()).toBe(true);
    expect(Phaser.Math.RND.state()).toBe(rng);
  });

  it("requires both partners to be conscious, but not to have active item effects", () => {
    start([2]);
    const [a, b] = game.scene.getPlayerParty();
    b.hp = 0;
    expect(a.isAllowedInBattle()).toBe(false);
    b.hp = 1;
    expect(a.isAllowedInBattle()).toBe(true);
    withHeldItemSuppressionForecast(new Map([[a, true]]), () => {
      expect(getSoulBondPartner(a)).toBeUndefined();
      expect(a.isAllowedInBattle()).toBe(true);
    });
  });

  it("assigns captures only on recruitment and keeps replacement colours", async () => {
    start([3]);
    const [outgoing, partner, waiting] = game.scene.getPlayerParty();
    const color = getSoulLinkThreadColor(outgoing);
    const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PIKACHU), 20, TrainerSlot.NONE);
    expect(getSoulLinkThreadColor(enemy)).toBeUndefined();
    await game.scene.removePartyMemberModifiers(0, 0, true);
    game.scene.removePokemonFromPlayerParty(outgoing);
    const recruit = enemy.addToParty(PokeballType.POKEBALL, 0, 0, color)!;
    expect(getSoulBondPartner(recruit)).toBe(partner);
    expect(waiting.isAllowedInBattle()).toBe(false);
    expect(game.scene.getPlayerBag(0).some(isDestinyKnot)).toBe(false);
  });

  it("locks threads through save reconstruction and blocks removal and theft", () => {
    start([2]);
    const [pokemon, partner] = game.scene.getPlayerParty();
    const item = pokemon.getHeldItems().find(isDestinyKnot)!;
    expect(item.isTransferable).toBe(false);
    expect(canDepositBagItem(0, pokemon, item, 1)).toBe(false);
    const restored = new ModifierData(item, true).toModifier(DestinyKnotModifier) as DestinyKnotModifier;
    expect(restored.color).toBe(item.color);
    expect(restored.isTransferable).toBe(false);
    expect(pokemon.loseHeldItem(item)).toBe(false);
    expect(game.scene.canTransferHeldItemModifier(item, partner)).toBe(false);
  });

  it("hides thread and fusion rewards without preventing automatic assignment", () => {
    start([2]);
    expect(isModifierAllowedByItemSettings("DESTINY_KNOT")).toBe(false);
    expect(isModifierAllowedByItemSettings("DNA_SPLICERS")).toBe(false);
    const generator = getModifierType(modifierTypes.DESTINY_KNOT) as ModifierTypeGenerator;
    expect(generator.generateType(game.scene.getPlayerParty())).toBeNull();
    expect(game.scene.getPlayerParty()[0].getHeldItems().some(isDestinyKnot)).toBe(true);
  });

  it("blocks release of the last usable pair and frees a removed partner's colour", async () => {
    start([4]);
    const [a, b, c, d] = game.scene.getPlayerParty();
    expect(canReleaseSoulLinkPokemon(a)).toBe(true);
    await game.scene.removePartyMemberModifiers(0, 0, true);
    game.scene.removePokemonFromPlayerParty(a);
    expect(b.isAllowedInBattle()).toBe(false);
    expect(canReleaseSoulLinkPokemon(c)).toBe(false);
    expect(canReleaseSoulLinkPokemon(d)).toBe(false);
    const recruit = add();
    assignSoulLinkThread(recruit);
    expect(getSoulBondPartner(recruit)).toBe(b);
  });

  it("preserves bonds during co-op trades and rejects trades that strand a player", () => {
    start([2, 2]);
    const [a, b] = game.scene.getPlayerParty(0);
    const [c] = game.scene.getPlayerParty(1);
    expect(swapPlayerPokemon(0, a.id, 1, c.id)).toBe(true);
    expect(getSoulBondPartner(a)).toBe(c);
    expect(a.isAllowedInBattle()).toBe(true);
    const lone = add(1);
    assignSoulLinkThread(lone);
    c.hp = 0;
    expect(canSwapPlayerPokemon(0, b.id, 1, lone.id)).toBe(false);
  });

  it("gives clones a new assignment rather than copying a completed bond", async () => {
    start([2]);
    const source = game.scene.getPlayerParty()[0];
    const clone = createCloneBallCopy(source);
    const items = getCloneBallHeldItems(source);
    expect(items.some(isDestinyKnot)).toBe(false);
    await keepCloneBallCopy(clone, items, 0);
    expect(getSoulLinkThreadColor(clone)).not.toBe(getSoulLinkThreadColor(source));
    expect(clone.isAllowedInBattle()).toBe(false);
  });

  it("does not change ordinary threadless parties when disabled", () => {
    game.scene.gameMode.setChallengeValue(Challenges.SOUL_LINK, 0);
    const pokemon = add();
    assignSoulLinkThread(pokemon);
    expect(pokemon.getHeldItems()).toHaveLength(0);
    expect(pokemon.isAllowedInBattle()).toBe(true);
  });

  it("shows Soul Link in the Nuzlocke tab", () => {
    const handler = game.scene.ui.handlers[UiMode.CHALLENGE_SELECT] as GameChallengesUiHandler;
    handler.show([]);
    handler.processInput(Button.CYCLE_SHINY);
    handler.processInput(Button.CYCLE_SHINY);
    const rule = handler["getFilteredChallenges"]().find(c => c.id === Challenges.SOUL_LINK);
    expect(rule?.getName()).toBe("Soul Link");
    expect(rule?.getValue()).toBe("On");
    expect(rule?.getDescription()).toContain("at least two");
    handler.clear();
  });

  it("requires two starters in the UI without bypassing other challenge restrictions", () => {
    const handler = game.scene.ui.handlers[UiMode.STARTER_SELECT] as StarterSelectUiHandler;
    const starter: Starter = {
      speciesId: SpeciesId.EEVEE,
      formIndex: 0,
      abilityIndex: 0,
      shiny: false,
      variant: 0,
      passive: false,
      pokerus: false,
      nature: Nature.HARDY,
      ivs: [10, 10, 10, 10, 10, 10],
    };
    handler["starterSpecies"] = [getPokemonSpecies(SpeciesId.EEVEE)];
    handler["starters"] = [starter];
    expect(handler.isPartyValid()).toBe(false);
    handler["starterSpecies"].push(getPokemonSpecies(SpeciesId.PIKACHU));
    handler["starters"].push({ ...starter, speciesId: SpeciesId.PIKACHU });
    expect(handler.isPartyValid()).toBe(true);
    game.scene.gameMode.setChallengeValue(Challenges.SINGLE_TYPE_P1, PokemonType.FIRE + 1);
    expect(handler.isPartyValid()).toBe(false);
  });

  it("rejects invalid startup before creating a battle even when bypassing the UI", () => {
    add();
    const phase = new SelectStarterPhase();
    vi.spyOn(game.scene.ui, "setMode").mockResolvedValue();
    vi.spyOn(game.scene.ui, "showText").mockImplementation(() => {});
    const battle = vi.spyOn(game.scene, "newBattle");
    phase["beginBattle"]();
    expect(battle).not.toHaveBeenCalled();
  });

  it("pairs an eligible odd starter first when other challenges exclude the first two", () => {
    add();
    add();
    const legal = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 20);
    game.scene.getPlayerParty().push(legal);
    game.scene.gameMode.setChallengeValue(Challenges.SINGLE_TYPE_P1, PokemonType.FIRE + 1);
    expect(assignSoulLinkStarterThreads()).toBe(true);
    expect(legal.isAllowedInBattle()).toBe(true);
  });

  it("prioritizes challenge-eligible starters in cross-player pairs", () => {
    game.scene.configureTwoPlayerMode(true, 6, false, 3);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      add(owner);
      add(owner);
      const legal = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.CHARMANDER), 20);
      game.scene.getPlayerParty(owner).push(legal);
    }
    for (const challenge of [Challenges.SINGLE_TYPE_P1, Challenges.SINGLE_TYPE_P2, Challenges.SINGLE_TYPE_P3]) {
      game.scene.gameMode.setChallengeValue(challenge, PokemonType.FIRE + 1);
    }
    expect(assignSoulLinkStarterThreads()).toBe(true);
    for (const owner of game.scene.getActivePlayerIndexes()) {
      const legal = game.scene.getPlayerParty(owner)[2];
      expect(legal.isAllowedInBattle()).toBe(true);
      expect(game.scene.getPlayerIndexForPokemon(getSoulBondPartner(legal)!)).not.toBe(owner);
    }
  });

  it("passes the exact outgoing colour through the release menu for replacements", () => {
    start([3]);
    const [outgoing, partner] = game.scene.getPlayerParty();
    const color = getSoulLinkThreadColor(outgoing);
    const handler = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const callback = vi.fn();
    handler.show([
      PartyUiMode.RELEASE,
      0,
      callback,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { playerIndex: 0 },
    ]);
    vi.spyOn(handler, "showText").mockImplementation((_text, _delay, cb) => {
      cb?.();
    });
    handler.doRelease(0);
    expect(callback).toHaveBeenCalledWith(0, PartyOption.RELEASE, color);
    expect(partner.isAllowedInBattle()).toBe(false);
    const newPokemon = add();
    assignSoulLinkThread(newPokemon, callback.mock.calls[0][2]);
    expect(getSoulBondPartner(newPokemon)).toBe(partner);
    handler.clear();
  });

  it("blocks voluntary releases and explains an unavailable party selection", () => {
    start([3]);
    const [a, , spare] = game.scene.getPlayerParty();
    const handler = game.scene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    handler.show([
      PartyUiMode.CHECK,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { playerIndex: 0 },
    ]);
    vi.spyOn(handler, "showText").mockImplementation(() => {});
    handler.doRelease(0);
    expect(game.scene.getPlayerParty()).toContain(a);
    expect(handler["FilterChallengeLegal"](spare)).toContain("matching Thread");
    expect(handler["FilterChallengeLegal"](a)).toBeNull();
    handler.clear();
  });

  it("checks private reward release eligibility on commit, not just in the UI", async () => {
    start([2, 2]);
    const scene = game.scene;
    // With cross-player pairs, strand the other pair so this release would remove the last usable one.
    scene.getPlayerParty(0)[0].hp = 0;
    scene.privateTurnSelection = true;
    scene.twoPlayerLocalInputSeat = 0;
    for (const key of [
      "privateRewardsEnabled",
      "privateRewardProgressionEnabled",
      "privateRewardPartyActionsEnabled",
    ] as const) {
      vi.spyOn(scene.uiInputs, key, "get").mockReturnValue(true);
    }
    vi.spyOn(scene.uiInputs, "openPrivateRewards").mockImplementation(() => {});
    vi.spyOn(scene.ui, "showText").mockImplementation(() => {});
    const phase = new PrivateRewardPhase();
    vi.spyOn(phase, "end").mockImplementation(() => {});
    phase.start();
    phase.locked = false;
    const action = {
      kind: "release" as const,
      revision: phase["sessions"][0].revision,
      pokemonId: scene.getPlayerParty(0)[1].id,
    };
    expect(phase["validAction"](0, action)).toBe(false);
    await expect(phase["applyAction"](0, action)).rejects.toThrow("eligibility changed");
    expect(scene.getPlayerParty(0)).toHaveLength(2);
  });

  it("assigns fossil gifts and completes an unmatched bond", async () => {
    start([3]);
    const waiting = game.scene.getPlayerParty()[2];
    const phase = new MiningPhase(0);
    vi.spyOn(phase as any, "showMiningText").mockResolvedValue(undefined);
    vi.spyOn(phase as any, "updateCaughtDataForReward").mockResolvedValue(undefined);
    vi.spyOn(phase as any, "savePlayerSystemData").mockImplementation(() => {});
    const fossil = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.KABUTO), 20);
    await phase["addRewardPokemonToParty"](fossil);
    const recruit = game.scene.getPlayerParty().at(-1)!;
    expect(recruit.species.speciesId).toBe(SpeciesId.KABUTO);
    expect(getSoulBondPartner(recruit)).toBe(waiting);
  });

  it("blocks fusion at the core and excludes the isolated breeder duel", () => {
    start([2]);
    const [a, b] = game.scene.getPlayerParty();
    a.fuse(b);
    expect(a.isFusion()).toBe(false);
    expect(game.scene.getPlayerParty()).toHaveLength(2);
    expect(TheExpertPokemonBreederEncounter.disallowedChallenges).toContain(Challenges.SOUL_LINK);
  });

  it("does not consume battle RNG when assigning a new recruit", () => {
    start([2]);
    const pokemon = add();
    const before = Phaser.Math.RND.state();
    assignSoulLinkThread(pokemon);
    expect(Phaser.Math.RND.state()).toBe(before);
  });
});

describe("Soul Link battle outcomes", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });
  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.scene.configureTwoPlayerMode(false);
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.MAGIKARP)
      .enemyMoveset(MoveId.SPLASH)
      .moveset(MoveId.SPLASH)
      .startingHeldItems([])
      .enemyHeldItems([]);
  });
  afterEach(() => {
    game.scene.configureTwoPlayerMode(false);
  });

  it.each([false, true])("resolves a linked KO with Hardcore %s and leaves another pair usable", async hardcore => {
    await game.classicMode.startBattle(SpeciesId.BULBASAUR, SpeciesId.SQUIRTLE, SpeciesId.CHARMANDER, SpeciesId.EEVEE);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    game.scene.gameMode.setChallengeValue(Challenges.SOUL_LINK, 1);
    game.scene.gameMode.setChallengeValue(Challenges.HARDCORE, hardcore ? 1 : 0);
    expect(assignSoulLinkStarterThreads()).toBe(true);
    const [source, partner, spare] = game.scene.getPlayerParty();
    source.hp = 0;
    const manager = game.scene.phaseManager;
    manager.clearAllPhases();
    manager.pushPhase(new FaintPhase(source));
    manager.pushNew("TurnEndPhase");
    manager.shiftPhase();
    await game.phaseInterceptor.to("TurnEndPhase", false);
    expect(source.isFainted(true)).toBe(true);
    expect(partner.isFainted(true)).toBe(true);
    expect(spare.isAllowedInBattle()).toBe(true);
  });
});
