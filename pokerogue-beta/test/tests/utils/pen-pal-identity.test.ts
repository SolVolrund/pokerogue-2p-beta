import type { PlayerIndex } from "#app/battle-scene";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { modifierTypes } from "#data/data-lists";
import { FusionOptions } from "#data/fusion-options";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { Pokemon } from "#field/pokemon";
import { FusePokemonModifier, PenPalLetterModifier, type PokemonHeldItemModifier, type PokemonLevelIncrementModifier } from "#modifiers/modifier";
import { PenPalLetterModifierType } from "#modifiers/modifier-type";
import { WeirdDreamEncounter } from "#mystery-encounters/weird-dream-encounter";
import { EvolutionPhase } from "#phases/evolution-phase";
import { PenPalRevealPhase } from "#phases/pen-pal-reveal-phase";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { createCloneBallCopy, getCloneBallHeldItems, keepCloneBallCopy } from "#utils/clone-ball";
import { canRevealPenPalMew, canTransformPenPalMew, hasPenPalBinding, queuePenPalReveals, readPenPalIdentity } from "#utils/pen-pal-identity";
import { StatusEffect } from "#enums/status-effect";
import { swapPlayerPokemon } from "#utils/pokemon-trade";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { getModifierType } from "#utils/modifier-utils";
import { rewardFusionChoices, validRewardFusion } from "#utils/private-reward-fusion";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pen-pal identity and reveal", () => {
  let phaser: Phaser.Game;
  let game: GameManager;
  beforeAll(() => { phaser = new Phaser.Game({ type: Phaser.HEADLESS }); });
  beforeEach(async () => {
    game = new GameManager(phaser);
    vi.spyOn(Pokemon.prototype, "loadAssets").mockResolvedValue();
    vi.spyOn(Pokemon.prototype, "playAnim").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "refreshAccessoryOutfitSprites").mockImplementation(() => {});
    vi.spyOn(Pokemon.prototype, "updateInfo").mockResolvedValue();
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(true, 6, false, 2);
    game.scene.newBattle();
  });
  afterEach(() => { game.scene.configureTwoPlayerMode(false); });

  function addPokemon(owner: PlayerIndex = 0, species = SpeciesId.PICHU) {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(species), 30, 0, 0, undefined, false);
    game.scene.getPlayerParty(owner).push(pokemon);
    pokemon.penPal = { student: "Oliver", hiddenMew: true };
    pokemon.tryPopulateMoveset([MoveId.SPLASH, MoveId.TACKLE, MoveId.THUNDER_WAVE, MoveId.RETURN], true);
    return pokemon;
  }

  async function addItems(pokemon: ReturnType<typeof addPokemon>, owner: PlayerIndex = 0) {
    const type = new PenPalLetterModifierType("Oliver");
    type.id = "PEN_PAL_LETTER";
    const letter = new PenPalLetterModifier(type, pokemon.id, "Oliver", {
      category: "premium", typeId: "LEFTOVERS", victories: 7,
    });
    const gift = getModifierType(modifierTypes.LEFTOVERS).newModifier(pokemon) as PokemonHeldItemModifier;
    gift.penPalGift = "Oliver";
    gift.isTransferable = false;
    const normal = getModifierType(modifierTypes.SHELL_BELL).newModifier(pokemon) as PokemonHeldItemModifier;
    for (const item of [letter, gift, normal]) await game.scene.addModifier(item, true, false, false, true, undefined, owner);
    return { letter, gift, normal };
  }

  it("round-trips identity, reveal provenance, letter progress and bound gifts in a session save", async () => {
    const pokemon = addPokemon();
    pokemon.penPal!.revealed = true;
    pokemon.penPalMewNoDex = true;
    const { letter, gift } = await addItems(pokemon);
    const data = new PokemonData(JSON.parse(JSON.stringify(new PokemonData(pokemon))));
    expect(data.penPal).toEqual(pokemon.penPal);
    expect(data.penPal).not.toBe(pokemon.penPal);
    const restored = data.toPokemon();
    expect(restored.penPal).toEqual(pokemon.penPal);
    expect(restored.penPal).not.toBe(data.penPal);
    expect(restored.penPalMewNoDex).toBe(true);
    const save = JSON.stringify(game.scene.gameData.getSessionSaveData());
    await game.scene.gameData.loadSessionSnapshot(save);
    const loaded = game.scene.getPlayerParty(0).find(p => p.id === pokemon.id)!;
    expect(loaded.penPal).toEqual(pokemon.penPal);
    expect(loaded.penPalMewNoDex).toBe(true);
    expect(loaded.getHeldItems().find(m => m instanceof PenPalLetterModifier)).toMatchObject({
      student: letter.student, delivery: letter.delivery,
    });
    expect(loaded.getHeldItems().some(m => m.penPalGift === gift.penPalGift)).toBe(true);
  });

  it("accepts old saves without identity and ignores malformed identity data", () => {
    expect(readPenPalIdentity(undefined)).toBeUndefined();
    expect(readPenPalIdentity({ student: "Oliver", hiddenMew: "true" })).toBeUndefined();
    const source = addPokemon();
    source.penPal = undefined;
    expect(new PokemonData(JSON.parse(JSON.stringify(new PokemonData(source)))).toPokemon().penPal).toBeUndefined();
  });

  it("trades the original identity, letter and gifts, while clones receive none of them", async () => {
    const original = addPokemon(0);
    const other = addPokemon(1, SpeciesId.BULBASAUR);
    other.penPal = undefined;
    const identity = original.penPal;
    const { letter, gift, normal } = await addItems(original);
    expect(swapPlayerPokemon(0, original.id, 1, other.id)).toBe(true);
    expect(game.scene.getPlayerParty(1)[0]).toBe(original);
    expect(original.penPal).toBe(identity);
    expect(game.scene.getPlayerModifiers(1)).toEqual(expect.arrayContaining([letter, gift, normal]));
    const clone = createCloneBallCopy(original);
    const items = getCloneBallHeldItems(original);
    expect(clone.id).not.toBe(original.id);
    expect(clone.penPal).toBeUndefined();
    expect(items).toHaveLength(1);
    expect(items[0].type.id).toBe(normal.type.id);
    expect(items[0]).not.toBe(normal);
    expect(original.penPal).toBe(identity);
    expect(letter.delivery?.victories).toBe(7);
  });

  it.each(["body", "donor"] as const)("rejects a pen pal on the %s side of every fusion entry point", side => {
    const body = addPokemon();
    const donor = addPokemon(0, SpeciesId.BULBASAUR);
    (side === "body" ? donor : body).penPal = undefined;
    const type = modifierTypes.DNA_SPLICERS();
    const item = new FusePokemonModifier(type, body.id, donor.id);
    const party = game.scene.getPlayerParty(0).slice();
    expect(item.shouldApply(body, donor)).toBe(false);
    expect(item.apply(body, donor)).toBe(false);
    expect(validRewardFusion(body, donor, rewardFusionChoices(new FusionOptions()))).toBe(false);
    body.fuse(donor);
    expect(body.isFusion()).toBe(false);
    expect(game.scene.getPlayerParty(0)).toEqual(party);
  });

  it("does not reveal inline, queues once and rechecks eligibility at execution", async () => {
    const pokemon = addPokemon();
    pokemon.friendship = 254;
    pokemon.addFriendship(1);
    expect(pokemon.species.speciesId).toBe(SpeciesId.PICHU);
    expect(game.scene.phaseManager.hasPhaseOfType("PenPalRevealPhase")).toBe(false);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    queuePenPalReveals();
    queuePenPalReveals();
    expect(queue.mock.calls.filter(([phase]) => phase === "PenPalRevealPhase")).toHaveLength(1);
    pokemon.friendship = 254;
    const phase = new PenPalRevealPhase(pokemon);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    await phase.start();
    expect(pokemon.penPal?.revealed).not.toBe(true);
    expect(pokemon.species.speciesId).toBe(SpeciesId.PICHU);
  });

  it("can evolve a 250-friendship Azurill with a candy before revealing as Mew at 255", async () => {
    const pokemon = addPokemon(0, SpeciesId.AZURILL);
    pokemon.level = 13;
    pokemon.friendship = 250;
    const identity = pokemon.penPal;
    const { letter } = await addItems(pokemon);
    const candy = getModifierType(modifierTypes.RARE_CANDY).newModifier(pokemon) as PokemonLevelIncrementModifier;
    expect(candy.apply(pokemon)).toBe(true);
    expect(pokemon.level).toBe(14);
    expect(pokemon.friendship).toBe(250);
    expect(canRevealPenPalMew(pokemon)).toBe(false);
    const evolution = pokemon.getEvolution()!;
    expect(evolution.speciesId).toBe(SpeciesId.MARILL);
    await pokemon.evolve(evolution, pokemon.species);
    expect(pokemon.species.speciesId).toBe(SpeciesId.MARILL);
    expect(pokemon.penPal).toBe(identity);
    expect(pokemon.getHeldItems()).toContain(letter);
    pokemon.addFriendship(3);
    expect(pokemon.friendship).toBe(253);
    expect(canRevealPenPalMew(pokemon)).toBe(false);
    pokemon.addFriendship(3);
    expect(pokemon.friendship).toBe(255);
    expect(await pokemon.revealPenPalMew()).toBe(true);
    expect(pokemon.species.speciesId).toBe(SpeciesId.MEW);
    expect(pokemon.getHeldItems()).toContain(letter);
  });

  it("keeps Nincada's identity and letter on the original while Shedinja receives only ordinary items", async () => {
    const pokemon = addPokemon(0, SpeciesId.NINCADA);
    const identity = pokemon.penPal;
    const { letter, gift, normal } = await addItems(pokemon);
    game.scene.getPlayerPokeballCounts(0)[PokeballType.POKEBALL] = 1;
    const evolution = speciesDataRegistry.getEvolutions(SpeciesId.NINCADA)[0];
    await pokemon.evolve(evolution, pokemon.species);
    const shedinja = game.scene.getPlayerParty(0).find(p => p.species.speciesId === SpeciesId.SHEDINJA)!;
    expect(shedinja).toBeDefined();
    expect(shedinja.penPal).toBeUndefined();
    expect(shedinja.getHeldItems()).toHaveLength(1);
    expect(shedinja.getHeldItems()[0].type.id).toBe(normal.type.id);
    expect(pokemon.penPal).toBe(identity);
    expect(pokemon.getHeldItems()).toEqual(expect.arrayContaining([letter, gift]));
  });

  it.each(["body", "donor"] as const)("blocks Dex-ineligible Mew copies as fusion %s without an identity", side => {
    const body = addPokemon();
    const donor = addPokemon(0, SpeciesId.MEW);
    body.penPal = donor.penPal = undefined;
    (side === "body" ? body : donor).penPalMewNoDex = true;
    const item = new FusePokemonModifier(modifierTypes.DNA_SPLICERS(), body.id, donor.id);
    expect(item.shouldApply(body, donor)).toBe(false);
    expect(item.apply(body, donor)).toBe(false);
    expect(validRewardFusion(body, donor, rewardFusionChoices(new FusionOptions()))).toBe(false);
    body.fuse(donor);
    expect(body.isFusion()).toBe(false);
    expect(game.scene.getPlayerParty(0)).toEqual([body, donor]);
  });

  it("reveals once, preserves personal data, clears disguise overrides, offers YES and never unlocks Mew", async () => {
    const pokemon = addPokemon();
    const { letter, gift } = await addItems(pokemon);
    pokemon.friendship = 255;
    pokemon.nickname = "Postcard";
    pokemon.nature = Nature.MODEST;
    pokemon.shiny = true;
    pokemon.abilityIndex = 2;
    pokemon.customPokemonData.ability = AbilityId.STATIC;
    pokemon.customPokemonData.passive = AbilityId.HUGE_POWER;
    pokemon.summonData.ability = AbilityId.STATIC;
    const moves = pokemon.moveset;
    const ivs = pokemon.ivs.slice();
    const data = game.scene.getPlayerGameData(0);
    const dex = structuredClone(data.dexData[SpeciesId.MEW]);
    const starter = structuredClone(data.starterData[SpeciesId.MEW]);
    const seen = vi.spyOn(data, "setPokemonSeen");
    const caught = vi.spyOn(data, "setPokemonCaught");
    const pendingEvolution = new EvolutionPhase(pokemon, speciesDataRegistry.getEvolutions(SpeciesId.PICHU)[0], 29);
    const phase = new PenPalRevealPhase(pokemon);
    vi.spyOn(phase, "end").mockImplementation(() => {});
    vi.spyOn(game.scene.ui, "showTextPromise").mockResolvedValue();
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    await phase["applyTransformation"]();
    phase["queuePostTransformation"]();
    expect(pokemon.species.speciesId).toBe(SpeciesId.MEW);
    expect(pokemon.penPal?.revealed).toBe(true);
    expect(pokemon.penPalMewNoDex).toBe(true);
    expect(pokemon.nickname).toBe("Postcard");
    expect(pokemon.level).toBe(30);
    expect(pokemon.ivs).toEqual(ivs);
    expect(pokemon.getNature()).toBe(Nature.MODEST);
    expect(pokemon.shiny).toBe(true);
    expect(pokemon.moveset).toBe(moves);
    expect(pokemon.getAbility().id).toBe(getPokemonSpecies(SpeciesId.MEW).getAbility(0));
    expect(pokemon.customPokemonData.passive).toBe(-1);
    expect(pokemon.getHeldItems()).toEqual(expect.arrayContaining([letter, gift]));
    expect(queue).toHaveBeenCalledWith("LearnMovePhase", 0, MoveId.YES, undefined, -1, 0);
    expect(seen).not.toHaveBeenCalled();
    expect(caught).not.toHaveBeenCalled();
    expect(pendingEvolution.validate()).toBe(false);
    expect(await pokemon.revealPenPalMew()).toBe(false);
    expect(canRevealPenPalMew(pokemon)).toBe(false);
    data.setPokemonSeen(pokemon);
    expect(await data.setPokemonCaught(pokemon)).toBe(false);
    expect(data.dexData[SpeciesId.MEW]).toEqual(dex);
    expect(data.starterData[SpeciesId.MEW]).toEqual(starter);
  });

  it("uses independent evolution previews and the requested reveal dialogue", async () => {
    const pokemon = addPokemon();
    pokemon.friendship = 255;
    const phase = new PenPalRevealPhase(pokemon);
    const before = JSON.stringify(new PokemonData(pokemon));
    const preview = await phase["getTransformationPreview"]();
    expect(preview.species.speciesId).toBe(SpeciesId.MEW);
    expect(JSON.stringify(new PokemonData(pokemon))).toBe(before);
    expect(phase).toBeInstanceOf(EvolutionPhase);
    expect(phase["canCancel"]).toBe(false);
    phase["preEvolvedPokemonName"] = "Pichu";
    expect(phase["getIntroText"]()).toBe("What?\nPichu is... evolving?");
    expect(phase["getCompletionText"](preview)).toBe("Congratulations...?\nYour Pichu became... Mew?!$It was Mew in disguise all along!");
    preview.destroy();
  });

  it("returns to the latest evolved disguise and retains the unlocked switch below 255 friendship", async () => {
    const p = addPokemon(0, SpeciesId.AZURILL);
    p.friendship = 255;
    await p.revealPenPalMew();
    expect(canTransformPenPalMew(p)).toBe(true);
    await p.changePenPalForm(false);
    expect(p.species.speciesId).toBe(SpeciesId.AZURILL);
    const evolution = p.getEvolution()!;
    expect(new EvolutionPhase(p, evolution, 29).validate()).toBe(true);
    await p.evolve(evolution, p.species);
    expect(p.species.speciesId).toBe(SpeciesId.MARILL);
    p.friendship = 200;
    expect(canRevealPenPalMew(p)).toBe(true);
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    queuePenPalReveals();
    expect(queue).not.toHaveBeenCalledWith("PenPalRevealPhase", p);
    const phase = new PenPalRevealPhase(p);
    await phase["applyTransformation"]();
    phase["queuePostTransformation"]();
    expect(queue.mock.calls.some(([name]) => name === "LearnMovePhase")).toBe(false);
    await p.changePenPalForm(false);
    expect(p.species.speciesId).toBe(SpeciesId.MARILL);
  });

  it("round-trips both forms without healing, refilling PP, removing status or rolling back upgrades", async () => {
    const p = addPokemon();
    p.friendship = 255;
    p.customPokemonData.ability = AbilityId.STATIC;
    p.calculateStats();
    p.hp = Math.floor(p.getMaxHp() / 2);
    p.trySetStatus(StatusEffect.POISON);
    const status = p.status;
    const move = p.getMoveset()[0];
    move.ppUsed = 3;
    const hpRatio = p.hp / p.getMaxHp();
    await p.revealPenPalMew();
    const saved = new PokemonData(JSON.parse(JSON.stringify(new PokemonData(p)))).toPokemon();
    expect(saved.penPal?.disguise?.speciesId).toBe(SpeciesId.PICHU);
    expect(saved.penPal?.disguise).not.toBe(p.penPal?.disguise);
    p.customPokemonData.nature = Nature.TIMID;
    p.customPokemonData.alphBaseStatBoosts[0] = 10;
    await p.changePenPalForm(false);
    expect(p.getAbility().id).toBe(AbilityId.STATIC);
    expect(p.getNature()).toBe(Nature.TIMID);
    expect(p.customPokemonData.alphBaseStatBoosts[0]).toBe(10);
    expect(p.status).toBe(status);
    expect(p.getMoveset()[0]).toBe(move);
    expect(move.ppUsed).toBe(3);
    expect(p.hp / p.getMaxHp()).toBeLessThanOrEqual(hpRatio);
    p.hp = 0;
    await p.revealPenPalMew();
    expect(p.hp).toBe(0);
    await p.changePenPalForm(false);
    expect(p.hp).toBe(0);
  });

  it("does not invent a disguise for Mew saved by the old one-way reveal", () => {
    const p = addPokemon(0, SpeciesId.MEW);
    p.penPal!.revealed = true;
    expect(canTransformPenPalMew(p)).toBe(false);
  });

  it("keeps private animation presentation separate from committed game state", async () => {
    const p = addPokemon();
    p.friendship = 255;
    const complete = vi.fn();
    const phase = new PenPalRevealPhase(p, false, true, complete);
    const claim = vi.spyOn(game.scene, "waitForPlayerInput");
    phase["claimInput"]();
    expect(claim).not.toHaveBeenCalled();
    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    const shift = vi.spyOn(game.scene.phaseManager, "shiftPhase");
    await phase["applyTransformation"]();
    phase["queuePostTransformation"]();
    phase.end();
    expect(p.species.speciesId).toBe(SpeciesId.PICHU);
    expect(complete).toHaveBeenCalledOnce();
    expect(queue).not.toHaveBeenCalled();
    expect(shift).not.toHaveBeenCalled();
  });

  it("discards an interrupted private preview without changing species or submitting a choice", async () => {
    const p = addPokemon();
    p.friendship = 255;
    let alive = true;
    const complete = vi.fn();
    const phase = new PenPalRevealPhase(p, false, true, complete, () => alive);
    const preview = await phase["getTransformationPreview"]();
    const destroy = vi.spyOn(preview, "destroy");
    alive = false;
    expect(phase["continueAnimation"](preview)).toBe(false);
    expect(destroy).toHaveBeenCalledOnce();
    expect(p.species.speciesId).toBe(SpeciesId.PICHU);
    expect(complete).not.toHaveBeenCalled();
  });

  it.each([
    { privatePreview: true, reveal: true },
    { privatePreview: true, reveal: false },
    { privatePreview: false, reveal: true },
    { privatePreview: false, reveal: false },
  ])("isolates only private sparkle RNG: private=$privatePreview reveal=$reveal", ({ privatePreview, reveal }) => {
    const p = addPokemon();
    const phase = new PenPalRevealPhase(p, false, reveal, privatePreview ? vi.fn() : undefined);
    const bg = game.scene.add.image(0, 0, "default_bg");
    const container = game.scene.add.container();
    const addParticle = vi.spyOn(container, "add");
    phase["evolutionBaseBg"] = bg;
    phase["evolutionContainer"] = container;
    const counters: Phaser.Types.Tweens.NumberTweenBuilderConfig[] = [];
    const tween = { remove: vi.fn() } as unknown as Phaser.Tweens.Tween;
    vi.spyOn(game.scene.tweens, "addCounter").mockImplementation(config => {
      counters.push(config);
      return tween;
    });
    const seeded = vi.spyOn(Phaser.Math.RND, "integerInRange");
    const state = Phaser.Math.RND.state();
    phase["playTransformationSpray"]();
    expect(Phaser.Math.RND.state()).toBe(state);

    // Run the delayed emitter and real particle creation, not just the animation entry point.
    const emitter = counters[0];
    for (let i = 0; i < 48; i++) emitter.onRepeat!.call(undefined, tween, {}, "value", 0, 0);
    expect(addParticle).toHaveBeenCalledTimes(55);
    if (privatePreview) {
      expect(seeded).not.toHaveBeenCalled();
      expect(Phaser.Math.RND.state()).toBe(state);
    } else {
      expect(seeded).toHaveBeenCalledTimes(157);
      expect(Phaser.Math.RND.state()).not.toBe(state);
    }

    // Later visual callbacks must not rewind gameplay draws made while the effect is running.
    Phaser.Math.RND.integerInRange(0, 100);
    const interleavedState = Phaser.Math.RND.state();
    for (const particle of counters.slice(1)) particle.onRepeat!.call(undefined, tween, {}, "value", 0, 0);
    expect(Phaser.Math.RND.state()).toBe(interleavedState);
    container.destroy();
    bg.destroy();
  });

  it("keeps a revealed Mew clone Dex-ineligible without cloning pen-pal identity", async () => {
    const pokemon = addPokemon();
    pokemon.friendship = 255;
    await pokemon.revealPenPalMew();
    const clone = createCloneBallCopy(pokemon);
    expect(clone.penPal).toBeUndefined();
    expect(clone.penPalMewNoDex).toBe(true);
    const data = game.scene.getPlayerGameData(1);
    const dex = structuredClone(data.dexData[SpeciesId.MEW]);
    const starter = structuredClone(data.starterData[SpeciesId.MEW]);
    vi.spyOn(game.scene, "savePlayerSystemSave").mockResolvedValue(true);
    await keepCloneBallCopy(clone, [], 1);
    data.setPokemonSeen(clone);
    expect(data.dexData[SpeciesId.MEW]).toEqual(dex);
    expect(data.starterData[SpeciesId.MEW]).toEqual(starter);
    expect(new PokemonData(JSON.parse(JSON.stringify(new PokemonData(clone)))).toPokemon().penPalMewNoDex).toBe(true);
  });

  it("cannot lose a letter even when transfer restrictions are bypassed", async () => {
    const pokemon = addPokemon();
    const { letter } = await addItems(pokemon);
    letter.isTransferable = true;
    expect(pokemon.loseHeldItem(letter, false)).toBe(false);
    expect(pokemon.getHeldItems()).toContain(letter);
    expect(letter.stackCount).toBe(1);
  });

  it("preserves the original pen pal through Weird Dream instead of rebinding its items", async () => {
    const pokemon = addPokemon();
    const { letter, gift } = await addItems(pokemon);
    addPokemon(1);
    game.scene.currentBattle.mysteryEncounter = WeirdDreamEncounter;
    WeirdDreamEncounter.onInit!();
    const transformation = WeirdDreamEncounter.misc.teamTransformationsByPlayer[0][0];
    expect(transformation.previousPokemon).toBe(pokemon);
    expect(transformation.newPokemon).toBe(pokemon);
    expect(transformation.preservePokemon).toBe(true);
    expect(transformation.heldItems).toEqual(expect.arrayContaining([letter, gift]));
    expect(hasPenPalBinding(pokemon)).toBe(true);
    pokemon.penPal = undefined;
    expect(hasPenPalBinding(pokemon)).toBe(true);
  });
});
