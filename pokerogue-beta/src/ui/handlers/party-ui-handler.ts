import { globalScene } from "#app/global-scene";
import { getSoulLinkThreadColor, isSoulLinkBattleAllowed, type ThreadColor } from "#utils/soul-bond";
import { canReleaseSoulLinkPokemon } from "#utils/soul-link";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { getPokemonNameWithAffix } from "#app/messages";
import { isCosplayPikachuScarfItem } from "#data/cosplay-pikachu";
import { allMoves } from "#data/data-lists";
import { getFormSelectionTarget, getToggleableFormItems } from "#data/form-selection-items";
import { getFormSelectionChange } from "#data/pokemon-forms";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import { Gender, getGenderColor, getGenderSymbol } from "#data/gender";
import { Button } from "#enums/buttons";
import { ChallengeType } from "#enums/challenge-type";
import { Challenges } from "#enums/challenges";
import { Command } from "#enums/command";
import { FormChangeItem } from "#enums/form-change-item";
import { LearnableMoveSource } from "#enums/learnable-move-source";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { PartyUiMode } from "#enums/party-ui-mode";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { EnemyPokemon, PlayerPokemon, Pokemon } from "#field/pokemon";
import { PartnerCapModifier, ZCrystalModifier } from "#modifiers/modifier";
import type { PokemonFormChangeItemModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import type { PokemonMove } from "#moves/pokemon-move";
import type { CommandPhase } from "#phases/command-phase";
import { getVariantTint } from "#sprites/variant";
import type { PlayerIndex } from "#app/battle-scene";
import type { TurnMove } from "#types/turn-move";
import { MessageUiHandler } from "#ui/message-ui-handler";
import type { OptionSelectItem } from "#ui/base-option-select-ui-handler";
import { SummaryUiMode } from "#ui/summary-ui-handler";
import { MoveInfoOverlay } from "#ui/move-info-overlay";
import { PokemonIconAnimHelper, PokemonIconAnimMode } from "#ui/pokemon-icon-anim-helper";
import { addBBCodeTextObject, addTextObject, getTextColor } from "#ui/text";
import { addWindow } from "#ui/ui-theme";
import { applyChallenges } from "#utils/challenge-utils";
import { BooleanHolder, getLocalizedSpriteKey } from "#utils/common";
import { isMysteryEncounterSwitchProtectedPokemon } from "#utils/mystery-encounter-switch-protection";
import { getEnemyRecoveryItem } from "#utils/enemy-trainer-medicine";
import { shouldRedactCombatInputOwner } from "#ui/private-input-display";
import { isDestinyKnot } from "#utils/soul-bond";
import { canRevealPenPalMew, canTransformPenPalMew } from "#utils/pen-pal-identity";
import { addBagTextureFrames } from "#ui/bag-textures";
import { toCamelCase, toTitleCase } from "#utils/strings";
import i18next from "i18next";
import type BBCodeText from "phaser3-rex-plugins/plugins/bbcodetext";

export { PartyUiMode };

const DISCARD_BUTTON_X = 60;
const DISCARD_BUTTON_X_DOUBLES = 64;
const DISCARD_BUTTON_Y = -73;
const DISCARD_BUTTON_Y_DOUBLES = -58;
const STORE_BAG_CURSOR = 8;

const defaultMessage = i18next.t("partyUiHandler:choosePokemon");

export enum PartyOption {
  CANCEL = -1,
  SEND_OUT,
  PASS_BATON,
  REVIVE,
  APPLY,
  TEACH,
  TRANSFER,
  SUMMARY,
  POKEDEX,
  UNPAUSE_EVOLUTION,
  SPLICE,
  UNSPLICE,
  RELEASE,
  RENAME,
  SELECT,
  DISCARD,
  CHANGE_TRIM,
  CHANGE_FORM,
  CHANGE_COSTUME,
  CHANGE_APPLIANCE,
  CHANGE_STYLE,
  REVEAL,
  TRANSFORM,
  SCROLL_UP = 1000,
  SCROLL_DOWN = 1001,
  FORM_CHANGE_ITEM = 2000,
  Z_CRYSTAL = 2500,
  MOVE_1 = 3000,
  MOVE_2,
  MOVE_3,
  MOVE_4,
  ALL = 4000,
}

const formSelectionOptions = new Map<PartyOption, FormChangeItem>([
  [PartyOption.CHANGE_TRIM, FormChangeItem.FASHION_CASE],
  [PartyOption.CHANGE_FORM, FormChangeItem.BIG_METEOR],
  [PartyOption.CHANGE_COSTUME, FormChangeItem.PROP_CASE],
  [PartyOption.CHANGE_APPLIANCE, FormChangeItem.ROTOM_CATALOGUE],
  [PartyOption.CHANGE_STYLE, FormChangeItem.NECTAR_CASE],
]);

export type PartySelectCallback = (cursor: number, option: PartyOption, inheritedThread?: ThreadColor) => void;
export type PartyModifierTransferSelectCallback = (
  fromCursor: number,
  index: number,
  itemQuantity?: number,
  toCursor?: number,
) => void;
export type PartyModifierSpliceSelectCallback = (fromCursor: number, toCursor?: number) => void;
export type PokemonSelectFilter = (pokemon: PlayerPokemon) => string | null;
export type PokemonModifierTransferSelectFilter = (
  pokemon: PlayerPokemon,
  modifier: PokemonHeldItemModifier,
) => string | null;
export type PokemonMoveSelectFilter = (pokemonMove: PokemonMove) => string | null;

export class PartyUiHandler extends MessageUiHandler {
  private partyUiMode: PartyUiMode;
  private fieldIndex: number;
  private playerContext: { playerIndex: PlayerIndex; inputPlayerIndex?: PlayerIndex } | undefined;

  private partyBg: Phaser.GameObjects.Image;
  private partyContainer: Phaser.GameObjects.Container;
  private partySlotsContainer: Phaser.GameObjects.Container;
  private partySlots: PartySlot[];
  private partyCancelButton: PartyCancelButton;
  private partyStoreBagButton: Phaser.GameObjects.Container;
  private partyStoreBagIcon: Phaser.GameObjects.Sprite;
  private storeBagCallback: (() => void) | undefined;
  private partyDiscardModeButton: PartyDiscardModeButton;
  private partyMessageBox: Phaser.GameObjects.NineSlice;
  private moveInfoOverlay: MoveInfoOverlay;

  private optionsMode: boolean;
  private optionsScroll: boolean;
  private optionsCursor = 0;
  private optionsScrollCursor = 0;
  private optionsScrollTotal = 0;
  /** This is only public for test/ui/transfer-item.test.ts */
  public optionsContainer: Phaser.GameObjects.Container;
  private optionsBg: Phaser.GameObjects.NineSlice;
  private optionsCursorObj: Phaser.GameObjects.Image | null;
  private options: number[];
  /** Prefix for memory mushroom options */
  private optionPrefixes: (Phaser.GameObjects.Sprite | Phaser.GameObjects.Text | null)[] = [];

  private transferMode: boolean;
  private transferOptionCursor: number;
  private transferCursor: number;
  /** Current quantity selection for every item held by the pokemon selected for the transfer */
  private transferQuantities: number[];
  /** Stack size of every item that the selected pokemon is holding */
  private transferQuantitiesMax: number[];
  /** Whether to transfer all items */
  private transferAll: boolean;

  private lastCursor = 0;
  private lastLeftPokemonCursor = 0;
  private lastRightPokemonCursor = 0;
  private restoreSharedCursor: (() => void) | undefined;
  private selectCallback: PartySelectCallback | PartyModifierTransferSelectCallback | null;
  private selectFilter: PokemonSelectFilter | PokemonModifierTransferSelectFilter;
  private moveSelectFilter: PokemonMoveSelectFilter;
  private tmMoveId: MoveId;
  private showMovePp: boolean;
  private enemySwitchPartyIndexes: number[] = [];
  private enemySwitchCanSwitch = false;
  private enemyMedicineId?: string | undefined;

  private iconAnimHandler: PokemonIconAnimHelper;

  private blockInput: boolean;

  private static FilterAll = (_pokemon: PlayerPokemon) => null;

  public static FilterNonFainted = (pokemon: PlayerPokemon) => {
    if (pokemon.isFainted()) {
      return i18next.t("partyUiHandler:noEnergy", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  public static FilterFainted = (pokemon: PlayerPokemon) => {
    if (!pokemon.isFainted()) {
      return i18next.t("partyUiHandler:hasEnergy", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  /**
   * For consistency reasons, this looks like the above filters. However this is used only internally and is always enforced for switching.
   * @param pokemon The pokemon to check.
   * @returns
   */
  private FilterChallengeLegal = (pokemon: PlayerPokemon) => {
    if (!isSoulLinkBattleAllowed(pokemon)) return i18next.t("challenges:soulLink.unpaired");
    const challengeAllowed = new BooleanHolder(true);
    applyChallenges(ChallengeType.POKEMON_IN_BATTLE, pokemon, challengeAllowed);
    if (!challengeAllowed.value) {
      return i18next.t("partyUiHandler:cantBeUsed", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  private static FilterAllMoves = (_pokemonMove: PokemonMove) => null;

  private getPlayerIndex(): PlayerIndex {
    if (this.playerContext) {
      return this.playerContext.playerIndex;
    }
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase?.is("PrivateRegistrationPhase") && typeof phase.seat === "number") return phase.seat;
    if (globalScene.twoPlayerMode && this.fieldIndex >= 0) {
      return globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    }

    return globalScene.activePlayerIndex;
  }

  private getParty(): Pokemon[] {
    if (this.isEnemyPartyMode()) {
      return this.enemySwitchPartyIndexes
        .map(partyIndex => globalScene.getEnemyParty()[partyIndex])
        .filter((pokemon): pokemon is EnemyPokemon => !!pokemon);
    }

    return globalScene.getPlayerParty(this.getPlayerIndex());
  }

  private getActivePartySlotCount(): number {
    if (this.isEnemyPartyMode()) {
      return 1;
    }

    return globalScene.getPlayerActiveSlotCount(this.getPlayerIndex());
  }

  private usesDoublePartyLayout(): boolean {
    return !this.isEnemyPartyMode() && globalScene.currentBattle.double && this.getActivePartySlotCount() > 1;
  }

  private isEnemyPartyMode(): boolean {
    return this.isEnemySwitchMode() || this.partyUiMode === PartyUiMode.ENEMY_MEDICINE;
  }

  private isEnemySwitchMode(): boolean {
    return this.partyUiMode === PartyUiMode.ENEMY_SWITCH || this.partyUiMode === PartyUiMode.ENEMY_REPLACEMENT;
  }

  private refreshEnemySwitchPartyIndexes(): void {
    this.enemySwitchPartyIndexes = [];
    this.enemySwitchCanSwitch = false;
    if (!this.isEnemyPartyMode()) {
      return;
    }

    const enemyParty = globalScene.getEnemyParty();
    const activePokemon = globalScene.getEnemyField()[this.fieldIndex] ?? enemyParty[this.fieldIndex];
    if (!activePokemon) {
      return;
    }

    const activePartyIndex = enemyParty.indexOf(activePokemon);
    if (activePartyIndex > -1) {
      this.enemySwitchPartyIndexes.push(activePartyIndex);
    }

    if (this.partyUiMode === PartyUiMode.ENEMY_MEDICINE) {
      const trainer = globalScene.currentBattle.trainer;
      enemyParty.forEach((pokemon, index) => {
        if (trainer && index !== activePartyIndex && trainer.getMedicineOwner(pokemon) === trainer.getMedicineOwner(activePokemon)) {
          this.enemySwitchPartyIndexes.push(index);
        }
      });
      return;
    }

    this.enemySwitchCanSwitch =
      !!globalScene.currentBattle.trainer
      && (this.partyUiMode === PartyUiMode.ENEMY_REPLACEMENT || activePokemon.isFainted() || !activePokemon.isTrapped())
      && !isMysteryEncounterSwitchProtectedPokemon(activePokemon);

    const battlerCount = globalScene.currentBattle.getBattlerCount();
    enemyParty.forEach((pokemon, partyIndex) => {
      if (
        partyIndex >= battlerCount
        && pokemon.trainerSlot === activePokemon.trainerSlot
        && pokemon.isAllowedInBattle()
      ) {
        this.enemySwitchPartyIndexes.push(partyIndex);
      }
    });
  }

  private getEnemySwitchPartyIndex(cursor: number): number {
    return this.enemySwitchPartyIndexes[cursor] ?? -1;
  }

  private getPlayerPokemonAt(partyIndex: number): PlayerPokemon {
    return this.getParty()[partyIndex] as PlayerPokemon;
  }

  public static FilterItemMaxStacks = (pokemon: PlayerPokemon, modifier: PokemonHeldItemModifier) => {
    if (isDestinyKnot(modifier)) {
      return globalScene.canTransferHeldItemModifier(modifier, pokemon)
        ? null
        : i18next.t("partyUiHandler:tooManyItems", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    const matchingModifier = globalScene.findModifierForPokemon(
      m => m.is("PokemonHeldItemModifier") && m.pokemonId === pokemon.id && m.matchType(modifier),
      pokemon,
    ) as PokemonHeldItemModifier;
    if (matchingModifier && matchingModifier.stackCount === matchingModifier.getMaxStackCount()) {
      return i18next.t("partyUiHandler:tooManyItems", { pokemonName: getPokemonNameWithAffix(pokemon, false) });
    }
    return null;
  };

  public static NoEffectMessage = i18next.t("partyUiHandler:anyEffect");

  private isFormChangeItemOption(option: number): boolean {
    return option >= PartyOption.FORM_CHANGE_ITEM && option < PartyOption.Z_CRYSTAL;
  }

  private isZCrystalOption(option: number): boolean {
    return option >= PartyOption.Z_CRYSTAL && option < PartyOption.MOVE_1;
  }

  private normalizeZCrystalModifiers(zCrystalModifiers: ZCrystalModifier[]): void {
    if (zCrystalModifiers.length === 0) {
      return;
    }

    let hasActiveCrystal = false;
    for (const modifier of zCrystalModifiers) {
      if (modifier.active && !hasActiveCrystal) {
        hasActiveCrystal = true;
        continue;
      }

      modifier.active = false;
    }

    if (!hasActiveCrystal) {
      zCrystalModifiers[0].active = true;
    }
  }

  private localizedOptions = [
    PartyOption.SEND_OUT,
    PartyOption.SUMMARY,
    PartyOption.POKEDEX,
    PartyOption.CANCEL,
    PartyOption.APPLY,
    PartyOption.RELEASE,
    PartyOption.TEACH,
    PartyOption.SPLICE,
    PartyOption.UNSPLICE,
    PartyOption.REVIVE,
    PartyOption.TRANSFER,
    PartyOption.UNPAUSE_EVOLUTION,
    PartyOption.PASS_BATON,
    PartyOption.RENAME,
    PartyOption.REVEAL,
    PartyOption.TRANSFORM,
    ...formSelectionOptions.keys(),
    PartyOption.SELECT,
  ];

  constructor() {
    super(UiMode.PARTY);
  }

  setup() {
    const ui = this.getUi();

    const partyContainer = globalScene.add.container(0, 0);
    partyContainer.setName("party");
    partyContainer.setVisible(false);
    ui.add(partyContainer);

    this.partyContainer = partyContainer;

    this.partyBg = globalScene.add.image(0, 0, "party_bg");
    this.partyBg.setName("img-party-bg");
    partyContainer.add(this.partyBg);

    this.partyBg.setOrigin(0, 1);

    const partySlotsContainer = globalScene.add.container(0, 0);
    partySlotsContainer.setName("party-slots");
    partyContainer.add(partySlotsContainer);

    this.partySlotsContainer = partySlotsContainer;

    const partyMessageBoxContainer = globalScene.add.container(0, -32);
    partyMessageBoxContainer.setName("party-msg-box");
    partyContainer.add(partyMessageBoxContainer);

    const partyMessageBox = addWindow(1, 31, 262, 30);
    partyMessageBox.setName("window-party-msg-box");
    partyMessageBox.setOrigin(0, 1);
    partyMessageBoxContainer.add(partyMessageBox);

    this.partyMessageBox = partyMessageBox;

    const partyMessageText = addTextObject(10, 8, defaultMessage, TextStyle.WINDOW, { maxLines: 2 });
    partyMessageText.setName("text-party-msg");

    partyMessageText.setOrigin(0);
    partyMessageBoxContainer.add(partyMessageText);

    this.message = partyMessageText;

    const partyCancelButton = new PartyCancelButton(291, -16);
    partyContainer.add(partyCancelButton);

    this.partyCancelButton = partyCancelButton;

    addBagTextureFrames();
    this.partyStoreBagButton = globalScene.add.container(236, -16).setVisible(false);
    this.partyStoreBagIcon = globalScene.add.sprite(0, 0, "party_to_bag", "normal");
    this.partyStoreBagButton.add([
      this.partyStoreBagIcon,
      addTextObject(-9, -7, i18next.t("partyUiHandler:bag"), TextStyle.PARTY_CANCEL_BUTTON),
    ]);
    partyContainer.add(this.partyStoreBagButton);

    this.optionsContainer = globalScene.add.container(globalScene.scaledCanvas.width - 1, -1);
    partyContainer.add(this.optionsContainer);

    this.iconAnimHandler = new PokemonIconAnimHelper();
    this.iconAnimHandler.setup();

    const partyDiscardModeButton = new PartyDiscardModeButton(DISCARD_BUTTON_X, DISCARD_BUTTON_Y, this);
    partyContainer.add(partyDiscardModeButton);
    this.partyDiscardModeButton = partyDiscardModeButton;

    // prepare move overlay
    this.moveInfoOverlay = new MoveInfoOverlay({
      top: true,
      x: 1,
      y: -MoveInfoOverlay.getHeight() - 1,
      width: globalScene.scaledCanvas.width / 2 - 30,
    });
    ui.add(this.moveInfoOverlay);

    this.options = [];

    this.partySlots = [];
  }

  show(args: any[]): boolean {
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (args.length === 0 || this.active || (phase?.is("PrivateRegistrationPhase") && phase.observer)) {
      return false;
    }

    super.show(args);

    // reset the infoOverlay
    this.moveInfoOverlay.clear();

    this.partyUiMode = args[0] as PartyUiMode;
    this.enemyMedicineId = this.partyUiMode === PartyUiMode.ENEMY_MEDICINE ? args[3] : undefined;
    const privateParty = phase?.is("PrivateFightPhase") || phase?.is("PrivateRegistrationPhase") || phase?.is("PrivateRewardPhase");
    if (privateParty) {
      const { cursor, lastCursor, lastLeftPokemonCursor, lastRightPokemonCursor } = this;
      this.restoreSharedCursor = () => Object.assign(this, { cursor, lastCursor, lastLeftPokemonCursor, lastRightPokemonCursor });
    }
    if (privateParty || (globalScene.twoPlayerMode && phase?.is("SelectModifierPhase"))) {
      // The same directional input must select the same recipient on every client.
      this.partyCancelButton.deselect();
      this.partyDiscardModeButton.deselect();
      this.cursor = this.lastCursor = this.lastLeftPokemonCursor = this.lastRightPokemonCursor = 0;
    }

    this.fieldIndex = args.length > 1 ? (args[1] as number) : -1;
    // Reward parties have stable owners even when encounter battle slots are remapped.
    this.playerContext = args[8];
    this.refreshEnemySwitchPartyIndexes();
    if (this.isEnemyPartyMode()) {
      if (!privateParty) globalScene.waitForEnemyPlayerInput();
    } else if (globalScene.twoPlayerMode && !privateParty) {
      const playerIndex = this.playerContext?.inputPlayerIndex ?? this.getPlayerIndex();
      globalScene.waitForPlayerInput(playerIndex);
    }

    this.selectCallback = args.length > 2 && args[2] instanceof Function ? args[2] : undefined;
    this.selectFilter =
      args.length > 3 && args[3] instanceof Function ? (args[3] as PokemonSelectFilter) : PartyUiHandler.FilterAll;
    this.moveSelectFilter =
      args.length > 4 && args[4] instanceof Function
        ? (args[4] as PokemonMoveSelectFilter)
        : PartyUiHandler.FilterAllMoves;
    this.tmMoveId = args.length > 5 && args[5] ? args[5] : MoveId.NONE;
    this.showMovePp = args.length > 6 && args[6];
    this.storeBagCallback = typeof args[7] === "function" ? args[7] : undefined;
    this.blockInput = false;

    this.partyContainer.setVisible(this.partyUiMode !== PartyUiMode.ENEMY_MEDICINE || !shouldRedactCombatInputOwner());
    this.getUi().bringToTop(this.partyContainer);
    this.getUi().bringToTop(this.moveInfoOverlay);
    const doublePartyLayout = this.usesDoublePartyLayout();
    if (this.getActivePartySlotCount() === 3) {
      this.partyBg.setTexture("party_bg_triple");
    } else if (this.isItemManageMode()) {
      this.partyBg.setTexture(`party_bg${doublePartyLayout ? "_double_manage" : ""}`);
    } else {
      this.partyBg.setTexture(`party_bg${doublePartyLayout ? "_double" : ""}`);
    }

    this.populatePartySlots();
    // If we are currently transferring items, set the icon to its proper state and reveal the button.
    if (this.isItemManageMode()) {
      this.partyDiscardModeButton.toggleIcon(
        this.partyUiMode as typeof PartyUiMode.MODIFIER_TRANSFER | typeof PartyUiMode.DISCARD | typeof PartyUiMode.BAG,
      );
    }
    this.showPartyText();
    this.setCursor(this.partySlots.length ? 0 : 6);

    return true;
  }

  private processSummaryOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    ui.playSelect();
    const phase = globalScene.phaseManager.getCurrentPhase();
    const readOnly = phase?.is("PrivateFightPhase") || phase?.is("PrivateRegistrationPhase")
      || phase?.is("PrivatePauseMenuPhase") || phase?.is("PrivateRewardPhase");
    ui.setModeWithoutClear(UiMode.SUMMARY, pokemon, readOnly ? SummaryUiMode.READ_ONLY : undefined, undefined, undefined, pokemon.isPlayer()).then(() =>
      this.clearOptions(),
    );
    return true;
  }

  private processPokedexOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    ui.playSelect();
    const attributes = {
      shiny: pokemon.shiny,
      variant: pokemon.variant,
      form: pokemon.formIndex,
      female: pokemon.gender === Gender.FEMALE,
    };
    ui.setOverlayMode(UiMode.POKEDEX_PAGE, pokemon.species, attributes).then(() => this.clearOptions());
    return true;
  }

  private processUnpauseEvolutionOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase") || phase.is("PrivateFightPhase")) {
      this.clearOptions();
      if ((phase.is("PrivateRewardPhase") && this.partyUiMode !== PartyUiMode.CHECK) || !phase.editTeamPokemon({
        kind: "set-evolution-paused", revision: phase.is("PrivateRewardPhase") ? phase.rewardRevision : phase.teamEditRevision, pokemonId: pokemon.id,
        paused: !pokemon.pauseEvolutions,
      })) ui.playError();
      else ui.playSelect();
      return true;
    }
    this.clearOptions();
    ui.playSelect();
    pokemon.pauseEvolutions = !pokemon.pauseEvolutions;
    this.showText(
      i18next.t(pokemon.pauseEvolutions ? "partyUiHandler:pausedEvolutions" : "partyUiHandler:unpausedEvolutions", {
        pokemonName: getPokemonNameWithAffix(pokemon, false),
      }),
      undefined,
      () => this.showText("", 0),
      null,
      true,
    );
    return true;
  }

  private processUnspliceOption(pokemon: PlayerPokemon): boolean {
    const ui = this.getUi();
    this.clearOptions();
    ui.playSelect();
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase")) {
      return this.partyUiMode === PartyUiMode.CHECK && phase.confirmPartyAction("unsplice", pokemon.id);
    }
    this.showText(
      i18next.t("partyUiHandler:unspliceConfirmation", {
        fusionName: pokemon.fusionSpecies?.name,
        pokemonName: pokemon.getName(),
      }),
      null,
      () => {
        ui.setModeWithoutClear(
          UiMode.CONFIRM,
          () => {
            const fusionName = pokemon.getName();
            pokemon.unfuse().then(() => {
              this.clearPartySlots();
              this.populatePartySlots();
              ui.setMode(UiMode.PARTY);
              this.showText(
                i18next.t("partyUiHandler:wasReverted", {
                  fusionName,
                  pokemonName: pokemon.getName(false),
                }),
                undefined,
                () => {
                  ui.setMode(UiMode.PARTY);
                  this.showText("", 0);
                },
                null,
                true,
              );
            });
          },
          () => {
            ui.setMode(UiMode.PARTY);
            this.showText("", 0);
          },
        );
      },
    );
    return true;
  }

  private processReleaseOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    this.clearOptions();
    ui.playSelect();
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase")) {
      return this.partyUiMode === PartyUiMode.CHECK && phase.confirmPartyAction("release", pokemon.id);
    }
    if (phase.is("PrivateFightPhase")) {
      return this.partyUiMode === PartyUiMode.SWITCH && phase.confirmHardcoreRelease(pokemon.id);
    }
    // In release mode, we do not ask for confirmation when clicking release.
    if (this.partyUiMode === PartyUiMode.RELEASE) {
      this.doRelease(this.cursor);
      return true;
    }
    if (this.cursor >= this.getActivePartySlotCount() || !pokemon.isAllowedInBattle()) {
      this.blockInput = true;
      this.showText(
        i18next.t("partyUiHandler:releaseConfirmation", {
          pokemonName: getPokemonNameWithAffix(pokemon, false),
        }),
        null,
        () => {
          this.blockInput = false;
          ui.setModeWithoutClear(
            UiMode.CONFIRM,
            () => {
              ui.setMode(UiMode.PARTY);
              this.doRelease(this.cursor);
            },
            () => {
              ui.setMode(UiMode.PARTY);
              this.showText("", 0);
            },
          );
        },
      );
    } else {
      this.showText(i18next.t("partyUiHandler:releaseInBattle"), null, () => this.showText("", 0), null, true);
    }
    return true;
  }

  private processRenameOption(pokemon: Pokemon): boolean {
    const ui = this.getUi();
    const phase = globalScene.phaseManager.getCurrentPhase();
    const privateReward = phase.is("PrivateRewardPhase") ? phase : undefined;
    const privateFight = phase.is("PrivateFightPhase") ? phase : undefined;
    const privateEditor = privateReward ?? privateFight;
    if (privateReward && (this.partyUiMode !== PartyUiMode.CHECK || !privateReward.canEditTeam)) return false;
    if (privateFight && !privateFight.canEditTeam) return false;
    const revision = privateReward?.rewardRevision ?? privateFight?.teamEditRevision;
    const alive = () => !privateEditor || (globalScene.phaseManager.getCurrentPhase() === privateEditor
      && ui.getMode() === UiMode.RENAME_POKEMON
      && privateEditor.canEditTeam && (privateReward?.rewardRevision ?? privateFight?.teamEditRevision) === revision);
    this.clearOptions();
    ui.playSelect();
    ui.setModeWithoutClear(
      UiMode.RENAME_POKEMON,
      {
        buttonActions: [
          (nickname: string) => {
            if (!alive()) return;
            ui.playSelect();
            if (privateEditor) {
              if (!privateEditor.editTeamPokemon({ kind: "rename", revision: revision!, pokemonId: pokemon.id, nickname })) {
                ui.playError();
              }
              return;
            }
            pokemon.nickname = nickname;
            pokemon.updateInfo();
            this.clearPartySlots();
            this.populatePartySlots();
            ui.setMode(UiMode.PARTY);
          },
          () => {
            if (!alive()) return;
            ui.setMode(UiMode.PARTY);
          },
        ],
      },
      pokemon,
    );
    return true;
  }

  private canOpenFormSelectionMenu(pokemon: Pokemon, owner: PlayerIndex): boolean {
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase")) {
      return this.partyUiMode === PartyUiMode.CHECK && phase.canEditForms && phase.seat === owner
        && globalScene.getPlayerIndexForPokemon(pokemon) === owner;
    }
    return this.partyUiMode === PartyUiMode.CHECK
      && globalScene.phaseManager.getCurrentPhase().is("SelectModifierPhase")
      && globalScene.activePlayerIndex === owner
      && globalScene.inputOwner !== "ep"
      && (typeof globalScene.inputOwner !== "number" || globalScene.inputOwner === owner)
      && globalScene.getPlayerIndexForPokemon(pokemon) === owner;
  }

  private processFormSelection(pokemon: PlayerPokemon, item: FormChangeItem): boolean {
    const ui = this.getUi();
    const owner = this.getPlayerIndex();
    const target = getFormSelectionTarget(pokemon, item);
    if (!target || !this.canOpenFormSelectionMenu(pokemon, owner)) {
      return false;
    }
    const phase = globalScene.phaseManager.getCurrentPhase();
    const privateReward = phase.is("PrivateRewardPhase") ? phase : undefined;
    const revision = privateReward?.rewardRevision;
    const alive = () => !privateReward || (globalScene.phaseManager.getCurrentPhase() === privateReward
      && privateReward.canEditForms && privateReward.rewardRevision === revision);

    const indices = target.species.forms.flatMap((form, index) =>
      !target.formKeys || target.formKeys.includes(form.formKey) ? [index] : [],
    );
    const options: OptionSelectItem[] = indices.map(index => ({
      label: target.species.getFormNameToDisplay(index),
      style: index === target.index ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW,
      handler: () => {
        if (!alive()) return true;
        ui.revertMode().then(restored => {
          if (!restored || !alive() || ui.getMode() !== UiMode.PARTY || !this.canOpenFormSelectionMenu(pokemon, owner)) {
            return;
          }
          const change = getFormSelectionChange(pokemon, item, index);
          if (change) {
            this.clearOptions();
            if (privateReward) {
              privateReward.editForm({ kind: "select-form", revision: revision!, pokemonId: pokemon.id, item, formIndex: index });
              return;
            }
            globalScene.phaseManager.overridePhase(globalScene.phaseManager.create("FormChangePhase", pokemon, change, true, owner));
          }
        });
        return true;
      },
    }));
    options.push({ label: i18next.t("partyUiHandler:cancel"), handler: () => { if (alive()) ui.revertMode(); return true; } });
    ui.setOverlayMode(UiMode.OPTION_SELECT, { options, maxOptions: 7, initialCursor: indices.indexOf(target.index) });
    return true;
  }

  private processZCrystalOption(pokemon: Pokemon, option: number): boolean {
    const modifier = this.getZCrystalModifiers(pokemon)[option - PartyOption.Z_CRYSTAL];
    if (!modifier) {
      return false;
    }

    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase")) {
      this.clearOptions();
      return phase.editForm({ kind: "select-z-crystal", revision: phase.rewardRevision,
        pokemonId: pokemon.id, crystal: modifier.zCrystal });
    }

    for (const zCrystalModifier of this.getZCrystalModifiers(pokemon)) {
      zCrystalModifier.active = zCrystalModifier === modifier;
    }

    this.clearOptions();
    globalScene.updateModifiers(true, true, this.getPlayerIndex());
    this.getUi().playSelect();
    this.showText(`${modifier.type.name} was selected.`, undefined, () => this.showText("", 0), undefined, true);
    return true;
  }

  // TODO: Does this need to check that selectCallback exists?
  private processTransferOption(): boolean {
    const ui = this.getUi();
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase")) {
      const source = this.getPlayerPokemonAt(this.transferCursor);
      const items = this.getTransferrableItemsFromPokemon(source);
      const selected = this.transferAll ? items.map((item, i) => ({ item, quantity: this.transferQuantitiesMax[i] })).reverse()
        : [{ item: items[this.transferOptionCursor], quantity: this.transferQuantities[this.transferOptionCursor] }];
      const target = this.getPlayerPokemonAt(this.cursor);
      const accepted = phase.manageHeldItems("transfer", source.id, selected, target.id);
      this.clearTransfer();
      this.clearOptions();
      if (!accepted) ui.playError();
      return true;
    }
    if (this.transferCursor !== this.cursor) {
      if (this.transferAll) {
        this.getTransferrableItemsFromPokemon(this.getPlayerPokemonAt(this.transferCursor)).forEach(
          (_, i, array) => {
            const invertedIndex = array.length - 1 - i;
            (this.selectCallback as PartyModifierTransferSelectCallback)(
              this.transferCursor,
              invertedIndex,
              this.transferQuantitiesMax[invertedIndex],
              this.cursor,
            );
          },
        );
      } else {
        (this.selectCallback as PartyModifierTransferSelectCallback)(
          this.transferCursor,
          this.transferOptionCursor,
          this.transferQuantities[this.transferOptionCursor],
          this.cursor,
        );
      }
    }
    this.clearTransfer();
    this.clearOptions();
    ui.playSelect();
    return true;
  }

  // TODO: This will be largely changed with the modifier rework
  private processModifierTransferModeInput(pokemon: PlayerPokemon) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];
    const allItems = this.getTransferrableItemsFromPokemon(pokemon);
    // get the index of the "All" option.
    const allCursorIndex = allItems.length;

    if (this.transferMode && option === PartyOption.TRANSFER) {
      return this.processTransferOption();
    }

    // TODO: Revise this condition
    if (!this.transferMode) {
      this.startTransfer();

      let ableToTransferText: string;
      const party = this.getParty();
      const selectedItems =
        this.transferOptionCursor === allCursorIndex ? allItems : [allItems[this.transferOptionCursor]];
      for (let p = 0; p < party.length; p++) {
        // this for loop goes through each of the party pokemon
        const newPokemon = party[p];
        // this next bit checks to see if the the selected item from the original transfer pokemon exists on the new pokemon `p`
        // this returns `undefined` if the new pokemon doesn't have the item at all, otherwise it returns the `pokemonHeldItemModifier` for that item
        const matchingModifiers: (PokemonHeldItemModifier | undefined)[] = [];
        if (this.transferOptionCursor === allCursorIndex) {
          // if "All" is selected, check all items
          for (const item of allItems) {
            matchingModifiers.push(
              globalScene.findModifierForPlayer(
                m => m.is("PokemonHeldItemModifier") && m.pokemonId === newPokemon.id && m.matchType(item),
                this.getPlayerIndex(),
              ) as PokemonHeldItemModifier | undefined,
            );
          }
        } else {
          // otherwise only check the selected item
          matchingModifiers.push(
            globalScene.findModifierForPlayer(
              m =>
                m.is("PokemonHeldItemModifier")
                && m.pokemonId === newPokemon.id
                && m.matchType(allItems[this.transferOptionCursor]),
              this.getPlayerIndex(),
            ) as PokemonHeldItemModifier | undefined,
          );
        }
        const hasMatchingModifier = matchingModifiers.some(m => m !== undefined); // checks if any items match
        const partySlot = this.partySlots.find(m => m.getPokemon() === newPokemon)!; // this gets pokemon [p] for us
        if (p === this.transferCursor) {
          // this relates to the transfer pokemon. We set the text to be blank so there's no "Able"/"Not able" text
          ableToTransferText = "";
          // this skips adding the able/not able labels on the pokemon doing the transfer
        } else if (selectedItems.some(isDestinyKnot)) {
          const ableAmount = selectedItems.filter((item, index) =>
            isDestinyKnot(item)
              ? globalScene.canTransferHeldItemModifier(item, newPokemon)
              : !matchingModifiers[index] || matchingModifiers[index].getCountUnderMax() > 0,
          ).length;
          ableToTransferText = i18next.t(ableAmount ? "partyUiHandler:able" : "partyUiHandler:notAble");
          ableToTransferText += ableAmount && selectedItems.length > 1 ? ` (${ableAmount})` : "";
        } else if (hasMatchingModifier) {
          // if matchingModifier exists then the item exists on the new pokemon
          ableToTransferText = i18next.t("partyUiHandler:notAble"); // start with not able
          /** The amount of items that can be transferred in the `All` option */
          let ableAmount = 0;
          for (const modifier of matchingModifiers) {
            if (!modifier || modifier.getCountUnderMax() > 0) {
              // if the modifier doesn't exist, or the stack count isn't at max, then we can transfer at least 1 stack
              ableToTransferText = i18next.t("partyUiHandler:able");
              ableAmount++;
            }
          }
          // only show the amount if an item can be transferred and there are multiple items
          ableToTransferText += ableAmount && matchingModifiers.length > 1 ? ` (${ableAmount})` : "";
        } else {
          // if no item matches, that means the pokemon doesn't have any of the item, and we need to show "Able"
          ableToTransferText = i18next.t("partyUiHandler:able");
          // only show the amount if there are multiple items
          ableToTransferText += matchingModifiers.length > 1 ? ` (${matchingModifiers.length})` : "";
        }
        partySlot.slotHpLabel.setVisible(false);
        partySlot.slotHpBar.setVisible(false);
        partySlot.slotHpOverlay.setVisible(false);
        partySlot.slotHpText.setVisible(false);
        partySlot.slotDescriptionLabel.setText(ableToTransferText);
        partySlot.slotDescriptionLabel.setVisible(true);
      }
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    if (option === PartyOption.SUMMARY) {
      return this.processSummaryOption(pokemon);
    }
    if (option === PartyOption.POKEDEX) {
      return this.processPokedexOption(pokemon);
    }
    if (option === PartyOption.UNPAUSE_EVOLUTION) {
      return this.processUnpauseEvolutionOption(pokemon);
    }
    if (option === PartyOption.RENAME) {
      return this.processRenameOption(pokemon);
    }

    return false;
  }

  // TODO: Might need to check here for when this.transferMode is active.
  private processModifierTransferModeLeftRightInput(button: Button) {
    if (!this.isItemManageMode()) {
      return false;
    }
    let success = false;
    const option = this.options[this.optionsCursor];
    if (button === Button.LEFT) {
      /** Decrease quantity for the current item and update UI */
      this.transferQuantities[option] =
        this.transferQuantities[option] === 1
          ? this.transferQuantitiesMax[option]
          : this.transferQuantities[option] - 1;
      this.updateOptions();
      success = this.setCursor(
        this.optionsCursor,
      ); /** Place again the cursor at the same position. Necessary, otherwise the cursor disappears */
    }
    if (button === Button.RIGHT) {
      /** Increase quantity for the current item and update UI */
      this.transferQuantities[option] =
        this.transferQuantities[option] === this.transferQuantitiesMax[option]
          ? 1
          : this.transferQuantities[option] + 1;
      this.updateOptions();
      success = this.setCursor(
        this.optionsCursor,
      ); /** Place again the cursor at the same position. Necessary, otherwise the cursor disappears */
    }
    return success;
  }

  // TODO: Might need to check here for when this.transferMode is active.
  private processModifierTransferModeUpDownInput(button: Button.UP | Button.DOWN) {
    let success = false;
    const option = this.options[this.optionsCursor];

    if (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER) {
      if (option !== PartyOption.ALL) {
        this.transferQuantities[option] = this.transferQuantitiesMax[option];
      }
      this.updateOptions();
    }
    success = this.moveOptionCursor(button);

    return success;
  }

  private processDiscardMenuInput(pokemon: PlayerPokemon) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];
    this.clearOptions();

    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase.is("PrivateRewardPhase")) {
      if (!phase.canManageItems) return false;
      const revision = phase.rewardRevision;
      const all = this.getTransferrableItemsFromPokemon(pokemon);
      const items = option === PartyOption.ALL ? all.map((item, i) => ({ item, quantity: this.transferQuantities[i] }))
        : [{ item: all[option], quantity: this.transferQuantities[option] }];
      const alive = () => this.active && globalScene.phaseManager.getCurrentPhase() === phase
        && phase.canManageItems && phase.rewardRevision === revision;
      const cancel = () => { if (alive()) void ui.revertMode().then(() => { if (alive()) this.showPartyText(); }); };
      this.showText(i18next.t("partyUiHandler:discardConfirmation"), 0, () => {
        if (alive()) void ui.setOverlayMode(UiMode.CONFIRM, () => {
          if (!alive()) return;
          if (!phase.manageHeldItems("discard", pokemon.id, items)) { ui.playError(); cancel(); }
        }, cancel);
      });
      return true;
    }

    this.blockInput = true;
    this.showText(i18next.t("partyUiHandler:discardConfirmation"), null, () => {
      this.blockInput = false;
      ui.setModeWithoutClear(
        UiMode.CONFIRM,
        () => {
          ui.setMode(UiMode.PARTY);
          this.doDiscard(option, pokemon);
        },
        () => {
          ui.setMode(UiMode.PARTY);
          this.showPartyText();
        },
      );
    });

    return true;
  }

  private doDiscard(option: PartyOption, pokemon: PlayerPokemon) {
    const itemModifiers = this.getTransferrableItemsFromPokemon(pokemon);
    this.clearOptions();

    if (option === PartyOption.ALL) {
      // Discard all currently held items
      for (let i = 0; i < itemModifiers.length; i++) {
        globalScene.tryDiscardHeldItemModifier(itemModifiers[i], this.transferQuantities[i]);
      }
    } else {
      // Discard the currently selected item
      globalScene.tryDiscardHeldItemModifier(itemModifiers[option], this.transferQuantities[option]);
    }
  }

  private moveOptionCursor(button: Button.UP | Button.DOWN): boolean {
    if (button === Button.UP) {
      return this.setCursor(this.optionsCursor ? this.optionsCursor - 1 : this.options.length - 1);
    }
    return this.setCursor(this.optionsCursor < this.options.length - 1 ? this.optionsCursor + 1 : 0);
  }

  private processRememberMoveModeInput(pokemon: PlayerPokemon) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];

    // clear overlay on cancel
    this.moveInfoOverlay.clear();
    const filterResult = (this.selectFilter as PokemonSelectFilter)(pokemon);
    if (filterResult === null) {
      this.selectCallback?.(this.cursor, option);
      this.clearOptions();
    } else {
      this.clearOptions();
      this.showText(filterResult as string, undefined, () => this.showText("", 0), undefined, true);
    }
    ui.playSelect();
    return true;
  }

  private processRememberMoveModeUpDownInput(button: Button.UP | Button.DOWN) {
    let success = false;

    success = this.moveOptionCursor(button);

    // show move description
    const option = this.options[this.optionsCursor];
    const pokemon = this.getParty()[this.cursor];
    const learnableMoves = pokemon.getLearnableLevelMoves();
    const moveId = learnableMoves[option]?.[1];
    const move = moveId === undefined ? undefined : allMoves[moveId];
    if (move) {
      this.moveInfoOverlay.show(move);
    } else {
      // or hide the overlay, in case it's the cancel button
      this.moveInfoOverlay.clear();
    }

    return success;
  }

  private getTransferrableItemsFromPokemon(pokemon: PlayerPokemon) {
    return globalScene.findModifiersForPlayer(
      m => m.is("PokemonHeldItemModifier") && m.isTransferable && m.pokemonId === pokemon.id,
      this.getPlayerIndex(),
    ) as PokemonHeldItemModifier[];
  }

  private getFilterResult(option: number, pokemon: PlayerPokemon): string | null {
    let filterResult: string | null;
    if (option !== PartyOption.TRANSFER && option !== PartyOption.SPLICE) {
      filterResult = (this.selectFilter as PokemonSelectFilter)(pokemon);
      if (filterResult === null && (option === PartyOption.SEND_OUT || option === PartyOption.PASS_BATON)) {
        filterResult = this.FilterChallengeLegal(pokemon);
      }
      if (filterResult === null && this.partyUiMode === PartyUiMode.MOVE_MODIFIER) {
        filterResult = this.moveSelectFilter(pokemon.moveset[this.optionsCursor]);
      }
    } else {
      filterResult = (this.selectFilter as PokemonModifierTransferSelectFilter)(
        pokemon,
        this.getTransferrableItemsFromPokemon(this.getPlayerPokemonAt(this.transferCursor))[
          this.transferOptionCursor
        ],
      );
    }
    return filterResult;
  }

  private processActionButtonForOptions(option: PartyOption) {
    const ui = this.getUi();
    if (option === PartyOption.CANCEL) {
      return this.processOptionMenuInput(Button.CANCEL);
    }

    // If the input has been already processed we are done, otherwise move on until the correct option is found
    const pokemon = this.getParty()[this.cursor];

    if (this.isEnemySwitchMode()) {
      if (option === PartyOption.SUMMARY) {
        return this.processSummaryOption(pokemon);
      }

      if (option === PartyOption.SEND_OUT && this.selectCallback) {
        this.clearOptions();
        const selectCallback = this.selectCallback;
        this.selectCallback = null;
        selectCallback(this.getEnemySwitchPartyIndex(this.cursor), option);
        return true;
      }
      return false;
    }

    const playerPokemon = pokemon as PlayerPokemon;

    // TODO: Careful about using success for the return values here. Find a better way
    // PartyOption.ALL, and options specific to the mode (held items)
    if (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER) {
      return this.processModifierTransferModeInput(playerPokemon);
    }

    if (this.partyUiMode === PartyUiMode.DISCARD) {
      return this.processDiscardMenuInput(playerPokemon);
    }

    // options specific to the mode (moves)
    if (this.partyUiMode === PartyUiMode.REMEMBER_MOVE_MODIFIER) {
      return this.processRememberMoveModeInput(playerPokemon);
    }

    // These are the options that do not involve a callback
    if (option === PartyOption.SUMMARY) {
      return this.processSummaryOption(pokemon);
    }
    if (option === PartyOption.POKEDEX) {
      return this.processPokedexOption(pokemon);
    }
    if (option === PartyOption.UNPAUSE_EVOLUTION) {
      return this.processUnpauseEvolutionOption(pokemon);
    }
    if (option === PartyOption.UNSPLICE) {
      return this.processUnspliceOption(playerPokemon);
    }
    if (option === PartyOption.RENAME) {
      return this.processRenameOption(pokemon);
    }

    const selectionItem = formSelectionOptions.get(option);
    if (selectionItem !== undefined) {
      return this.processFormSelection(playerPokemon, selectionItem);
    }

    if (option === PartyOption.REVEAL || option === PartyOption.TRANSFORM) {
      const reveal = option === PartyOption.REVEAL;
      if (!this.canOpenFormSelectionMenu(pokemon, this.getPlayerIndex())
        || !(reveal ? canRevealPenPalMew(pokemon) : canTransformPenPalMew(pokemon))) return false;
      const phase = globalScene.phaseManager.getCurrentPhase();
      this.clearOptions();
      if (phase.is("PrivateRewardPhase")) {
        return phase.editForm({ kind: "pen-pal-form", revision: phase.rewardRevision, pokemonId: pokemon.id, reveal });
      }
      globalScene.phaseManager.overridePhase(globalScene.phaseManager.create("PenPalRevealPhase", playerPokemon, true, reveal));
      return true;
    }

    if (
      this.isZCrystalOption(option)
      && this.canOpenFormSelectionMenu(pokemon, this.getPlayerIndex())
      && this.partyUiMode === PartyUiMode.CHECK
    ) {
      return this.processZCrystalOption(pokemon, option);
    }

    // This is only relevant for PartyUiMode.CHECK
    if (
      this.isFormChangeItemOption(option)
      && this.canOpenFormSelectionMenu(pokemon, this.getPlayerIndex())
      && this.partyUiMode === PartyUiMode.CHECK
    ) {
      const formChangeItemModifiers = this.getFormChangeItemsModifiers(pokemon);
      const modifier = formChangeItemModifiers[option - PartyOption.FORM_CHANGE_ITEM];
      if (!modifier) {
        return false;
      }
      const phase = globalScene.phaseManager.getCurrentPhase();
      if (phase.is("PrivateRewardPhase")) {
        this.clearOptions();
        return phase.editForm({ kind: "set-form-item", revision: phase.rewardRevision,
          pokemonId: pokemon.id, item: modifier.formChangeItem, active: !modifier.active });
      }

      if (
        !modifier.active
        && pokemon.hasSpecies(SpeciesId.PIKACHU)
        && isCosplayPikachuScarfItem(modifier.formChangeItem)
      ) {
        for (const otherModifier of formChangeItemModifiers) {
          if (
            otherModifier !== modifier
            && otherModifier.active
            && isCosplayPikachuScarfItem(otherModifier.formChangeItem)
          ) {
            otherModifier.active = false;
          }
        }
      }
      if (!modifier.active && modifier.is("PartnerCapModifier")) {
        modifier.originalForm = PartnerCapModifier.getUncappedForm(pokemon);
      }
      modifier.active = !modifier.active;
      globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeItemTrigger, false, true);
    }

    // This is processed before the filter result since releasing does not depend on status.
    if (option === PartyOption.RELEASE) {
      return this.processReleaseOption(playerPokemon);
    }

    // If the pokemon is filtered out for this option, we cannot continue
    const filterResult = this.getFilterResult(option, playerPokemon);
    if (filterResult) {
      this.clearOptions();
      this.showText(filterResult as string, undefined, () => this.showText("", 0), undefined, true);
      return true;
    }

    // For what modes is a selectCallback needed?
    // PartyUiMode.SELECT (SELECT)
    // PartyUiMode.RELEASE (RELEASE)
    // PartyUiMode.FAINT_SWITCH (SEND_OUT or PASS_BATON (?))
    // PartyUiMode.REVIVAL_BLESSING (REVIVE)
    // PartyUiMode.MODIFIER_TRANSFER (held items, and ALL)
    // PartyUiMode.CHECK --- no specific option, only relevant on cancel?
    // PartyUiMode.SPLICE (SPLICE)
    // PartyUiMode.MOVE_MODIFIER (MOVE_1, MOVE_2, MOVE_3, MOVE_4)
    // PartyUiMode.TM_MODIFIER (TEACH)
    // PartyUiMode.REMEMBER_MOVE_MODIFIER (no specific option, callback is invoked when selecting a move)
    // PartyUiMode.MODIFIER (APPLY option)
    // PartyUiMode.POST_BATTLE_SWITCH (SEND_OUT)

    // These are the options that need a callback
    if (this.partyUiMode === PartyUiMode.SPLICE) {
      if (option === PartyOption.SPLICE) {
        (this.selectCallback as PartyModifierSpliceSelectCallback)(this.transferCursor, this.cursor);
        this.clearTransfer();
      } else if (option === PartyOption.APPLY) {
        this.startTransfer();
      }
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    // This is used when switching out using the Pokemon command (possibly holding a Baton held item). In this case there is no callback.
    if (
      (option === PartyOption.PASS_BATON || option === PartyOption.SEND_OUT)
      && this.partyUiMode === PartyUiMode.SWITCH
    ) {
      this.clearOptions();
      const phase = globalScene.phaseManager.getCurrentPhase();
      if (phase.is("PrivateFightPhase")) {
        if (!phase.chooseSwitch(playerPokemon.id, option === PartyOption.PASS_BATON)) {
          this.showText(phase.getSwitchBlock(option === PartyOption.PASS_BATON)
            || i18next.t("partyUiHandler:cantBeUsed", { pokemonName: playerPokemon.getNameToRender() }),
            undefined, () => this.showText("", 0), undefined, true);
        }
        return true;
      }
      (globalScene.phaseManager.getCurrentPhase() as CommandPhase).handleCommand(
        Command.POKEMON,
        this.cursor,
        option === PartyOption.PASS_BATON,
      );
    }

    if (
      [
        PartyOption.SEND_OUT, // When sending out at the start of battle, or due to an effect
        PartyOption.PASS_BATON, // When passing the baton due to the Baton Pass move
        PartyOption.REVIVE,
        PartyOption.APPLY,
        PartyOption.TEACH,
        PartyOption.MOVE_1,
        PartyOption.MOVE_2,
        PartyOption.MOVE_3,
        PartyOption.MOVE_4,
        PartyOption.SELECT,
      ].includes(option)
      && this.selectCallback
    ) {
      this.clearOptions();
      const selectCallback = this.selectCallback;
      this.selectCallback = null;
      selectCallback(this.cursor, option);
      return true;
    }

    return false;
  }

  private processOptionMenuInput(button: Button) {
    const ui = this.getUi();
    const option = this.options[this.optionsCursor];

    // Button.CANCEL has no special behavior for any option
    if (button === Button.CANCEL) {
      this.clearOptions();
      ui.playSelect();
      return true;
    }

    if (button === Button.ACTION) {
      return this.processActionButtonForOptions(option);
    }

    if (button === Button.UP || button === Button.DOWN) {
      if (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER) {
        return this.processModifierTransferModeUpDownInput(button);
      }

      if (this.partyUiMode === PartyUiMode.REMEMBER_MOVE_MODIFIER) {
        return this.processRememberMoveModeUpDownInput(button);
      }

      return this.moveOptionCursor(button);
    }

    if ((button === Button.LEFT || button === Button.RIGHT) && this.isItemManageMode()) {
      return this.processModifierTransferModeLeftRightInput(button);
    }

    return false;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    if (this.pendingPrompt || this.blockInput) {
      return false;
    }

    if (this.awaitingActionInput) {
      if ((button === Button.ACTION || button === Button.CANCEL) && this.onActionInput) {
        ui.playSelect();
        const originalOnActionInput = this.onActionInput;
        this.onActionInput = null;
        originalOnActionInput();
        this.awaitingActionInput = false;
        return true;
      }
      return false;
    }

    if (this.optionsMode) {
      let success = false;
      success = this.processOptionMenuInput(button);
      if (success) {
        ui.playSelect();
      }
      return success;
    }

    if (button === Button.ACTION) {
      return this.processPartyActionInput();
    }

    if (button === Button.CANCEL) {
      return this.processPartyCancelInput();
    }

    if (button === Button.UP || button === Button.DOWN || button === Button.RIGHT || button === Button.LEFT) {
      return this.processPartyDirectionalInput(button);
    }

    return false;
  }

  private allowCancel(): boolean {
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (this.partyUiMode === PartyUiMode.SELECT && phase?.is("PrivateRegistrationPhase")) return phase.canCancelParty;
    return !(this.partyUiMode === PartyUiMode.FAINT_SWITCH || this.partyUiMode === PartyUiMode.ENEMY_REPLACEMENT
      || this.partyUiMode === PartyUiMode.REVIVAL_BLESSING);
  }

  /**
   * Return whether this UI handler is responsible for managing items.
   * Used to ensure proper placement of mode toggle buttons in the UI, etc.
   * @returns Whether the current handler is responsible for managing items.
   */
  private isItemManageMode(): boolean {
    return this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER || this.partyUiMode === PartyUiMode.DISCARD || this.partyUiMode === PartyUiMode.BAG;
  }

  private processPartyActionInput(): boolean {
    const ui = this.getUi();
    if (this.cursor === STORE_BAG_CURSOR) {
      if (!this.storeBagCallback) {
        return false;
      }
      const callback = this.storeBagCallback;
      this.storeBagCallback = undefined;
      this.blockInput = true;
      ui.playSelect();
      callback();
      return true;
    }
    if (this.cursor < 6) {
      if (this.partyUiMode === PartyUiMode.ENEMY_MEDICINE) {
        const index = this.getEnemySwitchPartyIndex(this.cursor);
        const target = globalScene.getEnemyParty()[index];
        if (!target || !this.enemyMedicineId || !getEnemyRecoveryItem(this.enemyMedicineId, target)) {
          ui.playError();
        } else if (this.selectCallback) {
          const callback = this.selectCallback;
          this.selectCallback = null;
          callback(index, PartyOption.APPLY);
        }
        return true;
      }
      if (this.partyUiMode === PartyUiMode.BAG) {
        const pokemon = this.getParty()[this.cursor];
        if (!pokemon?.isPlayer()) {
          return false;
        }
        ui.playSelect();
        void ui.setOverlayMode(UiMode.BAG, this.getPlayerIndex(), pokemon, () => {
          if (!this.active || ui.getMode() !== UiMode.PARTY) return;
          this.clearPartySlots();
          this.populatePartySlots();
          this.showPartyText();
        });
        return true;
      }
      if (
        (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER && !this.transferMode)
        || this.partyUiMode === PartyUiMode.DISCARD
      ) {
        /** Initialize item quantities for the selected Pokemon */
        const itemModifiers = globalScene.findModifiersForPlayer(
          m =>
            m.is("PokemonHeldItemModifier")
            && m.isTransferable
            && m.pokemonId === this.getParty()[this.cursor].id,
          this.getPlayerIndex(),
        ) as PokemonHeldItemModifier[];
        this.transferQuantities = itemModifiers.map(item => item.getStackCount());
        this.transferQuantitiesMax = itemModifiers.map(item => item.getStackCount());
      }
      this.showOptions();
      ui.playSelect();
    }

    // Cycle item management modes only when no transfer is in progress.
    // Prevent changing mode, when currently transfering an item
    if (this.cursor === 7 && !this.transferMode) {
      switch (this.partyUiMode) {
        case PartyUiMode.DISCARD:
          this.partyUiMode = PartyUiMode.BAG;
          break;
        case PartyUiMode.BAG:
          this.partyUiMode = PartyUiMode.MODIFIER_TRANSFER;
          break;
        case PartyUiMode.MODIFIER_TRANSFER:
          this.partyUiMode = PartyUiMode.DISCARD;
          break;
        default:
          ui.playError();
          return false;
      }
      this.partyDiscardModeButton.toggleIcon(this.partyUiMode);
      this.showPartyText();
      ui.playSelect();
      return true;
    }

    // Pressing return button
    if (this.cursor === 6) {
      if (this.allowCancel()) {
        return this.processInput(Button.CANCEL);
      }
      ui.playError();
    }
    return true;
  }

  private processPartyCancelInput(): boolean {
    const ui = this.getUi();
    if (
      (this.partyUiMode === PartyUiMode.MODIFIER_TRANSFER || this.partyUiMode === PartyUiMode.SPLICE)
      && this.transferMode
    ) {
      this.clearTransfer();
      ui.playSelect();
    } else if (this.allowCancel()) {
      this.partyDiscardModeButton.clear();
      if (this.selectCallback) {
        const selectCallback = this.selectCallback;
        this.selectCallback = null;
        selectCallback(6, PartyOption.CANCEL);
        ui.playSelect();
      } else {
        ui.setMode(UiMode.COMMAND, this.fieldIndex);
        ui.playSelect();
      }
    }
    return true;
  }

  private processPartyDirectionalInput(button: Button.UP | Button.DOWN | Button.LEFT | Button.RIGHT): boolean {
    const ui = this.getUi();
    const slotCount = this.partySlots.length;
    const battlerCount = this.getActivePartySlotCount();
    const doublePartyLayout = this.usesDoublePartyLayout();

    if (this.lastCursor >= 0 && this.lastCursor < Math.min(battlerCount, slotCount)) {
      this.lastLeftPokemonCursor = this.lastCursor;
    }
    if (this.lastCursor >= battlerCount && this.lastCursor < slotCount) {
      this.lastRightPokemonCursor = this.lastCursor;
    }

    let success = false;
    if (this.storeBagCallback) {
      let target: number | undefined;
      if (this.cursor === STORE_BAG_CURSOR) {
        target = button === Button.RIGHT ? 6
          : button === Button.LEFT ? this.lastLeftPokemonCursor
            : button === Button.UP ? slotCount - 1 : 0;
      } else if (this.cursor === 6 && button === Button.LEFT) {
        target = STORE_BAG_CURSOR;
      } else if (this.cursor === slotCount - 1 && button === Button.DOWN) {
        target = STORE_BAG_CURSOR;
      }
      if (target !== undefined) {
        success = this.setCursor(target);
        if (success) {
          ui.playSelect();
        }
        return success;
      }
    }
    if (battlerCount === 3 && this.isItemManageMode() && (button === Button.UP || button === Button.DOWN)) {
      const slots = Array.from({ length: slotCount }, (_, i) => i);
      const order = [...slots, 7, 6];
      const direction = button === Button.DOWN ? 1 : -1;
      success = this.setCursor(order[(order.indexOf(this.cursor) + direction + order.length) % order.length]);
      if (success) {
        ui.playSelect();
      }
      return success;
    }
    switch (button) {
      // Item manage mode adds an extra 8th "toggle mode" button to the UI, located *below* both active party members.
      // The following logic serves to ensure its menu behaviour matches its in-game position,
      // being selected when scrolling up from the first inactive party member or down from the last active one.
      case Button.UP:
        if (this.isItemManageMode()) {
          if (this.cursor === 1) {
            success = this.setCursor(doublePartyLayout ? 0 : 7);
            break;
          }
          if (this.cursor === 2) {
            success = this.setCursor(doublePartyLayout ? 7 : 1);
            break;
          }
          if (this.cursor === 6) {
            success = this.setCursor(slotCount <= battlerCount ? 7 : slotCount - 1);
            break;
          }
          if (this.cursor === 7) {
            success = this.setCursor(doublePartyLayout && slotCount > 1 ? 1 : 0);
            break;
          }
        }
        success = this.setCursor(this.cursor ? (this.cursor < 6 ? this.cursor - 1 : slotCount - 1) : 6);
        break;
      case Button.DOWN:
        if (this.isItemManageMode()) {
          if (this.cursor === 0) {
            success = this.setCursor(doublePartyLayout && slotCount > 1 ? 1 : 7);
            break;
          }
          if (this.cursor === 1) {
            success = this.setCursor(doublePartyLayout ? 7 : slotCount > 2 ? 2 : 6);
            break;
          }
          if (this.cursor === 7) {
            success = this.setCursor(
              slotCount > battlerCount ? battlerCount : 6,
            );
            break;
          }
        }
        success = this.setCursor(this.cursor < 6 ? (this.cursor < slotCount - 1 ? this.cursor + 1 : 6) : 0);
        break;
      case Button.LEFT:
        if (battlerCount === 3 && this.cursor === 7) {
          success = this.setCursor(this.lastLeftPokemonCursor);
          break;
        }
        if (this.cursor === 6) {
          success = this.setCursor(this.isItemManageMode() ? 7 : this.lastLeftPokemonCursor);
        }
        if (this.cursor >= battlerCount && this.cursor < 6) {
          success = this.setCursor(this.lastLeftPokemonCursor);
        }
        break;
      case Button.RIGHT:
        if (battlerCount === 3 && this.isItemManageMode() && this.cursor < battlerCount && slotCount <= battlerCount) {
          success = this.setCursor(7);
          break;
        }
        // Scrolling right from item transfer button or with no backup party members goes to cancel
        if (this.cursor === 7 || slotCount <= battlerCount) {
          success = this.setCursor(6);
          break;
        }
        if (this.cursor < battlerCount) {
          const remembered = this.lastRightPokemonCursor;
          success = this.setCursor(remembered >= battlerCount && remembered < slotCount ? remembered : battlerCount);
          break;
        }
    }

    if (success) {
      ui.playSelect();
    }
    return success;
  }

  populatePartySlots() {
    const party = this.getParty();

    if (this.cursor < 6 && this.cursor >= party.length) {
      this.cursor = party.length - 1;
    } else if (this.cursor === 6) {
      this.partyCancelButton.select();
    }
    if (this.lastCursor < 6 && this.lastCursor >= party.length) {
      this.lastCursor = party.length - 1;
    }

    for (const p in party) {
      const slotIndex = Number.parseInt(p);
      const partySlot = new PartySlot(
        slotIndex,
        party[p],
        this.iconAnimHandler,
        this.partyUiMode,
        this.tmMoveId,
        this.getActivePartySlotCount(),
        this.partyUiMode === PartyUiMode.EVO_ITEM_MODIFIER || this.partyUiMode === PartyUiMode.FORM_CHANGE_ITEM_MODIFIER
          ? (this.selectFilter as PokemonSelectFilter)(party[p] as PlayerPokemon) === null
          : undefined,
      );
      globalScene.add.existing(partySlot);
      this.partySlotsContainer.add(partySlot);
      this.partySlots.push(partySlot);
      if (this.cursor === slotIndex) {
        partySlot.select();
      }
    }
  }

  getPartyUiMode(): PartyUiMode { return this.partyUiMode; }

  refreshManagedParty(): void {
    if (!this.active) return;
    const labels = this.transferMode ? this.partySlots.map(slot => slot.slotDescriptionLabel.text) : undefined;
    this.clearPartySlots();
    this.populatePartySlots();
    if (labels) this.partySlots.forEach((slot, index) => {
      slot.slotDescriptionLabel.setText(labels[index]).setVisible(true);
      for (const view of [slot.slotHpLabel, slot.slotHpBar, slot.slotHpOverlay, slot.slotHpText]) view.setVisible(false);
      if (index === this.transferCursor) slot.setTransfer(true);
    });
  }

  setCursor(cursor: number): boolean {
    if (this.optionsMode) {
      return this.setOptionsCursor(cursor);
    }
    if (cursor < 6 && !this.partySlots[cursor]) {
      return false;
    }
    const changed = this.cursor !== cursor;
    if (changed) {
      this.lastCursor = this.cursor;
      this.cursor = cursor;
      if (this.lastCursor < 6) {
        this.partySlots[this.lastCursor]?.deselect();
      } else if (this.lastCursor === 6) {
        this.partyCancelButton.deselect();
      } else if (this.lastCursor === 7) {
        this.partyDiscardModeButton.deselect();
      } else if (this.lastCursor === STORE_BAG_CURSOR) {
        this.partyStoreBagIcon.setFrame("normal");
      }
      if (cursor < 6) {
        this.partySlots[cursor].select();
      } else if (cursor === 6) {
        this.partyCancelButton.select();
      } else if (cursor === 7) {
        this.partyDiscardModeButton.select();
      } else if (cursor === STORE_BAG_CURSOR) {
        this.partyStoreBagIcon.setFrame("selected");
      }
    }
    return changed;
  }

  private setOptionsCursor(cursor: number): boolean {
    const changed = this.optionsCursor !== cursor;
    let isScroll = false;
    if (changed && this.optionsScroll) {
      if (Math.abs(cursor - this.optionsCursor) === this.options.length - 1) {
        this.optionsScrollCursor = cursor ? this.optionsScrollTotal - 8 : 0;
        this.updateOptions();
      } else {
        const isDown = cursor && cursor > this.optionsCursor;
        if (isDown) {
          if (this.options[cursor] === PartyOption.SCROLL_DOWN) {
            isScroll = true;
            this.optionsScrollCursor++;
          }
        } else if (!cursor && this.optionsScrollCursor) {
          isScroll = true;
          this.optionsScrollCursor--;
        }
        if (isScroll && this.optionsScrollCursor === 1) {
          this.optionsScrollCursor += isDown ? 1 : -1;
        }
      }
    }
    if (isScroll) {
      this.updateOptions();
    } else {
      this.optionsCursor = cursor;
    }
    if (!this.optionsCursorObj) {
      this.optionsCursorObj = globalScene.add.image(0, 0, "cursor");
      this.optionsCursorObj.setOrigin(0);
      this.optionsContainer.add(this.optionsCursorObj);
    }
    this.optionsCursorObj.setPosition(
      8 - this.optionsBg.displayWidth,
      -19 - 16 * (this.options.length - 1 - this.optionsCursor),
    );

    return changed;
  }

  showText(
    text: string,
    delay?: number | null,
    callback?: (() => void) | null,
    callbackDelay?: number | null,
    prompt?: boolean | null,
    promptDelay?: number | null,
  ) {
    if (text.length === 0) {
      text = defaultMessage;
    }

    const showBag = !!this.storeBagCallback && !this.optionsMode;
    this.partyStoreBagButton.setVisible(showBag);
    const messageWidth = showBag ? 206 : 262;
    this.message.setWordWrapWidth((messageWidth - 20) * 6);
    if (this.message.runWordWrap(text).split("\n").length === 1) {
      this.partyMessageBox.setSize(messageWidth, 30);
      this.message.setY(10);
    } else {
      this.partyMessageBox.setSize(messageWidth, 42);
      this.message.setY(-5);
    }

    super.showText(text, delay, callback, callbackDelay, prompt, promptDelay);
  }

  showOptions() {
    if (this.cursor === 6) {
      return;
    }

    this.optionsMode = true;

    let optionsMessage = i18next.t("partyUiHandler:doWhatWithThisPokemon");

    switch (this.partyUiMode) {
      case PartyUiMode.MOVE_MODIFIER:
        optionsMessage = i18next.t("partyUiHandler:selectAMove");
        break;
      case PartyUiMode.MODIFIER_TRANSFER:
        if (!this.transferMode) {
          optionsMessage = i18next.t("partyUiHandler:changeQuantity");
        }
        break;
      case PartyUiMode.SPLICE:
        if (!this.transferMode) {
          optionsMessage = i18next.t("partyUiHandler:selectAnotherPokemonToSplice");
        }
        break;
      case PartyUiMode.DISCARD:
        optionsMessage = i18next.t("partyUiHandler:changeQuantityDiscard");
    }

    this.showText(optionsMessage, 0);

    this.updateOptions();

    this.setCursor(0);
  }

  showPartyText() {
    switch (this.partyUiMode) {
      case PartyUiMode.MODIFIER_TRANSFER:
        this.showText(i18next.t("partyUiHandler:partyTransfer"));
        break;
      case PartyUiMode.DISCARD:
        this.showText(i18next.t("partyUiHandler:partyDiscard"));
        break;
      case PartyUiMode.BAG:
        this.showText(i18next.t("partyUiHandler:partyBag"));
        break;
      default:
        this.showText("", 0);
        break;
    }
  }

  private allowBatonModifierSwitch(): boolean {
    const fieldPokemon = globalScene.getPlayerPokemonForFieldSlot(this.fieldIndex);
    return !!(
      this.partyUiMode !== PartyUiMode.FAINT_SWITCH
      && fieldPokemon
      && globalScene.findModifierForPlayer(
        m => m.is("SwitchEffectTransferModifier") && m.pokemonId === fieldPokemon.id && m.isEffectActive(fieldPokemon),
        this.getPlayerIndex(),
      )
    );
  }

  // TODO: add FORCED_SWITCH (and perhaps also BATON_PASS_SWITCH) to the modes
  // TODO: refactor once moves in flight become a thing...
  private isBatonPassMove(): boolean {
    const lastMove: TurnMove | undefined =
      globalScene.getPlayerPokemonForFieldSlot(this.fieldIndex)?.getLastXMoves()[0];
    return (
      this.partyUiMode === PartyUiMode.FAINT_SWITCH
      && lastMove?.result === MoveResult.SUCCESS
      && allMoves[lastMove.move].getAttrs("ForceSwitchOutAttr")[0]?.isBatonPass()
    );
  }

  private getItemModifiers(pokemon: Pokemon): PokemonHeldItemModifier[] {
    return (
      (globalScene.findModifiersForPlayer(
        m => m.is("PokemonHeldItemModifier") && m.isTransferable && m.pokemonId === pokemon.id,
        this.getPlayerIndex(),
      ) as PokemonHeldItemModifier[]) ?? []
    );
  }

  private updateOptionsWithRememberMoveModifierMode(pokemon): void {
    const learnableMoves = pokemon.getLearnableLevelMoves();
    for (let m = 0; m < learnableMoves.length; m++) {
      this.options.push(m);
    }
    if (learnableMoves?.length > 0) {
      // show the move overlay with info for the first move
      this.moveInfoOverlay.show(allMoves[learnableMoves[0][1]]);
    }
  }

  private updateOptionsWithMoveModifierMode(pokemon): void {
    // MOVE_1, MOVE_2, MOVE_3, MOVE_4
    for (let m = 0; m < pokemon.moveset.length; m++) {
      this.options.push(PartyOption.MOVE_1 + m);
    }
  }

  private updateOptionsWithModifierTransferMode(pokemon): void {
    const itemModifiers = this.getItemModifiers(pokemon);
    for (let im = 0; im < itemModifiers.length; im++) {
      this.options.push(im);
    }
    if (itemModifiers.length > 1) {
      this.options.push(PartyOption.ALL);
    }
  }

  private addCommonOptions(pokemon): void {
    this.options.push(PartyOption.SUMMARY);
    this.options.push(PartyOption.POKEDEX);
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase?.is("PrivateRewardPhase") && (this.partyUiMode !== PartyUiMode.CHECK || !phase.canEditTeam)) return;
    if (phase?.is("PrivateFightPhase") && (!phase.canEditTeam
      || globalScene.getPlayerIndexForPokemon(pokemon) !== globalScene.twoPlayerLocalInputSeat)) return;
    this.options.push(PartyOption.RENAME);

    if (
      speciesDataRegistry.hasEvolutions(pokemon.species.speciesId)
      || (pokemon.isFusion()
        && pokemon.fusionSpecies
        && speciesDataRegistry.hasEvolutions(pokemon.fusionSpecies.speciesId))
    ) {
      this.options.push(PartyOption.UNPAUSE_EVOLUTION);
    }
  }

  private addCancelAndScrollOptions(): void {
    this.optionsScrollTotal = this.options.length;
    const optionStartIndex = this.optionsScrollCursor;
    const optionEndIndex = Math.min(
      this.optionsScrollTotal,
      optionStartIndex + (!optionStartIndex || this.optionsScrollCursor + 8 >= this.optionsScrollTotal ? 8 : 7),
    );

    this.optionsScroll = this.optionsScrollTotal > 9;

    if (this.optionsScroll) {
      this.options.splice(optionEndIndex, this.optionsScrollTotal);
      this.options.splice(0, optionStartIndex);
      if (optionStartIndex) {
        this.options.unshift(PartyOption.SCROLL_UP);
      }
      if (optionEndIndex < this.optionsScrollTotal) {
        this.options.push(PartyOption.SCROLL_DOWN);
      }
    }

    this.options.push(PartyOption.CANCEL);
  }

  updateOptions(): void {
    const pokemon = this.getParty()[this.cursor];

    if (this.options.length > 0) {
      this.options.splice(0, this.options.length);
      this.optionsContainer.removeAll(true);
      this.eraseOptionsCursor();
    }

    const privateTurn = globalScene.phaseManager.getCurrentPhase()?.is("PrivateFightPhase");
    // Local registration menus may inspect a party or choose an entrant, never edit it.
    if (globalScene.phaseManager.getCurrentPhase()?.is("PrivateRegistrationPhase")) {
      if (this.partyUiMode === PartyUiMode.SELECT) this.options.push(PartyOption.SELECT);
      if (this.partyUiMode === PartyUiMode.POST_BATTLE_SWITCH && this.cursor >= this.getActivePartySlotCount()
        && pokemon.isAllowedInBattle() && !pokemon.isOnField()) this.options.push(PartyOption.SEND_OUT);
      this.options.push(PartyOption.SUMMARY, PartyOption.POKEDEX);
      this.addCancelAndScrollOptions();
      this.updateOptionsWindow();
      this.updatePartyMessageBox();
      return;
    }
    if (pokemon.isFainted() && globalScene.gameMode.hasChallenge(Challenges.HARDCORE)) {
      const phase = globalScene.phaseManager.getCurrentPhase();
      if (phase.is("PrivateRewardPhase")
        && ((this.partyUiMode !== PartyUiMode.MODIFIER_TRANSFER && this.partyUiMode !== PartyUiMode.DISCARD) || !phase.canManageItems)) {
        this.addCommonOptions(pokemon);
        if (this.partyUiMode === PartyUiMode.CHECK && phase.canEditParty) this.options.push(PartyOption.RELEASE);
        this.addCancelAndScrollOptions();
        this.updateOptionsWindow();
        this.updatePartyMessageBox();
        return;
      }
      if (privateTurn) {
        this.options.push(PartyOption.SUMMARY, PartyOption.POKEDEX);
        if (phase.is("PrivateFightPhase") && this.partyUiMode === PartyUiMode.SWITCH && phase.canReleaseFainted(pokemon.id)) {
          this.options.push(PartyOption.RELEASE);
        }
        this.addCancelAndScrollOptions();
        this.updateOptionsWindow();
        this.updatePartyMessageBox();
        return;
      }
      this.updateOptionsHardcore();
      return;
    }

    switch (this.partyUiMode) {
      case PartyUiMode.MOVE_MODIFIER:
        this.updateOptionsWithMoveModifierMode(pokemon);
        break;
      case PartyUiMode.REMEMBER_MOVE_MODIFIER:
        this.updateOptionsWithRememberMoveModifierMode(pokemon);
        break;
      case PartyUiMode.MODIFIER_TRANSFER:
        if (this.transferMode) {
          this.options.push(PartyOption.TRANSFER);
          this.addCommonOptions(pokemon);
        } else {
          this.updateOptionsWithModifierTransferMode(pokemon);
        }
        break;
      case PartyUiMode.DISCARD:
        this.updateOptionsWithModifierTransferMode(pokemon);
        break;
      // TODO: This still needs to be broken up.
      // It could use a rework differentiating different kind of switches
      // to treat baton passing separately from switching on faint.
      case PartyUiMode.SWITCH:
      case PartyUiMode.FAINT_SWITCH:
      case PartyUiMode.POST_BATTLE_SWITCH:
      case PartyUiMode.ENEMY_SWITCH:
      case PartyUiMode.ENEMY_REPLACEMENT:
        if (this.isEnemySwitchMode()) {
          if (!privateTurn) this.options.push(PartyOption.SUMMARY);
          if (this.enemySwitchCanSwitch && this.cursor >= this.getActivePartySlotCount()) {
            this.options.push(PartyOption.SEND_OUT);
          }
          if (privateTurn) this.options.push(PartyOption.SUMMARY);
          break;
        }

        if (
          this.cursor >= this.getActivePartySlotCount()
          && (this.partyUiMode !== PartyUiMode.SWITCH
            || !globalScene.isPlayerSwitchReserved(this.getPlayerIndex(), this.cursor, this.fieldIndex))
        ) {
          const allowBatonModifierSwitch = this.allowBatonModifierSwitch();
          const isBatonPassMove = this.isBatonPassMove();

          if (allowBatonModifierSwitch && !isBatonPassMove && globalScene.preferBatonPass) {
            // the BATON modifier gives an extra switch option for
            // pokemon-command switches, allowing buffs to be optionally passed
            this.options.push(PartyOption.PASS_BATON);
          }

          // isBatonPassMove and allowBatonModifierSwitch shouldn't ever be true
          // at the same time, because they both explicitly check for a mutually
          // exclusive partyUiMode. But better safe than sorry.
          this.options.push(
            isBatonPassMove && !allowBatonModifierSwitch ? PartyOption.PASS_BATON : PartyOption.SEND_OUT,
          );

          if (allowBatonModifierSwitch && !isBatonPassMove && !globalScene.preferBatonPass) {
            // If Pass Baton is not preferred, place it under SEND_OUT
            this.options.push(PartyOption.PASS_BATON);
          }
        }
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.REVIVAL_BLESSING:
        this.options.push(PartyOption.REVIVE);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.MODIFIER:
      case PartyUiMode.EVO_ITEM_MODIFIER:
      case PartyUiMode.FORM_CHANGE_ITEM_MODIFIER:
        this.options.push(PartyOption.APPLY);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.TM_MODIFIER:
        this.options.push(PartyOption.TEACH);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.SPLICE:
        if (this.transferMode) {
          if (this.cursor !== this.transferCursor) {
            this.options.push(PartyOption.SPLICE);
          }
        } else {
          this.options.push(PartyOption.APPLY);
        }
        this.addCommonOptions(pokemon);
        if (pokemon.isFusion()) {
          this.options.push(PartyOption.UNSPLICE);
        }
        break;
      case PartyUiMode.RELEASE:
        this.options.push(PartyOption.RELEASE);
        this.addCommonOptions(pokemon);
        break;
      case PartyUiMode.CHECK: {
        this.addCommonOptions(pokemon);
        const phase = globalScene.phaseManager.getCurrentPhase();
        if (phase.is("SelectModifierPhase") || (phase.is("PrivateRewardPhase") && phase.canEditParty)) {
          if (pokemon.isFusion()) {
            this.options.push(PartyOption.UNSPLICE);
          }
          this.options.push(PartyOption.RELEASE);
        }
        if (this.canOpenFormSelectionMenu(pokemon, this.getPlayerIndex())) {
          const phase = globalScene.phaseManager.getCurrentPhase();
          if (!phase.is("PrivateRewardPhase") || phase.canEditPenPalForms) {
            if (canRevealPenPalMew(pokemon)) this.options.push(PartyOption.REVEAL);
            if (canTransformPenPalMew(pokemon)) this.options.push(PartyOption.TRANSFORM);
          }
          for (const [option, item] of formSelectionOptions) {
            if (getFormSelectionTarget(pokemon, item)) {
              this.options.push(option);
            }
          }
          const formChangeItemModifiers = this.getFormChangeItemsModifiers(pokemon);
          for (let i = 0; i < formChangeItemModifiers.length; i++) {
            this.options.push(PartyOption.FORM_CHANGE_ITEM + i);
          }
          const zCrystalModifiers = this.getZCrystalModifiers(pokemon);
          if (zCrystalModifiers.length > 1) {
            for (let i = 0; i < zCrystalModifiers.length; i++) {
              this.options.push(PartyOption.Z_CRYSTAL + i);
            }
          }
        }
        break;
      }
      case PartyUiMode.SELECT:
        this.options.push(PartyOption.SELECT);
        this.addCommonOptions(pokemon);
        break;
    }

    // Generic, these are applied to all Modes
    this.addCancelAndScrollOptions();

    this.updateOptionsWindow();
    this.updatePartyMessageBox();
  }

  private updatePartyMessageBox(): void {
    if (!this.optionsMode || !this.optionsBg) {
      return;
    }

    // Item management mode uses a taller message box due to two-line messages.
    if (this.isItemManageMode()) {
      this.partyMessageBox.setSize(262 - Math.max(this.optionsBg.displayWidth - 56, 0), 42);
    } else {
      this.partyMessageBox.setSize(262 - Math.max(this.optionsBg.displayWidth - 56, 0), 30);
    }
  }

  updateOptionsHardcore(): void {
    const pokemon = this.getParty()[this.cursor];

    switch (this.partyUiMode) {
      case PartyUiMode.MODIFIER_TRANSFER:
        if (this.transferMode) {
          this.options.push(PartyOption.TRANSFER);
          this.addCommonOptions(pokemon);
        } else {
          this.updateOptionsWithModifierTransferMode(pokemon);
        }
        break;
      case PartyUiMode.DISCARD:
        this.updateOptionsWithModifierTransferMode(pokemon);
        break;
      case PartyUiMode.SWITCH:
      case PartyUiMode.RELEASE:
        this.options.push(PartyOption.RELEASE);
        break;
      case PartyUiMode.CHECK:
        if (globalScene.phaseManager.getCurrentPhase().is("MysteryEncounterPhase")) {
          break;
        }
        this.options.push(PartyOption.RELEASE);
        break;
    }

    // Generic, these are applied to all Modes
    this.addCancelAndScrollOptions();
    this.updateOptionsWindow();
  }

  private updateOptionsWindow(): void {
    const pokemon = this.getParty()[this.cursor];

    this.optionsBg = addWindow(0, 0, 0, 16 * this.options.length + 13);
    this.optionsBg.setOrigin(1, 1);

    this.optionsContainer.add(this.optionsBg);

    let widestOptionWidth = 0;
    let widestPrefixWidth = 0;
    const optionTexts: BBCodeText[] = [];
    this.optionPrefixes = [];

    // TODO: Refactor this iteration to not be fucking bizarre
    for (let o = 0; o < this.options.length; o++) {
      const option = this.options.at(-(o + 1))!;
      let learningSource: LearnableMoveSource = -1 as LearnableMoveSource;
      let optionName: string;
      /**
       * Extra info used for displaying the prefix when using a memory mushroom
       * This can be the level for level moves or the movetype for tm moves
       */
      let memoryMushroomExtraInfo: number | string | null = null;
      if (option === PartyOption.SCROLL_UP) {
        optionName = "↑";
      } else if (option === PartyOption.SCROLL_DOWN) {
        optionName = "↓";
      } else if (
        (this.partyUiMode !== PartyUiMode.REMEMBER_MOVE_MODIFIER
          && (this.partyUiMode !== PartyUiMode.MODIFIER_TRANSFER || this.transferMode)
          && this.partyUiMode !== PartyUiMode.DISCARD)
        || option === PartyOption.CANCEL
      ) {
        switch (option) {
          case PartyOption.MOVE_1:
          case PartyOption.MOVE_2:
          case PartyOption.MOVE_3:
          case PartyOption.MOVE_4: {
            const move = pokemon.moveset[option - PartyOption.MOVE_1];
            if (this.showMovePp) {
              const maxPP = move.getMovePp();
              const currPP = maxPP - move.ppUsed;
              optionName = `${move.getName()} ${currPP}/${maxPP}`;
            } else {
              optionName = move.getName();
            }
            break;
          }
          default: {
            if (this.isZCrystalOption(option)) {
              const modifier = this.getZCrystalModifiers(pokemon)[option - PartyOption.Z_CRYSTAL];
              optionName = modifier ? `${modifier.active ? "Selected" : "Select"} ${modifier.type.name}` : "";
            } else if (this.isFormChangeItemOption(option)) {
              const formChangeItemModifiers = this.getFormChangeItemsModifiers(pokemon);
              const modifier = formChangeItemModifiers[option - PartyOption.FORM_CHANGE_ITEM];
              optionName = modifier
                ? `${modifier.active ? i18next.t("partyUiHandler:deactivate") : i18next.t("partyUiHandler:activate")} ${modifier.type.name}`
                : "";
            } else if (option === PartyOption.UNPAUSE_EVOLUTION) {
              optionName = `${pokemon.pauseEvolutions ? i18next.t("partyUiHandler:unpauseEvolution") : i18next.t("partyUiHandler:pauseEvolution")}`;
            } else if (this.localizedOptions.includes(option)) {
              optionName = i18next.t(`partyUiHandler:${toCamelCase(PartyOption[option])}`);
            } else {
              optionName = toTitleCase(PartyOption[option]);
            }
            break;
          }
        }
      } else if (this.partyUiMode === PartyUiMode.REMEMBER_MOVE_MODIFIER) {
        const learnableLevelMoves = pokemon.getLearnableLevelMoves();
        const move: MoveId = learnableLevelMoves[option][1];
        learningSource = learnableLevelMoves[option][2];
        switch (learningSource) {
          case LearnableMoveSource.LEVEL:
          case LearnableMoveSource.FUSION_LEVEL:
            memoryMushroomExtraInfo = learnableLevelMoves[option][0];
            break;
          case LearnableMoveSource.TM:
          case LearnableMoveSource.FUSION_TM:
            memoryMushroomExtraInfo = PokemonType[allMoves[move].type].toLowerCase();
            break;
        }
        optionName = allMoves[move].name;
      } else if (option === PartyOption.ALL) {
        optionName = i18next.t("partyUiHandler:all");
        // add the number of items to the `all` option
        optionName += ` (${this.getTransferrableItemsFromPokemon(pokemon as PlayerPokemon).length})`;
      } else {
        const itemModifiers = this.getItemModifiers(pokemon);
        const itemModifier = itemModifiers[option];
        optionName = itemModifier.type.name;
      }

      const yCoord = -6 - 16 * o;
      const optionText = addBBCodeTextObject(0, yCoord - 16, optionName, TextStyle.WINDOW, { maxLines: 1 });
      let optionPrefix: Phaser.GameObjects.Sprite | Phaser.GameObjects.Text | null = null;

      if (learningSource > -1) {
        // Memory mushroom prefixes
        if (learningSource === LearnableMoveSource.LEVEL || learningSource === LearnableMoveSource.FUSION_LEVEL) {
          optionPrefix = addTextObject(0, yCoord - 8, `${memoryMushroomExtraInfo}`, TextStyle.WINDOW).setOrigin(1, 0.5);
          this.optionsContainer.add(optionPrefix);
        } else {
          let frameKey: string;
          switch (learningSource) {
            case LearnableMoveSource.EGG:
            case LearnableMoveSource.FUSION_EGG:
              frameKey = "common_egg";
              break;
            case LearnableMoveSource.PREVO:
            case LearnableMoveSource.FUSION_PREVO:
            case LearnableMoveSource.RELEARN:
            case LearnableMoveSource.FUSION_RELEARN:
            case LearnableMoveSource.EVOLUTION:
            case LearnableMoveSource.FUSION_EVOLUTION:
              frameKey = "big_mushroom";
              break;
            case LearnableMoveSource.TM:
            case LearnableMoveSource.FUSION_TM:
              frameKey = `tm_${memoryMushroomExtraInfo}`;
              break;
            default:
              frameKey = "unknown";
              break;
          }
          optionPrefix = globalScene.add
            .sprite(0, yCoord - 8, "items", frameKey)
            .setOrigin(0, 0.5)
            .setScale(0.5);
          this.optionsContainer.add(optionPrefix);
        }
        this.optionPrefixes.push(optionPrefix);
      } else {
        this.optionPrefixes.push(null);
      }
      if (learningSource % 2 === 1) {
        // Color moves coming from a fusion source
        // They are odd while their non-fusion counterparts are even
        optionText.setColor("#40c8f8");
        optionText.setShadowColor("#006090");
      }
      optionText.setOrigin(0);

      /** For every item that has stack bigger than 1, display the current quantity selection */
      const itemModifiers = this.getItemModifiers(pokemon);
      const itemModifier = itemModifiers[option];
      if (
        this.isItemManageMode()
        && this.transferQuantitiesMax[option] > 1
        && !this.transferMode
        && itemModifier !== undefined
        && itemModifier.type.name === optionName
      ) {
        let amountText = ` (${this.transferQuantities[option]})`;

        /** If the amount held is the maximum, display the count in red */
        if (this.transferQuantitiesMax[option] === itemModifier.getMaxHeldItemCount(pokemon)) {
          amountText = `[color=${getTextColor(TextStyle.SUMMARY_RED)}]${amountText}[/color]`;
        }

        optionText.setText(optionName + amountText);
      }

      optionText.setText(`[shadow]${optionText.text}[/shadow]`);

      optionTexts.push(optionText);
      const prefixWidth = optionPrefix ? optionPrefix.displayWidth + 1 : 0;
      widestPrefixWidth = Math.max(prefixWidth, widestPrefixWidth);
      widestOptionWidth = Math.max(optionText.displayWidth + prefixWidth, widestOptionWidth);
      this.optionsContainer.add(optionText);
    }

    widestOptionWidth = Math.max(
      widestOptionWidth,
      optionTexts.reduce((max, t) => Math.max(max, t.displayWidth), 0) + widestPrefixWidth,
    );

    this.optionsBg.width = Math.max(widestOptionWidth + 24, 94);
    const prefixBaseX = 14;
    const optionTextBaseX = 19;
    for (let i = 0; i < optionTexts.length; i++) {
      const optionText = optionTexts[i];
      const prefix = this.optionPrefixes[i];
      optionText.x = optionTextBaseX - this.optionsBg.width + widestPrefixWidth;
      if (prefix) {
        prefix.x =
          prefix.originX === 1
            ? prefixBaseX - this.optionsBg.width + widestPrefixWidth - 1
            : prefixBaseX - this.optionsBg.width;
      }
    }
  }
  startTransfer(): void {
    this.transferMode = true;
    this.transferCursor = this.cursor;
    this.transferOptionCursor = this.getOptionsCursorWithScroll();
    this.transferAll = this.options[this.optionsCursor] === PartyOption.ALL;

    this.partySlots[this.transferCursor].setTransfer(true);
  }

  clearTransfer(): void {
    this.transferMode = false;
    this.transferAll = false;
    this.partySlots[this.transferCursor].setTransfer(false);
    for (const partySlot of this.partySlots) {
      partySlot.slotDescriptionLabel.setVisible(false);
      partySlot.slotHpLabel.setVisible(true);
      partySlot.slotHpBar.setVisible(true);
      partySlot.slotHpOverlay.setVisible(true);
      partySlot.slotHpText.setVisible(true);
    }
  }

  doRelease(slotIndex: number): void {
    const pokemon = this.getParty()[slotIndex];
    if (this.partyUiMode !== PartyUiMode.RELEASE && !canReleaseSoulLinkPokemon(pokemon)) {
      this.showText(i18next.t("challenges:soulLink.unsafePartyChange"), null, () => this.showText("", 0), null, true);
      return;
    }
    const inheritedThread = getSoulLinkThreadColor(pokemon);
    this.showText(
      this.getReleaseMessage(getPokemonNameWithAffix(pokemon, false), this.getReleaseMessageRoll(pokemon, slotIndex)),
      null,
      () => {
        this.clearPartySlots();
        globalScene.removePartyMemberModifiers(slotIndex, this.getPlayerIndex(), true);
        const releasedPokemon = this.getParty().splice(slotIndex, 1)[0];
        releasedPokemon.destroy();
        this.populatePartySlots();
        if (this.cursor >= this.getParty().length) {
          this.setCursor(this.cursor - 1);
        }
        if (this.partyUiMode === PartyUiMode.RELEASE) {
          const selectCallback = this.selectCallback;
          this.selectCallback = null;
          (selectCallback as PartySelectCallback | null)?.(slotIndex, PartyOption.RELEASE, inheritedThread);
        }
        this.showText("", 0);
      },
      null,
      true,
    );
  }

  getReleaseMessageRoll(pokemon: Pokemon, slotIndex: number): number {
    return (pokemon.id % 128 + slotIndex * 31 + this.getPlayerIndex() * 17) % 128;
  }

  getReleaseMessage(pokemonName: string, rand: number): string {
    if (rand < 20) {
      return i18next.t("partyUiHandler:goodbye", { pokemonName });
    }
    if (rand < 40) {
      return i18next.t("partyUiHandler:byebye", { pokemonName });
    }
    if (rand < 60) {
      return i18next.t("partyUiHandler:farewell", { pokemonName });
    }
    if (rand < 80) {
      return i18next.t("partyUiHandler:soLong", { pokemonName });
    }
    if (rand < 100) {
      return i18next.t("partyUiHandler:thisIsWhereWePart", {
        pokemonName,
      });
    }
    if (rand < 108) {
      return i18next.t("partyUiHandler:illMissYou", {
        pokemonName,
      });
    }
    if (rand < 116) {
      return i18next.t("partyUiHandler:illNeverForgetYou", {
        pokemonName,
      });
    }
    if (rand < 124) {
      return i18next.t("partyUiHandler:untilWeMeetAgain", {
        pokemonName,
      });
    }
    if (rand < 127) {
      return i18next.t("partyUiHandler:sayonara", { pokemonName });
    }
    return i18next.t("partyUiHandler:smellYaLater", {
      pokemonName,
    });
  }

  getFormChangeItemsModifiers(pokemon: Pokemon) {
    return getToggleableFormItems(pokemon);
  }

  getZCrystalModifiers(pokemon: Pokemon): ZCrystalModifier[] {
    const zCrystalModifiers = globalScene.findModifiersForPlayer(
      m => m instanceof ZCrystalModifier && m.pokemonId === pokemon.id,
      this.getPlayerIndex(),
    ) as ZCrystalModifier[];

    if (!globalScene.phaseManager.getCurrentPhase().is("PrivateRewardPhase")) this.normalizeZCrystalModifiers(zCrystalModifiers);
    return zCrystalModifiers;
  }

  getOptionsCursorWithScroll(): number {
    return (
      this.optionsCursor
      + this.optionsScrollCursor
      + (this.options && this.options[0] === PartyOption.SCROLL_UP ? -1 : 0)
    );
  }

  clearOptions() {
    // hide the overlay
    this.moveInfoOverlay.clear();
    this.optionsMode = false;
    this.optionsScroll = false;
    this.optionsScrollCursor = 0;
    this.optionsScrollTotal = 0;
    this.options.splice(0, this.options.length);
    this.optionsContainer.removeAll(true);
    this.eraseOptionsCursor();

    for (const optionPrefix of this.optionPrefixes) {
      optionPrefix?.destroy();
    }
    this.optionPrefixes = [];

    this.partyMessageBox.setSize(262, 30);
    this.showPartyText();
  }

  eraseOptionsCursor() {
    if (this.optionsCursorObj) {
      this.optionsCursorObj.destroy();
    }
    this.optionsCursorObj = null;
  }

  clear() {
    super.clear();
    if (this.restoreSharedCursor) {
      if (this.optionsMode) this.clearOptions();
      this.partyCancelButton.deselect();
      this.restoreSharedCursor();
      this.restoreSharedCursor = undefined;
      this.selectCallback = null;
    }
    this.storeBagCallback = undefined;
    this.blockInput = false;
    this.playerContext = undefined;
    this.partyStoreBagButton.setVisible(false);
    this.partyStoreBagIcon.setFrame("normal");
    // hide the overlay
    this.moveInfoOverlay.clear();
    this.partyContainer.setVisible(false);
    this.clearPartySlots();
  }

  clearPartySlots() {
    this.partySlots.splice(0, this.partySlots.length);
    this.partySlotsContainer.removeAll(true);
  }
}

