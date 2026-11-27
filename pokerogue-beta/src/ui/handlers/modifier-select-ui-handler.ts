import type { PlayerIndex } from "#app/battle-scene";
import { audioManager } from "#app/global-audio-manager";
import { globalScene } from "#app/global-scene";
import { activeOverrides } from "#app/overrides";
import { handleTutorial, Tutorial } from "#app/tutorial";
import { allMoves } from "#data/data-lists";
import { getPokeballAtlasKey } from "#data/pokeball";
import { Button } from "#enums/buttons";
import { MoneyFormat } from "#enums/money-format";
import type { PokeballType } from "#enums/pokeball";
import { ShopCursorTarget } from "#enums/shop-cursor-target";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import {
  DowsingMachineModifier,
  HealShopCostModifier,
  LockModifierTiersModifier,
  PokemonHeldItemModifier,
  UnownBoxModifier,
} from "#modifiers/modifier";
import type { ModifierTypeOption } from "#modifiers/modifier-type";
import { AddPokeballModifierType, getPlayerShopModifierTypeOptionsForWave, TmModifierType } from "#modifiers/modifier-type";
import type { AlphTileRewardOption, ModifierSelectCallback } from "#phases/select-modifier-phase";
import { AwaitableUiHandler } from "#ui/awaitable-ui-handler";
import { addModifierIconSprite } from "#ui/modifier-icon";
import { MoveInfoOverlay } from "#ui/move-info-overlay";
import { addTextObject, getModifierTierTextTint, getTextColor, getTextWithColors } from "#ui/text";
import { formatMoney, NumberHolder } from "#utils/common";
import i18next from "i18next";
import Phaser from "phaser";

export const SHOP_OPTIONS_ROW_LIMIT = 7;
const SINGLE_SHOP_ROW_YOFFSET = 12;
const DOUBLE_SHOP_ROW_YOFFSET = 24;
const OPTION_BUTTON_YPOSITION = -62;
const OPTION_BUTTON_LEFT_PADDING = 16;
const OPTION_BUTTON_GAP = 14;

export class ModifierSelectUiHandler extends AwaitableUiHandler {
  private modifierContainer: Phaser.GameObjects.Container;
  private rerollButtonContainer: Phaser.GameObjects.Container;
  private alphButtonContainer: Phaser.GameObjects.Container;
  private dowsingButtonContainer: Phaser.GameObjects.Container;
  private lockRarityButtonContainer: Phaser.GameObjects.Container;
  private transferButtonContainer: Phaser.GameObjects.Container;
  private tradeButtonContainer: Phaser.GameObjects.Container;
  private tokenShopButtonContainer: Phaser.GameObjects.Container;
  private checkButtonContainer: Phaser.GameObjects.Container;
  private continueButtonContainer: Phaser.GameObjects.Container;
  private rerollCostText: Phaser.GameObjects.Text;
  private alphButtonText: Phaser.GameObjects.Text;
  private tokenShopButtonText: Phaser.GameObjects.Text;
  private lockRarityButtonText: Phaser.GameObjects.Text;
  private moveInfoOverlay: MoveInfoOverlay;
  private moveInfoOverlayActive = false;
  protected declare onActionInput: ModifierSelectCallback | null;

  private rowCursor = 0;
  private player: boolean;
  /**
   * If reroll cost is negative, it is assumed there are 0 items in the shop.
   * It will cause reroll button to be disabled, and a "Continue" button to show in the place of shop items
   */
  private rerollCost: number;
  private transferButtonWidth: number;
  private tradeButtonWidth: number;
  private tokenShopButtonWidth: number;
  private checkButtonWidth: number;
  private tokenShopActive = false;
  private canUseTokenShop = false;
  private healingShopTypeOptions: ModifierTypeOption[] = [];
  private tokenShopTypeOptions: ModifierTypeOption[] = [];
  private playerIndex: PlayerIndex = 0;
  private presentation = 0;

  public options: ModifierOption[];
  public alphTileOptions: AlphTileOption[];
  public tokenOptions: ModifierOption[];
  public shopOptionsRows: ModifierOption[][];

  private cursorObj: Phaser.GameObjects.Image | null;

  constructor() {
    super(UiMode.CONFIRM);

    this.options = [];
    this.alphTileOptions = [];
    this.tokenOptions = [];
    this.shopOptionsRows = [];
  }

  setup() {
    const ui = this.getUi();

    this.modifierContainer = globalScene.add.container(0, 0);
    ui.add(this.modifierContainer);

    this.transferButtonContainer = globalScene.add.container(104, OPTION_BUTTON_YPOSITION);
    this.transferButtonContainer.setName("transfer-btn");
    this.transferButtonContainer.setVisible(false);
    ui.add(this.transferButtonContainer);

    const transferButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:manageItems"), TextStyle.PARTY);
    transferButtonText.setName("text-transfer-btn");
    transferButtonText.setOrigin(1, 0);
    this.transferButtonContainer.add(transferButtonText);

    this.transferButtonWidth = transferButtonText.displayWidth;

    this.tradeButtonContainer = globalScene.add.container(0, OPTION_BUTTON_YPOSITION);
    this.tradeButtonContainer.setName("trade-btn");
    this.tradeButtonContainer.setVisible(false);
    ui.add(this.tradeButtonContainer);

    const tradeButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:trade"), TextStyle.PARTY);
    tradeButtonText.setName("text-trade-btn");
    tradeButtonText.setOrigin(1, 0);
    this.tradeButtonContainer.add(tradeButtonText);

    this.tradeButtonWidth = tradeButtonText.displayWidth;

    this.tokenShopButtonContainer = globalScene.add.container(0, OPTION_BUTTON_YPOSITION);
    this.tokenShopButtonContainer.setName("token-shop-btn");
    this.tokenShopButtonContainer.setVisible(false);
    ui.add(this.tokenShopButtonContainer);

    this.tokenShopButtonText = addTextObject(
      -4,
      -2,
      i18next.t("modifierSelectUiHandler:tokens"),
      TextStyle.PARTY,
    );
    this.tokenShopButtonText.setName("text-token-shop-btn");
    this.tokenShopButtonText.setOrigin(1, 0);
    this.tokenShopButtonContainer.add(this.tokenShopButtonText);

    this.tokenShopButtonWidth = this.tokenShopButtonText.displayWidth;

    this.checkButtonContainer = globalScene.add.container(globalScene.scaledCanvas.width - 1, OPTION_BUTTON_YPOSITION);
    this.checkButtonContainer.setName("use-btn");
    this.checkButtonContainer.setVisible(false);
    ui.add(this.checkButtonContainer);

    const checkButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:checkTeam"), TextStyle.PARTY);
    checkButtonText.setName("text-use-btn");
    checkButtonText.setOrigin(1, 0);
    this.checkButtonContainer.add(checkButtonText);

    this.checkButtonWidth = checkButtonText.displayWidth;
    this.tradeButtonContainer.setX(this.checkButtonContainer.x - this.checkButtonWidth - 8);
    this.tokenShopButtonContainer.setX(this.tradeButtonContainer.x);

    this.rerollButtonContainer = globalScene.add.container(16, OPTION_BUTTON_YPOSITION);
    this.rerollButtonContainer.setName("reroll-brn");
    this.rerollButtonContainer.setVisible(false);
    ui.add(this.rerollButtonContainer);

    const rerollButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:reroll"), TextStyle.PARTY);
    rerollButtonText.setName("text-reroll-btn");
    rerollButtonText.setOrigin(0, 0);
    this.rerollButtonContainer.add(rerollButtonText);

    this.rerollCostText = addTextObject(0, 0, "", TextStyle.MONEY);
    this.rerollCostText.setName("text-reroll-cost");
    this.rerollCostText.setOrigin(0, 0);
    this.rerollCostText.setPositionRelative(rerollButtonText, rerollButtonText.displayWidth + 5, 1);
    this.rerollButtonContainer.add(this.rerollCostText);

    this.alphButtonContainer = globalScene.add.container(76, OPTION_BUTTON_YPOSITION);
    this.alphButtonContainer.setVisible(false);
    ui.add(this.alphButtonContainer);

    this.alphButtonText = addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:alph"), TextStyle.PARTY);
    this.alphButtonText.setOrigin(0, 0);
    this.alphButtonContainer.add(this.alphButtonText);

    this.dowsingButtonContainer = globalScene.add.container(0, OPTION_BUTTON_YPOSITION);
    this.dowsingButtonContainer.setName("dowsing-btn");
    this.dowsingButtonContainer.setVisible(false);
    this.dowsingButtonContainer.add(addTextObject(-4, -2, i18next.t("modifierSelectUiHandler:dowsing"), TextStyle.PARTY));
    ui.add(this.dowsingButtonContainer);

    this.lockRarityButtonContainer = globalScene.add.container(16, OPTION_BUTTON_YPOSITION);
    this.lockRarityButtonContainer.setVisible(false);
    ui.add(this.lockRarityButtonContainer);

    this.lockRarityButtonText = addTextObject(
      -4,
      -2,
      i18next.t("modifierSelectUiHandler:lockRarities"),
      TextStyle.PARTY,
    );
    this.lockRarityButtonText.setOrigin(0, 0);
    this.lockRarityButtonContainer.add(this.lockRarityButtonText);

    this.continueButtonContainer = globalScene.add.container(
      globalScene.scaledCanvas.width / 2,
      -(globalScene.scaledCanvas.height / 2),
    );
    this.continueButtonContainer.setVisible(false);
    ui.add(this.continueButtonContainer);

    // Create continue button
    const continueButtonText = addTextObject(
      -24,
      5,
      i18next.t("modifierSelectUiHandler:continueNextWaveButton"),
      TextStyle.MESSAGE,
    );
    continueButtonText.setName("text-continue-btn");
    this.continueButtonContainer.add(continueButtonText);

    // prepare move overlay
    this.moveInfoOverlay = new MoveInfoOverlay({
      delayVisibility: true,
      onSide: true,
      right: true,
      x: 1,
      y: -MoveInfoOverlay.getHeight(true) - 1,
      width: globalScene.scaledCanvas.width - 2,
    });
    ui.add(this.moveInfoOverlay);
    // register the overlay to receive toggle events
    globalScene.addInfoToggle(this.moveInfoOverlay);
  }

