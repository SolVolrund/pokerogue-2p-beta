import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { audioManager } from "#app/global-audio-manager";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { SubstituteTag } from "#data/battler-tags";
import { allMoves } from "#data/data-lists";
import { SpeciesFormChangeActiveTrigger } from "#data/form-change-triggers";
import { getPokeballTintColor } from "#data/pokeball";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { Command } from "#enums/command";
import { SwitchType } from "#enums/switch-type";
import { getTrainerSlotForFieldIndex } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { SwitchEffectTransferModifier } from "#modifiers/modifier";
import { SummonPhase } from "#phases/summon-phase";
import type { MoveAttrString } from "#types/move-types";
import { PartyOption, PartyUiMode } from "#ui/party-ui-handler";
import { isMysteryEncounterSwitchProtectedPokemon } from "#utils/mystery-encounter-switch-protection";
import { inSpeedOrder } from "#utils/speed-order-generator";
import i18next from "i18next";

/**
 * Unique attributes that signal a pokemon has been switched out.
 * Any attribute extending these attributes does not need to be added to this list.
 */
const SELF_SWITCH_MOVE_ATTRS = ["ForceSwitchOutAttr", "PartingShotAttr"] as const satisfies readonly MoveAttrString[];

export class SwitchSummonPhase extends SummonPhase {
  public readonly phaseName: "SwitchSummonPhase" | "ReturnPhase" = "SwitchSummonPhase";
  private readonly switchType: SwitchType;
  private slotIndex: number;
  private readonly doReturn: boolean;

  private lastPokemon: Pokemon;
  private switchCompleted = false;

  /**
   * Constructor for creating a new SwitchSummonPhase
   * @param switchType - The type of switch behavior
   * @param fieldIndex - Position on the battle field
   * @param slotIndex - The index of pokemon (in party of 6) to switch into
   * @param doReturn - Whether to render "comeback" dialogue
   * @param player - Whether the switch came from the player or enemy; default `true`
   */
  constructor(switchType: SwitchType, fieldIndex: number, slotIndex: number, doReturn: boolean, player = true) {
    super(fieldIndex, player);

    this.switchType = switchType;
    this.slotIndex = slotIndex;
    this.doReturn = doReturn;
  }

  start(): void {
    super.start();
  }

  private getActivePartyIndex(): number {
    return this.player && globalScene.twoPlayerMode ? this.partyMemberIndex : this.fieldIndex;
  }

  private removeDuplicatePartyReferences(party: Pokemon[]): void {
    const seen = new Set<Pokemon>();
    for (let i = 0; i < party.length; i++) {
      if (seen.has(party[i])) {
        party.splice(i, 1);
        i--;
      } else {
        seen.add(party[i]);
      }
    }
  }

  preSummon(): void {
    const currentPokemon = this.getPokemon();
    if (!currentPokemon || isMysteryEncounterSwitchProtectedPokemon(currentPokemon)) {
      this.end();
      return;
    }

    if (!this.player) {
      if (this.slotIndex === -1) {
        if (globalScene.twoPlayerEnemyPlayerMode && globalScene.currentBattle.trainer) {
          this.promptEnemyPlayerReplacement();
          return;
        }

        const referencePokemon = globalScene.getEnemyField()[this.fieldIndex] as EnemyPokemon | undefined;
        //@ts-expect-error
        this.slotIndex = globalScene.currentBattle.trainer?.getNextSummonIndex(
          getTrainerSlotForFieldIndex(this.fieldIndex),
          undefined,
          referencePokemon,
        ); // TODO: what would be the default trainer-slot fallback?
      }
      if (isMysteryEncounterSwitchProtectedPokemon(globalScene.getEnemyParty()[this.slotIndex])) {
        this.end();
        return;
      }
      if (this.slotIndex > -1 && globalScene.currentBattle.trainer) {
        this.showEnemyTrainer(getTrainerSlotForFieldIndex(this.fieldIndex));
        globalScene.pbTrayEnemy.showPbTray(globalScene.getEnemyParty());
      }
    }

    if (
      !this.doReturn
      || (this.slotIndex !== -1 && !(this.player ? this.getParty() : globalScene.getEnemyParty())[this.slotIndex])
    ) {
      if (this.player) {
        this.switchAndSummon();
        return;
      }
      globalScene.time.delayedCall(globalScene.currentBattle.trainer ? 750 : 250, () => this.switchAndSummon());
      return;
    }

    const pokemon = currentPokemon;
    for (const enemyPokemon of inSpeedOrder(this.player ? ArenaTagSide.ENEMY : ArenaTagSide.PLAYER)) {
      enemyPokemon.removeTagsBySourceId(pokemon.id);
    }

    if (this.switchType === SwitchType.SWITCH || this.switchType === SwitchType.INITIAL_SWITCH) {
      const substitute = pokemon.getTag(SubstituteTag);
      if (substitute) {
        globalScene.tweens.add({
          targets: substitute.sprite,
          duration: 250,
          scale: substitute.sprite.scale * 0.5,
          ease: "Sine.easeIn",
          onComplete: () => substitute.sprite.destroy(),
        });
      }
    }

    this.setPlayerWindowTypeForField();
    globalScene.ui.showText(
      this.player
        ? i18next.t("battle:playerComeBack", {
            pokemonName: getPokemonNameWithAffix(pokemon),
          })
        : i18next.t("battle:trainerComeBack", {
            trainerName: globalScene.currentBattle.trainer?.getName(getTrainerSlotForFieldIndex(this.fieldIndex)),
            pokemonName: pokemon.getNameToRender(),
          }),
    );
    audioManager.playSound("se/pb_rel");
    pokemon.hideInfo();
    pokemon.tint(getPokeballTintColor(pokemon.getPokeball(true)), 1, 250, "Sine.easeIn");
    globalScene.tweens.add({
      targets: pokemon,
      duration: 250,
      ease: "Sine.easeIn",
      scale: 0.5,
      onComplete: () => {
        globalScene.time.delayedCall(750, () => this.switchAndSummon());
        pokemon.leaveField(this.switchType === SwitchType.SWITCH, false);
      },
    });
  }