class PartySlot extends Phaser.GameObjects.Container {
  private selected: boolean;
  private transfer: boolean;
  private slotIndex: number;
  private isBenched: boolean;
  private pokemon: Pokemon;

  private slotBg: Phaser.GameObjects.Image;
  private slotPb: Phaser.GameObjects.Sprite;
  public slotName: Phaser.GameObjects.Text;
  public slotHpLabel: Phaser.GameObjects.Image;
  public slotHpBar: Phaser.GameObjects.Image;
  public slotHpOverlay: Phaser.GameObjects.Sprite;
  public slotHpText: Phaser.GameObjects.Text;
  public slotDescriptionLabel: Phaser.GameObjects.Text; // this is used to show text instead of the HP bar i.e. for showing "Able"/"Not Able" for TMs when you try to learn them

  private slotBgKey: string;
  private pokemonIcon: Phaser.GameObjects.Container;
  private iconAnimHandler: PokemonIconAnimHelper;

  constructor(
    slotIndex: number,
    pokemon: Pokemon,
    iconAnimHandler: PokemonIconAnimHelper,
    partyUiMode: PartyUiMode,
    tmMoveId: MoveId,
    private readonly activePartySlotCount = globalScene.getBattleFieldSlotCount(),
    itemCompatible?: boolean,
  ) {
    const isBenched = slotIndex >= activePartySlotCount;
    const isDoubleBattle = activePartySlotCount > 1;
    const isItemManageMode = partyUiMode === PartyUiMode.MODIFIER_TRANSFER || partyUiMode === PartyUiMode.DISCARD;

    /*
     * Here we determine the position of the slot.
     * The x coordinate depends on whether the pokemon is on the field or in the bench.
     * The y coordinate depends on various factors, such as the number of pokémon on the field,
     * and whether the transfer/discard button is also on the screen.
     */
    const slotPositionX = isBenched ? 143 : 9;

    let slotPositionY: number;
    if (activePartySlotCount === 3) {
      slotPositionY = isBenched
        ? -164 + 36 * (slotIndex - activePartySlotCount)
        : -168.5 + 47 * slotIndex;
    } else if (isBenched) {
      slotPositionY = -196 + (isDoubleBattle ? -40 : 0);
      slotPositionY += (28 + (isDoubleBattle ? 8 : 0)) * slotIndex;
    } else {
      slotPositionY = -148.5;
      if (isDoubleBattle) {
        slotPositionY += isItemManageMode ? -20 : -8;
      }
      slotPositionY += (isItemManageMode ? (isDoubleBattle ? 47 : 55) : 64) * slotIndex;
    }

    super(globalScene, slotPositionX, slotPositionY);

    this.slotIndex = slotIndex;
    this.isBenched = isBenched;
    this.pokemon = pokemon;
    this.iconAnimHandler = iconAnimHandler;

    this.setup(partyUiMode, tmMoveId, itemCompatible);
  }