  show(args: any[]): boolean {
    globalScene.disableMenu = false;

    if (this.active) {
      if (args.length >= 3) {
        this.awaitingActionInput = true;
        this.onActionInput = args[2];
      }
      this.moveInfoOverlay.active = this.moveInfoOverlayActive;
      return false;
    }

    if (args.length < 4 || !Array.isArray(args[1]) || !(args[2] instanceof Function)) {
      return false;
    }

    super.show(args);
    const presentation = ++this.presentation;
    const isCurrent = () => this.active && this.presentation === presentation;

    this.getUi().clearText();

    this.player = args[0];
    const playerIndex = (args[5] ?? globalScene.activePlayerIndex) as PlayerIndex;
    this.playerIndex = playerIndex;

    const partyHasHeldItem =
      this.player
      && globalScene.findModifiersForPlayer(m => m instanceof PokemonHeldItemModifier && m.isTransferable, playerIndex)
        .length > 0;
    const canLockRarities = !!globalScene.findModifierForPlayer(
      m => m instanceof LockModifierTiersModifier,
      playerIndex,
    );
    const canTrade = !!args[4];
    const canUseAlphWall = !!globalScene.findModifierForPlayer(m => m instanceof UnownBoxModifier, playerIndex);
    const canUseDowsing = !!globalScene.findModifierForPlayer(m => m instanceof DowsingMachineModifier, playerIndex);

    this.transferButtonContainer.setVisible(false);
    this.transferButtonContainer.setAlpha(0);

    this.tradeButtonContainer.setVisible(false);
    this.tradeButtonContainer.setAlpha(0);

    this.tokenShopButtonContainer.setVisible(false);
    this.tokenShopButtonContainer.setAlpha(0);

    this.checkButtonContainer.setVisible(false);
    this.checkButtonContainer.setAlpha(0);

    this.rerollButtonContainer.setVisible(false);
    this.rerollButtonContainer.setAlpha(0);

    this.alphButtonContainer.setVisible(false);
    this.alphButtonContainer.setAlpha(0);

    this.dowsingButtonContainer.setVisible(false);
    this.dowsingButtonContainer.setAlpha(0);

    this.lockRarityButtonContainer.setVisible(false);
    this.lockRarityButtonContainer.setAlpha(0);

    this.continueButtonContainer.setVisible(false);
    this.continueButtonContainer.setAlpha(0);

    this.rerollButtonContainer.setPositionRelative(this.lockRarityButtonContainer, 0, canLockRarities ? -12 : 0);

    this.rerollCost = args[3] as number;

    this.updateRerollCostText();
    this.updateLeftButtonPositions();

    const typeOptions = args[1] as ModifierTypeOption[];
    const alphTileRewardOptions = (args[6] ?? []) as AlphTileRewardOption[];
    const tokenTypeOptions = (args[7] ?? []) as ModifierTypeOption[];
    const hasShop = globalScene.gameMode.getShopStatus();
    const baseShopCost = new NumberHolder(globalScene.getWaveMoneyAmount(1));
    globalScene.applyModifierForPlayer(HealShopCostModifier, playerIndex, baseShopCost);
    const shopTypeOptions = hasShop
      ? getPlayerShopModifierTypeOptionsForWave(globalScene.currentBattle.waveIndex, baseShopCost.value)
      : [];
    this.healingShopTypeOptions = shopTypeOptions;
    this.tokenShopTypeOptions = tokenTypeOptions;
    this.canUseTokenShop = globalScene.twoPlayerVsMode && tokenTypeOptions.length > 0;
    if (!this.canUseTokenShop) {
      this.tokenShopActive = false;
    }
    this.updateTokenShopButtonText();

    const visibleShopTypeOptions = this.getVisibleShopTypeOptions();
    const extraRewardRows = alphTileRewardOptions.length > 0 ? 1 : 0;
    const optionsYOffset =
      (visibleShopTypeOptions.length > SHOP_OPTIONS_ROW_LIMIT ? -SINGLE_SHOP_ROW_YOFFSET : -DOUBLE_SHOP_ROW_YOFFSET)
      - Math.max(0, extraRewardRows - 1) * 28;

    const rewardRowY = -globalScene.scaledCanvas.height / 2 + optionsYOffset;
    const alphTileRowY = rewardRowY + 34;

    for (let m = 0; m < typeOptions.length; m++) {
      const sliceWidth = globalScene.scaledCanvas.width / (typeOptions.length + 2);
      const option = new ModifierOption(sliceWidth * (m + 1) + sliceWidth * 0.5, rewardRowY, typeOptions[m], this.playerIndex);
      option.setScale(0.5);
      globalScene.add.existing(option);
      this.modifierContainer.add(option);
      this.options.push(option);
    }

    for (let m = 0; m < alphTileRewardOptions.length; m++) {
      const sliceWidth = globalScene.scaledCanvas.width / (alphTileRewardOptions.length + 2);
      const option = new AlphTileOption(
        sliceWidth * (m + 1) + sliceWidth * 0.5,
        alphTileRowY,
        alphTileRewardOptions[m],
      );
      option.setScale(0.375);
      globalScene.add.existing(option);
      this.modifierContainer.add(option);
      this.alphTileOptions.push(option);
    }

    // Set "Continue" button height based on number of rows in healing items shop
    const continueButton = this.continueButtonContainer.getAt<Phaser.GameObjects.Text>(0);
    continueButton.y = optionsYOffset - 5;
    continueButton.setVisible(this.options.length === 0);

    this.createShopOptionRows(visibleShopTypeOptions, this.tokenShopActive);

    const maxUpgradeCount = typeOptions.map(to => to.upgradeCount).reduce((max, current) => Math.max(current, max), 0);

    /* Force updateModifiers without pokemonSpecificModifiers */
    globalScene.refreshPlayerModifierBar(true, this.playerIndex);

    /* Multiplies the appearance duration by the speed parameter so that it is always constant, and avoids "flashbangs" at game speed x5 */
    globalScene.showShopOverlay(750 * globalScene.gameSpeed);
    globalScene.updateAndShowText(750, this.playerIndex);
    globalScene.updateBiomeWaveText();
    globalScene.updateMoneyText();

    // DO NOT REMOVE: Fixes bug which allows action input to be processed before the UI is shown,
    // causing errors if reroll is selected
    this.awaitingActionInput = false;

    const { promise: tweenPromise, resolve: tweenResolve } = Promise.withResolvers<void>();
    let i = 0;

    // #region animation

    /** Holds promises that resolve once each reward's *upgrade animation* has finished playing */
    const rewardAnimPromises: Promise<void>[] = [];
    /** Holds promises that resolves once *all* animations for a reward have finished playing */
    const rewardAnimAllSettledPromises: Promise<void>[] = [];

    /*
     * A counter here is used instead of a loop to "stagger" the apperance of each reward,
     * using `sine.easeIn` to speed up the appearance of the rewards as each animation progresses.
     *
     * The `onComplete` callback for this tween is set to resolve once the upgrade animations
     * for each reward has finished playing, allowing for the next set of animations to
     * start to appear.
     */
    globalScene.tweens.addCounter({
      ease: "Sine.easeIn",
      duration: 1250,
      onUpdate: t => {
        if (!isCurrent()) return;
        // The bang here is safe, as `getValue()` only returns null if the tween has been destroyed (which obviously isn't the case inside onUpdate)
        const value = t.getValue()!;
        const index = Math.floor(value * typeOptions.length);
        if (index > i && index <= typeOptions.length) {
          const option = this.options[i];
          if (option) {
            rewardAnimPromises.push(
              option.show(
                Math.floor((1 - value) * 1250) * 0.325 + 2000 * maxUpgradeCount,
                -(maxUpgradeCount - typeOptions[i].upgradeCount),
                rewardAnimAllSettledPromises,
              ),
            );
          }
          i++;
        }
      },
      onComplete: () => {
        Promise.allSettled(rewardAnimPromises).then(() => tweenResolve());
      },
    });

    /** Holds promises that resolve once each shop item has finished animating */
    const shopAnimPromises: Promise<void>[] = [];
    const alphTileAnimPromises: Promise<void>[] = [];
    globalScene.time.delayedCall(1000 + maxUpgradeCount * 2000, () => {
      if (!isCurrent()) return;
      for (const alphTileOption of this.alphTileOptions) {
        alphTileOption.show(alphTileAnimPromises);
      }
      for (const shopOption of this.shopOptionsRows.flat()) {
        // It is safe to skip awaiting the `show` method here,
        // as the promise it returns is also part of the promise appended to `shopAnimPromises`,
        // which is awaited later on.
        shopOption.show(0, 0, shopAnimPromises, false);
      }
    });

    tweenPromise.then(() => {
      if (!isCurrent()) return;
      globalScene.time.delayedCall(500, () => {
        if (!isCurrent()) return;
        if (partyHasHeldItem) {
          this.transferButtonContainer.setAlpha(0);
          this.transferButtonContainer.setVisible(true);
          globalScene.tweens.add({
            targets: this.transferButtonContainer,
            alpha: 1,
            duration: 250,
          });
        }

        this.rerollButtonContainer.setAlpha(0);
        this.alphButtonContainer.setAlpha(0);
        this.tradeButtonContainer.setAlpha(0);
        this.tokenShopButtonContainer.setAlpha(0);
        this.checkButtonContainer.setAlpha(0);
        this.lockRarityButtonContainer.setAlpha(0);
        this.continueButtonContainer.setAlpha(0);
        this.rerollButtonContainer.setVisible(true);
        this.alphButtonContainer.setVisible(canUseAlphWall);
        this.dowsingButtonContainer.setVisible(canUseDowsing);
        this.tradeButtonContainer.setVisible(canTrade);
        this.tokenShopButtonContainer.setVisible(this.canUseTokenShop && !canTrade);
        this.checkButtonContainer.setVisible(true);
        this.continueButtonContainer.setVisible(this.rerollCost < 0);
        this.lockRarityButtonContainer.setVisible(canLockRarities);
        this.updateLeftButtonPositions();

        globalScene.tweens.add({
          targets: [
            this.tradeButtonContainer,
            this.tokenShopButtonContainer,
            this.checkButtonContainer,
            this.continueButtonContainer,
            this.dowsingButtonContainer,
          ],
          alpha: 1,
          duration: 250,
        });

        globalScene.tweens.add({
          targets: [this.rerollButtonContainer, this.alphButtonContainer, this.lockRarityButtonContainer],
          alpha: this.rerollCost < 0 ? 0.5 : 1,
          duration: 250,
        });

        // Ensure that the reward animations have completed before allowing input to proceed.
        // Required to ensure that the user cannot interact with the UI before the animations
        // have completed, (which, among other things, would allow the GameObjects to be destroyed
        // before the animations have completed, causing errors).
        Promise.allSettled([
          ...alphTileAnimPromises,
          ...shopAnimPromises,
          ...rewardAnimAllSettledPromises,
        ]).then(() => {
          if (!isCurrent()) return;
          const updateCursorTarget = () => {
            if (globalScene.shopCursorTarget === ShopCursorTarget.CHECK_TEAM) {
              this.setRowCursor(0);
              this.setCursor(3);
            } else if (globalScene.shopCursorTarget === ShopCursorTarget.SHOP) {
              if (!hasShop || this.shopOptionsRows.length === 0) {
                this.setRowCursor(ShopCursorTarget.REWARDS);
              } else {
                this.setRowCursor(this.getFirstShopRowCursor());
              }
              this.setCursor(0);
            } else if (
              globalScene.shopCursorTarget === ShopCursorTarget.REWARDS
              && this.options.length === 0
              && this.hasAlphTileRow()
            ) {
              this.setRowCursor(2);
              this.setCursor(0);
            } else {
              this.setRowCursor(globalScene.shopCursorTarget);
              this.setCursor(0);
            }
          };

          updateCursorTarget();

          handleTutorial(Tutorial.SELECT_ITEM).then(res => {
            if (!isCurrent()) return;
            if (res) {
              updateCursorTarget();
            }
            this.awaitingActionInput = true;
            this.onActionInput = args[2];
          });
        });
      });
    });

    // #endregion animation

    return true;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    if (!this.awaitingActionInput) {
      return false;
    }

    let success = false;

    if (button === Button.ACTION) {
      success = true;
      if (this.onActionInput) {
        const originalOnActionInput = this.onActionInput;
        this.awaitingActionInput = false;
        this.onActionInput = null;
        if (originalOnActionInput(this.rowCursor, this.cursor)) {
          this.moveInfoOverlayActive = this.moveInfoOverlay.active;
          this.moveInfoOverlay.setVisible(false);
          this.moveInfoOverlay.active = false; // this is likely unnecessary, but it should help future prove the UI
        } else {
          this.awaitingActionInput = true;
          this.onActionInput = originalOnActionInput;
        }
      }
    } else if (button === Button.CANCEL) {
      if (this.player) {
        success = true;
        if (this.onActionInput) {
          const originalOnActionInput = this.onActionInput;
          this.awaitingActionInput = false;
          this.onActionInput = null;
          // TODO: What is a good fallback to pass to this?
          originalOnActionInput(-1, -1);
          this.moveInfoOverlayActive = this.moveInfoOverlay.active;
          this.moveInfoOverlay.setVisible(false);
          this.moveInfoOverlay.active = false; // don't clear here as we might need to restore the UI in case the user cancels the action
        }
      }
    } else {
      switch (button) {
        case Button.UP:
          if (this.rowCursor === 0 && this.cursor === 4) {
            success = this.setCursor(0);
          } else {
            success = this.setRowCursor(this.getRowCursorAbove(this.rowCursor));
          }
          break;
        case Button.DOWN:
          if (this.rowCursor === 0 && this.lockRarityButtonContainer.visible && this.cursor === 0) {
            success = this.setCursor(4);
          } else {
            success = this.setRowCursor(this.getRowCursorBelow(this.rowCursor));
          }
          break;
        case Button.LEFT:
          if (!this.rowCursor) {
            success = this.moveActionCursor(-1);
          } else if (this.cursor) {
            success = this.setCursor(this.cursor - 1);
          } else if (this.rowCursor === 1 && this.options.length === 0) {
            success = false;
          } else {
            success = this.setCursor(this.getRowItems(this.rowCursor) - 1);
          }
          break;
        case Button.RIGHT:
          if (!this.rowCursor) {
            success = this.moveActionCursor(1);
          } else if (this.cursor < this.getRowItems(this.rowCursor) - 1) {
            success = this.setCursor(this.cursor + 1);
          } else if (this.rowCursor === 1 && this.options.length === 0) {
            success = this.setRowCursor(0);
          } else {
            success = this.setCursor(0);
          }
          break;
      }
    }

    if (success) {
      ui.playSelect();
    }

    return success;
  }

