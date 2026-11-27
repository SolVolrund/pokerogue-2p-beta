import type { PlayerIndex } from "#app/battle-scene";
import { EVOLVE_MOVE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { FusionSpeciesFormEvolution, type SpeciesFormEvolution } from "#balance/pokemon-evolutions";
import { initMoveAnim, loadMoveAnimAssets } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { getSpeciesFormChangeMessage, SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import type { SpeciesFormChange } from "#data/pokemon-forms";
import { LearnMoveSituation } from "#enums/learn-move-situation";
import { MoveId } from "#enums/move-id";
import type { PlayerPokemon } from "#field/pokemon";
import { achvs, LevelAchv } from "#system/achv";
import { SpeciesFormKey } from "#enums/species-form-key";
import { BattlerTagType } from "#enums/battler-tag-type";
import { NumberHolder } from "#utils/common";
import type { PrivateRewardAction } from "#utils/private-rewards";
import { canRevealPenPalMew, canTransformPenPalMew } from "#utils/pen-pal-identity";
import i18next from "i18next";

export type RewardProgressionStep = { pokemonId: number } & (
  | { kind: "level"; lastLevel: number; level: number; previousStats: number[] }
  | { kind: "move"; moveId: MoveId; tm?: "pick" | "buy" | "bag"; memory?: { kind: "pick" | "buy"; cost: number } }
  | { kind: "evolution"; evolution: SpeciesFormEvolution; lastLevel: number }
  | { kind: "form"; formChange: SpeciesFormChange }
  | { kind: "pen-pal"; reveal: boolean }
  | { kind: "message"; text: string; evolution?: true }
);

export function queueRewardLevelUp(
  steps: RewardProgressionStep[],
  pokemon: PlayerPokemon,
  lastLevel: number,
  owner: PlayerIndex,
): void {
  const gameData = globalScene.getPlayerGameData(owner);
  gameData.gameStats.highestLevel = Math.max(gameData.gameStats.highestLevel, pokemon.level);
  globalScene.validateAchvsForPlayer(LevelAchv, owner, new NumberHolder(pokemon.level));
  steps.push({
    kind: "level",
    pokemonId: pokemon.id,
    lastLevel,
    level: pokemon.level,
    previousStats: pokemon.stats.slice(),
  });
  pokemon.calculateStats();
  if (lastLevel < 100) {
    for (const [, moveId] of pokemon.getLevelMoves(lastLevel + 1)) {
      steps.push({ kind: "move", pokemonId: pokemon.id, moveId });
    }
  }
  // Match LevelUpPhase: choose the evolution before processing the learned moves.
  const evolution = !pokemon.pauseEvolutions && pokemon.getEvolution();
  if (evolution) {
    steps.push({ kind: "evolution", pokemonId: pokemon.id, evolution, lastLevel });
  }
}

export function alreadyKnowsRewardMove(pokemon: PlayerPokemon, moveId: MoveId): boolean {
  return moveId !== MoveId.SKETCH && pokemon.getMoveset().some(m => m.moveId === moveId);
}

export function validRewardProgression(
  step: RewardProgressionStep | undefined,
  pokemon: PlayerPokemon | undefined,
  action: PrivateRewardAction,
): boolean {
  if (!step || !pokemon || !("pokemonId" in action) || action.pokemonId !== step.pokemonId) {
    return false;
  }
  if (action.kind === "progress") {
    return (
      step.kind === "level"
      || step.kind === "form"
      || (step.kind === "pen-pal" && (step.reveal ? canRevealPenPalMew(pokemon) : canTransformPenPalMew(pokemon)))
      || step.kind === "message"
      || (step.kind === "move" && alreadyKnowsRewardMove(pokemon, step.moveId))
    );
  }
  if (action.kind === "learn") {
    if (step.kind !== "move" || alreadyKnowsRewardMove(pokemon, step.moveId)) {
      return false;
    }
    const count = pokemon.getMoveset().length;
    return (
      Number.isInteger(action.moveIndex)
      && ((action.moveIndex === 4 && count === 4)
        || (count < 4 ? action.moveIndex === count : action.moveIndex >= 0 && action.moveIndex < 4))
    );
  }
  return (
    action.kind === "evolve"
    && step.kind === "evolution"
    && typeof action.evolve === "boolean"
    && typeof action.pause === "boolean"
    && !(action.evolve && action.pause)
  );
}

/** Only called for a committed transaction. The owner/RNG context must not span an await. */
export async function applyRewardProgression(
  steps: RewardProgressionStep[],
  pokemon: PlayerPokemon,
  action: PrivateRewardAction,
  run: <T>(fn: () => T) => T,
): Promise<void> {
  const step = steps.shift()!;
  const added: RewardProgressionStep[] = [];
  const message = (text: string, evolution?: true) =>
    added.push({ kind: "message", pokemonId: pokemon.id, text, ...(evolution ? { evolution } : {}) });
  const pokemonName = getPokemonNameWithAffix(pokemon);
  if (action.kind === "learn" && step.kind === "move") {
    const moveName = allMoves[step.moveId].name;
    if (action.moveIndex === 4) {
      message(i18next.t("battle:learnMoveNotLearned", { pokemonName, moveName }));
    } else {
      const forgotten = pokemon.getMoveset()[action.moveIndex]?.getName();
      const work: Promise<void>[] = [];
      run(() => {
        if (step.tm) {
          (pokemon.usedTMs ??= []).push(step.moveId);
        }
        pokemon.setMove(action.moveIndex, step.moveId);
        globalScene.triggerPokemonFormChange(
          pokemon,
          SpeciesFormChangeMoveLearnedTrigger,
          true,
          false,
          undefined,
          form => {
            work.push(pokemon.changeForm(form, formChange => {
              added.push({ kind: "form", pokemonId: pokemon.id, formChange });
            }));
            message(getSpeciesFormChangeMessage(pokemon, form, pokemonName));
          },
        );
      });
      void initMoveAnim(step.moveId).then(() => loadMoveAnimAssets([step.moveId], true));
      const learned = i18next.t("battle:learnMove", { pokemonName, moveName });
      added.unshift({
        kind: "message",
        pokemonId: pokemon.id,
        text: forgotten
          ? [
              i18next.t("battle:countdownPoof"),
              i18next.t("battle:learnMoveForgetSuccess", { pokemonName, moveName: forgotten }),
              i18next.t("battle:learnMoveAnd"),
              learned,
            ].join("$")
          : learned,
      });
      await Promise.all(work);
      run(() => {
        const pending = pokemon.consumePendingFormMoveLearn();
        if (pending != null) {
          added.push({ kind: "move", pokemonId: pokemon.id, moveId: pending });
        }
      });
    }
  } else if (action.kind === "progress" && step.kind === "pen-pal") {
    const firstReveal = step.reveal && !pokemon.penPal?.revealed;
    await run(() => pokemon.changePenPalForm(step.reveal));
    if (firstReveal) added.push({ kind: "move", pokemonId: pokemon.id, moveId: MoveId.YES });
  } else if (action.kind === "progress" && step.kind === "form") {
    const followUps: RewardProgressionStep[] = [];
    await run(() => {
      pokemon.breakIllusion();
      return pokemon.changeForm(step.formChange, formChange => {
        followUps.push({ kind: "form", pokemonId: pokemon.id, formChange });
      });
    });
    run(() => {
      pokemon.removeTag(BattlerTagType.AUTOTOMIZED);
      const owner = globalScene.getPlayerIndexForPokemon(pokemon)!;
      if (step.formChange.formKey.includes(SpeciesFormKey.MEGA)) {
        globalScene.validateAchvForPlayer(achvs.MEGA_EVOLVE, owner);
      } else if (step.formChange.formKey.includes(SpeciesFormKey.GIGANTAMAX)
        || step.formChange.formKey.includes(SpeciesFormKey.ETERNAMAX)) {
        globalScene.validateAchvForPlayer(achvs.GIGANTAMAX, owner);
      }
      message(getSpeciesFormChangeMessage(pokemon, step.formChange, pokemonName), true);
      const pending = pokemon.consumePendingFormMoveLearn();
      if (pending != null) added.push({ kind: "move", pokemonId: pokemon.id, moveId: pending });
      added.push(...followUps);
    });
  } else if (action.kind === "evolve" && step.kind === "evolution") {
    if (action.evolve) {
      await run(() => {
        pokemon.breakIllusion();
        return pokemon.evolve(step.evolution, pokemon.species);
      });
      run(() => {
        const situation =
          step.evolution instanceof FusionSpeciesFormEvolution
            ? LearnMoveSituation.EVOLUTION_FUSED
            : pokemon.fusionSpecies
              ? LearnMoveSituation.EVOLUTION_FUSED_BASE
              : LearnMoveSituation.EVOLUTION;
        message(i18next.t("menu:evolutionDone", { pokemonName, evolvedPokemonName: pokemon.name }), true);
        for (const [level, moveId] of pokemon.getLevelMoves(step.lastLevel + 1, true, false, false, situation)) {
          if (level === EVOLVE_MOVE) {
            added.push({ kind: "move", pokemonId: pokemon.id, moveId });
          }
        }
      });
    } else {
      pokemon.pauseEvolutions = action.pause;
      message(
        i18next.t("menu:stoppedEvolving", { pokemonName })
          + (action.pause ? "$" + i18next.t("menu:evolutionsPaused", { pokemonName }) : ""),
      );
    }
  }
  steps.unshift(...added);
}

/** Do not hash translated messages or class methods; only the shared progression state. */
export function rewardProgressionSnapshot(steps: RewardProgressionStep[]): unknown[] {
  return steps.map(step => {
    switch (step.kind) {
      case "pen-pal":
        return [step.kind, step.pokemonId, step.reveal];
      case "form":
        return [step.kind, step.pokemonId, step.formChange.speciesId, step.formChange.preFormKey,
          step.formChange.formKey, step.formChange.quiet];
      case "level":
        return [step.kind, step.pokemonId, step.lastLevel, step.level, step.previousStats];
      case "move":
        return [step.kind, step.pokemonId, step.moveId, ...(step.tm ? [step.tm] : []), ...(step.memory ? [step.memory] : [])];
      case "message":
        return [step.kind, step.pokemonId, !!step.evolution];
      case "evolution":
        return [
          step.kind,
          step.pokemonId,
          step.lastLevel,
          step.evolution.speciesId,
          step.evolution.preFormKey,
          step.evolution.evoFormKey,
          step.evolution instanceof FusionSpeciesFormEvolution,
        ];
    }
  });
}