  getPokemon(): Pokemon {
    return this.pokemon;
  }

  setup(partyUiMode: PartyUiMode, tmMoveId: MoveId, itemCompatible?: boolean) {
    const isItemManageMode = partyUiMode === PartyUiMode.MODIFIER_TRANSFER || partyUiMode === PartyUiMode.DISCARD;

    this.slotBgKey = this.isBenched
      ? "party_slot"
      : this.activePartySlotCount === 3 || (isItemManageMode && globalScene.currentBattle.double)
        ? "party_slot_main_short"
        : "party_slot_main";
    const fullSlotBgKey = this.pokemon.hp ? this.slotBgKey : `${this.slotBgKey}${"_fnt"}`;
    this.slotBg = globalScene.add.sprite(0, 0, this.slotBgKey, fullSlotBgKey);
    this.slotBg.setOrigin(0);
    this.add(this.slotBg);

    const genderSymbol = getGenderSymbol(this.pokemon.getGender(true));
    const isFusion = this.pokemon.isFusion();

    // Here we define positions and offsets
    // Base values are for the active pokemon; they are changed for benched pokemon,
    // or for active pokemon if in a double battle in item management mode.

    // icon position relative to slot background
    let slotPb = { x: 4, y: 4 };
    // name position relative to slot background
    let namePosition = { x: 24, y: 10 };
    // maximum allowed length of name; must accomodate fusion symbol
    let maxNameTextWidth = 76 - (isFusion ? 8 : 0);
    // "Lv." label position relative to slot background
    let levelLabelPosition = { x: 24 + 8, y: 10 + 12 };
    // offset from "Lv." to the level number; should not be changed.
    const levelTextToLevelLabelOffset = { x: 9, y: 0 };
    // offests from "Lv." to gender, spliced and status icons, these depend on the type of slot.
    let genderTextToLevelLabelOffset = { x: 68 - (isFusion ? 8 : 0), y: -9 };
    let splicedIconToLevelLabelOffset = { x: 68, y: 3.5 - 12 };
    let statusIconToLevelLabelOffset = { x: 55, y: 0 };
    // offset from the name to the shiny icon (on the left); should not be changed.
    const shinyIconToNameOffset = { x: -9, y: 3 };
    // hp bar position relative to slot background
    let hpBarPosition = { x: 8, y: 31 };
    // offsets of hp bar overlay (showing the remaining hp) and number; should not be changed.
    const hpOverlayToBarOffset = { x: 16, y: 2 };
    const hpTextToBarOffset = { x: -3, y: -2 };
    // description position relative to slot background
    let descriptionLabelPosition = { x: 32, y: 46 };

    // If in item management mode, the active slots are shorter
    if (this.slotBgKey === "party_slot_main_short") {
      namePosition.y -= 8;
      levelLabelPosition.y -= 8;
      hpBarPosition.y -= 8;
      descriptionLabelPosition.y -= 8;
    }

    // Benched slots have significantly different parameters
    if (this.isBenched) {
      slotPb = { x: 2, y: 12 };
      namePosition = { x: 21, y: 2 };
      maxNameTextWidth = 52;
      levelLabelPosition = { x: 21 + 8, y: 2 + 12 };
      genderTextToLevelLabelOffset = { x: 36, y: 0 };
      splicedIconToLevelLabelOffset = { x: 36 + (genderSymbol ? 8 : 0), y: 0.5 };
      statusIconToLevelLabelOffset = { x: 43, y: 0 };
      hpBarPosition = { x: 72, y: 6 };
      descriptionLabelPosition = { x: 94, y: 16 };
    }

    this.slotPb = globalScene.add.sprite(0, 0, "party_pb");
    this.slotPb.setPosition(slotPb.x, slotPb.y);
    this.add(this.slotPb);

    this.pokemonIcon = globalScene.addPokemonIcon(this.pokemon, this.slotPb.x, this.slotPb.y, 0.5, 0.5, true);
    this.add(this.pokemonIcon);

    this.iconAnimHandler.addOrUpdate(this.pokemonIcon, PokemonIconAnimMode.PASSIVE);

    const slotInfoContainer = globalScene.add.container(0, 0);
    this.add(slotInfoContainer);

    let displayName = this.pokemon.getNameToRender({ useIllusion: false });
    let nameTextWidth: number;

    const nameSizeTest = addTextObject(0, 0, displayName, TextStyle.PARTY);
    nameTextWidth = nameSizeTest.displayWidth;

    while (nameTextWidth > maxNameTextWidth) {
      displayName = `${displayName.slice(0, displayName.endsWith(".") ? -2 : -1).trimEnd()}.`;
      nameSizeTest.setText(displayName);
      nameTextWidth = nameSizeTest.displayWidth;
    }

    nameSizeTest.destroy();

    this.slotName = addTextObject(0, 0, displayName, TextStyle.PARTY);
    this.slotName.setPositionRelative(this.slotBg, namePosition.x, namePosition.y);
    this.slotName.setOrigin(0);

    const slotLevelLabel = globalScene.add
      .image(0, 0, getLocalizedSpriteKey("party_slot_overlay_lv"))
      .setPositionRelative(this.slotBg, levelLabelPosition.x, levelLabelPosition.y)
      .setOrigin(0);

    const slotLevelText = addTextObject(
      0,
      0,
      this.pokemon.level.toString(),
      this.pokemon.level < globalScene.getMaxExpLevel() ? TextStyle.PARTY : TextStyle.PARTY_RED,
    )
      .setPositionRelative(slotLevelLabel, levelTextToLevelLabelOffset.x, levelTextToLevelLabelOffset.y)
      .setOrigin(0, 0.25);
    slotInfoContainer.add([this.slotName, slotLevelLabel, slotLevelText]);

    if (genderSymbol) {
      const slotGenderText = addTextObject(0, 0, genderSymbol, TextStyle.PARTY)
        .setColor(getGenderColor(this.pokemon.getGender(true)))
        .setShadowColor(getGenderColor(this.pokemon.getGender(true), true))
        .setPositionRelative(slotLevelLabel, genderTextToLevelLabelOffset.x, genderTextToLevelLabelOffset.y)
        .setOrigin(0, 0.25);
      slotInfoContainer.add(slotGenderText);
    }

    if (isFusion) {
      const splicedIcon = globalScene.add
        .image(0, 0, "icon_spliced")
        .setScale(0.5)
        .setOrigin(0)
        .setPositionRelative(slotLevelLabel, splicedIconToLevelLabelOffset.x, splicedIconToLevelLabelOffset.y);
      slotInfoContainer.add(splicedIcon);
    }

    if (this.pokemon.status) {
      const statusIndicator = globalScene.add
        .sprite(0, 0, getLocalizedSpriteKey("statuses"))
        .setFrame(StatusEffect[this.pokemon.status?.effect].toLowerCase())
        .setOrigin(0)
        .setPositionRelative(slotLevelLabel, statusIconToLevelLabelOffset.x, statusIconToLevelLabelOffset.y);
      slotInfoContainer.add(statusIndicator);
    }

    if (this.pokemon.isShiny()) {
      const doubleShiny = this.pokemon.isDoubleShiny(false);
      const largeIconTint = doubleShiny ? this.pokemon.getBaseVariant() : this.pokemon.getVariant();

      const shinyStar = globalScene.add
        .image(0, 0, `shiny_star_small${doubleShiny ? "_1" : ""}`)
        .setOrigin(0)
        .setPositionRelative(this.slotName, shinyIconToNameOffset.x, shinyIconToNameOffset.y)
        .setTint(getVariantTint(largeIconTint));
      slotInfoContainer.add(shinyStar);

      if (doubleShiny) {
        const fusionShinyStar = globalScene.add
          .image(0, 0, "shiny_star_small_2")
          .setOrigin(0)
          .setPosition(shinyStar.x, shinyStar.y)
          .setTint(getVariantTint(this.pokemon.fusionVariant));
        slotInfoContainer.add(fusionShinyStar);
      }
    }

    this.slotHpLabel = globalScene.add
      .image(0, 0, getLocalizedSpriteKey("party_slot_overlay_hp"))
      .setOrigin(1, 0)
      .setVisible(false)
      .setPositionRelative(this.slotBg, hpBarPosition.x + 15, hpBarPosition.y);

    this.slotHpBar = globalScene.add
      .image(0, 0, "party_slot_hp_bar")
      .setOrigin(0)
      .setVisible(false)
      .setPositionRelative(this.slotBg, hpBarPosition.x, hpBarPosition.y);

    const hpRatio = this.pokemon.getHpRatio();

    this.slotHpOverlay = globalScene.add
      .sprite(0, 0, "party_slot_hp_overlay", hpRatio > 0.5 ? "high" : hpRatio > 0.25 ? "medium" : "low")
      .setOrigin(0)
      .setPositionRelative(this.slotHpBar, hpOverlayToBarOffset.x, hpOverlayToBarOffset.y)
      .setScale(hpRatio, 1)
      .setVisible(false);

    this.slotHpText = addTextObject(0, 0, `${this.pokemon.hp}/${this.pokemon.getMaxHp()}`, TextStyle.PARTY)
      .setOrigin(1, 0)
      .setPositionRelative(
        this.slotHpBar,
        this.slotHpBar.width + hpTextToBarOffset.x,
        this.slotHpBar.height + hpTextToBarOffset.y,
      ) // TODO: annoying because it contains the width
      .setVisible(false);

    this.slotDescriptionLabel = addTextObject(0, 0, "", TextStyle.MESSAGE)
      .setOrigin(0, 1)
      .setVisible(false)
      .setPositionRelative(this.slotBg, descriptionLabelPosition.x, descriptionLabelPosition.y);

    slotInfoContainer.add([
      this.slotHpLabel,
      this.slotHpBar,
      this.slotHpOverlay,
      this.slotHpText,
      this.slotDescriptionLabel,
    ]);

    if (partyUiMode === PartyUiMode.TM_MODIFIER || itemCompatible !== undefined) {
      this.slotHpLabel.setVisible(false);
      this.slotHpBar.setVisible(false);
      this.slotHpOverlay.setVisible(false);
      this.slotHpText.setVisible(false);
      let slotTmText: string;

      if (itemCompatible !== undefined) {
        slotTmText = i18next.t(itemCompatible ? "partyUiHandler:able" : "partyUiHandler:notAble");
      } else if (this.pokemon.getMoveset().some(m => m.moveId === tmMoveId)) {
        slotTmText = i18next.t("partyUiHandler:learned");
      } else if (this.pokemon.isPlayer() && this.pokemon.isTmCompatible(tmMoveId)) {
        slotTmText = i18next.t("partyUiHandler:able");
      } else {
        slotTmText = i18next.t("partyUiHandler:notAble");
      }

      this.slotDescriptionLabel.setText(slotTmText);
      this.slotDescriptionLabel.setVisible(true);
    } else {
      this.slotDescriptionLabel.setVisible(false);
      this.slotHpLabel.setVisible(true);
      this.slotHpBar.setVisible(true);
      this.slotHpOverlay.setVisible(true);
      this.slotHpText.setVisible(true);
    }
  }