  setCursor(cursor: number): boolean {
    const ui = this.getUi();
    const ret = super.setCursor(cursor);

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add.image(0, 0, "cursor");
      this.modifierContainer.add(this.cursorObj);
    }

    const options = this.getSelectableOptionsForRow(this.rowCursor);

    this.cursorObj.setScale(
      this.rowCursor === 1 ? 2 : this.isAlphTileRow(this.rowCursor) ? 1.25 : this.rowCursor >= 2 ? 1.5 : 1,
    );

    // the modifier selection has been updated, always hide the overlay
    this.moveInfoOverlay.clear();
    if (this.rowCursor) {
      if (this.rowCursor === 1 && options.length === 0) {
        // Continue button when no shop items
        this.cursorObj.setScale(1.25);
        this.cursorObj.setPosition(
          globalScene.scaledCanvas.width / 3 + 23,
          -globalScene.scaledCanvas.height / 2
            - (this.shopOptionsRows.length > 1 ? SINGLE_SHOP_ROW_YOFFSET - 2 : DOUBLE_SHOP_ROW_YOFFSET - 2),
        );
        ui.showText(i18next.t("modifierSelectUiHandler:continueNextWaveDescription"));
        return ret;
      }

      const selectedOption = options[this.cursor];
      if (selectedOption instanceof AlphTileOption) {
        this.cursorObj.setPosition(selectedOption.x - 10, selectedOption.y + 5);
      } else if (this.rowCursor < 2) {
        // Cursor on free items
        this.cursorObj.setPosition(selectedOption.x - 20, selectedOption.y + 2);
      } else {
        // Cursor on paying items
        this.cursorObj.setPosition(selectedOption.x - 16, selectedOption.y + 5);
      }

      if (selectedOption instanceof AlphTileOption) {
        ui.showText(i18next.t("modifierSelectUiHandler:alphTileDesc"));
        return ret;
      }

      const type = selectedOption.modifierTypeOption.type;
      if (type) {
        const messageHandler = ui.getMessageHandler();
        const name = type instanceof AddPokeballModifierType ? type.getName(this.playerIndex) : type.name;
        ui.showText(type instanceof AddPokeballModifierType ? type.getDescription(this.playerIndex) : type.getDescription());

        const cost = selectedOption.modifierTypeOption.cost ?? 0;
        if (cost > 0) {
          const formattedMoney = formatMoney(globalScene.moneyFormat, cost);
          const costStyleName = cost <= globalScene.getPlayerMoney(this.playerIndex) ? "MONEY" : "PARTY_RED";
          const costText = i18next.t("modifierSelectUiHandler:itemCost", { formattedMoney });
          const nameWithCost = `${name}\u00A0\u00A0\u00A0@[${costStyleName}]{${costText}}`;
          messageHandler.showNameText(getTextWithColors(nameWithCost, TextStyle.MESSAGE, true), type.iconImage, this.playerIndex);
        } else {
          messageHandler.showNameText(name, type.iconImage, this.playerIndex);
        }

        if (type instanceof TmModifierType) {
          // prepare the move overlay to be shown with the toggle
          this.moveInfoOverlay.show(allMoves[type.moveId]);
        }
      }
    } else if (cursor === 0) {
      this.cursorObj.setPosition(
        6,
        this.lockRarityButtonContainer.visible ? OPTION_BUTTON_YPOSITION - 8 : OPTION_BUTTON_YPOSITION + 4,
      );
      const description = i18next.t("modifierSelectUiHandler:rerollDesc");
      const cost = i18next.t("modifierSelectUiHandler:rerollCost", {
        formattedMoney: formatMoney(MoneyFormat.NORMAL, this.rerollCost),
      });
      ui.showText(this.rerollCost >= 0 ? `${description} (${cost})` : description);
    } else if (cursor === 1) {
      this.cursorObj.setPosition(
        this.transferButtonContainer.x - this.transferButtonWidth - 10,
        OPTION_BUTTON_YPOSITION + 4,
      );
      ui.showText(i18next.t("modifierSelectUiHandler:manageItemsDesc"));
    } else if (cursor === 2) {
      if (this.tokenShopButtonContainer.visible) {
        this.cursorObj.setPosition(
          this.tokenShopButtonContainer.x - this.tokenShopButtonWidth - 10,
          OPTION_BUTTON_YPOSITION + 4,
        );
        ui.showText(
          i18next.t(
            this.tokenShopActive ? "modifierSelectUiHandler:healingDesc" : "modifierSelectUiHandler:tokensDesc",
          ),
        );
      } else {
        this.cursorObj.setPosition(
          this.tradeButtonContainer.x - this.tradeButtonWidth - 10,
          OPTION_BUTTON_YPOSITION + 4,
        );
        ui.showText(i18next.t("modifierSelectUiHandler:tradeDesc"));
      }
    } else if (cursor === 3) {
      this.cursorObj.setPosition(this.checkButtonContainer.x - this.checkButtonWidth - 10, OPTION_BUTTON_YPOSITION + 4);
      ui.showText(i18next.t("modifierSelectUiHandler:checkTeamDesc"));
    } else if (cursor === 4) {
      this.cursorObj.setPosition(6, OPTION_BUTTON_YPOSITION + 4);
      ui.showText(i18next.t("modifierSelectUiHandler:lockRaritiesDesc"));
    } else if (cursor === 5) {
      this.cursorObj.setPosition(this.alphButtonContainer.x - 10, OPTION_BUTTON_YPOSITION + 4);
      ui.showText(i18next.t("modifierSelectUiHandler:alphDesc"));
    } else if (cursor === 6) {
      this.cursorObj.setPosition(this.dowsingButtonContainer.x - 10, OPTION_BUTTON_YPOSITION + 4);
      ui.showText(i18next.t("modifierSelectUiHandler:dowsingDesc"));
    }