  private promptEnemyPlayerReplacement(): void {
    const outgoing = globalScene.getEnemyField()[this.fieldIndex];
    const battlers = globalScene.currentBattle.getBattlerCount();
    if (!outgoing || !globalScene.getEnemyParty().slice(battlers)
      .some(p => p.trainerSlot === outgoing.trainerSlot && p.isAllowedInBattle())) {
      this.end();
      return;
    }
    globalScene.waitForEnemyPlayerInput();
    globalScene.ui.setMode(
      UiMode.PARTY,
      PartyUiMode.ENEMY_REPLACEMENT,
      this.fieldIndex,
      (partyIndex: number, option: PartyOption) => {
        if (option !== PartyOption.SEND_OUT || partyIndex < 0) {
          return;
        }

        this.slotIndex = partyIndex;
        globalScene.ui.setMode(UiMode.MESSAGE).then(() => this.preSummon());
      },
    );
  }

  switchAndSummon() {
    const party = this.player ? this.getParty() : globalScene.getEnemyParty();
    const switchedInPokemon: Pokemon | undefined = party[this.slotIndex];
    this.lastPokemon = this.getPokemon();
    this.inheritedFieldPosition = this.lastPokemon.fieldPosition;
      if (!switchedInPokemon || isMysteryEncounterSwitchProtectedPokemon(switchedInPokemon)) {
        if (!this.player) {
          if (globalScene.currentBattle.trainer) {
            this.hideEnemyTrainer();
            globalScene.pbTrayEnemy.hide();
          }
        }
        this.end();
        return;
      }

    // Defensive programming: Overcome the bug where the summon data has somehow not been reset
    // prior to switching in a new Pokemon.
    // Force the switch to occur. Assets are loaded during summon after PreSummon effects are applied.
    switchedInPokemon.resetSummonData();

    // Even more defensive programming: Some callers will or will not make their users leave the field
    // before this phase starts.
    // To account for this (and avoid crashes by leaving the field during move processing),
    // forcibly ensure the the victim is off of the field if they have not already done so.
    // TODO: This means the switch out will occur immediately from U-turn's effect if the U-Turn user faints
    // (instead of happening at end of turn from an empty slot).
    // That being said, this blemish becomes completely irrelevant
    // once #6611 burns the entire system to the ground.
    if (this.lastPokemon.isOnField()) {
      this.lastPokemon.leaveField(this.switchType === SwitchType.SWITCH);
    }

    applyAbAttrs("PreSwitchOutAbAttr", { pokemon: this.lastPokemon });

    if (this.switchType === SwitchType.BATON_PASS) {
      // If switching via baton pass, update opposing tags coming from the prior pokemon
      (this.player ? globalScene.getEnemyField() : globalScene.getPlayerField()).forEach((enemyPokemon: Pokemon) =>
        enemyPokemon.transferTagsBySourceId(this.lastPokemon.id, switchedInPokemon.id),
      );

      // If the recipient pokemon lacks a baton, give our baton to it during the swap
      if (
        !globalScene.findModifierForPokemon(
          m =>
            m instanceof SwitchEffectTransferModifier
            && (m as SwitchEffectTransferModifier).pokemonId === switchedInPokemon.id,
          switchedInPokemon,
        )
      ) {
        const batonPassModifier = globalScene.findModifierForPokemon(
          m =>
            m instanceof SwitchEffectTransferModifier
            && (m as SwitchEffectTransferModifier).pokemonId === this.lastPokemon.id,
          this.lastPokemon,
        ) as SwitchEffectTransferModifier;

        if (batonPassModifier) {
          globalScene.tryTransferHeldItemModifier(
            batonPassModifier,
            switchedInPokemon,
            false,
            undefined,
            undefined,
            undefined,
            false,
          );
        }
      }
    }

    party[this.slotIndex] = this.lastPokemon;
    party[this.getActivePartyIndex()] = switchedInPokemon;
    this.switchCompleted = true;
    if (this.player && globalScene.twoPlayerMode) {
      this.removeDuplicatePartyReferences(party);
    }
    const showTextAndSummon = () => {
      /**
       * If this switch is passing a Substitute, make the switched Pokemon matches the returned Pokemon's state as it left.
       * Otherwise, clear any persisting tags on the returned Pokemon.
       */
      if (this.switchType === SwitchType.BATON_PASS || this.switchType === SwitchType.SHED_TAIL) {
        const substitute = this.lastPokemon.getTag(SubstituteTag);
        if (substitute) {
          switchedInPokemon.x += this.lastPokemon.getSubstituteOffset()[0];
          switchedInPokemon.y += this.lastPokemon.getSubstituteOffset()[1];
          switchedInPokemon.setAlpha(0.5);
        }
      } else {
        switchedInPokemon.fieldSetup(true);
      }
      applyAbAttrs("PreSummonAbAttr", { pokemon: switchedInPokemon });
      this.setPlayerWindowTypeForField();
      globalScene.ui.showText(this.getSendOutText(switchedInPokemon));
      this.summon();
    };

    if (this.player) {
      showTextAndSummon();
    } else {
      globalScene.time.delayedCall(globalScene.currentBattle.trainer ? 1500 : 250, () => {
        if (globalScene.currentBattle.trainer) {
          this.hideEnemyTrainer();
          globalScene.pbTrayEnemy.hide();
        }
        showTextAndSummon();
      });
    }
  }