  select(): void {
    if (this.selected) {
      return;
    }

    this.selected = true;
    this.iconAnimHandler.addOrUpdate(this.pokemonIcon, PokemonIconAnimMode.ACTIVE);

    this.updateSlotTexture();
    this.slotPb.setFrame("party_pb_sel");
  }

  deselect(): void {
    if (!this.selected) {
      return;
    }

    this.selected = false;
    this.iconAnimHandler.addOrUpdate(this.pokemonIcon, PokemonIconAnimMode.PASSIVE);

    this.updateSlotTexture();
    this.slotPb.setFrame("party_pb");
  }

  setTransfer(transfer: boolean): void {
    if (this.transfer === transfer) {
      return;
    }

    this.transfer = transfer;
    this.updateSlotTexture();
  }

  private updateSlotTexture(): void {
    this.slotBg.setTexture(
      this.slotBgKey,
      `${this.slotBgKey}${this.transfer ? "_swap" : this.pokemon.hp ? "" : "_fnt"}${this.selected ? "_sel" : ""}`,
    );
  }
}

class PartyCancelButton extends Phaser.GameObjects.Container {
  private selected: boolean;
  private partyCancelBg: Phaser.GameObjects.Sprite;
  private partyCancelPb: Phaser.GameObjects.Sprite;