    return ret;
  }

  setRowCursor(rowCursor: number): boolean {
    const lastRowCursor = this.rowCursor;

    if (rowCursor !== lastRowCursor) {
      this.rowCursor = rowCursor;
      let newCursor = Math.round(
        (this.cursor / Math.max(this.getRowItems(lastRowCursor) - 1, 1)) * (this.getRowItems(rowCursor) - 1),
      );
      if (rowCursor === 1 && this.options.length === 0) {
        // Handle empty shop
        newCursor = 0;
      }
      if (rowCursor === 0) {
        if (this.options.length === 0) {
          newCursor = 1;
        }
        if (newCursor === 0 && !this.rerollButtonContainer.visible) {
          newCursor = 1;
        }
        if (newCursor === 1 && !this.transferButtonContainer.visible) {
          newCursor = 2;
        }
        if (newCursor === 2 && !this.isMiddleRightButtonVisible()) {
          newCursor = 3;
        }
        if (newCursor === 4 && !this.lockRarityButtonContainer.visible) {
          newCursor = 3;
        }
        if (newCursor === 5 && !this.alphButtonContainer.visible) {
          newCursor = 3;
        }
        if (newCursor === 6 && !this.dowsingButtonContainer.visible) {
          newCursor = 3;
        }
      }
      // Allows to find lock rarity button when looping from the top
      if (rowCursor === 0 && lastRowCursor > 1 && newCursor === 0 && this.lockRarityButtonContainer.visible) {
        newCursor = 4;
      }
      // Allows to loop to top when lock rarity button is shown
      if (rowCursor === this.getMaxRowCursor() && lastRowCursor === 0 && this.cursor === 4) {
        newCursor = 0;
      }
      this.cursor = -1;
      this.setCursor(newCursor);
      return true;
    }

    return false;
  }

  private hasAlphTileRow(): boolean {
    return this.alphTileOptions.length > 0;
  }

  private isAlphTileRow(rowCursor: number): boolean {
    return this.hasAlphTileRow() && rowCursor === 2;
  }

  private getFirstShopRowCursor(): number {
    return 2 + (this.hasAlphTileRow() ? 1 : 0);
  }

  private getMaxRowCursor(): number {
    return this.shopOptionsRows.length + this.getFirstShopRowCursor() - 1;
  }

  private getTopRowCursor(): number {
    if (this.shopOptionsRows.length > 0) {
      return this.getMaxRowCursor();
    }
    if (this.options.length > 0) {
      return 1;
    }

    return this.hasAlphTileRow() ? 2 : 0;
  }

  private getLowestRewardRowCursor(): number {
    return this.hasAlphTileRow() ? 2 : 1;
  }

  private getRowCursorAbove(rowCursor: number): number {
    if (rowCursor === 0) {
      return this.getLowestRewardRowCursor();
    }
    if (this.isAlphTileRow(rowCursor)) {
      return 1;
    }
    if (rowCursor === 1) {
      return this.shopOptionsRows.length > 0 ? this.getFirstShopRowCursor() : 0;
    }
    if (rowCursor < this.getMaxRowCursor()) {
      return rowCursor + 1;
    }

    return 0;
  }

  private getRowCursorBelow(rowCursor: number): number {
    const firstShopRowCursor = this.getFirstShopRowCursor();
    if (rowCursor === 0) {
      return this.getTopRowCursor();
    }
    if (rowCursor > firstShopRowCursor) {
      return rowCursor - 1;
    }
    if (rowCursor === firstShopRowCursor) {
      return 1;
    }
    if (rowCursor === 1) {
      if (this.hasAlphTileRow()) {
        return 2;
      }
      return 0;
    }
    if (this.isAlphTileRow(rowCursor)) {
      return 0;
    }

    return 0;
  }

  private getSelectableOptionsForRow(rowCursor: number): Array<ModifierOption | AlphTileOption> {
    if (rowCursor === 0) {
      return [];
    }
    if (rowCursor === 1) {
      return this.options;
    }
    if (this.isAlphTileRow(rowCursor)) {
      return this.alphTileOptions;
    }

    return this.shopOptionsRows.at(-(rowCursor - (this.getFirstShopRowCursor() - 1)))!;
  }

  private getRowItems(rowCursor: number): number {
    switch (rowCursor) {
      case 0:
        return 7;
      case 1:
        return this.options.length;
      default:
        return this.getSelectableOptionsForRow(rowCursor).length;
    }
  }

  public isVsTokenShopActive(): boolean {
    return this.tokenShopActive;
  }

  public toggleVsTokenShop(): boolean {
    if (!this.canUseTokenShop) {
      return false;
    }

    this.tokenShopActive = !this.tokenShopActive;
    this.updateTokenShopButtonText();
    this.clearShopOptionRows(true);
    this.createShopOptionRows(this.getVisibleShopTypeOptions(), this.tokenShopActive, true);
    this.updateCostText();

    if (this.rowCursor >= this.getFirstShopRowCursor()) {
      this.setRowCursor(this.getFirstShopRowCursor());
      this.setCursor(Math.min(this.cursor, Math.max(0, this.getRowItems(this.rowCursor) - 1)));
    } else {
      this.setCursor(this.cursor);
    }

    return false;
  }

  private isMiddleRightButtonVisible(): boolean {
    return this.tradeButtonContainer.visible || this.tokenShopButtonContainer.visible;
  }

  private getVisibleShopTypeOptions(): ModifierTypeOption[] {
    return this.tokenShopActive ? this.tokenShopTypeOptions : this.healingShopTypeOptions;
  }

  private updateTokenShopButtonText(): void {
    if (!this.tokenShopButtonText) {
      return;
    }

    this.tokenShopButtonText.setText(
      i18next.t(this.tokenShopActive ? "modifierSelectUiHandler:healing" : "modifierSelectUiHandler:tokens"),
    );
    this.tokenShopButtonWidth = this.tokenShopButtonText.displayWidth;
  }

  private createShopOptionRows(
    shopTypeOptions: ModifierTypeOption[],
    isTokenShop: boolean,
    showImmediately = false,
  ): void {
    for (let m = 0; m < shopTypeOptions.length; m++) {
      const row = m < SHOP_OPTIONS_ROW_LIMIT ? 0 : 1;
      const col = m < SHOP_OPTIONS_ROW_LIMIT ? m : m - SHOP_OPTIONS_ROW_LIMIT;
      const rowOptions = shopTypeOptions.slice(
        row ? SHOP_OPTIONS_ROW_LIMIT : 0,
        row ? undefined : SHOP_OPTIONS_ROW_LIMIT,
      );
      const sliceWidth = globalScene.scaledCanvas.width / (rowOptions.length + 2);
      const option = new ModifierOption(
        sliceWidth * (col + 1) + sliceWidth * 0.5,
        -globalScene.scaledCanvas.height / 2 - globalScene.game.canvas.height / 32 - (42 - (28 * row - 1)),
        shopTypeOptions[m],
        this.playerIndex,
      );
      option.setScale(0.375);
      if (showImmediately) {
        option.showImmediate();
      }
      globalScene.add.existing(option);
      this.modifierContainer.add(option);

      if (row >= this.shopOptionsRows.length) {
        this.shopOptionsRows.push([]);
      }
      this.shopOptionsRows[row].push(option);
      if (isTokenShop) {
        this.tokenOptions.push(option);
      }
    }
  }

  private clearShopOptionRows(destroyImmediately = false): void {
    const options = [...new Set([...this.shopOptionsRows.flat(), ...this.tokenOptions])];
    this.shopOptionsRows.splice(0, this.shopOptionsRows.length);
    this.tokenOptions.splice(0, this.tokenOptions.length);

    if (destroyImmediately) {
      options.forEach(option => option.destroy());
      return;
    }

    globalScene.tweens.add({
      targets: options,
      scale: 0.01,
      alpha: 0,
      duration: 200,
      ease: "Cubic.easeIn",
      onComplete: () => {
        options.forEach(option => option.destroy());
      },
    });
  }

  clearAlphTileOptions(): void {
    if (this.alphTileOptions.length === 0) {
      return;
    }

    if (this.isAlphTileRow(this.rowCursor)) {
      this.setRowCursor(this.options.length > 0 ? 1 : 0);
    }

    const options = this.alphTileOptions.splice(0, this.alphTileOptions.length);
    globalScene.tweens.add({
      targets: options,
      scale: 0.01,
      alpha: 0,
      duration: 200,
      ease: "Cubic.easeIn",
      onComplete: () => {
        options.forEach(option => option.destroy());
      },
    });
  }

  setRerollCost(rerollCost: number): void {
    this.rerollCost = rerollCost;
  }

  updateCostText(): void {
    const shopOptions = [...new Set([...this.tokenOptions, ...this.shopOptionsRows.flat()])];
    for (const shopOption of shopOptions) {
      shopOption.updateCostText();
    }

    this.updateRerollCostText();
  }

  updateRerollCostText(): void {
    const rerollDisabled = this.rerollCost < 0;
    if (rerollDisabled) {
      this.rerollCostText.setVisible(false);
      this.updateLeftButtonPositions();
      return;
    }
    this.rerollCostText.setVisible(true);
    const canReroll = globalScene.getPlayerMoney(this.playerIndex) >= this.rerollCost;

    const formattedMoney = formatMoney(globalScene.moneyFormat, this.rerollCost);

    this.rerollCostText.setText(i18next.t("modifierSelectUiHandler:rerollCost", { formattedMoney }));
    this.rerollCostText.setColor(getTextColor(canReroll ? TextStyle.MONEY : TextStyle.PARTY_RED));
    this.rerollCostText.setShadowColor(getTextColor(canReroll ? TextStyle.MONEY : TextStyle.PARTY_RED, true));
    this.updateLeftButtonPositions();
  }

  private updateLeftButtonPositions(): void {
    const buttons = this.getActionButtons().filter(button => button.cursor !== 4);
    const widths = buttons.map(({ cursor, container }) => {
      const text = container.list[0] as Phaser.GameObjects.Text;
      return cursor === 0 && this.rerollCostText.visible
        ? this.rerollCostText.x + this.rerollCostText.displayWidth + 4
        : text.displayWidth;
    });
    const totalWidth = widths.reduce((sum, width) => sum + width, 0);
    const availableWidth = globalScene.scaledCanvas.width - OPTION_BUTTON_LEFT_PADDING - 4;
    // Preserve readable labels when a large reroll price would crowd out the other actions.
    if (totalWidth + 10 * (buttons.length - 1) > availableWidth && this.rerollCostText.visible) {
      const compactCost = i18next.t("modifierSelectUiHandler:rerollCost", {
        formattedMoney: formatMoney(MoneyFormat.ABBREVIATED, this.rerollCost),
      });
      if (this.rerollCostText.text !== compactCost) {
        this.rerollCostText.setText(compactCost);
        this.updateLeftButtonPositions();
        return;
      }
    }
    const gap = Math.min(
      OPTION_BUTTON_GAP,
      Math.max(10, (availableWidth - totalWidth) / Math.max(1, buttons.length - 1)),
    );
    let left = OPTION_BUTTON_LEFT_PADDING - 4;
    buttons.forEach(({ container }, index) => {
      const text = container.list[0] as Phaser.GameObjects.Text;
      container.setX(left + 4 + text.displayWidth * text.originX);
      left += widths[index] + gap;
    });
  }

  private getActionButtons(): { cursor: number; container: Phaser.GameObjects.Container }[] {
    return [
      { cursor: 4, container: this.lockRarityButtonContainer },
      { cursor: 0, container: this.rerollButtonContainer },
      { cursor: 1, container: this.transferButtonContainer },
      { cursor: 5, container: this.alphButtonContainer },
      { cursor: 6, container: this.dowsingButtonContainer },
      {
        cursor: 2,
        container: this.tokenShopButtonContainer.visible ? this.tokenShopButtonContainer : this.tradeButtonContainer,
      },
      { cursor: 3, container: this.checkButtonContainer },
    ].filter(button => button.container.visible);
  }

  private moveActionCursor(direction: number): boolean {
    const buttons = this.getActionButtons();
    if (!buttons.length) {
      return false;
    }
    const index = buttons.findIndex(button => button.cursor === this.cursor);
    return this.setCursor(buttons[(index + direction + buttons.length) % buttons.length].cursor);
  }

  updateLockRaritiesText(): void {
    const phase = globalScene.phaseManager.getCurrentPhase();
    const locked = phase?.is("PrivateRewardPhase") ? phase.rarityLocked : globalScene.lockModifierTiers;
    const textStyle = locked ? TextStyle.SUMMARY_BLUE : TextStyle.PARTY;
    this.lockRarityButtonText.setColor(getTextColor(textStyle));
    this.lockRarityButtonText.setShadowColor(getTextColor(textStyle, true));
  }

  clear() {
    this.presentation++;
    super.clear();

    this.moveInfoOverlay.clear();
    this.moveInfoOverlayActive = false;
    this.awaitingActionInput = false;
    this.onActionInput = null;
    this.getUi().clearText();
    this.getUi().getMessageHandler().hideNameText();
    this.eraseCursor();

    // Reset cursor positions
    this.cursor = 0;
    this.rowCursor = 0;

    /* Multiplies the fade time duration by the speed parameter so that it is always constant, and avoids "flashbangs" at game speed x5 */
    globalScene.hideShopOverlay(750 * globalScene.gameSpeed);
    globalScene.hideLuckText(250);

    /* Normally already called just after the shop, but not sure if it happens in 100% of cases */
    globalScene.refreshPlayerModifierBar();

    const options: Phaser.GameObjects.Container[] = [...new Set([
      ...this.options,
      ...this.alphTileOptions,
      ...this.tokenOptions,
      ...this.shopOptionsRows.flat(),
    ])];
    this.options.splice(0, this.options.length);
    this.alphTileOptions.splice(0, this.alphTileOptions.length);
    this.tokenOptions.splice(0, this.tokenOptions.length);
    this.shopOptionsRows.splice(0, this.shopOptionsRows.length);
    this.tokenShopActive = false;
    this.canUseTokenShop = false;
    this.healingShopTypeOptions = [];
    this.tokenShopTypeOptions = [];

    globalScene.tweens.add({
      targets: options,
      scale: 0.01,
      duration: 250,
      ease: "Cubic.easeIn",
      onComplete: () => {
        options.forEach(o => {
          o.destroy();
        });
      },
    });

    [
      this.rerollButtonContainer,
      this.alphButtonContainer,
      this.dowsingButtonContainer,
      this.checkButtonContainer,
      this.transferButtonContainer,
      this.tradeButtonContainer,
      this.tokenShopButtonContainer,
      this.lockRarityButtonContainer,
      this.continueButtonContainer,
    ].forEach(container => {
      if (container.visible) {
        globalScene.tweens.add({
          targets: container,
          alpha: 0,
          duration: 250,
          ease: "Cubic.easeIn",
          onComplete: () => {
            if (this.options.length === 0) {
              container.setVisible(false);
            } else {
              container.setAlpha(1);
            }
          },
        });
      }
    });
  }

  eraseCursor() {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}