  onEnd(): void {
    if (!this.switchCompleted) {
      return;
    }

    super.onEnd();

    const pokemon = this.getPokemon();

    const moveId = globalScene.currentBattle.lastMove;
    const lastUsedMove = moveId ? allMoves[moveId] : undefined;

    const battlerIndex = this.player
      ? globalScene.getPlayerBattlerIndex(this.fieldIndex)
      : globalScene.getEnemyBattlerIndex(this.fieldIndex);
    const currentCommand = globalScene.currentBattle.turnCommands[battlerIndex]?.command;
    const lastPokemonIsForceSwitchedAndNotFainted =
      SELF_SWITCH_MOVE_ATTRS.some(attr => lastUsedMove?.hasAttr(attr)) && !this.lastPokemon.isFainted();
    const lastPokemonHasForceSwitchAbAttr =
      this.lastPokemon.hasAbilityWithAttr("PostDamageForceSwitchAbAttr") && !this.lastPokemon.isFainted();

    // Compensate for turn spent summoning/forced switch if switched out pokemon is not fainted.
    // Needed as we increment turn counters in `TurnEndPhase`.
    if (
      currentCommand === Command.POKEMON
      || lastPokemonIsForceSwitchedAndNotFainted
      || lastPokemonHasForceSwitchAbAttr
    ) {
      pokemon.tempSummonData.turnCount--;
      pokemon.tempSummonData.waveTurnCount--;
    }

    if (this.switchType === SwitchType.BATON_PASS && pokemon) {
      pokemon.transferSummon(this.lastPokemon);
    } else if (this.switchType === SwitchType.SHED_TAIL && pokemon) {
      const subTag = this.lastPokemon.getTag(SubstituteTag);
      if (subTag) {
        pokemon.summonData.tags.push(subTag);
      }
    }

    // Reset turn data if not initial switch (since it gets initialized to an empty object on turn start)
    if (this.switchType !== SwitchType.INITIAL_SWITCH) {
      pokemon.resetTurnData();
      pokemon.turnData.switchedInThisTurn = true;
    }

    this.lastPokemon.resetSummonData();

    globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeActiveTrigger, true);
    // Reverts to weather-based forms when weather suppressors (Cloud Nine/Air Lock) are switched out
    globalScene.arena.triggerWeatherBasedFormChanges(pokemon);
    pokemon.refreshIllusionSprite();
  }

  queuePostSummon(): void {
    globalScene.phaseManager.unshiftNew("PostSummonPhase", this.getPokemon().getBattlerIndex());
  }

  /**
   * Get the text to be displayed when a pokemon is forced to switch and leave the field.
   * @param switchedInPokemon - The Pokemon having newly been sent in.
   * @returns The text to display.
   */
  private getSendOutText(switchedInPokemon: Pokemon): string {
    if (this.switchType === SwitchType.FORCE_SWITCH) {
      // "XYZ was dragged out!"
      return i18next.t("battle:pokemonDraggedOut", {
        pokemonName: getPokemonNameWithAffix(switchedInPokemon),
      });
    }
    if (this.player) {
      // "Go! XYZ!"
      return i18next.t("battle:playerGo", {
        pokemonName: getPokemonNameWithAffix(switchedInPokemon),
      });
    }

    if (!globalScene.currentBattle.trainer) {
      return i18next.t("battle:singleWildAppeared", {
        pokemonName: switchedInPokemon.getNameToRender(),
      });
    }

    // "Trainer sent out XYZ!"
    return i18next.t("battle:trainerGo", {
      trainerName: globalScene.currentBattle.trainer?.getName(getTrainerSlotForFieldIndex(this.fieldIndex)),
      pokemonName: this.getPokemon().getNameToRender(),
    });
  }
}