  constructor(x: number, y: number) {
    super(globalScene, x, y);

    this.setup();
  }

  setup() {
    const partyCancelBg = globalScene.add.sprite(0, 0, "party_cancel");
    this.add(partyCancelBg);

    this.partyCancelBg = partyCancelBg;

    const partyCancelPb = globalScene.add.sprite(-17, 0, "party_pb");
    this.add(partyCancelPb);

    this.partyCancelPb = partyCancelPb;

    const partyCancelText = addTextObject(
      -10,
      -7,
      i18next.t("partyUiHandler:cancelButton"),
      TextStyle.PARTY_CANCEL_BUTTON,
    );
    this.add(partyCancelText);
  }

  select() {
    if (this.selected) {
      return;
    }

    this.selected = true;

    this.partyCancelBg.setFrame("party_cancel_sel");
    this.partyCancelPb.setFrame("party_pb_sel");
  }

  deselect() {
    if (!this.selected) {
      return;
    }

    this.selected = false;

    this.partyCancelBg.setFrame("party_cancel");
    this.partyCancelPb.setFrame("party_pb");
  }
}

class PartyDiscardModeButton extends Phaser.GameObjects.Container {
  private selected: boolean;
  private transferIcon: Phaser.GameObjects.Sprite;
  private discardIcon: Phaser.GameObjects.Sprite;
  private bagIcon: Phaser.GameObjects.Sprite;
  private textBox: Phaser.GameObjects.Text;
  private party: PartyUiHandler;