class AlphTileOption extends Phaser.GameObjects.Container {
  public alphTileRewardOption: AlphTileRewardOption;
  private itemContainer: Phaser.GameObjects.Container;
  private itemText: Phaser.GameObjects.Text;

  constructor(x: number, y: number, alphTileRewardOption: AlphTileRewardOption) {
    super(globalScene, x, y);

    this.alphTileRewardOption = alphTileRewardOption;
    this.setup();
  }

  setup(): void {
    this.itemContainer = globalScene.add.container(0, 0);
    this.itemContainer.setScale(0.5);
    this.itemContainer.setAlpha(0);
    this.add(this.itemContainer);

    const item = addModifierIconSprite(0, 0, this.alphTileRewardOption.iconImage);
    this.itemContainer.add(item);

    this.itemText = addTextObject(0, 24, this.alphTileRewardOption.name, TextStyle.PARTY, { align: "center" });
    this.itemText.setOrigin(0.5, 0);
    this.itemText.setAlpha(0);
    this.add(this.itemText);
  }

  show(promiseHolder: Promise<void>[]): void {
    const { resolve: itemResolve, promise: itemPromise } = Promise.withResolvers<void>();
    globalScene.tweens.add({
      targets: this.itemContainer,
      duration: 400,
      ease: "Elastic.Out",
      scale: 1.5,
      alpha: 1,
      onComplete: () => itemResolve(),
    });
    promiseHolder.push(itemPromise);

    const { resolve: textResolve, promise: textPromise } = Promise.withResolvers<void>();
    globalScene.tweens.add({
      targets: this.itemText,
      duration: 350,
      alpha: 1,
      y: 18,
      ease: "Cubic.easeInOut",
      onComplete: () => textResolve(),
    });
    promiseHolder.push(textPromise);
  }
}

