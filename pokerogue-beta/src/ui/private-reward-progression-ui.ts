import type { PlayerIndex } from "#app/battle-scene";
import { audioManager } from "#app/global-audio-manager";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { allMoves } from "#data/data-lists";
import { ExpNotification } from "#enums/exp-notification";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import type { EvolutionSceneUiHandler } from "#ui/evolution-scene-ui-handler";
import { SummaryUiMode } from "#ui/summary-ui-handler";
import { alreadyKnowsRewardMove, type RewardProgressionStep } from "#utils/private-reward-progression";
import type { PrivateRewardAction } from "#utils/private-rewards";
import i18next from "i18next";
import { PenPalRevealPhase } from "#phases/pen-pal-reveal-phase";

/** Presentation only. Every change to a Pokemon is made by a separate reward transaction. */
export async function showPrivateRewardProgression(
  step: RewardProgressionStep,
  pokemon: PlayerPokemon,
  owner: PlayerIndex,
  revision: number,
  alive: () => boolean,
  submit: (action: PrivateRewardAction) => void,
): Promise<void> {
  const { ui } = globalScene;
  const base = { revision, pokemonId: pokemon.id };
  const send = (action: PrivateRewardAction) => {
    if (alive()) {
      submit(action);
    }
  };
  const pokemonName = getPokemonNameWithAffix(pokemon);
  const text = async (value: string, prompt = true) => {
    if (alive()) {
      await ui.showTextPromise(value, undefined, prompt);
    }
  };
  const confirm = async (yes: () => void, no: () => void) => {
    if (alive()) {
      await ui.setModeWithoutClear(
        UiMode.CONFIRM,
        () => {
          if (alive()) {
            yes();
          }
        },
        () => {
          if (alive()) {
            no();
          }
        },
      );
    }
  };
  const mode = async (value = UiMode.MESSAGE) => {
    if (alive()) {
      await ui.setMode(value);
    }
  };
  const showEvolution = async () => {
    await mode(UiMode.EVOLUTION_SCENE);
    if (!alive()) {
      return;
    }
    const handler = ui.getHandler() as EvolutionSceneUiHandler;
    const bg = globalScene.add.image(0, 0, "default_bg").setOrigin(0);
    const sprite = globalScene.addPokemonSprite(pokemon, bg.displayWidth / 2, bg.displayHeight / 2, "pkmn__sub");
    sprite.play(pokemon.getSpriteKey(true));
    sprite.setPipeline(globalScene.spritePipeline, {
      ...pokemon.getSprite().pipelineData,
      tone: [0, 0, 0, 0],
      ignoreTimeTint: true,
      hasShadow: false,
    });
    handler.evolutionContainer.add([bg, sprite]);
  };

  if (step.kind === "pen-pal") {
    if (alive()) await new PenPalRevealPhase(pokemon, false, step.reveal,
      () => send({ kind: "progress", ...base }), alive).start();
    return;
  }
  if (step.kind === "form") {
    send({ kind: "progress", ...base });
    return;
  }
  if (step.kind === "level") {
    if (globalScene.expParty === ExpNotification.DEFAULT) {
      audioManager.playSound("se/level_up_fanfare");
      await text(i18next.t("battle:levelUp", { pokemonName, level: step.level }));
    }
    if (alive() && globalScene.expParty !== ExpNotification.SKIP) {
      await ui
        .getMessageHandler()
        .promptLevelUpStats(globalScene.getPlayerParty(owner).indexOf(pokemon), step.previousStats, false, owner);
    }
    send({ kind: "progress", ...base });
    return;
  }
  if (step.kind === "message") {
    if (step.evolution) {
      await showEvolution();
      if (alive()) {
        audioManager.playSound("se/level_up_fanfare");
      }
    }
    await text(step.text);
    send({ kind: "progress", ...base });
    return;
  }
  if (step.kind === "evolution") {
    await showEvolution();
    await text(i18next.t("menu:evolving", { pokemonName }));
    await text("Continue evolving?", false);
    await confirm(
      () => send({ kind: "evolve", ...base, evolve: true, pause: false }),
      async () => {
        await mode(UiMode.EVOLUTION_SCENE);
        await text(i18next.t("menu:pauseEvolutionsQuestion", { pokemonName }), false);
        await confirm(
          () => send({ kind: "evolve", ...base, evolve: false, pause: true }),
          () => send({ kind: "evolve", ...base, evolve: false, pause: false }),
        );
      },
    );
    return;
  }
  if (alreadyKnowsRewardMove(pokemon, step.moveId)) {
    send({ kind: "progress", ...base });
    return;
  }
  if (pokemon.getMoveset().length < 4) {
    send({ kind: "learn", ...base, moveIndex: pokemon.getMoveset().length });
    return;
  }
  const move = allMoves[step.moveId];
  const decline = async () => {
    await mode();
    if (globalScene.hideMoveSkipConfirm) {
      send({ kind: "learn", ...base, moveIndex: 4 });
    } else {
      await text(i18next.t("battle:learnMoveStopTeaching", { moveName: move.name }), false);
      await confirm(
        () => send({ kind: "learn", ...base, moveIndex: 4 }),
        () => void choose(),
      );
    }
  };
  const choose = async () => {
    await mode();
    await text(i18next.t("battle:learnMoveForgetQuestion"));
    if (!alive()) {
      return;
    }
    await ui.setModeWithoutClear(UiMode.SUMMARY, pokemon, SummaryUiMode.LEARN_MOVE, move, (moveIndex: number) => {
      if (!alive()) {
        return;
      }
      if (moveIndex === 4) {
        void decline();
      } else {
        send({ kind: "learn", ...base, moveIndex });
      }
    });
  };
  await text(
    [
      i18next.t("battle:learnMovePrompt", { pokemonName, moveName: move.name }),
      i18next.t("battle:learnMoveLimitReached", { pokemonName }),
    ].join("$"),
  );
  await text(i18next.t("battle:learnMoveReplaceQuestion", { moveName: move.name }), false);
  await confirm(
    () => void choose(),
    () => void decline(),
  );
}