  constructor(x: number, y: number, party: PartyUiHandler) {
    super(globalScene, x, y);

    this.setup(party);
  }

  setup(party: PartyUiHandler) {
    this.transferIcon = globalScene.add.sprite(0, 0, "party_transfer");
    this.discardIcon = globalScene.add.sprite(0, 0, "party_discard");
    addBagTextureFrames();
    this.bagIcon = globalScene.add.sprite(0, 0, "party_bag", "normal");
    this.textBox = addTextObject(-8, -7, i18next.t("partyUiHandler:transfer"), TextStyle.PARTY);
    this.party = party;

    this.add(this.transferIcon);
    this.add(this.discardIcon);
    this.add(this.bagIcon);
    this.add(this.textBox);

    this.clear();
  }

  select() {
    if (this.selected) {
      return;
    }

    this.selected = true;

    this.party.showText(i18next.t("partyUiHandler:changeMode"));

    this.transferIcon.setFrame("selected");
    this.discardIcon.setFrame("selected");
    this.bagIcon.setFrame("selected");
  }

  deselect() {
    if (!this.selected) {
      return;
    }

    this.selected = false;
    this.party.showPartyText();

    this.transferIcon.setFrame("normal");
    this.discardIcon.setFrame("normal");
    this.bagIcon.setFrame("normal");
  }

