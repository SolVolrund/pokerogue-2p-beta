import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { MysteryEncounterOptionMode } from "#enums/mystery-encounter-option-mode";
import { PartyUiMode } from "#enums/party-ui-mode";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { getEncounterText } from "#mystery-encounters/encounter-dialogue-utils";
import type { MysteryEncounter } from "#mystery-encounters/mystery-encounter";
import type { MysteryEncounterOption } from "#mystery-encounters/mystery-encounter-option";
import i18next from "i18next";

export interface PrivatePartyChoice<T> {
  /** One-based event option; pokemon/detail only describe local follow-up menus. */
  optionIndex: number;
  pokemon?: PlayerPokemon;
  detail?: { id: number; label: string; description?: string };
  value: T;
}

/** Synchronous outcome generation must use the buyer's party, bag and modifiers on every client. */
export function withPrivateChoiceOwner<T>(owner: PlayerIndex, action: () => T): T {
  const previous = globalScene.activePlayerIndex;
  try {
    globalScene.setActivePlayerIndex(owner);
    return action();
  } finally {
    globalScene.setActivePlayerIndex(previous);
  }
}

// A 32-bit Pokemon ID, 12-bit detail ID and 4-bit option fit losslessly in the relay's safe integer ballot.
function choiceId(choice: PrivatePartyChoice<unknown>): number {
  return (choice.pokemon ? choice.pokemon.id + 1 : 0) * 65536
    + (choice.detail ? choice.detail.id + 1 : 0) * 16 + choice.optionIndex - 1;
}

/** Enumerate without RNG or mutations; only accept() may change shared event state. */
export function privatePartyBallot<T>(config: {
  options: (seat: PlayerIndex) => MysteryEncounterOption[];
  choices: (seat: PlayerIndex) => PrivatePartyChoice<T>[];
  accept: (choices: T[]) => void;
  prepareMenu?: (seat: PlayerIndex) => void;
}): NonNullable<MysteryEncounter["privateOpeningBallot"]> {
  const choices = (seat: PlayerIndex) => {
    const options = config.options(seat);
    const allowed = options.map(option => {
      const meets = option.meetsRequirements();
      return meets || (option.optionMode !== MysteryEncounterOptionMode.DISABLED_OR_DEFAULT
        && option.optionMode !== MysteryEncounterOptionMode.DISABLED_OR_SPECIAL);
    });
    return config.choices(seat).filter(choice => allowed[choice.optionIndex - 1]);
  };
  const menu = (seat: PlayerIndex) => {
    const encounter = globalScene.currentBattle.mysteryEncounter!;
    const tokens = encounter.dialogueTokens;
    const dialogue = encounter.dialogue;
    encounter.dialogueTokens = { ...tokens };
    encounter.dialogue = { ...dialogue, encounterOptionsDialogue: { ...dialogue.encounterOptionsDialogue } };
    try {
      config.prepareMenu?.(seat);
      const available = choices(seat);
      const options = config.options(seat);
      for (const [index, option] of options.entries()) {
        option.meetsRequirements();
        for (const requirement of option.requirements) {
          const token = requirement.getDialogueToken();
          if (token?.length === 2 && token[0]) encounter.setDialogueToken(`option${index + 1}${token[0][0].toUpperCase()}${token[0].slice(1)}`, token[1]);
        }
        const primary = option.primaryPokemon;
        if (primary) {
          encounter.setDialogueToken(`option${index + 1}PrimaryName`, primary.getNameToRender());
          for (const requirement of option.primaryPokemonRequirements) {
            if (requirement.invertQuery) continue;
            const token = requirement.getDialogueToken(primary);
            if (token?.length === 2 && token[0]) {
              encounter.setDialogueToken(`option${index + 1}Primary${token[0][0].toUpperCase()}${token[0].slice(1)}`, token[1]);
            }
          }
        }
        const enabled = available.some(choice => choice.optionIndex === index + 1);
        option.meetsRequirements = () => enabled;
        if (!enabled) option.optionMode = MysteryEncounterOptionMode.DISABLED_OR_DEFAULT;
        // Resolve owner-specific tokens now, without leaking them into the shared outcome.
        option.dialogue = { ...option.dialogue! };
        for (const key of ["buttonLabel", "buttonTooltip", "disabledButtonLabel", "disabledButtonTooltip", "secondOptionPrompt"] as const) {
          const text = option.dialogue[key];
          if (text) option.dialogue[key] = getEncounterText(text) ?? text;
        }
      }
      return {
        overrideOptions: options,
        overrideDescription: getEncounterText(encounter.dialogue.encounterOptionsDialogue?.description) ?? "",
        overrideQuery: getEncounterText(encounter.dialogue.encounterOptionsDialogue?.query) ?? "",
        slideInDescription: false,
      };
    } finally {
      encounter.dialogueTokens = tokens;
      encounter.dialogue = dialogue;
    }
  };
  return {
    menu,
    optionIndex: pick => pick % 16,
    accept: (picks, seats) => config.accept(picks.map((pick, i) => {
      const choice = choices(seats[i]).find(choice => choiceId(choice) === pick);
      if (!choice) throw new Error("Private encounter choice is no longer legal");
      return choice.value;
    })),
    partySelection: {
      legal: seat => choices(seat).map(choiceId),
      legalOptions: seat => [...new Set(choices(seat).map(choice => choice.optionIndex - 1))],
      selectOption: (seat, index, controls) => {
        const available = choices(seat).map(choice => ({ ...choice, id: choiceId(choice) }))
          .filter(choice => choice.optionIndex === index + 1);
        if (!available.length) return controls.back();
        if (!available[0].pokemon) return controls.submit(available[0].id);
        const showParty = () => {
          if (!controls.current()) return;
          globalScene.ui.setMode(UiMode.PARTY, PartyUiMode.SELECT, -1, async (slot: number) => {
            if (!controls.current()) return;
            const pokemon = globalScene.getPlayerParty(seat)[slot];
            if (!pokemon) return controls.back();
            const details = available.filter(choice => choice.pokemon?.id === pokemon.id);
            if (!details.length) return;
            if (!details[0].detail) return controls.submit(details[0].id);
            await globalScene.ui.setMode(UiMode.MESSAGE);
            if (!controls.current()) return;
            const prompt = menu(seat).overrideOptions[index].dialogue?.secondOptionPrompt;
            globalScene.ui.showText(prompt ?? i18next.t("partyUiHandler:choosePokemon"), 0);
            globalScene.ui.setModeWithoutClear(UiMode.OPTION_SELECT, {
              options: [...details.map(choice => ({
                label: choice.detail!.label,
                handler: () => {
                  if (controls.current()) controls.submit(choice.id);
                  return true;
                },
                onHover: () => {
                  if (controls.current() && choice.detail?.description) globalScene.ui.showText(choice.detail.description, 0);
                },
              })), { label: i18next.t("menu:cancel"), handler: () => { showParty(); return true; } }],
              maxOptions: 7,
              supportHover: true,
              yOffset: 0,
            }, null, true);
          }, pokemon => available.some(choice => choice.pokemon?.id === pokemon.id)
            ? null : i18next.t("partyUiHandler:noEffect"),
          undefined, undefined, undefined, undefined, { playerIndex: seat });
        };
        showParty();
      },
    },
  };
}