class ModifierOption extends Phaser.GameObjects.Container {
  public modifierTypeOption: ModifierTypeOption;
  private pb: Phaser.GameObjects.Sprite;
  private pbTint: Phaser.GameObjects.Sprite;
  private itemContainer: Phaser.GameObjects.Container;
  private item: Phaser.GameObjects.Sprite;
  private itemTint: Phaser.GameObjects.Sprite;
  private itemText: Phaser.GameObjects.Text;
  private itemCostText: Phaser.GameObjects.Text;

  constructor(x: number, y: number, modifierTypeOption: ModifierTypeOption, private readonly playerIndex: PlayerIndex) {
    super(globalScene, x, y);

    this.modifierTypeOption = modifierTypeOption;

    this.setup();
  }

  setup() {
    if (!this.modifierTypeOption.cost) {
      const getPb = (): Phaser.GameObjects.Sprite => {
        const pb = globalScene.add.sprite(0, -182, "pb", this.getPbAtlasKey(-this.modifierTypeOption.upgradeCount));
        pb.setScale(2);
        return pb;
      };

      this.pb = getPb();
      this.add(this.pb);

      this.pbTint = getPb();
      this.pbTint.setVisible(false);
      this.add(this.pbTint);
    }

    this.itemContainer = globalScene.add.container(0, 0);
    this.itemContainer.setScale(0.5);
    this.itemContainer.setAlpha(0);
    this.add(this.itemContainer);

    const getItem = () => {
      const item = addModifierIconSprite(0, 0, this.modifierTypeOption.type?.iconImage!, this.playerIndex);
      return item;
    };

    this.item = getItem();
    this.itemContainer.add(this.item);

    if (!this.modifierTypeOption.cost) {
      this.itemTint = getItem();
      this.itemTint.setTintFill(Phaser.Display.Color.GetColor(255, 192, 255));
      this.itemContainer.add(this.itemTint);
    }

    const type = this.modifierTypeOption.type;
    const name = type instanceof AddPokeballModifierType ? type.getName(this.playerIndex) : type?.name!;
    this.itemText = addTextObject(0, 35, name, TextStyle.PARTY, { align: "center" });
    this.itemText.setOrigin(0.5, 0);
    this.itemText.setAlpha(0);
    this.itemText.setTint(
      this.modifierTypeOption.type?.tier ? getModifierTierTextTint(this.modifierTypeOption.type?.tier) : undefined,
    );
    this.add(this.itemText);

    if (this.modifierTypeOption.cost) {
      this.itemCostText = addTextObject(0, 45, "", TextStyle.MONEY, {
        align: "center",
      });

      this.itemCostText.setOrigin(0.5, 0);
      this.itemCostText.setAlpha(0);
      this.add(this.itemCostText);

      this.updateCostText();
    }
  }