  /**
   * If the current mode deals with transferring items, toggle the discard items button's name and assets.
   * @param partyMode - The current {@linkcode PartyUiMode}
   * @remarks
   * This will also reveal the button if it is currently hidden.
   */
  public toggleIcon(partyMode: typeof PartyUiMode.MODIFIER_TRANSFER | typeof PartyUiMode.DISCARD | typeof PartyUiMode.BAG): void {
    this.setActive(true).setVisible(true);
    this.bagIcon.setVisible(false);
    switch (partyMode) {
      case PartyUiMode.MODIFIER_TRANSFER:
        this.transferIcon.setVisible(true);
        this.discardIcon.setVisible(false);
        this.textBox.setVisible(true);
        this.textBox.setText(i18next.t("partyUiHandler:transfer"));
        this.transferIcon.displayWidth = this.textBox.text.length * 9 + 3;
        break;
      case PartyUiMode.DISCARD:
        this.transferIcon.setVisible(false);
        this.discardIcon.setVisible(true);
        this.textBox.setVisible(true);
        this.textBox.setText(i18next.t("partyUiHandler:discard"));
        this.discardIcon.displayWidth = this.textBox.text.length * 9 + 3;
        break;
      case PartyUiMode.BAG:
        this.transferIcon.setVisible(false);
        this.discardIcon.setVisible(false);
        this.bagIcon.setVisible(true);
        this.textBox.setVisible(true).setText(i18next.t("partyUiHandler:bag"));
        break;
    }
    // The third active panel fills the old toggle location. Use the spare
    // fourth bench tile in the triples background instead.
    if (!globalScene.twoPlayerMode && globalScene.getBattleFieldSlotCount() === 3) {
      this.setPosition(228, -44);
      return;
    }
    this.setPosition(
      globalScene.currentBattle.double ? DISCARD_BUTTON_X_DOUBLES : DISCARD_BUTTON_X,
      globalScene.currentBattle.double ? DISCARD_BUTTON_Y_DOUBLES : DISCARD_BUTTON_Y,
    );
  }

  clear() {
    this.setActive(false).setVisible(false);
    this.transferIcon.setVisible(false);
    this.discardIcon.setVisible(false);
    this.bagIcon.setVisible(false);
    this.textBox.setVisible(false);
  }
}
