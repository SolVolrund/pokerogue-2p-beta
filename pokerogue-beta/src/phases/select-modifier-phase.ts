import type { PlayerIndex } from "#app/battle-scene";
import { ALL_COOLDOWN_HELD_ITEM_IDS, getCooldownHeldItemId, getSavedCooldownHeldItemId, isCooldownHeldItem, type CooldownHeldItemId } from "#data/cooldown-held-items";
import { audioManager } from "#app/global-audio-manager";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { activeOverrides } from "#app/overrides";
import {
  ALPH_MAX_TILE_COUNT,
  ALPH_TILE_CHARACTERS,
  type AlphFiniteTileCharacter,
  addAlphTile,
  getAlphTileCount,
  getAlphTileDisplayCharacter,
  getAlphTileItemIconKey,
} from "#data/alph/alph-tiles";
import type { FusionOptions } from "#data/fusion-options";
import {
  getVsEnemyTokenDefinitionForModifierTypeId,
  getVsEnemyTokenModeCostMultiplier,
  getVsEnemyTokenModifierTypeOptionsForWave,
  isVsEnemyTokenAtStackLimit,
} from "#data/vs-enemy-tokens";
import { DOWSING_GROUPS, type DowsingGroup } from "#enums/dowsing-group";
import { ModifierPoolType } from "#enums/modifier-pool-type";
import type { ModifierTier } from "#enums/modifier-tier";
import { LearnMoveType } from "#enums/learn-move-type";
import type { MoveId } from "#enums/move-id";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import type { EnemyPersistentModifier, Modifier, PersistentModifier } from "#modifiers/modifier";
import {
  DowsingMachineModifier,
  ExtraModifierModifier,
  HealShopCostModifier,
  LinkingCordGoldModifier,
  LockModifierTiersModifier,
  PokeblockKitModifier,
  PokemonHeldItemModifier,
  TempExtraModifierModifier,
  UnownBoxModifier,
} from "#modifiers/modifier";
import type { CustomModifierSettings, ModifierType } from "#modifiers/modifier-type";
import {
  EvolutionItemModifierType,
  FormChangeItemModifierType,
  FusePokemonModifierType,
  getDowsingItemOptions,
  getPlayerModifierTypeOptions,
  getPlayerShopModifierTypeOptionsForWave,
  getPokeblockModifierTypeOption,
  ModifierTypeOption,
  PartnerPokemonReviveModifierType,
  PokemonModifierType,
  PokemonMoveModifierType,
  PokemonPpRestoreModifierType,
  PokemonPpUpModifierType,
  RememberMoveModifierType,
  regenerateModifierPoolThresholds,
  TmModifierType,
} from "#modifiers/modifier-type";
import { BattlePhase } from "#phases/battle-phase";
import type { OptionSelectConfig, OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import { SHOP_OPTIONS_ROW_LIMIT } from "#ui/modifier-select-ui-handler";
import { PartyOption, PartyUiHandler, PartyUiMode, type PokemonSelectFilter } from "#ui/party-ui-handler";
import { NumberHolder, randSeedInt } from "#utils/common";
import {
  getComputerPartnerProfile,
  getComputerPartnerProfileWithRolePreferences,
} from "#utils/computer-partner-profile";
import {
  type ComputerPartnerRecoveryChoice,
  type ComputerPartnerRewardChoice,
  chooseComputerPartnerRecoveryOption,
  chooseComputerPartnerStockPurchase,
  chooseComputerPartnerRewardOption,
  equipComputerPartnerBagItems,
  getComputerPartnerShopReserve,
} from "#utils/computer-partner-reward-ai";
import { isDestinyKnot } from "#utils/soul-bond";
import { canBagRewardType, storeRewardInBag } from "#utils/item-bag";
import i18next from "i18next";

export type ModifierSelectCallback = (rowCursor: number, cursor: number) => boolean;

const COMPUTER_PARTNER_LOWER_TIER_TOKEN_PURCHASE_LIMIT = 4;
const COMPUTER_PARTNER_SHOP_TREATMENT_LIMIT = 6;

export interface AlphTileRewardOption {
  character: AlphFiniteTileCharacter;
  iconImage: string;
  name: string;
}

interface ComputerPartnerVsTokenChoice {
  option: ModifierTypeOption;
  modifier: EnemyPersistentModifier;
  targetPlayerIndexes: PlayerIndex[];
  tier: ModifierTier;
  isHighestAvailableTier: boolean;
}

export class SelectModifierPhase extends BattlePhase {
  public readonly phaseName = "SelectModifierPhase";
  private rerollCount: number;
  private modifierTiers?: ModifierTier[] | undefined;
  private customModifierSettings?: CustomModifierSettings | undefined;
  private isCopy: boolean;
  private playerIndex: PlayerIndex;
  private readonly presetAlphTileOptions?: AlphTileRewardOption[] | undefined;

  private typeOptions: ModifierTypeOption[];
  private alphTileOptions: AlphTileRewardOption[] = [];
  private tokenOptions: ModifierTypeOption[] = [];

  constructor(
    rerollCount = 0,
    modifierTiers?: ModifierTier[],
    customModifierSettings?: CustomModifierSettings,
    isCopy = false,
    playerIndex: PlayerIndex = globalScene.activePlayerIndex,
    alphTileOptions?: AlphTileRewardOption[],
  ) {
    super();

    this.rerollCount = rerollCount;
    this.modifierTiers = modifierTiers;
    this.customModifierSettings = customModifierSettings;
    this.isCopy = isCopy;
    this.playerIndex = playerIndex;
    this.presetAlphTileOptions = alphTileOptions;
  }

  start() {
    super.start();

    this.setActiveRewardPlayer();

    if (!this.isPlayer()) {
      return false;
    }

    if (!this.rerollCount && !this.isCopy) {
      this.updateSeed();
    } else if (this.rerollCount) {
      globalScene.reroll = false;
    }

    const party = globalScene.getPlayerParty(this.playerIndex);
    if (!this.isCopy) {
      regenerateModifierPoolThresholds(party, this.getPoolType(), this.rerollCount, this.playerIndex);
    }
    const modifierCount = this.getModifierCount();

    this.typeOptions = this.getModifierTypeOptions(modifierCount);
    this.alphTileOptions = this.presetAlphTileOptions?.slice() ?? this.getAlphTileRewardOptions(modifierCount);
    this.tokenOptions = this.getVsEnemyTokenOptions();
    globalScene.recordTwoPlayerRewardDebugState(
      this.playerIndex,
      this.rerollCount,
      this.getRewardSeedOffset(),
      this.typeOptions.map(option => option.type.id),
    );

    if (this.tryAutoComputerPartnerShopPurchases()) {
      return;
    }

    const modifierSelectCallback = (rowCursor: number, cursor: number) => {
      if (rowCursor < 0 || cursor < 0) {
        globalScene.ui.showText(i18next.t("battle:skipItemQuestion"), null, () => {
          globalScene.ui.setOverlayMode(
            UiMode.CONFIRM,
            () => {
              globalScene.ui.revertMode();
              globalScene.ui.setMode(UiMode.MESSAGE);
              globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("reward-skipped");
              super.end();
            },
            () => this.resetModifierSelect(modifierSelectCallback),
          );
        });
        return false;
      }

      switch (rowCursor) {
        // Execute one of the options from the bottom row
        case 0:
          switch (cursor) {
            case 0:
              return this.rerollModifiers();
            case 1:
              return this.openModifierTransferScreen(modifierSelectCallback);
            case 2:
              if (globalScene.twoPlayerVsMode && this.tokenOptions.length > 0) {
                (globalScene.ui.getHandler() as ModifierSelectUiHandler).toggleVsTokenShop();
                return false;
              }
              return this.openTradeScreen(modifierSelectCallback);
            // Check the party, pass a callback to restore the modifier select screen.
            case 3:
              return this.openCheckTeamScreen(modifierSelectCallback);
            case 4:
              return this.toggleRerollLock();
            case 5:
              return this.openAlphWallScreen(modifierSelectCallback);
            case 6:
              return this.openDowsingScreen(modifierSelectCallback);
            default:
              return false;
          }
        // Pick an option from the rewards
        case 1:
          return this.selectRewardModifierOption(cursor, modifierSelectCallback);
        // Pick an option from the Alph tile row
        case 2:
          if (this.isAlphTileRowCursor(rowCursor)) {
            return this.selectAlphTileRewardOption(cursor);
          }
          return this.selectShopModifierOption(rowCursor, cursor, modifierSelectCallback);
        // Pick an option from the shop
        default: {
          return this.selectShopModifierOption(rowCursor, cursor, modifierSelectCallback);
        }
      }
    };

    this.resetModifierSelect(modifierSelectCallback);
  }

  private getAlphTileRewardOptions(modifierCount: number): AlphTileRewardOption[] {
    if (this.customModifierSettings?.allowBonusRewards === false) {
      return [];
    }
    if (!globalScene.findModifierForPlayer(m => m instanceof UnownBoxModifier, this.playerIndex)) {
      return [];
    }

    const counts = globalScene.getPlayerAlphTiles(this.playerIndex);
    const availableCharacters = ALPH_TILE_CHARACTERS.filter(
      character => getAlphTileCount(counts, character) < ALPH_MAX_TILE_COUNT,
    );
    const optionCount = Math.min(Math.max(modifierCount, 1), availableCharacters.length);
    const characters = availableCharacters.slice();
    const options: AlphTileRewardOption[] = [];

    for (let i = 0; i < optionCount; i++) {
      const characterIndex = randSeedInt(characters.length);
      const character = characters.splice(characterIndex, 1)[0];
      const displayCharacter = getAlphTileDisplayCharacter(character);
      options.push({
        character,
        iconImage: getAlphTileItemIconKey(character),
        name: i18next.t("modifierSelectUiHandler:alphTileName", { tile: displayCharacter }),
      });
    }

    return options;
  }

  private getVsEnemyTokenOptions(): ModifierTypeOption[] {
    if (this.customModifierSettings?.allowBonusRewards === false) {
      return [];
    }
    if (!globalScene.twoPlayerVsMode) {
      return [];
    }

    const targetModifierGroups = this.getVsEnemyTokenTargetPlayerIndexes().map(playerIndex =>
      globalScene.getVsEnemyModifiersForPlayer(playerIndex),
    );
    return getVsEnemyTokenModifierTypeOptionsForWave(
      globalScene.currentBattle.waveIndex,
      globalScene.getWaveMoneyAmount(1),
      [],
      targetModifierGroups,
      getVsEnemyTokenModeCostMultiplier(globalScene.multiplayerPlayerCount),
    );
  }

  private getVsEnemyTokenTargetPlayerIndexes(): PlayerIndex[] {
    // Vs tokens are bought to pressure every opposing lane that can still accept the chosen token.
    return globalScene.getActivePlayerIndexes().filter(playerIndex => playerIndex !== this.playerIndex);
  }

  private getVsEnemyTokenEligibleTargetPlayerIndexes(modifier: PersistentModifier): PlayerIndex[] {
    return this.getVsEnemyTokenTargetPlayerIndexes().filter(playerIndex =>
      !isVsEnemyTokenAtStackLimit(globalScene.getVsEnemyModifiersForPlayer(playerIndex), modifier)
    );
  }

  private isAlphTileRowCursor(rowCursor: number): boolean {
    return this.alphTileOptions.length > 0 && rowCursor === 2;
  }

  private getFirstShopRowCursor(): number {
    return 2 + (this.alphTileOptions.length > 0 ? 1 : 0);
  }

  private isComputerPartnerRewardPlayer(): boolean {
    return globalScene.isComputerPartnerPlayer(this.playerIndex);
  }

  private getComputerPartnerShopOptions(): ModifierTypeOption[] {
    if (!globalScene.gameMode.getShopStatus()) {
      return [];
    }
    return getPlayerShopModifierTypeOptionsForWave(
      globalScene.currentBattle.waveIndex,
      globalScene.getWaveMoneyAmount(1),
    ).map(option => {
      const healingItemCost = new NumberHolder(option.cost);
      globalScene.applyModifierForPlayer(HealShopCostModifier, this.playerIndex, healingItemCost);
      return new ModifierTypeOption(option.type, option.upgradeCount, healingItemCost.value);
    });
  }

  private tryAutoComputerPartnerShopPurchases(): boolean {
    if (!this.isComputerPartnerRewardPlayer()) {
      return false;
    }

    const messages: string[] = [];
    const party = globalScene.getPlayerParty(this.playerIndex);
    const bag = globalScene.getPlayerBagMedicines(this.playerIndex);
    const shopOptions = this.getComputerPartnerShopOptions();
    const budget = () => activeOverrides.WAIVE_ROLL_FEE_OVERRIDE ? Number.MAX_SAFE_INTEGER : globalScene.getPlayerMoney(this.playerIndex);
    for (let i = 0; i < COMPUTER_PARTNER_SHOP_TREATMENT_LIMIT; i++) {
      const treatment = chooseComputerPartnerRecoveryOption(shopOptions, party, budget());
      if (!treatment) {
        break;
      }
      const message = this.applyComputerPartnerRecoveryChoice(treatment);
      if (!message) {
        break;
      }
      messages.push(message);
    }

    const stock = chooseComputerPartnerStockPurchase(shopOptions, bag, party, budget(), this.typeOptions);
    if (stock?.type instanceof PokemonModifierType && storeRewardInBag(this.playerIndex, stock.type)) {
      this.payForComputerPartnerMedicine(stock.cost);
      const partnerName = getComputerPartnerProfile(globalScene.getComputerPartnerKey(this.playerIndex)).name;
      messages.push(`${partnerName}: Bought ${stock.type.name} for their Bag.`);
    }

    const tokenChoice = this.chooseComputerPartnerVsTokenOption(shopOptions);
    if (tokenChoice) {
      void this.applyComputerPartnerVsTokenChoice(tokenChoice).then(message => {
        if (message) {
          messages.push(message);
        }
        this.finishAutoComputerPartnerReward(messages);
      });
      return true;
    }

    this.finishAutoComputerPartnerReward(messages);
    return true;
  }

  private finishAutoComputerPartnerReward(messages: string[]): void {
    const profile = getComputerPartnerProfileWithRolePreferences(
      globalScene.getComputerPartnerKey(this.playerIndex),
      globalScene.getComputerPartnerRolePreferences(this.playerIndex),
    );
    const equipped = equipComputerPartnerBagItems(this.playerIndex, profile);
    if (equipped.length === 1) {
      const { pokemon, itemName, quantity } = equipped[0];
      messages.push(`${profile.name}: Gave ${quantity > 1 ? `${quantity}x ` : ""}${itemName} from the Bag to ${pokemon.getNameToRender()}.`);
    } else if (equipped.length > 1) {
      messages.push(`${profile.name}: Equipped ${equipped.reduce((n, entry) => n + entry.quantity, 0)} items from the Bag.`);
    }
    const rewardChoice = chooseComputerPartnerRewardOption(
      this.typeOptions,
      globalScene.getPlayerParty(this.playerIndex),
      {
        pokeballCounts: globalScene.getPlayerPokeballCounts(this.playerIndex),
        bagMedicines: globalScene.getPlayerBagMedicines(this.playerIndex),
        computerPartnerProfile: profile,
      },
    );
    if (rewardChoice?.storeInBag && rewardChoice.option.type instanceof PokemonModifierType) {
      const type = rewardChoice.option.type;
      if (storeRewardInBag(this.playerIndex, type)) {
        const name = getComputerPartnerProfile(globalScene.getComputerPartnerKey(this.playerIndex)).name;
        messages.push(`${name}: Put ${type.name} in their Bag.`);
        this.queueComputerPartnerChoiceMessages(messages);
        this.finishModifierSelection(true, -1);
      } else {
        this.queueComputerPartnerChoiceMessages(messages);
        this.skipComputerPartnerReward();
      }
      return;
    }
    const rewardModifier = rewardChoice ? this.createComputerPartnerChoiceModifier(rewardChoice) : null;
    if (rewardChoice && rewardModifier) {
      messages.push(this.getComputerPartnerChoiceMessage(rewardChoice, rewardModifier, false));
      this.queueComputerPartnerChoiceMessages(messages);
      this.applyComputerPartnerRewardModifier(rewardModifier);
      return;
    }

    this.queueComputerPartnerChoiceMessages(messages);
    this.skipComputerPartnerReward();
  }

  private chooseComputerPartnerVsTokenOption(shopOptions: ModifierTypeOption[]): ComputerPartnerVsTokenChoice | undefined {
    if (!globalScene.twoPlayerVsMode || this.tokenOptions.length === 0) {
      return;
    }

    const money = activeOverrides.WAIVE_ROLL_FEE_OVERRIDE
      ? Number.MAX_SAFE_INTEGER
      : globalScene.getPlayerMoney(this.playerIndex);
    const emergencyReserve = getComputerPartnerShopReserve(shopOptions);
    const spendableMoney = Math.max(0, money - emergencyReserve);
    if (spendableMoney <= 0) {
      return;
    }

    const highestAvailableTier = Math.max(...this.tokenOptions.map(option => option.type.tier ?? 0)) as ModifierTier;
    const hasLowerTierOptions = this.tokenOptions.some(option => (option.type.tier ?? 0) < highestAvailableTier);
    const purchaseState = globalScene.getVsEnemyTokenPurchaseState(this.playerIndex);
    const lowerTierLocked =
      hasLowerTierOptions
      && purchaseState.lowerTierPurchasesSinceHighest >= COMPUTER_PARTNER_LOWER_TIER_TOKEN_PURCHASE_LIMIT;

    return this.tokenOptions
      .map((option): ComputerPartnerVsTokenChoice | undefined => {
        const definition = getVsEnemyTokenDefinitionForModifierTypeId(option.type.id);
        const tier = definition?.tier ?? option.type.tier;
        if (tier === undefined) {
          return;
        }

        if (lowerTierLocked && tier < highestAvailableTier) {
          return;
        }

        if (option.cost > spendableMoney / 2) {
          return;
        }

        const modifier = option.type.newModifier() as EnemyPersistentModifier | null;
        if (!modifier) {
          return;
        }

        const targetPlayerIndexes = this.getVsEnemyTokenEligibleTargetPlayerIndexes(modifier);
        if (targetPlayerIndexes.length === 0) {
          return;
        }

        return {
          option,
          modifier,
          targetPlayerIndexes,
          tier,
          isHighestAvailableTier: tier === highestAvailableTier,
        };
      })
      .filter((choice): choice is ComputerPartnerVsTokenChoice => !!choice)
      .sort((a, b) => b.tier - a.tier || b.option.cost - a.option.cost)[0];
  }

  private async applyComputerPartnerVsTokenChoice(
    choice: ComputerPartnerVsTokenChoice,
  ): Promise<string | undefined> {
    await Promise.all(
      choice.targetPlayerIndexes.map(targetPlayerIndex =>
        globalScene.addVsEnemyModifier(
          targetPlayerIndex,
          choice.modifier.clone() as EnemyPersistentModifier,
          false,
          true,
        )
      ),
    );

    if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.setPlayerMoney(globalScene.getPlayerMoney(this.playerIndex) - choice.option.cost, this.playerIndex);
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(false);
    }

    const purchaseState = globalScene.getVsEnemyTokenPurchaseState(this.playerIndex);
    globalScene.setVsEnemyTokenPurchaseState(this.playerIndex, {
      lowerTierPurchasesSinceHighest: choice.isHighestAvailableTier
        ? 0
        : purchaseState.lowerTierPurchasesSinceHighest + 1,
    });
    audioManager.playSound("se/buy");
    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("vs-token-purchased");

    const partnerName = getComputerPartnerProfile(globalScene.getComputerPartnerKey(this.playerIndex)).name;
    return `${partnerName}: Purchased ${choice.option.type.name} for opposing lanes.`;
  }

  private skipComputerPartnerReward(): void {
    globalScene.ui.clearText();
    globalScene.ui.setMode(UiMode.MESSAGE);
    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("reward-skipped");
    super.end();
  }

  private applyComputerPartnerRecoveryChoice(choice: ComputerPartnerRecoveryChoice): string | undefined {
    const modifier = this.createComputerPartnerChoiceModifier(choice);
    if (!modifier) {
      return;
    }
    const result = globalScene.addModifier(modifier, false, true, undefined, undefined, choice.cost, this.playerIndex);
    if (!result) {
      return;
    }

    this.payForComputerPartnerMedicine(choice.cost);
    return this.getComputerPartnerChoiceMessage(choice, modifier, true);
  }

  private payForComputerPartnerMedicine(cost: number): void {
    if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.setPlayerMoney(globalScene.getPlayerMoney(this.playerIndex) - cost, this.playerIndex);
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(false);
    }
    audioManager.playSound("se/buy");
    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("shop-purchased");
  }

  private applyComputerPartnerRewardModifier(modifier: Modifier): void {
    if (
      !this.applyModifier(modifier, -1, true)
      && (isDestinyKnot(modifier) || isCooldownHeldItem(modifier))
    ) {
      this.skipComputerPartnerReward();
    }
  }

  private createComputerPartnerChoiceModifier(
    choice: ComputerPartnerRecoveryChoice | ComputerPartnerRewardChoice,
  ): Modifier | null {
    const party = globalScene.getPlayerParty(this.playerIndex);
    const targetPokemon = choice.targetPokemonIndex === undefined ? undefined : party[choice.targetPokemonIndex];
    return targetPokemon && choice.targetMoveIndex !== undefined
      ? choice.option.type.newModifier(targetPokemon, choice.targetMoveIndex)
      : targetPokemon
        ? choice.option.type.newModifier(targetPokemon)
        : choice.option.type.newModifier();
  }

  private getComputerPartnerChoiceMessage(
    choice: ComputerPartnerRecoveryChoice | ComputerPartnerRewardChoice,
    modifier: Modifier,
    isPurchase: boolean,
  ): string {
    const itemName = choice.option.type.name;
    const action = isPurchase ? "Purchased" : "Selected";
    const targetName = this.getComputerPartnerTargetPokemonName(choice);
    const partnerName = getComputerPartnerProfile(globalScene.getComputerPartnerKey(this.playerIndex)).name;

    if (this.isComputerPartnerTeamWideChoice(choice)) {
      return `${partnerName}: ${action} ${itemName} and used it on their team.`;
    }

    if (targetName) {
      const targetAction = !isPurchase && modifier instanceof PokemonHeldItemModifier ? "gave it to" : "used it on";
      return `${partnerName}: ${action} ${itemName} and ${targetAction} ${targetName}.`;
    }

    return `${partnerName}: ${action} ${itemName}.`;
  }

  private getComputerPartnerTargetPokemonName(
    choice: ComputerPartnerRecoveryChoice | ComputerPartnerRewardChoice,
  ): string | undefined {
    if (choice.targetPokemonIndex === undefined) {
      return;
    }

    const targetPokemon = globalScene.getPlayerParty(this.playerIndex)[choice.targetPokemonIndex];
    return targetPokemon ? getPokemonNameWithAffix(targetPokemon) : undefined;
  }

  private isComputerPartnerTeamWideChoice(
    choice: ComputerPartnerRecoveryChoice | ComputerPartnerRewardChoice,
  ): boolean {
    return choice.itemId === "SACRED_ASH" || choice.itemId === "RARER_CANDY";
  }

  private queueComputerPartnerChoiceMessages(messages: string[]): void {
    if (messages.length === 0) {
      return;
    }
    globalScene.waitForPlayerSideProgressionInput();
    messages.forEach(message => globalScene.phaseManager.queueMessage(message, null, true));
  }

  private setActiveRewardPlayer(): void {
    if (globalScene.twoPlayerMode) {
      globalScene.waitForPlayerInput(this.playerIndex);
    } else {
      globalScene.setActivePlayerIndex(this.playerIndex);
    }
  }

  // Pick a modifier from among the rewards and apply it
  private selectRewardModifierOption(cursor: number, modifierSelectCallback: ModifierSelectCallback): boolean {
    if (this.typeOptions.length === 0) {
      globalScene.ui.clearText();
      globalScene.ui.setMode(UiMode.MESSAGE);
      globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("reward-empty");
      super.end();
      return true;
    }
    const modifierType = this.typeOptions[cursor].type;
    return this.applyChosenModifier(modifierType, -1, modifierSelectCallback);
  }

  private selectAlphTileRewardOption(cursor: number): boolean {
    const tileOption = this.alphTileOptions[cursor];
    if (!tileOption) {
      globalScene.ui.playError();
      return false;
    }

    if (!addAlphTile(globalScene.getPlayerAlphTiles(this.playerIndex), tileOption.character)) {
      globalScene.ui.playError();
      return false;
    }

    this.alphTileOptions = [];
    audioManager.playSound("se/buy");
    (globalScene.ui.getHandler() as ModifierSelectUiHandler).clearAlphTileOptions();
    globalScene.ui.showText(
      i18next.t("modifierSelectUiHandler:alphTileGain", {
        tile: getAlphTileDisplayCharacter(tileOption.character),
      }),
      0,
      undefined,
      0,
      true,
    );
    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("alph-tile-collected");
    return false;
  }

  private selectVsEnemyTokenOption(rowCursor: number, cursor: number): boolean {
    const firstShopRowCursor = this.getFirstShopRowCursor();
    const useSecondShopRow = this.tokenOptions.length > SHOP_OPTIONS_ROW_LIMIT && rowCursor === firstShopRowCursor;
    const tokenOption = this.tokenOptions[useSecondShopRow ? cursor + SHOP_OPTIONS_ROW_LIMIT : cursor];
    if (!tokenOption) {
      globalScene.ui.playError();
      return false;
    }

    const cost = tokenOption.cost;
    if (globalScene.getPlayerMoney(this.playerIndex) < cost && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.ui.playError();
      return false;
    }

    const modifier = tokenOption.type.newModifier() as EnemyPersistentModifier | null;
    if (!modifier) {
      globalScene.ui.playError();
      return false;
    }

    const targetPlayerIndexes = this.getVsEnemyTokenEligibleTargetPlayerIndexes(modifier);
    if (targetPlayerIndexes.length === 0) {
      globalScene.ui.playError();
      return false;
    }

    void Promise.all(
      targetPlayerIndexes.map(targetPlayerIndex =>
        globalScene.addVsEnemyModifier(targetPlayerIndex, modifier.clone() as EnemyPersistentModifier, false, true)
      ),
    ).then(() => {
      if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
        globalScene.setPlayerMoney(globalScene.getPlayerMoney(this.playerIndex) - cost, this.playerIndex);
        globalScene.updateMoneyText();
        globalScene.animateMoneyChanged(false);
      }
      audioManager.playSound("se/buy");
      (globalScene.ui.getHandler() as ModifierSelectUiHandler).updateCostText();
      globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("vs-token-purchased");
    });

    return false;
  }

  // Pick a modifier from the shop and apply it
  private selectShopModifierOption(
    rowCursor: number,
    cursor: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): boolean {
    if ((globalScene.ui.getHandler() as ModifierSelectUiHandler).isVsTokenShopActive()) {
      return this.selectVsEnemyTokenOption(rowCursor, cursor);
    }

    const firstShopRowCursor = this.getFirstShopRowCursor();
    const shopOptions = getPlayerShopModifierTypeOptionsForWave(
      globalScene.currentBattle.waveIndex,
      globalScene.getWaveMoneyAmount(1),
    );
    const useSecondShopRow = shopOptions.length > SHOP_OPTIONS_ROW_LIMIT && rowCursor === firstShopRowCursor;
    const shopOption = shopOptions[useSecondShopRow ? cursor + SHOP_OPTIONS_ROW_LIMIT : cursor];
    if (!shopOption) {
      globalScene.ui.playError();
      return false;
    }
    const modifierType = shopOption.type;
    // Apply Black Sludge to healing item cost
    const healingItemCost = new NumberHolder(shopOption.cost);
    globalScene.applyModifierForPlayer(HealShopCostModifier, this.playerIndex, healingItemCost);
    const cost = healingItemCost.value;

    if (globalScene.getPlayerMoney(this.playerIndex) < cost && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.ui.playError();
      return false;
    }

    return this.applyChosenModifier(modifierType, cost, modifierSelectCallback);
  }

  // Apply a chosen modifier: do an effect or open the party menu
  private applyChosenModifier(
    modifierType: ModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): boolean {
    if (modifierType instanceof PokemonModifierType) {
      if (modifierType instanceof PartnerPokemonReviveModifierType) {
        return this.openPartnerReviveMenu(modifierType, cost, modifierSelectCallback);
      }
      if (modifierType instanceof FusePokemonModifierType) {
        this.openFusionMenu(modifierType, cost, modifierSelectCallback);
      } else {
        this.openModifierMenu(modifierType, cost, modifierSelectCallback);
      }
    } else {
      this.applyModifier(modifierType.newModifier()!, cost);
    }
    return cost === -1;
  }

  // Reroll rewards
  private rerollModifiers() {
    const rerollCost = this.getRerollCost(this.shouldLockRarities());
    if (rerollCost < 0 || globalScene.getPlayerMoney(this.playerIndex) < rerollCost) {
      globalScene.ui.playError();
      return false;
    }
    globalScene.reroll = true;
    globalScene.phaseManager.unshiftNew(
      "SelectModifierPhase",
      this.rerollCount + 1,
      this.typeOptions.map(o => o.type?.tier).filter(t => t !== undefined) as ModifierTier[],
      undefined,
      false,
      this.playerIndex,
    );
    globalScene.ui.clearText();
    globalScene.ui.setMode(UiMode.MESSAGE).then(() => super.end());
    if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
      globalScene.setPlayerMoney(globalScene.getPlayerMoney(this.playerIndex) - rerollCost, this.playerIndex);
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(false);
    }
    audioManager.playSound("se/buy");
    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("reward-rerolled");
    return true;
  }

  // Transfer modifiers among party pokemon
  private openModifierTransferScreen(modifierSelectCallback: ModifierSelectCallback) {
    const party = globalScene.getPlayerParty(this.playerIndex);
    globalScene.ui
      .setModeWithoutClear(
        UiMode.PARTY,
        PartyUiMode.MODIFIER_TRANSFER,
        this.getFieldSlotForPlayer(this.playerIndex),
        (fromSlotIndex: number, itemIndex: number, itemQuantity: number, toSlotIndex: number) => {
          if (
            toSlotIndex !== undefined
            && fromSlotIndex < 6
            && toSlotIndex < 6
            && fromSlotIndex !== toSlotIndex
            && itemIndex > -1
          ) {
            const itemModifiers = globalScene.findModifiersForPlayer(
              m => m instanceof PokemonHeldItemModifier && m.isTransferable && m.pokemonId === party[fromSlotIndex].id,
              this.playerIndex,
            ) as PokemonHeldItemModifier[];
            const itemModifier = itemModifiers[itemIndex];
            globalScene.tryTransferHeldItemModifier(
              itemModifier,
              party[toSlotIndex],
              true,
              itemQuantity,
              undefined,
              undefined,
              false,
            );
          } else {
            this.resetModifierSelect(modifierSelectCallback);
          }
        },
        PartyUiHandler.FilterItemMaxStacks,
        undefined,
        undefined,
        undefined,
        undefined,
        { playerIndex: this.playerIndex },
      )
      .then(() => {
        if (globalScene.twoPlayerMode) {
          globalScene.waitForPlayerInput(this.playerIndex);
        }
      });
    return true;
  }

  private openCheckTeamScreen(modifierSelectCallback: ModifierSelectCallback): boolean {
    const restoreRewardScreen = () => this.resetModifierSelect(modifierSelectCallback);
    const partnerPlayerIndexes = globalScene
      .getActivePlayerIndexes()
      .filter(playerIndex => playerIndex !== this.playerIndex && globalScene.isComputerPartnerPlayer(playerIndex));

    if (!globalScene.twoPlayerComputerPartner || partnerPlayerIndexes.length === 0) {
      this.openCheckTeamParty(this.playerIndex, restoreRewardScreen);
      return true;
    }

    const options: OptionSelectItem[] = [
      {
        label: "Check your Team",
        handler: () => {
          this.openCheckTeamParty(this.playerIndex, restoreRewardScreen);
          return true;
        },
      },
      ...partnerPlayerIndexes.map(
        partnerPlayerIndex =>
          ({
            label: `Check ${this.getPlayerDisplayName(partnerPlayerIndex)}'s team`,
            handler: () => {
              this.openCheckTeamParty(partnerPlayerIndex, restoreRewardScreen, this.playerIndex);
              return true;
            },
          }) satisfies OptionSelectItem,
      ),
      {
        label: i18next.t("menu:cancel"),
        handler: () => {
          restoreRewardScreen();
          return true;
        },
      },
    ];

    this.showRewardOptionSelect({ options, noCancel: true });
    return true;
  }

  private openDowsingScreen(modifierSelectCallback: ModifierSelectCallback, group?: DowsingGroup): boolean {
    const machine = globalScene.findModifierForPlayer(
      modifier => modifier instanceof DowsingMachineModifier,
      this.playerIndex,
    ) as DowsingMachineModifier | undefined;
    if (!machine) {
      return false;
    }

    const back = () => {
      this.resetModifierSelect(modifierSelectCallback);
      return true;
    };
    if (!group) {
      this.showRewardOptionSelect({
        maxOptions: 8,
        options: [
          ...DOWSING_GROUPS.map(group => ({
            label: i18next.t(`modifierSelectUiHandler:dowsingGroups.${group}`),
            keepOpen: true,
            handler: () => this.openDowsingScreen(modifierSelectCallback, group),
          })),
          { label: i18next.t("settings:back"), handler: back },
        ],
      });
      return true;
    }

    const party = globalScene.getPlayerParty(this.playerIndex);
    // Keep the catalog order identical across clients, regardless of their display language.
    const items = getDowsingItemOptions(party, group);
    const selected = machine.preferences[group];
    const select = (item?: number | string) => {
      if (
        item !== undefined
        && !getDowsingItemOptions(party, group).some(option => option.item === item && option.available)
      ) {
        return false;
      }
      if (item === undefined) {
        delete machine.preferences[group];
      } else {
        machine.preferences[group] = item;
      }
      this.openDowsingScreen(modifierSelectCallback, group);
      globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("dowsing-preference-changed");
      return true;
    };
    this.showRewardOptionSelect({
      maxOptions: 8,
      initialCursor: Math.max(0, items.findIndex(option => option.item === selected) + 1),
      options: [
        {
          label: i18next.t("modifierSelectUiHandler:dowsingNone"),
          style: selected === undefined ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW,
          keepOpen: true,
          handler: () => select(),
        },
        ...items.map(({ item, type, available }) => ({
          label: type.name,
          item: type.iconImage,
          style: !available ? TextStyle.SHADOW_TEXT : item === selected ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW,
          keepOpen: true,
          handler: () => select(item),
        })),
        {
          label: i18next.t("settings:back"),
          keepOpen: true,
          handler: () => this.openDowsingScreen(modifierSelectCallback),
        },
      ],
    });
    return true;
  }

  private openAlphWallScreen(modifierSelectCallback: ModifierSelectCallback): boolean {
    globalScene.ui.setModeWithoutClear(UiMode.ALPH_WALL, {
      playerIndex: this.playerIndex,
      onClose: () => this.resetModifierSelect(modifierSelectCallback),
      onMoveSpell: (partyMemberIndex: number, moveId: MoveId) => this.applyAlphMoveSpell(partyMemberIndex, moveId),
    });
    return true;
  }

  private applyAlphMoveSpell(partyMemberIndex: number, moveId: MoveId): void {
    globalScene.phaseManager.unshiftNew(
      "LearnMovePhase",
      partyMemberIndex,
      moveId,
      LearnMoveType.LEARN_MOVE,
      -1,
      this.playerIndex,
    );
    globalScene.phaseManager.unshiftPhase(this.copy());
    globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("alph-spell-learn-move");
    super.end();
  }

  private openCheckTeamParty(playerIndex: PlayerIndex, onComplete: () => void, inputPlayerIndex = playerIndex): void {
    globalScene.ui
      .setModeWithoutClear(
        UiMode.PARTY,
        PartyUiMode.CHECK,
        this.getFieldSlotForPlayer(playerIndex),
        onComplete,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { playerIndex, inputPlayerIndex },
      )
      .then(() => {
        if (globalScene.twoPlayerMode) {
          globalScene.waitForPlayerInput(inputPlayerIndex);
        }
      });
  }

  private openTradeScreen(modifierSelectCallback: ModifierSelectCallback): boolean {
    if (!globalScene.twoPlayerMode || !this.hasAvailableTradeTarget(this.playerIndex)) {
      globalScene.ui.playError();
      return false;
    }

    const sourcePlayerIndex = this.playerIndex;
    const restoreRewardScreen = () => this.resetModifierSelect(modifierSelectCallback);
    const tradeTargets = this.getAvailableTradeTargetPlayerIndexes(sourcePlayerIndex);
    const options: OptionSelectItem[] = tradeTargets.map(
      targetPlayerIndex =>
        ({
          label: `Trade with ${this.getPlayerDisplayName(targetPlayerIndex)}`,
          handler: () => {
            this.openTradeScreenWithTarget(sourcePlayerIndex, targetPlayerIndex, restoreRewardScreen);
            return true;
          },
        }) satisfies OptionSelectItem,
    );
    options.push({
      label: i18next.t("menu:cancel"),
      handler: () => {
        restoreRewardScreen();
        return true;
      },
    });

    this.showRewardOptionSelect({ options, noCancel: true });
    return true;
  }

  private openTradeScreenWithTarget(
    sourcePlayerIndex: PlayerIndex,
    targetPlayerIndex: PlayerIndex,
    restoreRewardScreen: () => void,
  ): void {
    const filterActivePokemon: PokemonSelectFilter = pokemon =>
      pokemon.isOnField() ? "Pokemon currently in battle cannot be traded." : null;
    const openPartySelect = (
      playerIndex: PlayerIndex,
      callback: (partyIndex: number, option: PartyOption) => void,
      inputPlayerIndex = playerIndex,
    ) => {
      const showPartySelect = () => {
        globalScene.ui
          .setModeWithoutClear(
            UiMode.PARTY,
            PartyUiMode.SELECT,
            this.getFieldSlotForPlayer(playerIndex),
            callback,
            filterActivePokemon,
            undefined,
            undefined,
            undefined,
            undefined,
            { playerIndex, inputPlayerIndex },
          )
          .then(() => globalScene.waitForPlayerInput(inputPlayerIndex));
      };

      if (globalScene.ui.getMode() === UiMode.PARTY) {
        globalScene.ui.setMode(UiMode.MESSAGE).then(showPartySelect);
      } else {
        showPartySelect();
      }
    };

    openPartySelect(sourcePlayerIndex, (sourcePartyIndex: number, sourceOption: PartyOption) => {
      if (sourceOption === PartyOption.CANCEL) {
        restoreRewardScreen();
        return;
      }
      if (sourceOption !== PartyOption.SELECT || !this.isValidPartyIndex(sourcePlayerIndex, sourcePartyIndex)) {
        globalScene.ui.playError();
        restoreRewardScreen();
        return;
      }

      openPartySelect(
        targetPlayerIndex,
        (targetPartyIndex: number, targetOption: PartyOption) => {
          if (targetOption === PartyOption.CANCEL) {
            restoreRewardScreen();
            return;
          }
          if (targetOption !== PartyOption.SELECT || !this.isValidPartyIndex(targetPlayerIndex, targetPartyIndex)) {
            globalScene.ui.playError();
            restoreRewardScreen();
            return;
          }

          if (!this.tradePlayerPokemon(sourcePlayerIndex, sourcePartyIndex, targetPlayerIndex, targetPartyIndex)) {
            globalScene.ui.playError();
            globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
              globalScene.ui.showText(
                "This trade would exceed the one-per-player limit for a cooldown item.",
                null,
                restoreRewardScreen,
                null,
                true,
              );
              globalScene.waitForPlayerInput(sourcePlayerIndex);
            });
            return;
          }
          restoreRewardScreen();
        },
        sourcePlayerIndex,
      );
    });
  }

  private openPartnerReviveMenu(
    modifierType: PartnerPokemonReviveModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): boolean {
    if (!globalScene.twoPlayerMode) {
      globalScene.ui.playError();
      return false;
    }

    const restoreRewardScreen = () => this.resetModifierSelect(modifierSelectCallback);
    const partnerPlayerIndexes = this.getAvailablePartnerReviveTargetPlayerIndexes(this.playerIndex, modifierType);
    if (partnerPlayerIndexes.length === 0) {
      globalScene.ui.playError();
      return false;
    }

    const options: OptionSelectItem[] = partnerPlayerIndexes.map(
      partnerPlayerIndex =>
        ({
          label: `Use on ${this.getPlayerDisplayName(partnerPlayerIndex)}'s team`,
          handler: () => {
            this.openPartnerReviveParty(modifierType, cost, partnerPlayerIndex, restoreRewardScreen);
            return true;
          },
        }) satisfies OptionSelectItem,
    );
    options.push({
      label: i18next.t("menu:cancel"),
      handler: () => {
        restoreRewardScreen();
        return true;
      },
    });

    this.showRewardOptionSelect({ options, noCancel: true });
    return cost === -1;
  }

  private openPartnerReviveParty(
    modifierType: PartnerPokemonReviveModifierType,
    cost: number,
    targetPlayerIndex: PlayerIndex,
    restoreRewardScreen: () => void,
  ): void {
    const targetParty = globalScene.getPlayerParty(targetPlayerIndex);
    const showPartySelect = () => {
      globalScene.ui
        .setModeWithoutClear(
          UiMode.PARTY,
          PartyUiMode.MODIFIER,
          this.getFieldSlotForPlayer(targetPlayerIndex),
          (slotIndex: number, option: PartyOption) => {
            if (option === PartyOption.CANCEL) {
              restoreRewardScreen();
              return;
            }
            if (option !== PartyOption.APPLY || !this.isValidPartyIndex(targetPlayerIndex, slotIndex)) {
              globalScene.ui.playError();
              restoreRewardScreen();
              return;
            }

            globalScene.ui.setMode(UiMode.MODIFIER_SELECT, this.isPlayer()).then(() => {
              const modifier = modifierType.newModifier(targetParty[slotIndex]);
              this.applyPartnerModifier(modifier!, cost, targetPlayerIndex);
            });
          },
          modifierType.selectFilter,
          undefined,
          undefined,
          undefined,
          undefined,
          { playerIndex: targetPlayerIndex, inputPlayerIndex: this.playerIndex },
        )
        .then(() => globalScene.waitForPlayerInput(this.playerIndex));
    };

    if (globalScene.ui.getMode() === UiMode.PARTY) {
      globalScene.ui.setMode(UiMode.MESSAGE).then(showPartySelect);
    } else {
      showPartySelect();
    }
  }

  private showRewardOptionSelect(config: OptionSelectConfig): void {
    if (globalScene.ui.getMode() === UiMode.OPTION_SELECT) {
      globalScene.ui.getHandler().show([config, null, true]);
    } else {
      globalScene.ui.setModeWithoutClear(UiMode.OPTION_SELECT, config, null, true);
    }
  }

  private getAvailablePartnerReviveTargetPlayerIndexes(
    sourcePlayerIndex: PlayerIndex,
    modifierType: PartnerPokemonReviveModifierType,
  ): PlayerIndex[] {
    return globalScene
      .getActivePlayerIndexes()
      .filter(playerIndex => playerIndex !== sourcePlayerIndex)
      .filter(playerIndex =>
        globalScene
          .getPlayerParty(playerIndex)
          .some(pokemon => (modifierType.selectFilter?.(pokemon) ?? null) === null),
      );
  }

  private getAvailableTradeTargetPlayerIndexes(sourcePlayerIndex: PlayerIndex): PlayerIndex[] {
    if (!this.hasLinkingCordGold(sourcePlayerIndex)) {
      return [];
    }

    return globalScene
      .getActivePlayerIndexes()
      .filter(playerIndex => playerIndex !== sourcePlayerIndex && this.hasLinkingCordGold(playerIndex));
  }

  private hasAvailableTradeTarget(sourcePlayerIndex: PlayerIndex): boolean {
    return this.getAvailableTradeTargetPlayerIndexes(sourcePlayerIndex).length > 0;
  }

  private getPlayerDisplayName(playerIndex: PlayerIndex): string {
    return globalScene.getPlayerDisplayName(playerIndex);
  }

  private hasLinkingCordGold(playerIndex: PlayerIndex): boolean {
    return globalScene
      .findModifiersForPlayer(modifier => modifier instanceof LinkingCordGoldModifier, playerIndex)
      .some(Boolean);
  }

  private getFieldSlotForPlayer(playerIndex: PlayerIndex): number {
    const fieldSlot = globalScene.getPlayerFieldOwners().indexOf(playerIndex);
    return fieldSlot > -1 ? fieldSlot : playerIndex;
  }

  private isValidPartyIndex(playerIndex: PlayerIndex, partyIndex: number): boolean {
    return partyIndex >= 0 && partyIndex < globalScene.getPlayerParty(playerIndex).length;
  }

  private getPlayerHeldItemModifiers(pokemonId: number, playerIndex: PlayerIndex): PokemonHeldItemModifier[] {
    return globalScene.findModifiersForPlayer(
      modifier => modifier instanceof PokemonHeldItemModifier && modifier.pokemonId === pokemonId,
      playerIndex,
    ) as PokemonHeldItemModifier[];
  }

  private moveHeldItemModifiers(
    modifiers: PokemonHeldItemModifier[],
    fromPlayer: PlayerIndex,
    toPlayer: PlayerIndex,
  ): void {
    const sourceModifiers = globalScene.getPlayerModifiers(fromPlayer);
    const targetModifiers = globalScene.getPlayerModifiers(toPlayer);

    for (const modifier of modifiers) {
      const sourceIndex = sourceModifiers.indexOf(modifier);
      if (sourceIndex > -1) {
        sourceModifiers.splice(sourceIndex, 1);
        targetModifiers.push(modifier);
      }
    }
  }

  private updateGtsMalfunctionCustodyAfterTrade(pokemon: PlayerPokemon, currentPlayerIndex: PlayerIndex): void {
    if (pokemon.gtsMalfunctionOriginalPlayerIndex === currentPlayerIndex) {
      pokemon.gtsMalfunctionOriginalPlayerIndex = undefined;
    }
  }

  private getCooldownHeldItemCountAfterTrade(
    itemId: CooldownHeldItemId,
    playerIndex: PlayerIndex,
    outgoingPokemon: PlayerPokemon,
    incomingPokemon: PlayerPokemon,
    incomingHeldItems: PokemonHeldItemModifier[],
  ): number {
    const receivesItem = incomingHeldItems.some(item => isCooldownHeldItem(item) && getCooldownHeldItemId(item) === itemId && item.stackCount > 0)
      || incomingPokemon.battleData.removedHeldItems.some(item => getSavedCooldownHeldItemId(item) === itemId && item.stackCount > 0);
    if (!receivesItem) return 0;
    const heldItemCount = [...globalScene.getPlayerModifiers(playerIndex), ...globalScene.getPlayerBag(playerIndex), ...incomingHeldItems].reduce(
      (count, item) =>
        isCooldownHeldItem(item) && getCooldownHeldItemId(item) === itemId && item.pokemonId !== outgoingPokemon.id
          ? count + item.getStackCount()
          : count,
      0,
    );
    const partyAfterTrade = [
      ...globalScene.getPlayerParty(playerIndex).filter(pokemon => pokemon !== outgoingPokemon),
      incomingPokemon,
    ];
    return partyAfterTrade.reduce(
      (count, pokemon) =>
        count
        + pokemon.battleData.removedHeldItems.reduce(
          (removedCount, item) =>
            getSavedCooldownHeldItemId(item) === itemId && item.stackCount > 0 ? removedCount + item.stackCount : removedCount,
          0,
        ),
      heldItemCount,
    );
  }

  private tradePlayerPokemon(
    firstPlayerIndex: PlayerIndex,
    firstPartyIndex: number,
    secondPlayerIndex: PlayerIndex,
    secondPartyIndex: number,
  ): boolean {
    const firstParty = globalScene.getPlayerParty(firstPlayerIndex);
    const secondParty = globalScene.getPlayerParty(secondPlayerIndex);
    const firstPokemon = firstParty[firstPartyIndex];
    const secondPokemon = secondParty[secondPartyIndex];

    if (!firstPokemon || !secondPokemon) {
      return false;
    }

    const firstPokemonHeldItems = this.getPlayerHeldItemModifiers(firstPokemon.id, firstPlayerIndex);
    const secondPokemonHeldItems = this.getPlayerHeldItemModifiers(secondPokemon.id, secondPlayerIndex);

    // Check the complete exchange before changing either party or its held items.
    if (
      ALL_COOLDOWN_HELD_ITEM_IDS.some(itemId =>
        this.getCooldownHeldItemCountAfterTrade(itemId, firstPlayerIndex, firstPokemon, secondPokemon, secondPokemonHeldItems) > 1
        || this.getCooldownHeldItemCountAfterTrade(itemId, secondPlayerIndex, secondPokemon, firstPokemon, firstPokemonHeldItems) > 1
      )
    ) {
      return false;
    }

    firstParty[firstPartyIndex] = secondPokemon;
    secondParty[secondPartyIndex] = firstPokemon;

    this.updateGtsMalfunctionCustodyAfterTrade(secondPokemon, firstPlayerIndex);
    this.updateGtsMalfunctionCustodyAfterTrade(firstPokemon, secondPlayerIndex);

    this.moveHeldItemModifiers(firstPokemonHeldItems, firstPlayerIndex, secondPlayerIndex);
    this.moveHeldItemModifiers(secondPokemonHeldItems, secondPlayerIndex, firstPlayerIndex);

    for (const playerIndex of [firstPlayerIndex, secondPlayerIndex]) {
      globalScene.updateModifiers(true, true, playerIndex);
    }
    return true;
  }

  // Toggle reroll lock
  private toggleRerollLock() {
    if (!this.hasLockCapsule()) {
      globalScene.ui.playError();
      return false;
    }

    const rerollCost = this.getRerollCost(this.shouldLockRarities());
    if (rerollCost < 0) {
      // Reroll lock button is also disabled when reroll is disabled
      globalScene.ui.playError();
      return false;
    }
    globalScene.lockModifierTiers = !globalScene.lockModifierTiers;
    const uiHandler = globalScene.ui.getHandler() as ModifierSelectUiHandler;
    uiHandler.setRerollCost(this.getRerollCost(this.shouldLockRarities()));
    uiHandler.updateLockRaritiesText();
    uiHandler.updateRerollCostText();
    return false;
  }

  /**
   * Apply the effects of the chosen modifier
   * @param modifier - The modifier to apply
   * @param cost - The cost of the modifier if it was purchased, or -1 if selected as the modifier reward
   * @param playSound - Whether the 'obtain modifier' sound should be played when adding the modifier.
   */
  private applyModifier(modifier: Modifier, cost = -1, playSound = false): boolean {
    const result = globalScene.addModifier(modifier, false, playSound, undefined, undefined, cost, this.playerIndex);
    if (
      !result
      && (isDestinyKnot(modifier) || isCooldownHeldItem(modifier))
    ) {
      globalScene.ui.playError();
      return false;
    }
    if (result) {
      globalScene.dismissEonFluteGuestIfOwnerRevived(this.playerIndex);
    }
    // Queue a copy of this phase when applying a TM or Memory Mushroom.
    // If the player selects either of these, then escapes out of consuming them,
    // they are returned to a shop in the same state.
    if (modifier.type instanceof RememberMoveModifierType || modifier.type instanceof TmModifierType) {
      globalScene.phaseManager.unshiftPhase(this.copy());
    }

    this.finishModifierSelection(result, cost, modifier.type instanceof RememberMoveModifierType);
    return result;
  }

  private storeModifierInBag(type: PokemonModifierType, cost: number): boolean {
    if ((cost >= 0 && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE && globalScene.getPlayerMoney(this.playerIndex) < cost)
      || !storeRewardInBag(this.playerIndex, type)) {
      globalScene.ui.playError();
      return false;
    }
    audioManager.playSound(type.soundName);
    this.finishModifierSelection(true, cost);
    return true;
  }

  private finishModifierSelection(result: boolean, cost: number, isRememberMove = false): void {
    if (cost !== -1 && !isRememberMove) {
      if (result) {
        if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
          globalScene.setPlayerMoney(globalScene.getPlayerMoney(this.playerIndex) - cost, this.playerIndex);
          globalScene.updateMoneyText();
          globalScene.animateMoneyChanged(false);
        }
        audioManager.playSound("se/buy");
        (globalScene.ui.getHandler() as ModifierSelectUiHandler).updateCostText();
        globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("shop-purchased");
      } else {
        globalScene.ui.playError();
      }
    } else {
      globalScene.ui.clearText();
      globalScene.ui.setMode(UiMode.MESSAGE);
      globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("reward-picked");
      super.end();
    }
  }

  private applyPartnerModifier(modifier: Modifier, cost: number, targetPlayerIndex: PlayerIndex): void {
    const result = globalScene.addModifier(modifier, false, true, undefined, undefined, cost, targetPlayerIndex);
    if (result) {
      globalScene.dismissEonFluteGuestIfOwnerRevived(targetPlayerIndex);
    }

    if (cost === -1) {
      globalScene.ui.clearText();
      globalScene.ui.setMode(UiMode.MESSAGE);
      globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("reward-picked");
      super.end();
    } else if (result) {
      if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
        globalScene.setPlayerMoney(globalScene.getPlayerMoney(this.playerIndex) - cost, this.playerIndex);
        globalScene.updateMoneyText();
        globalScene.animateMoneyChanged(false);
      }
      audioManager.playSound("se/buy");
      (globalScene.ui.getHandler() as ModifierSelectUiHandler).updateCostText();
      globalScene.uiInputs?.broadcastTwoPlayerCheckpoint("shop-purchased");
    } else {
      globalScene.ui.playError();
    }
  }

  // Opens the fusion summary menu specifically for DNA Splicers.
  private openFusionMenu(
    modifierType: PokemonModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): void {
    const party = globalScene.getPlayerParty(this.playerIndex);
    globalScene.ui
      .setModeWithoutClear(
        UiMode.FUSION_SUMMARY,
        party,
        (fromSlotIndex?: number, spliceSlotIndex?: number, fusionOptions?: FusionOptions) => {
          if (
            spliceSlotIndex !== undefined
            && fromSlotIndex !== undefined
            && fromSlotIndex < 6
            && spliceSlotIndex < 6
            && fromSlotIndex !== spliceSlotIndex
          ) {
            globalScene.ui.setMode(UiMode.MODIFIER_SELECT, this.isPlayer()).then(() => {
              const modifier = modifierType.newModifier(party[fromSlotIndex], party[spliceSlotIndex], fusionOptions)!; //TODO: is the bang correct?
              this.applyModifier(modifier, cost, true);
            });
          } else {
            this.resetModifierSelect(modifierSelectCallback);
          }
        },
        modifierType.selectFilter,
      )
      .then(() => {
        if (globalScene.twoPlayerMode) {
          globalScene.waitForPlayerInput(this.playerIndex);
        }
      });
  }

  // Opens the party menu to apply one of various modifiers
  private openModifierMenu(
    modifierType: PokemonModifierType,
    cost: number,
    modifierSelectCallback: ModifierSelectCallback,
  ): void {
    const party = globalScene.getPlayerParty(this.playerIndex);
    const pokemonModifierType = modifierType as PokemonModifierType;
    const isMoveModifier = modifierType instanceof PokemonMoveModifierType;
    const isTmModifier = modifierType instanceof TmModifierType;
    const isRememberMoveModifier = modifierType instanceof RememberMoveModifierType;
    const isPpRestoreModifier =
      modifierType instanceof PokemonPpRestoreModifierType || modifierType instanceof PokemonPpUpModifierType;
    const partyUiMode = isMoveModifier
      ? PartyUiMode.MOVE_MODIFIER
      : isTmModifier
        ? PartyUiMode.TM_MODIFIER
        : isRememberMoveModifier
          ? PartyUiMode.REMEMBER_MOVE_MODIFIER
          : modifierType instanceof EvolutionItemModifierType
            ? PartyUiMode.EVO_ITEM_MODIFIER
            : modifierType instanceof FormChangeItemModifierType
              ? PartyUiMode.FORM_CHANGE_ITEM_MODIFIER
              : PartyUiMode.MODIFIER;
    const tmMoveId = isTmModifier ? (modifierType as TmModifierType).moveId : undefined;
    globalScene.ui
      .setModeWithoutClear(
        UiMode.PARTY,
        partyUiMode,
        this.getFieldSlotForPlayer(this.playerIndex),
        (slotIndex: number, option: PartyOption) => {
          if (slotIndex < 6) {
            globalScene.ui.setMode(UiMode.MODIFIER_SELECT, this.isPlayer()).then(() => {
              const modifier = isMoveModifier
                ? modifierType.newModifier(party[slotIndex], option - PartyOption.MOVE_1)
                : isRememberMoveModifier
                  ? modifierType.newModifier(party[slotIndex], option as number)
                  : modifierType.newModifier(party[slotIndex]);
              if (
                !this.applyModifier(modifier!, cost, true)
                && modifier
                && (isDestinyKnot(modifier) || isCooldownHeldItem(modifier))
              ) {
                this.resetModifierSelect(modifierSelectCallback);
              }
            });
          } else {
            this.resetModifierSelect(modifierSelectCallback);
          }
        },
        pokemonModifierType.selectFilter,
        modifierType instanceof PokemonMoveModifierType
          ? (modifierType as PokemonMoveModifierType).moveSelectFilter
          : undefined,
        tmMoveId,
        isPpRestoreModifier,
        canBagRewardType(modifierType, this.playerIndex)
          ? () => {
              globalScene.ui.setMode(UiMode.MODIFIER_SELECT, this.isPlayer()).then(() => {
                if (!this.storeModifierInBag(modifierType, cost)) {
                  this.resetModifierSelect(modifierSelectCallback);
                }
              });
            }
          : undefined,
        { playerIndex: this.playerIndex },
      )
      .then(() => {
        if (globalScene.twoPlayerMode) {
          globalScene.waitForPlayerInput(this.playerIndex);
        }
      });
  }

  // Function that determines how many reward slots are available
  private getModifierCount(): number {
    const modifierCountHolder = new NumberHolder(3);
    globalScene.applyModifiersForPlayer(ExtraModifierModifier, this.playerIndex, modifierCountHolder);
    globalScene.applyModifiersForPlayer(TempExtraModifierModifier, this.playerIndex, modifierCountHolder);

    // If custom modifiers are specified, overrides default item count
    if (this.customModifierSettings) {
      const newItemCount =
        (this.customModifierSettings.guaranteedModifierTiers?.length ?? 0)
        + (this.customModifierSettings.guaranteedModifierTypeOptions?.length ?? 0)
        + (this.customModifierSettings.guaranteedModifierTypeFuncs?.length ?? 0);
      if (this.customModifierSettings.fillRemaining) {
        const originalCount = modifierCountHolder.value;
        modifierCountHolder.value = originalCount > newItemCount ? originalCount : newItemCount;
      } else {
        modifierCountHolder.value = newItemCount;
      }
    }

    return modifierCountHolder.value;
  }

  // Function that resets the reward selection screen,
  // e.g. after pressing cancel in the party ui or while learning a move
  private resetModifierSelect(modifierSelectCallback: ModifierSelectCallback) {
    this.setActiveRewardPlayer();
    globalScene.ui.setMode(
      UiMode.MODIFIER_SELECT,
      this.isPlayer(),
      this.typeOptions,
      modifierSelectCallback,
      this.getRerollCost(this.shouldLockRarities()),
      !globalScene.twoPlayerVsMode && globalScene.twoPlayerMode && this.hasAvailableTradeTarget(this.playerIndex),
      this.playerIndex,
      this.alphTileOptions,
      this.tokenOptions,
    );
  }

  updateSeed(): void {
    globalScene.resetSeed(this.getRewardSeedOffset());
  }

  private getRewardSeedOffset(): number {
    const waveIndex = globalScene.currentBattle?.waveIndex ?? 0;
    return globalScene.twoPlayerMode ? waveIndex + this.playerIndex * 10000 : waveIndex;
  }

  isPlayer(): boolean {
    return true;
  }

  getRerollCost(lockRarities: boolean): number {
    let baseValue = 0;
    if (activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
      return baseValue;
    }
    if (lockRarities) {
      const tierValues = [50, 125, 300, 750, 2000];
      for (const opt of this.typeOptions) {
        baseValue += tierValues[opt.type.tier ?? 0];
      }
    } else {
      baseValue = 250;
    }

    let multiplier = 1;
    if (this.customModifierSettings?.rerollMultiplier != null) {
      if (this.customModifierSettings.rerollMultiplier < 0) {
        // Completely overrides reroll cost to -1 and early exits
        return -1;
      }

      // Otherwise, continue with custom multiplier
      multiplier = this.customModifierSettings.rerollMultiplier;
    }

    const baseMultiplier = Math.min(
      Math.ceil(globalScene.currentBattle.waveIndex / 10) * baseValue * 2 ** this.rerollCount * multiplier,
      Number.MAX_SAFE_INTEGER,
    );

    // Apply Black Sludge to reroll cost
    const modifiedRerollCost = new NumberHolder(baseMultiplier);
    globalScene.applyModifierForPlayer(HealShopCostModifier, this.playerIndex, modifiedRerollCost);
    return modifiedRerollCost.value;
  }

  getPoolType(): ModifierPoolType {
    return ModifierPoolType.PLAYER;
  }

  getModifierTypeOptions(modifierCount: number): ModifierTypeOption[] {
    const options = getPlayerModifierTypeOptions(
      modifierCount,
      globalScene.getPlayerParty(this.playerIndex),
      this.shouldLockRarities() ? this.modifierTiers : undefined,
      this.customModifierSettings,
    );

    this.tryAppendPokeblockRewardOption(options);
    return options;
  }

  private tryAppendPokeblockRewardOption(options: ModifierTypeOption[]): void {
    if (this.isCopy || this.customModifierSettings?.allowBonusRewards === false) {
      return;
    }

    const bonusChance = new NumberHolder(0);
    globalScene.applyModifiersForPlayer(PokeblockKitModifier, this.playerIndex, bonusChance);
    if (bonusChance.value <= 0 || randSeedInt(100) >= bonusChance.value) {
      return;
    }

    options.push(getPokeblockModifierTypeOption(globalScene.getPlayerParty(this.playerIndex)));
  }

  private hasLockCapsule(): boolean {
    return !!globalScene.findModifierForPlayer(m => m instanceof LockModifierTiersModifier, this.playerIndex);
  }

  private shouldLockRarities(): boolean {
    return globalScene.lockModifierTiers && this.hasLockCapsule();
  }

  copy(): SelectModifierPhase {
    return globalScene.phaseManager.create(
      "SelectModifierPhase",
      this.rerollCount,
      this.modifierTiers,
      {
        guaranteedModifierTypeOptions: this.typeOptions,
        rerollMultiplier: this.customModifierSettings?.rerollMultiplier,
        allowBonusRewards: this.customModifierSettings?.allowBonusRewards ?? true,
        allowLuckUpgrades: false,
      },
      true,
      this.playerIndex,
      this.alphTileOptions,
    );
  }

  addModifier(modifier: Modifier): boolean {
    return globalScene.addModifier(modifier, false, true);
  }
}