  /**
   * Start the tweens responsible for animating the option's appearance
   *
   * @privateRemarks
   * This method is unusual. It "returns" (one via the actual return, one by via appending to the `promiseHolder`
   * parameter) two promises. The promise returned by the method resolves once the option's appearance animations have
   * completed, and is meant to allow callers to synchronize with the completion of the option's appearance animations.
   * The promise appended to `promiseHolder` resolves once *all* animations started by this method have completed,
   * and should be used by callers to ensure that all animations have completed before proceeding.
   *
   * @param remainingDuration - The duration in milliseconds that the animation can play for
   * @param upgradeCountOffset - The offset to apply to the upgrade count for options whose rarity is being upgraded
   * @param promiseHolder - A promise that resolves once all tweens started by this method have completed will be pushed to this array.
   * @param isReward - Whether the option being shown is a reward, meaning it should show pokeball and upgrade animations.
   * @returns A promise that resolves once the *option's apperance animations* have completed. This promise will resolve _before_ all
   *   promises that are initiated in this method complete. Instead, the `promiseHolder` array will contain a new promise
   *   that will resolve once all animations have completed.
   *
   */
  async show(
    remainingDuration: number,
    upgradeCountOffset: number,
    promiseHolder: Promise<void>[],
    isReward = true,
  ): Promise<void> {
    if (!this.scene) return;
    /** Promises for the pokeball and upgrade animations */
    const animPromises: Promise<void>[] = [];
    if (isReward) {
      const { promise: bouncePromise, resolve: resolveBounce } = Promise.withResolvers<void>();
      globalScene.tweens.add({
        targets: this.pb,
        y: 0,
        duration: 1250,
        ease: "Bounce.Out",
        onComplete: () => {
          resolveBounce();
        },
      });
      animPromises.push(bouncePromise);

      let lastValue = 1;
      let bounceCount = 0;
      let bounce = false;

      globalScene.tweens.addCounter({
        from: 1,
        to: 0,
        duration: 1250,
        ease: "Bounce.Out",
        onUpdate: t => {
          if (!globalScene || !this.scene) {
            return;
          }
          const value = t.getValue()!;
          if (!bounce && value > lastValue) {
            audioManager.playSound("se/pb_bounce_1", {
              volume: 1 / ++bounceCount,
            });
            bounce = true;
          } else if (bounce && value < lastValue) {
            bounce = false;
          }
          lastValue = value;
        },
      });

      // TODO: Figure out proper delay between chains and then convert this into a single tween chain
      // rather than starting multiple tween chains.

      for (let u = 0; u < this.modifierTypeOption.upgradeCount; u++) {
        const { resolve, promise } = Promise.withResolvers<void>();
        globalScene.tweens.chain({
          tweens: [
            {
              delay: remainingDuration - 2000 * (this.modifierTypeOption.upgradeCount - (u + 1 + upgradeCountOffset)),
              onStart: () => {
                if (!this.scene || !this.pbTint.scene) return;
                audioManager.playSound("se/upgrade", {
                  rate: 1 + 0.25 * u,
                });
                this.pbTint.setPosition(this.pb.x, this.pb.y).setTintFill(0xffffff).setVisible(true).setAlpha(0);
              },
              targets: this.pbTint,
              alpha: 1,
              duration: 1000,
              ease: "Sine.easeIn",
              onComplete: () => {
                if (this.pb.scene) this.pb.setTexture("pb", this.getPbAtlasKey(-this.modifierTypeOption.upgradeCount + (u + 1)));
              },
            },
            {
              targets: this.pbTint,
              alpha: 0,
              duration: 750,
              ease: "Sine.easeOut",
              onComplete: () => {
                if (this.pbTint.scene) this.pbTint.setVisible(false);
                resolve();
              },
            },
          ],
        });
        animPromises.push(promise);
      }
    }

    const finalPromises: Promise<void>[] = [];
    const { promise: revealPromise, resolve: resolveReveal } = Promise.withResolvers<void>();
    globalScene.time.delayedCall(remainingDuration + 2000, () => {
      if (!this.scene) { resolveReveal(); return; }
      if (isReward) {
        this.pb.setTexture("pb", `${this.getPbAtlasKey(0)}_open`);
        audioManager.playSound("se/pb_rel");

        const { resolve: pbResolve, promise: pbPromise } = Promise.withResolvers<void>();

        globalScene.tweens.add({
          targets: this.pb,
          duration: 500,
          ease: "Sine.easeIn",
          alpha: 0,
          onComplete: () => {
            Promise.allSettled(animPromises).then(() => this.pb.destroy());
            pbResolve();
          },
        });
        finalPromises.push(pbPromise);
      }

      /** Delay for the rest of the tweens to ensure they show after the pokeball animation begins to appear */
      const delay = isReward ? 250 : 0;

      const { resolve: itemResolve, promise: itemPromise } = Promise.withResolvers<void>();
      globalScene.tweens.add({
        targets: this.itemContainer,
        delay,
        duration: 500,
        ease: "Elastic.Out",
        scale: 2,
        alpha: 1,
        onComplete: () => {
          itemResolve();
        },
      });
      finalPromises.push(itemPromise);

      if (isReward) {
        const { resolve: itemTintResolve, promise: itemTintPromise } = Promise.withResolvers<void>();
        globalScene.tweens.add({
          targets: this.itemTint,
          alpha: 0,
          delay,
          duration: 500,
          ease: "Sine.easeIn",
          onComplete: () => {
            this.itemTint.destroy();
            itemTintResolve();
          },
        });
        finalPromises.push(itemTintPromise);
      }

      const { resolve: itemTextResolve, promise: itemTextPromise } = Promise.withResolvers<void>();
      globalScene.tweens.add({
        targets: this.itemText,
        delay,
        duration: 500,
        alpha: 1,
        y: 25,
        ease: "Cubic.easeInOut",
        onComplete: () => itemTextResolve(),
      });
      finalPromises.push(itemTextPromise);

      if (this.itemCostText) {
        const { resolve: itemCostResolve, promise: itemCostPromise } = Promise.withResolvers<void>();
        globalScene.tweens.add({
          targets: this.itemCostText,
          delay,
          duration: 500,
          alpha: 1,
          y: 35,
          ease: "Cubic.easeInOut",
          onComplete: () => itemCostResolve(),
        });
        finalPromises.push(itemCostPromise);
      }
      Promise.allSettled(finalPromises).then(() => resolveReveal());
    });
    // The `.then` suppresses the return type for the Promise.allSettled so that it returns void.
    promiseHolder.push(Promise.allSettled([...animPromises, revealPromise]).then(() => {}));

    await Promise.allSettled(animPromises);
  }

  showImmediate(): void {
    this.itemContainer.setScale(2);
    this.itemContainer.setAlpha(1);
    this.itemText.setY(25);
    this.itemText.setAlpha(1);

    if (this.itemCostText) {
      this.itemCostText.setY(35);
      this.itemCostText.setAlpha(1);
    }
  }

  getPbAtlasKey(tierOffset = 0) {
    return getPokeballAtlasKey((this.modifierTypeOption.type?.tier! + tierOffset) as number as PokeballType); // TODO: is this bang correct?
  }

  updateCostText(): void {
    const cost = activeOverrides.WAIVE_ROLL_FEE_OVERRIDE ? 0 : this.modifierTypeOption.cost;
    const textStyle = cost <= globalScene.getPlayerMoney(this.playerIndex) ? TextStyle.MONEY : TextStyle.PARTY_RED;

    const formattedMoney = formatMoney(globalScene.moneyFormat, cost);

    this.itemCostText.setText(i18next.t("modifierSelectUiHandler:itemCost", { formattedMoney }));
    this.itemCostText.setColor(getTextColor(textStyle, false));
    this.itemCostText.setShadowColor(getTextColor(textStyle, true));
  }
}
