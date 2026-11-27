import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { canReleaseSoulLinkPokemon } from "#utils/soul-link";
import { audioManager } from "#app/global-audio-manager";
import { ALPH_TILE_CHARACTERS, ALPH_MAX_TILE_COUNT, getAlphTileCount, getAlphTileDisplayCharacter,
  type AlphWallConfig } from "#data/alph/alph-tiles";
import { DOWSING_GROUPS, type DowsingGroup } from "#enums/dowsing-group";
import { applyRewardAlphSpell, resolveRewardAlphSpell } from "#utils/private-reward-alph";
import { getTradePartners, swapPlayerPokemon } from "#utils/pokemon-trade";
import { rewardTradePokemonKey, validRewardTrade, type RewardTradeOffer } from "#utils/private-reward-trade";
import { applyMoveEdit, moveEditKey, validMoveEdit } from "#utils/private-move-edits";
import type { PrivateMoveEditAction } from "#utils/private-rewards";
import { SummaryUiMode, type SummaryUiHandler } from "#ui/summary-ui-handler";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { Phase } from "#app/phase";
import { activeOverrides } from "#app/overrides";
import { UiMode } from "#enums/ui-mode";
import { LearnMoveType } from "#enums/learn-move-type";
import type { ModifierTier } from "#enums/modifier-tier";
import type { PlayerPokemon } from "#field/pokemon";
import {
  AddPokeballModifier,
  AddVoucherModifier,
  MoneyRewardModifier,
  PersistentModifier,
  PokemonHeldItemModifier,
  PokemonFormChangeItemModifier,
  PokemonHpRestoreModifier,
  PokemonStatusHealModifier,
  PokemonPpRestoreModifier,
  PokemonAllMovePpRestoreModifier,
  PokemonPpUpModifier,
  PokemonLevelIncrementModifier,
  PokemonNatureChangeModifier,
  PokeblockModifier,
  TerastallizeModifier,
  RememberMoveModifier,
  EvolutionItemModifier,
  PartnerCapModifier,
  ZCrystalModifier,
  TmModifier,
  HealShopCostModifier,
  LockModifierTiersModifier,
  DowsingMachineModifier,
  UnownBoxModifier,
  type Modifier,
} from "#modifiers/modifier";
import {
  PokemonModifierType,
  PokemonMoveModifierType,
  PartnerPokemonReviveModifierType,
  FusePokemonModifierType,
  EvolutionItemModifierType,
  FormChangeItemModifierType,
  RememberMoveModifierType,
  TmModifierType,
  getPlayerShopModifierTypeOptionsForWave,
  getDowsingItemOptions,
  type ModifierTypeOption,
  type ModifierType,
  type CustomModifierSettings,
} from "#modifiers/modifier-type";
import { SelectModifierPhase } from "#phases/select-modifier-phase";
import { PrivatePauseMenuPhase } from "#phases/private-fight-phase";
import { PartyOption, PartyUiMode, PartyUiHandler } from "#ui/party-ui-handler";
import { SHOP_OPTIONS_ROW_LIMIT, type ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import { applyWindowAppearance } from "#ui/ui-theme";
import { NumberHolder } from "#utils/common";
import { canBagRewardType, storeRewardInBag } from "#utils/item-bag";
import { canReceiveThread, canStoreThread, isDestinyKnot } from "#utils/soul-bond";
import { isCooldownHeldItem, getCooldownHeldItemId } from "#data/cooldown-held-items";
import { rewardDigest, validRewardNickname, type PrivateRewardAction, type PrivateRewardFormAction } from "#utils/private-rewards";
import { canRevealPenPalMew, canTransformPenPalMew } from "#utils/pen-pal-identity";
import { getToggleableFormItems } from "#data/form-selection-items";
import { getFormSelectionChange } from "#data/pokemon-forms";
import { FusionOptions } from "#data/fusion-options";
import { rewardFusionChoices, validRewardFusion } from "#utils/private-reward-fusion";
import { applyInventoryAction, rewardItemKey, rewardItemSelection, validInventoryAction } from "#utils/private-reward-inventory";
import type { PrivateInventoryAction } from "#utils/private-rewards";
import type { BagUiHandler, BagViewState } from "#ui/bag-ui-handler";
import {
  applyRewardProgression,
  queueRewardLevelUp,
  rewardProgressionSnapshot,
  validRewardProgression,
  type RewardProgressionStep,
} from "#utils/private-reward-progression";
import { showPrivateRewardProgression } from "#app/ui/private-reward-progression-ui";
import { getPokemonNameWithAffix } from "#app/messages";
import Phaser from "phaser";
import i18next from "i18next";

type Session = {
  owner: PlayerIndex;
  phase: SelectModifierPhase;
  view: ReturnType<SelectModifierPhase["prepareRewardOptions"]>;
  rng: string;
  waveSeed: string;
  rerolls: number;
  locked: boolean;
  revision: number;
  done: boolean;
  progression: RewardProgressionStep[];
  trade?: RewardTradeOffer;
};

export function canUsePrivateRewards(allowEncounter = false): boolean {
  const scene = globalScene;
  return (
    scene.twoPlayerMode
    && scene.privateTurnSelection
    && !!scene.uiInputs?.privateRewardsEnabled
    && (!scene.twoPlayerEnemyPlayerMode || scene.uiInputs.privateMenuObserversEnabled)
    && !scene.twoPlayerVsMode
    && (allowEncounter || !scene.currentBattle.mysteryEncounter)
    && [2, 3].includes(scene.multiplayerPlayerCount)
    && (typeof scene.twoPlayerLocalInputSeat === "number"
      || (scene.twoPlayerEnemyPlayerMode && scene.twoPlayerLocalInputSeat === "ep"))
    && !scene.getActivePlayerIndexes().some(owner => scene.isComputerPartnerPlayer(owner))
  );
}

export type PrivateEncounterRewards = {
  key: string;
  settings: Partial<Record<PlayerIndex, CustomModifierSettings>>;
};

/** Player-side rewards, with EP participating only in synchronization and shared pauses. */
export class PrivateRewardPhase extends Phase {
  readonly phaseName = "PrivateRewardPhase";
  public locked = true;
  public pausing = false;
  private exiting = false;
  private pending = false;
  private transition: "handoff" | "pause" | undefined;
  private transitionOwner: PlayerIndex | "ep" = 0;
  private sessions: Session[];
  private presentation = 0;
  private readonly progressionEnabled = globalScene.uiInputs?.privateRewardProgressionEnabled === true;
  private readonly itemsEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardItemsEnabled === true;
  private readonly formsEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardFormsEnabled === true;
  private readonly fusionEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardFusionEnabled === true;
  private readonly partyActionsEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardPartyActionsEnabled === true;
  private readonly inventoryEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardInventoryEnabled === true;
  private readonly alphDowsingEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardAlphDowsingEnabled === true;
  private readonly tradeEnabled = this.progressionEnabled && globalScene.uiInputs?.privateRewardTradeEnabled === true;
  private tradeViewId: string | undefined;
  private tradeNotice: string | undefined;
  private rejectionNotice: string | undefined;
  private tradeRefreshNeeded = false;
  private returnToAlph = false;
  private returnToDowsing: DowsingGroup | undefined;
  private returnToManage: { pokemonId: number; mode: PartyUiMode; bag?: BagViewState } | undefined;
  private readonly teamEditEnabled = globalScene.uiInputs?.privateRewardTeamEditEnabled === true;
  private returnToTeam: { pokemonId: number; message?: string; moveCursor?: number } | undefined;

  constructor(
    sessions?: Session[],
    private readonly attempt = 0,
    private readonly shopOnly = false,
    private readonly encounterRewards?: PrivateEncounterRewards,
    // Fixed-battle guarantees apply only to the first roll, as in sequential rewards.
    private readonly initialRewardSettings?: CustomModifierSettings,
  ) {
    super();
    this.sessions = sessions ?? [];
  }

  get seat(): PlayerIndex {
    return globalScene.twoPlayerLocalInputSeat as PlayerIndex;
  }
  get observing(): boolean {
    return globalScene.twoPlayerLocalInputSeat === "ep";
  }
  get rarityLocked(): boolean {
    return this.sessions[this.seat]?.locked ?? false;
  }
  get rewardRevision(): number {
    return this.local.revision;
  }
  get canEditTeam(): boolean {
    return (
      !this.observing && this.teamEditEnabled
      && !this.exiting
      && !this.pausing
      && !this.pending
      && !this.locked
      && !this.local.done
      && !this.local.progression.length
      && !this.local.trade && !this.tradeViewId
    );
  }

  get canEditForms(): boolean {
    return !this.observing && this.formsEnabled && !this.exiting && !this.pausing && !this.pending && !this.locked
      && !this.local.done && !this.local.progression.length && !this.local.trade && !this.tradeViewId;
  }

  get canEditPenPalForms(): boolean {
    return this.canEditForms && globalScene.uiInputs.privateRewardPenPalFormsEnabled;
  }

  canEditMoves(pokemonId: number): boolean {
    return this.canEditTeam && globalScene.uiInputs.privateRewardMoveEditEnabled
      && globalScene.getPlayerParty(this.seat).some(p => p.id === pokemonId);
  }

  editMoves(action: PrivateMoveEditAction): boolean {
    if (!this.canEditMoves(action.pokemonId) || !this.validAction(this.seat, action)) return false;
    this.returnToTeam = { pokemonId: action.pokemonId, moveCursor: action.kind === "swap-moves" ? action.to : action.from };
    this.submit(action);
    return true;
  }

  editForm(action: PrivateRewardFormAction): boolean {
    if (!this.canEditForms || !this.validAction(this.seat, action)) return false;
    this.returnToTeam = { pokemonId: action.pokemonId };
    this.submit(action);
    return true;
  }

  get canEditParty(): boolean {
    return !this.observing && this.partyActionsEnabled && !this.exiting && !this.pausing && !this.pending && !this.locked
      && !this.local.done && !this.local.progression.length && !this.local.trade && !this.tradeViewId;
  }

  get canManageItems(): boolean {
    return !this.observing && this.inventoryEnabled && !this.exiting && !this.pausing && !this.pending && !this.locked
      && !this.local.done && !this.local.progression.length && !this.local.trade && !this.tradeViewId;
  }

  manageHeldItems(operation: "transfer" | "discard" | "deposit" | "withdraw", pokemonId: number,
    items: { item: PokemonHeldItemModifier; quantity: number }[], targetId?: number): boolean {
    if (!this.canManageItems) return false;
    const action: PrivateInventoryAction = { kind: "manage-item", revision: this.rewardRevision, operation, pokemonId,
      ...(targetId === undefined ? {} : { targetId }),
      items: items.map(({ item, quantity }) => rewardItemSelection(this.seat, item, quantity, operation === "withdraw")) };
    return this.submitInventory(action);
  }

  submitInventory(action: PrivateInventoryAction): boolean {
    if (!this.canManageItems || !this.validAction(this.seat, action)) return false;
    const handler = globalScene.ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const bag = globalScene.ui.handlers[UiMode.BAG] as BagUiHandler;
    this.returnToManage = { pokemonId: action.pokemonId, mode: handler.getPartyUiMode(),
      ...(bag.active ? { bag: bag.getViewState() } : {}) };
    this.submit(action);
    return true;
  }

  private async openManageItems(state?: { pokemonId: number; mode: PartyUiMode; bag?: BagViewState }): Promise<void> {
    const token = this.presentation;
    const ui = globalScene.ui;
    const party = globalScene.getPlayerParty(this.seat);
    await ui.setModeWithoutClear(UiMode.PARTY, state?.mode ?? PartyUiMode.MODIFIER_TRANSFER, -1,
      () => this.showRewards(), PartyUiHandler.FilterItemMaxStacks, undefined, undefined, undefined, undefined,
      { playerIndex: this.seat });
    if (this.exiting || token !== this.presentation) return;
    const handler = ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const index = party.findIndex(p => p.id === state?.pokemonId);
    if (index >= 0) handler.setCursor(index);
    this.locked = false;
    if (state?.bag && index >= 0) await ui.setOverlayMode(UiMode.BAG, this.seat, party[index], () => {
      if (!this.exiting && token === this.presentation) handler.refreshManagedParty();
    }, state.bag);
  }

  confirmPartyAction(kind: "unsplice" | "release", pokemonId: number): boolean {
    if (!this.canEditParty || globalScene.ui.getMode() !== UiMode.PARTY) return false;
    const party = globalScene.getPlayerParty(this.seat);
    const pokemon = party.find(p => p.id === pokemonId);
    if (!pokemon) return false;
    const action = { kind, pokemonId, revision: this.local.revision };
    const ui = globalScene.ui;
    const handler = ui.handlers[UiMode.PARTY] as PartyUiHandler;
    const token = ++this.presentation;
    const alive = () => globalScene.phaseManager.getCurrentPhase() === this && this.canEditParty
      && token === this.presentation && action.revision === this.local.revision && handler.active;
    if (!this.validAction(this.seat, action)) {
      if (kind === "release") handler.showText(i18next.t("partyUiHandler:releaseInBattle"), null,
        () => { if (alive()) handler.showText("", 0); }, null, true);
      return true;
    }
    handler.showText(i18next.t(kind === "unsplice" ? "partyUiHandler:unspliceConfirmation" : "partyUiHandler:releaseConfirmation", {
      pokemonName: kind === "unsplice" ? pokemon.getName() : getPokemonNameWithAffix(pokemon, false),
      fusionName: pokemon.fusionSpecies?.name,
    }), 0, () => {
      if (!alive()) return;
      void ui.setOverlayMode(UiMode.CONFIRM, () => {
        if (!alive()) return;
        const index = party.indexOf(pokemon);
        const next = kind === "release" ? party[index + 1] ?? party[index - 1] : pokemon;
        this.returnToTeam = { pokemonId: next?.id ?? -1,
          ...(kind === "release" ? { message: handler.getReleaseMessage(getPokemonNameWithAffix(pokemon, false),
            handler.getReleaseMessageRoll(pokemon, index)) } : {}) };
        this.submit(action);
      }, () => {
        if (!alive()) return;
        void ui.revertMode().then(() => { if (alive()) handler.showText("", 0); });
      });
    });
    return true;
  }

  editTeamPokemon(action: Extract<PrivateRewardAction, { kind: "rename" | "set-evolution-paused" }>): boolean {
    if (!this.canEditTeam || !this.validAction(this.seat, action)) return false;
    const pokemon = globalScene.getPlayerParty(this.seat).find(p => p.id === action.pokemonId)!;
    this.returnToTeam = {
      pokemonId: pokemon.id,
      ...(action.kind === "set-evolution-paused"
        ? {
            message: i18next.t(
              action.paused ? "partyUiHandler:pausedEvolutions" : "partyUiHandler:unpausedEvolutions",
              {
                pokemonName: getPokemonNameWithAffix(pokemon, false),
              },
            ),
          }
        : {}),
    };
    this.submit(action);
    return true;
  }
  private get local(): Session {
    return this.sessions[this.seat];
  }

  private withOwner<T>(session: Session, action: () => T): T {
    const scene = globalScene;
    const previous = scene.activePlayerIndex;
    const rng = Phaser.Math.RND.state();
    const waveSeed = scene.waveSeed;
    const lock = scene.lockModifierTiers;
    const reroll = scene.reroll;
    try {
      scene.setActivePlayerIndex(session.owner);
      scene.lockModifierTiers = session.locked;
      Phaser.Math.RND.state(session.rng);
      scene.waveSeed = session.waveSeed;
      return action();
    } finally {
      session.rng = Phaser.Math.RND.state();
      session.waveSeed = scene.waveSeed;
      Phaser.Math.RND.state(rng);
      scene.waveSeed = waveSeed;
      scene.lockModifierTiers = lock;
      scene.reroll = reroll;
      scene.setActivePlayerIndex(previous);
    }
  }

  override start(): void {
    if (!this.sessions.length) {
      this.sessions = globalScene.getActivePlayerIndexes().map(owner => {
        const phase = new SelectModifierPhase(
          0,
          undefined,
          this.encounterRewards?.settings[owner]
            ?? (this.shopOnly || this.encounterRewards
              ? { fillRemaining: false, rerollMultiplier: -1, allowBonusRewards: false }
              : this.initialRewardSettings),
          false,
          owner,
        );
        const session: Session = {
          owner,
          phase,
          view: { options: [], alph: [], tokens: [] },
          rng: Phaser.Math.RND.state(),
          waveSeed: globalScene.waveSeed,
          rerolls: 0,
          locked: globalScene.lockModifierTiers,
          revision: 0,
          done: !!this.encounterRewards && !this.encounterRewards.settings[owner],
          progression: [],
        };
        session.view = this.withOwner(session, () => phase.prepareRewardOptions());
        return session;
      });
    }
    if (!canUsePrivateRewards(!!this.encounterRewards)) {
      this.fallback();
      return;
    }
    const scene = globalScene;
    scene.waitForSharedInput();
    applyWindowAppearance(this.observing ? 4 : this.seat + 1);
    scene.ui.setMode(UiMode.MESSAGE);
    scene.ui.showText("Waiting for the other reward screens...", 0);
    const key = "reward:" + JSON.stringify([scene.waveSeed, scene.currentBattle.waveIndex, this.attempt,
      ...(this.encounterRewards ? [this.encounterRewards.key] : [])]);
    scene.uiInputs.openPrivateRewards(key, {
      ready: () => {
        if (!this.exiting) {
          this.locked = this.observing || (this.local.done && !this.local.progression.length);
          void this.showRewards();
        }
      },
      review: (owner, action) => ({ accepted: this.validAction(owner, action), digest: this.digest() }),
      apply: async (owner, action) => {
        await this.applyAction(owner as PlayerIndex, action);
        this.pruneTrades();
        return {
          terminal: !!this.transition || this.sessions.every(s => s.done && !s.progression.length && !s.trade),
          digest: this.digest(),
        };
      },
      result: (owner, accepted, terminal) => {
        if (terminal) {
          void this.finish();
          return;
        }
        if (this.observing) {
          if (owner === -1) {
            this.pending = false;
            void this.showRewards();
          }
          return;
        }
        if (owner === this.seat) {
          this.pending = false;
          this.locked = this.local.done && !this.local.progression.length;
          if (!accepted) {
            if (this.returnToTeam) delete this.returnToTeam.message;
            scene.ui.playError();
            this.rejectionNotice = i18next.t("partyUiHandler:anyEffect");
          }
          void this.showRewards();
        } else if (!this.pending && this.tradeRefreshNeeded && this.tradeViewId) {
          void this.refreshClosedTrade();
        } else if (this.hasIncomingTradeAtRest()) {
          void this.showRewards();
        }
      },
      error: reason => {
        this.presentation++;
        this.locked = true;
        scene.ui.getMessageHandler().dismissLevelUpStats();
        console.warn(
          "Private reward state at interruption",
          JSON.stringify({
            seat: this.seat,
            key,
            reason,
            snapshot: this.snapshot(),
          }),
        );
        void scene.ui.setMode(UiMode.MESSAGE).then(() => {
          this.clearLocalSubmenus();
          scene.ui.showText(`Reward sync interrupted.\n${reason || "Leave the lobby and resume together."}`, 0);
        });
      },
    });
  }

  private digest(): string {
    return rewardDigest(this.snapshot());
  }

  private snapshot() {
    const scene = globalScene;
    return this.sessions.map(s => ({
      owner: s.owner,
      revision: s.revision,
      done: s.done,
      rng: s.rng,
      waveSeed: s.waveSeed,
      rerolls: s.rerolls,
      locked: s.locked,
      ...(this.tradeEnabled ? { trade: s.trade ?? null,
        tradePokemon: scene.getPlayerParty(s.owner).map(p => rewardTradePokemonKey(s.owner, p.id)) } : {}),
      ...(this.alphDowsingEnabled ? { alph: {
        offers: s.view.alph.map(o => o.character),
        tiles: ALPH_TILE_CHARACTERS.map(c => getAlphTileCount(scene.getPlayerAlphTiles(s.owner), c)),
        helpers: scene.getPlayerAlphLegendaryHelpersUsed(s.owner),
        pokemon: scene.getPlayerParty(s.owner).map(p => [p.id, p.customPokemonData, p.fusionCustomPokemonData]),
      } } : {}),
      ...(this.inventoryEnabled ? { inventory: [...scene.getPlayerModifiers(s.owner), ...scene.getPlayerBag(s.owner)]
        .filter((item): item is PokemonHeldItemModifier => item instanceof PokemonHeldItemModifier).map(rewardItemKey) } : {}),
      ...(this.fusionEnabled || this.partyActionsEnabled ? { fusion: scene.getPlayerParty(s.owner).map(p => [
        p.id, p.fusionOptions, p.fusionShiny, p.fusionVariant, p.fusionGender, p.fusionLuck,
        p.fusionTeraType, p.fusionCustomPokemonData,
      ]) } : {}),
      ...(this.formsEnabled
        ? { forms: scene.getPlayerParty(s.owner).map(p => [p.id, p.gender, p.fusionGender,
            p.isTerastallized, p.teraType, p.stellarTypesBoosted, p.pendingFormMoveLearn]) }
        : {}),
      ...(globalScene.uiInputs.privateRewardPenPalFormsEnabled
        ? { penPals: scene.getPlayerParty(s.owner).map(p => [p.id, p.penPal, p.penPalMewNoDex, p.customPokemonData]) }
        : {}),
      ...(this.itemsEnabled
        ? { itemEffects: scene.getPlayerParty(s.owner).map(p => [
            p.id, p.getNature(), p.teraType, scene.getPlayerGameData(s.owner).getPokemonContestStats(p),
          ]) }
        : {}),
      ...(this.teamEditEnabled
        ? {
            team: scene.getPlayerParty(s.owner).map(p => [p.id, p.nickname ?? "", p.pauseEvolutions]),
          }
        : {}),
      ...(scene.uiInputs.privateRewardMoveEditEnabled
        ? { moves: scene.getPlayerParty(s.owner).map(p => [p.id, moveEditKey(p)]) } : {}),
      ...(this.progressionEnabled
        ? {
            progression: rewardProgressionSnapshot(s.progression),
            growth: scene
              .getPlayerParty(s.owner)
              .map(p => [
                p.id,
                p.level,
                p.exp,
                p.friendship,
                p.pauseEvolutions,
                p.abilityIndex,
                p.fusionSpecies?.speciesId,
                p.fusionFormIndex,
                p.fusionAbilityIndex,
                p.stats,
                p.ivs,
                p.usedTMs ?? [],
              ]),
          }
        : {}),
      options: s.view.options.map(o => ({
        id: o.type.id,
        icon: o.type.iconImage,
        tier: o.type.tier,
        upgrade: o.upgradeCount,
        args:
          "getPregenArgs" in o.type ? (o.type as ModifierType & { getPregenArgs(): unknown[] }).getPregenArgs() : [],
      })),
      money: scene.getPlayerMoney(s.owner),
      balls: scene.getPlayerPokeballCounts(s.owner),
      medicines: scene.getPlayerBagMedicines(s.owner),
      tms: scene.getPlayerBagTms(s.owner),
      items: [...scene.getPlayerModifiers(s.owner), ...scene.getPlayerBag(s.owner)].map(m => [
        m.type.id,
        m.getArgs(),
        m.stackCount,
      ]),
      party: scene
        .getPlayerParty(s.owner)
        .map(p => [
          p.id,
          p.species.speciesId,
          p.formIndex,
          p.shiny,
          p.variant,
          p.hp,
          p.status,
          p.getMoveset().map(m => [m.moveId, m.ppUsed, m.ppUp]),
        ]),
    }));
  }

  private shop(owner: PlayerIndex): ModifierTypeOption[] {
    const cost = new NumberHolder(globalScene.getWaveMoneyAmount(1));
    globalScene.applyModifierForPlayer(HealShopCostModifier, owner, cost);
    return globalScene.gameMode.getShopStatus()
      ? getPlayerShopModifierTypeOptionsForWave(globalScene.currentBattle.waveIndex, cost.value)
      : [];
  }

  private option(owner: PlayerIndex, action: PrivateRewardAction): { type: ModifierType; cost: number } | undefined {
    if (action.kind !== "pick" && action.kind !== "buy") return;
    const entry = (action.kind === "pick" ? this.sessions[owner].view.options : this.shop(owner))[action.option];
    return entry && { type: entry.type, cost: action.kind === "pick" ? -1 : entry.cost };
  }

  private simple(modifier: Modifier): boolean {
    if (modifier instanceof PersistentModifier)
      return !(modifier instanceof PokemonFormChangeItemModifier) || this.formsEnabled;
    return (
      modifier instanceof AddPokeballModifier
      || modifier instanceof AddVoucherModifier
      || modifier instanceof MoneyRewardModifier
      || modifier instanceof PokemonHpRestoreModifier
      || modifier instanceof PokemonStatusHealModifier
      || modifier instanceof PokemonPpRestoreModifier
      || modifier instanceof PokemonAllMovePpRestoreModifier
      || modifier instanceof PokemonPpUpModifier
      || (this.itemsEnabled && (modifier instanceof PokemonNatureChangeModifier
        || modifier instanceof PokeblockModifier || modifier instanceof TerastallizeModifier
        || modifier instanceof RememberMoveModifier || modifier instanceof EvolutionItemModifier))
      || (this.progressionEnabled
        && (modifier instanceof PokemonLevelIncrementModifier || modifier instanceof TmModifier))
    );
  }

  private makeModifier(type: ModifierType, pokemon?: PlayerPokemon, moveIndex?: number): Modifier | null {
    if (
      type instanceof FusePokemonModifierType
    )
      return null;
    if (type instanceof RememberMoveModifierType) return type.newModifier(pokemon, moveIndex ?? 0);
    return type instanceof PokemonMoveModifierType
      ? type.newModifier(pokemon, moveIndex)
      : type instanceof PokemonModifierType
        ? type.newModifier(pokemon)
        : type.newModifier();
  }

  private validAction(owner: number, action: PrivateRewardAction): boolean {
    if (owner === -1) return globalScene.twoPlayerEnemyPlayerMode && globalScene.uiInputs.privateMenuObserversEnabled
      && action.kind === "pause" && action.revision === 0 && !this.transition;
    const session = this.sessions[owner];
    if (!session || session.revision !== action.revision || this.transition) return false;
    if (action.kind === "pause" || action.kind === "handoff") return true;
    if (action.kind === "trade-cancel") return this.tradeEnabled && session.trade?.id === action.offerId;
    if (action.kind === "trade-answer") {
      const offer = this.findTrade(action.offerId);
      return this.tradeEnabled && typeof action.accept === "boolean" && !!offer && offer.target === owner
        && !session.progression.length && (!action.accept || validRewardTrade(offer));
    }
    if (session.trade) return false;
    if (action.kind === "progress" || action.kind === "learn" || action.kind === "evolve") {
      const step = session.progression[0];
      if (step?.kind === "move" && step.tm === "bag" && action.kind === "learn" && action.moveIndex !== 4
        && !globalScene.getPlayerBagTms(session.owner).some(tm => tm.moveId === step.moveId && tm.quantity > 0)) return false;
      if (action.kind === "learn" && action.moveIndex !== 4 && step?.kind === "move" && step.memory
        && step.memory.cost >= 0 && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE
        && globalScene.getPlayerMoney(session.owner) < step.memory.cost) return false;
      return (
        this.progressionEnabled
        && validRewardProgression(
          session.progression[0],
          globalScene.getPlayerParty(session.owner).find(p => p.id === action.pokemonId),
          action,
        )
      );
    }
    if (session.progression.length) return false;
    if (session.done) return false;
    if (action.kind === "trade-offer") {
      if (!this.tradeEnabled || !this.sessions[action.targetOwner] || action.targetOwner === owner
        || this.sessions.some(s => s.trade && [s.trade.source, s.trade.target].some(p => p === owner || p === action.targetOwner))) return false;
      return validRewardTrade({ id: `${owner}:${action.revision}`, source: session.owner,
        target: action.targetOwner as PlayerIndex, pokemonId: action.pokemonId, targetId: action.targetId,
        pokemonKey: action.pokemonKey, targetKey: action.targetKey });
    }
    if (action.kind === "alph-tile") {
      const option = session.view.alph[action.option];
      return this.alphDowsingEnabled && Number.isSafeInteger(action.option) && !!option
        && getAlphTileCount(globalScene.getPlayerAlphTiles(session.owner), option.character) < ALPH_MAX_TILE_COUNT;
    }
    if (action.kind === "alph-spell") return this.alphDowsingEnabled && !!resolveRewardAlphSpell(session.owner, action);
    if (action.kind === "dowsing") {
      return this.alphDowsingEnabled && DOWSING_GROUPS.includes(action.group)
        && !!globalScene.findModifierForPlayer(m => m instanceof DowsingMachineModifier, session.owner)
        && (action.item === undefined || getDowsingItemOptions(globalScene.getPlayerParty(session.owner), action.group)
          .some(o => o.item === action.item && o.available));
    }
    if (action.kind === "manage-item" || action.kind === "bag-medicine" || action.kind === "bag-tm")
      return this.inventoryEnabled && validInventoryAction(session.owner, action);
    if (action.kind === "unsplice" || action.kind === "release") {
      if (!this.partyActionsEnabled) return false;
      const party = globalScene.getPlayerParty(session.owner);
      const index = party.findIndex(p => p.id === action.pokemonId);
      if (index < 0) return false;
      return action.kind === "unsplice" ? party[index].isFusion()
        : (index >= globalScene.getPlayerActiveSlotCount(session.owner) || !party[index].isAllowedInBattle())
          && canReleaseSoulLinkPokemon(party[index]);
    }
    if (action.kind === "set-form-item" || action.kind === "select-form" || action.kind === "select-z-crystal" || action.kind === "pen-pal-form") {
      if (!this.formsEnabled) return false;
      const pokemon = globalScene.getPlayerParty(session.owner).find(p => p.id === action.pokemonId);
      if (!pokemon) return false;
      if (action.kind === "pen-pal-form") {
        return globalScene.uiInputs.privateRewardPenPalFormsEnabled && typeof action.reveal === "boolean"
          && (action.reveal ? canRevealPenPalMew(pokemon) : canTransformPenPalMew(pokemon));
      }
      if (action.kind === "set-form-item") {
        return typeof action.active === "boolean" && getToggleableFormItems(pokemon)
          .some(m => m.formChangeItem === action.item && m.active !== action.active);
      }
      if (action.kind === "select-form") {
        return Number.isSafeInteger(action.formIndex) && !!getFormSelectionChange(pokemon, action.item, action.formIndex);
      }
      return pokemon.getHeldItems().some(m => m instanceof ZCrystalModifier && m.zCrystal === action.crystal);
    }
    if (action.kind === "swap-moves" || action.kind === "delete-move") {
      return this.teamEditEnabled && globalScene.uiInputs.privateRewardMoveEditEnabled
        && validMoveEdit(globalScene.getPlayerParty(session.owner).find(p => p.id === action.pokemonId), action, true);
    }
    if (action.kind === "rename" || action.kind === "set-evolution-paused") {
      if (!this.teamEditEnabled) return false;
      const pokemon = globalScene.getPlayerParty(session.owner).find(p => p.id === action.pokemonId);
      if (!pokemon) return false;
      if (action.kind === "rename") return validRewardNickname(action.nickname);
      return (
        typeof action.paused === "boolean"
        && (speciesDataRegistry.hasEvolutions(pokemon.species.speciesId)
          || !!(pokemon.fusionSpecies && speciesDataRegistry.hasEvolutions(pokemon.fusionSpecies.speciesId)))
      );
    }
    if (action.kind === "skip") return true;
    if (action.kind === "lock")
      return !!globalScene.findModifierForPlayer(m => m instanceof LockModifierTiersModifier, session.owner);
    if (action.kind === "reroll") {
      const cost = session.phase.getRerollCost(session.locked);
      return !this.shopOnly && cost >= 0 && globalScene.getPlayerMoney(session.owner) >= cost;
    }
    if (action.kind !== "pick" && action.kind !== "buy") return false;
    const option = this.option(session.owner, action);
    if (!option) return false;
    if (
      option.cost >= 0
      && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE
      && globalScene.getPlayerMoney(session.owner) < option.cost
    )
      return false;
    const { type } = option;
    if (type instanceof PartnerPokemonReviveModifierType) {
      if (!this.inventoryEnabled || action.targetOwner === undefined || action.targetOwner === owner
        || !globalScene.getActivePlayerIndexes().includes(action.targetOwner as PlayerIndex)
        || action.bag || action.moveIndex !== undefined || action.rememberMoveId !== undefined || action.fusion) return false;
      const pokemon = globalScene.getPlayerParty(action.targetOwner as PlayerIndex).find(p => p.id === action.pokemonId);
      return !!pokemon && !type.selectFilter?.(pokemon);
    }
    if (action.targetOwner !== undefined) return false;
    if (type instanceof FusePokemonModifierType) {
      if (!this.fusionEnabled || !action.fusion || action.bag || action.moveIndex !== undefined || action.rememberMoveId !== undefined) return false;
      const party = globalScene.getPlayerParty(session.owner);
      const body = party.find(p => p.id === action.pokemonId);
      const donor = party.find(p => p.id === action.fusion!.donorId);
      return !!body && !!donor && body !== donor && !type.selectFilter?.(body) && !type.selectFilter?.(donor)
        && validRewardFusion(body, donor, action.fusion.choices);
    }
    if (action.fusion !== undefined) return false;
    if (action.rememberMoveId !== undefined && (!(type instanceof RememberMoveModifierType)
      || !this.itemsEnabled || action.bag || action.moveIndex !== undefined)) return false;
    if (action.bag) {
      if (!(type instanceof PokemonModifierType) || !canBagRewardType(type, session.owner)) return false;
      const sample = globalScene.getPlayerParty(session.owner)[0];
      const modifier = sample && this.makeModifier(type, sample, 0);
      return (
        !!modifier
        && (!isCooldownHeldItem(modifier)
          || globalScene.canReceiveCooldownHeldItem(getCooldownHeldItemId(modifier), session.owner))
        && (!isDestinyKnot(modifier) || canStoreThread(session.owner, modifier.color))
      );
    }
    const pokemon = globalScene.getPlayerParty(session.owner).find(p => p.id === action.pokemonId);
    if (type instanceof PokemonModifierType && (!pokemon || type.selectFilter?.(pokemon))) return false;
    if (type instanceof RememberMoveModifierType && (!this.itemsEnabled || !pokemon
      || !Number.isSafeInteger(action.rememberMoveId)
      || !pokemon.getLearnableLevelMoves().some(([, moveId]) => moveId === action.rememberMoveId))) return false;
    if (
      type instanceof PokemonMoveModifierType
      && (!pokemon
        || action.moveIndex === undefined
        || !pokemon.getMoveset()[action.moveIndex]
        || type.moveSelectFilter?.(pokemon.getMoveset()[action.moveIndex]))
    )
      return false;
    const modifier = this.makeModifier(type, pokemon, action.moveIndex);
    if (!modifier || !this.simple(modifier)) return false;
    if (modifier instanceof PokemonHpRestoreModifier && modifier.fainted
      && !globalScene.getPlayerParty(session.owner).some(p => p.hp === 0 && modifier.shouldApply(p, 1))) return false;
    if (modifier instanceof EvolutionItemModifier && (!pokemon || !modifier.getEvolution(pokemon))) return false;
    if (modifier instanceof PersistentModifier) {
      const existing = globalScene.getPlayerModifiers(session.owner).find(m => modifier.match(m));
      if ((existing?.getStackCount() ?? 0) + modifier.stackCount > modifier.getMaxStackCount()) return false;
    }
    if (
      isCooldownHeldItem(modifier)
      && !globalScene.canReceiveCooldownHeldItem(getCooldownHeldItemId(modifier), session.owner)
    )
      return false;
    return !isDestinyKnot(modifier) || (!!pokemon && canReceiveThread(pokemon, modifier.color));
  }

  private async applyAction(owner: PlayerIndex | -1, action: PrivateRewardAction): Promise<void> {
    const session = this.sessions[owner];
    if (!this.validAction(owner, action)) throw new Error("Reward eligibility changed before commit");
    if (owner === -1) {
      for (const other of this.sessions) delete other.trade;
      this.transition = "pause";
      this.transitionOwner = "ep";
      return;
    }
    if (action.kind === "trade-answer" || action.kind === "trade-cancel") {
      const offer = this.findTrade(action.offerId)!;
      if (action.kind === "trade-answer" && action.accept) {
        if (!this.withOwner(this.sessions[offer.source], () =>
          swapPlayerPokemon(offer.source, offer.pokemonId, offer.target, offer.targetId))) throw new Error("Validated trade could not be applied");
        this.sessions[offer.source].revision++;
        this.closeTrade(offer, "Trade completed.");
        session.revision++;
        await globalScene.updatePartyForModifiers(globalScene.getPlayerParty(offer.source), true);
        await globalScene.updatePartyForModifiers(globalScene.getPlayerParty(offer.target), true);
      } else {
        this.closeTrade(offer, action.kind === "trade-cancel" ? "Trade offer withdrawn." : "Trade offer declined.");
        session.revision++;
      }
      return;
    }
    if (action.kind === "unsplice" || action.kind === "release") {
      const party = globalScene.getPlayerParty(owner);
      const index = party.findIndex(p => p.id === action.pokemonId);
      const pokemon = party[index];
      const fusionName = pokemon.getName();
      // Ownership and RNG are restored before awaiting visual updates.
      await this.withOwner(session, () => {
        if (action.kind === "unsplice") return pokemon.unfuse();
        const cleanup = globalScene.removePartyMemberModifiers(index, owner, true);
        party.splice(index, 1);
        pokemon.destroy();
        return cleanup;
      });
      if (owner === this.seat && this.returnToTeam && action.kind === "unsplice") {
        this.returnToTeam.message = i18next.t("partyUiHandler:wasReverted", {
          fusionName, pokemonName: pokemon.getName(false),
        });
      }
      session.revision++;
      await globalScene.updatePartyForModifiers(party, true);
      return;
    }
    if (action.kind === "progress" || action.kind === "learn" || action.kind === "evolve") {
      const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!;
      const step = session.progression[0];
      if (step.kind === "move" && step.tm === "bag" && action.kind === "learn" && action.moveIndex !== 4) {
        const tms = globalScene.getPlayerBagTms(owner);
        const tm = tms.find(tm => tm.moveId === step.moveId)!;
        if (--tm.quantity === 0) tms.splice(tms.indexOf(tm), 1);
      }
      // A mushroom purchase is charged only after successful learning, including after a shared-menu handoff.
      if (step.kind === "move" && step.memory && action.kind === "learn" && action.moveIndex !== 4) {
        if (step.memory.cost >= 0 && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE) {
          globalScene.setPlayerMoney(globalScene.getPlayerMoney(owner) - step.memory.cost, owner);
        }
        if (step.memory.kind === "pick") session.done = true;
      }
      await applyRewardProgression(session.progression, pokemon, action, fn => this.withOwner(session, fn));
      // A cancelled TM returns to the same offers, just like the sequential menu.
      if (step.kind === "move" && step.tm === "pick" && action.kind === "learn" && action.moveIndex !== 4) {
        session.done = true;
      }
      session.revision++;
      await globalScene.updatePartyForModifiers(globalScene.getPlayerParty(owner), true);
      return;
    }
    this.withOwner(session, () => {
      switch (action.kind) {
        case "trade-offer":
          session.trade = { id: `${owner}:${action.revision}`, source: owner, target: action.targetOwner as PlayerIndex,
            pokemonId: action.pokemonId, targetId: action.targetId, pokemonKey: action.pokemonKey, targetKey: action.targetKey };
          break;
        case "alph-tile": {
          const tile = session.view.alph[action.option].character;
          if (!session.phase.collectAlphTileReward(action.option)) throw new Error("Validated Alph tile could not be collected");
          session.view.alph = [];
          if (owner === this.seat) audioManager.playSound("se/buy");
          const pokemon = globalScene.getPlayerParty(owner)[0];
          if (pokemon) session.progression.push({ kind: "message", pokemonId: pokemon.id,
            text: i18next.t("modifierSelectUiHandler:alphTileGain", { tile: getAlphTileDisplayCharacter(tile) }) });
          break;
        }
        case "alph-spell":
          applyRewardAlphSpell(owner, action, session.progression);
          break;
        case "dowsing": {
          const machine = globalScene.findModifierForPlayer(m => m instanceof DowsingMachineModifier, owner) as DowsingMachineModifier;
          if (action.item === undefined) delete machine.preferences[action.group];
          else machine.preferences[action.group] = action.item;
          break;
        }
        case "bag-tm":
          session.progression.push({ kind: "move", pokemonId: action.pokemonId, moveId: action.moveId, tm: "bag" });
          break;
        case "manage-item":
        case "bag-medicine":
          if (!applyInventoryAction(owner, action)) throw new Error("Validated inventory action could not be applied");
          break;
        case "set-form-item": {
          const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!;
          const item = getToggleableFormItems(pokemon).find(m => m.formChangeItem === action.item)!;
          if (action.active && item instanceof PartnerCapModifier) item.originalForm = PartnerCapModifier.getUncappedForm(pokemon);
          item.active = action.active;
          item.apply(pokemon, action.active, formChange => session.progression.push({ kind: "form", pokemonId: pokemon.id, formChange }));
          break;
        }
        case "select-form": {
          const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!;
          session.progression.push({ kind: "form", pokemonId: pokemon.id,
            formChange: getFormSelectionChange(pokemon, action.item, action.formIndex)! });
          break;
        }
        case "pen-pal-form":
          session.progression.push({ kind: "pen-pal", pokemonId: action.pokemonId, reveal: action.reveal });
          break;
        case "select-z-crystal":
          for (const item of globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!.getHeldItems()) {
            if (item instanceof ZCrystalModifier) item.active = item.zCrystal === action.crystal;
          }
          break;
        case "swap-moves":
        case "delete-move":
          applyMoveEdit(globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!, action);
          break;
        case "rename": {
          const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!;
          pokemon.nickname = action.nickname;
          pokemon.updateInfo();
          break;
        }
        case "set-evolution-paused":
          globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId)!.pauseEvolutions = action.paused;
          break;
        case "handoff":
        case "pause":
          for (const other of this.sessions) delete other.trade;
          this.transition = action.kind;
          this.transitionOwner = owner;
          break;
        case "skip":
          session.done = true;
          break;
        case "lock":
          session.locked = !session.locked;
          break;
        case "reroll": {
          const cost = session.phase.getRerollCost(session.locked);
          if (!activeOverrides.WAIVE_ROLL_FEE_OVERRIDE)
            globalScene.setPlayerMoney(globalScene.getPlayerMoney(owner) - cost, owner);
          session.phase = new SelectModifierPhase(
            ++session.rerolls,
            session.view.options.map(o => o.type.tier!) as ModifierTier[],
            this.encounterRewards?.settings[owner],
            false,
            owner,
          );
          session.view = session.phase.prepareRewardOptions();
          break;
        }
        case "pick":
        case "buy": {
          const { type, cost } = this.option(owner, action)!;
          if (type instanceof PartnerPokemonReviveModifierType) {
            const targetOwner = action.targetOwner as PlayerIndex;
            const target = globalScene.getPlayerParty(targetOwner).find(p => p.id === action.pokemonId)!;
            if (!globalScene.addModifier(type.newModifier(target), false, false, false, true, cost, targetOwner))
              throw new Error("Validated partner revive could not be applied");
            globalScene.dismissEonFluteGuestIfOwnerRevived(targetOwner);
            if (cost >= 0 && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE)
              globalScene.setPlayerMoney(globalScene.getPlayerMoney(owner) - cost, owner);
            if (action.kind === "pick") session.done = true;
            break;
          }
          const pokemon = globalScene.getPlayerParty(owner).find(p => p.id === action.pokemonId);
          if (type instanceof FusePokemonModifierType) {
            const donor = globalScene.getPlayerParty(owner).find(p => p.id === action.fusion!.donorId)!;
            pokemon!.fuse(donor, new FusionOptions(action.fusion!.choices), moveId => {
              session.progression.push({ kind: "move", pokemonId: pokemon!.id, moveId });
            });
            if (cost >= 0 && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE)
              globalScene.setPlayerMoney(globalScene.getPlayerMoney(owner) - cost, owner);
            if (action.kind === "pick") session.done = true;
            break;
          }
          const modifier = action.bag ? null : this.makeModifier(type, pokemon, action.moveIndex);
          const applied = action.bag
            ? storeRewardInBag(owner, type as PokemonModifierType)
            : modifier instanceof PokemonLevelIncrementModifier
              ? this.applyCandy(session, modifier)
              : modifier instanceof TmModifier
                ? !!session.progression.push({
                    kind: "move",
                    pokemonId: pokemon!.id,
                    moveId: modifier.type.moveId,
                    tm: action.kind,
                  })
                : modifier instanceof RememberMoveModifier
                  ? !!session.progression.push({
                      kind: "move", pokemonId: pokemon!.id, moveId: action.rememberMoveId!,
                      memory: { kind: action.kind, cost },
                    })
                  : modifier instanceof EvolutionItemModifier
                    ? !!session.progression.push({
                        kind: "evolution", pokemonId: pokemon!.id,
                        evolution: modifier.getEvolution(pokemon!)!, lastLevel: pokemon!.level - 1,
                      })
                    : globalScene.addModifier(modifier, false, false, false, true, cost, owner,
                        this.formsEnabled && pokemon
                          ? formChange => session.progression.push({ kind: "form", pokemonId: pokemon.id, formChange })
                          : undefined);
          if (!applied) throw new Error("Validated reward could not be applied");
          if (cost >= 0 && !(modifier instanceof RememberMoveModifier) && !activeOverrides.WAIVE_ROLL_FEE_OVERRIDE)
            globalScene.setPlayerMoney(globalScene.getPlayerMoney(owner) - cost, owner);
          if (action.kind === "pick" && !(modifier instanceof TmModifier) && !(modifier instanceof RememberMoveModifier)) session.done = true;
          globalScene.dismissEonFluteGuestIfOwnerRevived(owner);
          break;
        }
      }
      session.revision++;
    });
    await globalScene.updatePartyForModifiers(globalScene.getPlayerParty(owner), true);
    if ((action.kind === "pick" || action.kind === "buy") && action.targetOwner !== undefined) {
      await globalScene.updatePartyForModifiers(globalScene.getPlayerParty(action.targetOwner as PlayerIndex), true);
      (globalScene.ui.handlers[UiMode.PARTY] as PartyUiHandler).refreshManagedParty();
    }
  }

  private applyCandy(session: Session, modifier: PokemonLevelIncrementModifier): boolean {
    const targets = globalScene.getPlayerParty(session.owner).filter(p => modifier.shouldApply(p));
    for (const pokemon of targets) {
      modifier.apply(pokemon, undefined, (p, lastLevel) =>
        queueRewardLevelUp(session.progression, p, lastLevel, session.owner),
      );
    }
    return targets.length > 0;
  }

  requestPause(): void {
    if (this.observing) this.submit({ kind: "pause", revision: 0 });
    else if (!this.locked || this.local.done) this.submit({ kind: "pause", revision: this.local.revision });
  }

  private submit(action: PrivateRewardAction): void {
    if (this.exiting || this.pausing || this.pending) return;
    if (this.observing && action.kind !== "pause") return;
    if ((action.kind === "pick" || action.kind === "buy") && !this.validAction(this.seat, action)) {
      globalScene.ui.playError();
      this.rejectionNotice = i18next.t("partyUiHandler:anyEffect");
      void this.showRewards();
      return;
    }
    this.pending = true;
    this.locked = true;
    this.presentation++;
    const ui = globalScene.ui;
    // Keep the revealed offers behind local submenus, as the sequential reward menu does.
    const waiting =
      ui.getMode() === UiMode.MODIFIER_SELECT && action.kind !== "reroll"
        ? ui.setModeWithoutClear(UiMode.MESSAGE)
        : ui.setMode(UiMode.MESSAGE);
    void waiting.then(() => {
      if (this.exiting) return;
      this.clearLocalSubmenus();
      globalScene.ui.showText("Confirming reward choice...", 0);
      globalScene.uiInputs.submitPrivateReward(action);
    });
  }

  private async showRewards(): Promise<void> {
    if (this.exiting) return;
    const presentation = ++this.presentation;
    this.tradeViewId = undefined;
    this.tradeRefreshNeeded = false;
    this.locked = true;
    const { ui } = globalScene;
    applyWindowAppearance(this.observing ? 4 : this.seat + 1);
    await ui.setMode(UiMode.MESSAGE);
    if (this.exiting || presentation !== this.presentation) return;
    this.clearLocalSubmenus();
    if (this.observing) {
      ui.showText("Waiting for the players to finish their rewards...", 0);
      return;
    }
    const step = this.local.progression[0];
    if (step) {
      if (ui.handlers[UiMode.MODIFIER_SELECT].active) ui.handlers[UiMode.MODIFIER_SELECT].clear();
      const pokemon = globalScene.getPlayerParty(this.seat).find(p => p.id === step.pokemonId)!;
      this.locked = false;
      await showPrivateRewardProgression(
        step,
        pokemon,
        this.seat,
        this.local.revision,
        () => !this.exiting && !this.pending && presentation === this.presentation,
        action => this.submit(action),
      );
      return;
    }
    if (this.rejectionNotice || this.tradeNotice) {
      const notice = (this.rejectionNotice ?? this.tradeNotice)!;
      if (this.rejectionNotice) this.rejectionNotice = undefined;
      else this.tradeNotice = undefined;
      this.locked = false;
      ui.showText(notice, 0, () => {
        if (!this.exiting && !this.pending && presentation === this.presentation) void this.showRewards();
      }, undefined, true);
      return;
    }
    const trade = this.sessions.find(s => s.trade && (s.trade.source === this.seat || s.trade.target === this.seat))?.trade;
    if (trade) {
      this.locked = false;
      await this.showTradeOffer(trade);
      return;
    }
    if (this.local.done) {
      if (ui.handlers[UiMode.MODIFIER_SELECT].active) ui.handlers[UiMode.MODIFIER_SELECT].clear();
      ui.showText("Rewards complete. Waiting for the other players...", 0);
      return;
    }
    if (this.returnToManage) {
      const state = this.returnToManage;
      this.returnToManage = undefined;
      await this.openManageItems(state);
      return;
    }
    if (this.returnToAlph) {
      this.returnToAlph = false;
      this.locked = false;
      await this.openAlphWall();
      return;
    }
    if (this.returnToDowsing) {
      const group = this.returnToDowsing;
      this.returnToDowsing = undefined;
      this.locked = false;
      this.openDowsing(group);
      return;
    }
    if (this.returnToTeam) {
      const { pokemonId, message, moveCursor } = this.returnToTeam;
      this.returnToTeam = undefined;
      if (globalScene.getPlayerParty(this.seat).length) {
        await this.inspectParty();
        if (this.exiting || presentation !== this.presentation) return;
        const handler = ui.getHandler() as PartyUiHandler;
        const index = globalScene.getPlayerParty(this.seat).findIndex(p => p.id === pokemonId);
        if (index >= 0) handler.setCursor(index);
        this.locked = false;
        if (index >= 0 && moveCursor !== undefined) {
          await ui.setModeWithoutClear(UiMode.SUMMARY, globalScene.getPlayerParty(this.seat)[index], SummaryUiMode.READ_ONLY, 2, undefined, true);
          if (this.exiting || presentation !== this.presentation) return;
          (ui.getHandler() as SummaryUiHandler).refreshPrivateMoves(moveCursor);
        }
        if (message) handler.showText(message, undefined, () => {
          if (!this.exiting && presentation === this.presentation) handler.showText("", 0);
        }, undefined, true);
        return;
      }
    }
    const handler = ui.handlers[UiMode.MODIFIER_SELECT] as ModifierSelectUiHandler;
    if (handler.active) {
      handler.setRerollCost(this.local.phase.getRerollCost(this.local.locked));
      handler.updateCostText();
      handler.updateLockRaritiesText();
    }
    ui.clearText();
    await ui.setMode(
      UiMode.MODIFIER_SELECT,
      true,
      this.local.view.options,
      (row: number, cursor: number) => this.select(row, cursor),
      this.local.phase.getRerollCost(this.local.locked),
      getTradePartners(this.seat).length > 0,
      this.seat,
      this.local.view.alph,
      [],
    );
    if (!this.exiting && presentation === this.presentation) {
      this.locked = false;
      if (this.hasIncomingTradeAtRest()) void this.showRewards();
    }
  }

  private clearLocalSubmenus(): void {
    const ui = globalScene.ui;
    for (const mode of [UiMode.RENAME_POKEMON, UiMode.PARTY, UiMode.BAG, UiMode.ALPH_WALL, UiMode.SUMMARY, UiMode.FUSION_SUMMARY, UiMode.CONFIRM, UiMode.OPTION_SELECT]) {
      if (ui.handlers[mode].active) ui.handlers[mode].clear();
    }
    this.clearProgressionView();
    ui.resetModeChain();
  }

  private clearProgressionView(): void {
    const ui = globalScene.ui;
    ui.getMessageHandler().dismissLevelUpStats();
    if (ui.handlers[UiMode.EVOLUTION_SCENE].active) ui.handlers[UiMode.EVOLUTION_SCENE].clear();
  }

  private handoff(): void {
    if (this.exiting || this.pending) return;
    const presentation = ++this.presentation;
    this.locked = true;
    const ui = globalScene.ui;
    // Party is a full-screen view, not a background for the confirmation dialog.
    const closing =
      ui.getMode() === UiMode.MODIFIER_SELECT ? ui.setModeWithoutClear(UiMode.MESSAGE) : ui.setMode(UiMode.MESSAGE);
    void closing.then(async () => {
      const alive = () => !this.exiting && !this.pending && presentation === this.presentation;
      if (!alive()) return;
      this.clearLocalSubmenus();
      ui.showText("Continue rewards in shared menus? Completed purchases and choices will be kept.", 0);
      await ui.setModeWithoutClear(
        UiMode.CONFIRM,
        () => {
          if (alive()) this.submit({ kind: "handoff", revision: this.local.revision });
        },
        () => {
          if (alive()) void this.showRewards();
        },
      );
      if (alive()) this.locked = false;
    });
  }

  private select(row: number, cursor: number): boolean {
    if (this.locked) return false;
    if (this.hasIncomingTradeAtRest()) { void this.showRewards(); return false; }
    const revision = this.local.revision;
    if (row < 0 || cursor < 0) {
      const ui = globalScene.ui;
      ui.showText(i18next.t("battle:skipItemQuestion"), null, () => {
        ui.setOverlayMode(
          UiMode.CONFIRM,
          () => this.submit({ kind: "skip", revision }),
          () => this.showRewards(),
        );
      });
    } else if (row === 0) {
      if (cursor === 0) this.submit({ kind: "reroll", revision });
      else if (cursor === 4) this.submit({ kind: "lock", revision });
      else if (cursor === 3) this.inspectParty();
      else if (cursor === 1 && this.inventoryEnabled) void this.openManageItems();
      else if (cursor === 2 && this.tradeEnabled) void this.openTrade();
      else if (cursor === 5 && this.alphDowsingEnabled) void this.openAlphWall();
      else if (cursor === 6 && this.alphDowsingEnabled) this.openDowsing();
      else this.handoff();
    } else if (row === 2 && this.local.view.alph.length) {
      if (this.alphDowsingEnabled) this.submit({ kind: "alph-tile", option: cursor, revision });
      else this.handoff();
    }
    else {
      const firstShopRow = this.local.view.alph.length ? 3 : 2;
      const kind = row === 1 ? "pick" : "buy";
      const shop = this.shop(this.seat);
      const option =
        cursor
        + (kind === "buy" && shop.length > SHOP_OPTIONS_ROW_LIMIT && row === firstShopRow ? SHOP_OPTIONS_ROW_LIMIT : 0);
      const action = { kind, option, revision } as const;
      const selected = this.option(this.seat, action);
      if (!selected) return false;
      if (selected.type instanceof PartnerPokemonReviveModifierType) {
        if (this.inventoryEnabled) this.choosePartnerRevive(action, selected.type);
        else this.handoff();
      }
      else if (selected.type instanceof PokemonModifierType) this.choosePokemon(action, selected.type);
      else {
        const modifier = this.makeModifier(selected.type);
        if (!modifier || !this.simple(modifier)) this.handoff();
        else this.submit(action);
      }
    }
    return false;
  }

  private async inspectParty(): Promise<void> {
    await globalScene.ui.setModeWithoutClear(
      UiMode.PARTY,
      PartyUiMode.CHECK,
      -1,
      () => this.showRewards(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { playerIndex: this.seat },
    );
  }

  private findTrade(id: string): RewardTradeOffer | undefined {
    return this.sessions.find(s => s.trade?.id === id)?.trade;
  }

  private hasIncomingTradeAtRest(): boolean {
    const ui = globalScene.ui;
    return !this.observing && this.tradeEnabled && !this.pending && !this.exiting && !this.pausing && !this.transition
      && !this.local.progression.length && !ui.isOverlayActive()
      && ((!this.locked && ui.getMode() === UiMode.MODIFIER_SELECT) || (this.local.done && ui.getMode() === UiMode.MESSAGE))
      && this.sessions.some(s => s.trade?.target === this.seat);
  }

  private closeTrade(offer: RewardTradeOffer, message: string): void {
    delete this.sessions[offer.source].trade;
    if (this.seat === offer.source || this.seat === offer.target) {
      this.tradeNotice = message;
      this.tradeRefreshNeeded = true;
    }
  }

  private pruneTrades(): void {
    for (const session of this.sessions) {
      if (session.trade && !validRewardTrade(session.trade))
        this.closeTrade(session.trade, "Trade cancelled: a Pokemon, its items, or trade eligibility changed. Please make a new offer.");
    }
  }

  private async refreshClosedTrade(): Promise<void> {
    const token = ++this.presentation;
    this.locked = true;
    await globalScene.ui.dismissPrivateDraft();
    if (!this.exiting && token === this.presentation) await this.showRewards();
  }

  private async openTrade(): Promise<void> {
    const partners = getTradePartners(this.seat).filter(owner => !this.sessions.some(s =>
      s.trade && [s.trade.source, s.trade.target].includes(owner)));
    if (!partners.length) { globalScene.ui.playError(); return; }
    const token = ++this.presentation;
    const revision = this.rewardRevision;
    const alive = () => this.auxiliaryMenuCurrent(token, revision);
    const ui = globalScene.ui;
    await ui.setModeWithoutClear(UiMode.OPTION_SELECT, { options: [
      ...partners.map(owner => ({ label: `Trade with ${globalScene.getPlayerDisplayName(owner)}`, handler: () => {
        if (alive()) void this.chooseTradePokemon(owner);
        return true;
      } })),
      { label: i18next.t("menu:cancel"), handler: () => { if (alive()) void this.showRewards(); return true; } },
    ] });
  }

  private async chooseTradePokemon(targetOwner: PlayerIndex): Promise<void> {
    const token = ++this.presentation;
    const revision = this.rewardRevision;
    const alive = () => this.auxiliaryMenuCurrent(token, revision);
    const ui = globalScene.ui;
    const selectPokemon = async (owner: PlayerIndex, onSelect: (id: number, key: string) => void) => {
      await ui.setMode(UiMode.MESSAGE);
      if (!alive()) return;
      this.clearLocalSubmenus();
      // Freeze the displayed IDs, not indexes into a party that another player can edit.
      const displayed = globalScene.getPlayerParty(owner).map(p => ({ id: p.id, key: rewardTradePokemonKey(owner, p.id)! }));
      await ui.setModeWithoutClear(UiMode.PARTY, PartyUiMode.SELECT, -1, (index: number, option: PartyOption) => {
        if (!alive()) return;
        if (option === PartyOption.CANCEL) { void this.showRewards(); return; }
        const chosen = displayed[index];
        if (option !== PartyOption.SELECT || !chosen || rewardTradePokemonKey(owner, chosen.id) !== chosen.key) {
          this.tradeNotice = "That Pokemon changed. Please make a new offer.";
          void this.showRewards();
          return;
        }
        onSelect(chosen.id, chosen.key);
      }, p => p.isOnField() ? "Pokemon currently in battle cannot be traded." : null,
      undefined, undefined, undefined, undefined, { playerIndex: owner, inputPlayerIndex: this.seat });
    };
    await selectPokemon(this.seat, (pokemonId, pokemonKey) => {
      void selectPokemon(targetOwner, (targetId, targetKey) => {
        const action = { kind: "trade-offer", revision, targetOwner, pokemonId, targetId, pokemonKey, targetKey } as const;
        if (!this.validAction(this.seat, action)) {
          this.tradeNotice = "That trade is no longer available. Check the Pokemon and held-item limits, then try again.";
          void this.showRewards();
          return;
        }
        const first = globalScene.getPlayerParty(this.seat).find(p => p.id === pokemonId)!;
        const second = globalScene.getPlayerParty(targetOwner).find(p => p.id === targetId)!;
        void ui.setMode(UiMode.MESSAGE).then(() => {
          if (!alive()) return;
          this.clearLocalSubmenus();
          ui.showText(`Offer ${first.getName()} for ${globalScene.getPlayerDisplayName(targetOwner)}'s ${second.getName()}?`, 0);
          void ui.setModeWithoutClear(UiMode.CONFIRM, () => {
            if (alive()) this.submit(action);
          }, () => { if (alive()) void this.showRewards(); });
        });
      });
    });
  }

  private async showTradeOffer(offer: RewardTradeOffer): Promise<void> {
    const ui = globalScene.ui;
    const token = ++this.presentation;
    this.tradeViewId = offer.id;
    const alive = () => !this.exiting && !this.pausing && !this.pending && !this.locked
      && token === this.presentation && this.findTrade(offer.id) === offer;
    const first = globalScene.getPlayerParty(offer.source).find(p => p.id === offer.pokemonId);
    const second = globalScene.getPlayerParty(offer.target).find(p => p.id === offer.targetId);
    if (!first || !second) { this.locked = true; return; }
    const incoming = offer.target === this.seat;
    const respond = (accept: boolean) => {
      if (!alive()) return false;
      this.submit(incoming ? { kind: "trade-answer", offerId: offer.id, revision: this.rewardRevision, accept }
        : { kind: "trade-cancel", offerId: offer.id, revision: this.rewardRevision });
      return true;
    };
    const inspect = async (owner: PlayerIndex, id: number) => {
      if (!alive()) return;
      await ui.setMode(UiMode.MESSAGE);
      if (!alive()) return;
      this.clearLocalSubmenus();
      await ui.setModeWithoutClear(UiMode.PARTY, PartyUiMode.CHECK, -1, () => {
        if (alive()) void this.showRewards();
      }, undefined, undefined, undefined, undefined, undefined, { playerIndex: owner, inputPlayerIndex: this.seat });
      if (!alive()) return;
      const index = globalScene.getPlayerParty(owner).findIndex(p => p.id === id);
      if (index >= 0) (ui.handlers[UiMode.PARTY] as PartyUiHandler).setCursor(index);
    };
    ui.showText(incoming
      ? `${globalScene.getPlayerDisplayName(offer.source)} offers ${first.getName()} (Lv. ${first.level})\nfor your ${second.getName()} (Lv. ${second.level}).`
      : `Offered ${first.getName()} for ${second.getName()}.\nWaiting for ${globalScene.getPlayerDisplayName(offer.target)}...`, 0);
    await ui.setModeWithoutClear(UiMode.OPTION_SELECT, { options: [
      ...(incoming ? [{ label: "Accept", handler: () => respond(true), keepOpen: true }] : []),
      { label: `View ${first.getName()}`, handler: () => { void inspect(offer.source, offer.pokemonId); return true; }, keepOpen: true },
      { label: `View ${second.getName()}`, handler: () => { void inspect(offer.target, offer.targetId); return true; }, keepOpen: true },
      { label: incoming ? "Decline" : "Withdraw offer", handler: () => respond(false), keepOpen: true },
    ] });
  }

  private auxiliaryMenuCurrent(token: number, revision: number): boolean {
    return globalScene.phaseManager.getCurrentPhase() === this && !this.exiting && !this.pausing
      && !this.pending && !this.locked && !this.local.done && !this.local.progression.length
      && token === this.presentation && revision === this.rewardRevision;
  }

  private async openAlphWall(): Promise<void> {
    if (!globalScene.findModifierForPlayer(m => m instanceof UnownBoxModifier, this.seat)) return;
    const token = ++this.presentation;
    const revision = this.rewardRevision;
    const alive = () => this.auxiliaryMenuCurrent(token, revision);
    const config: AlphWallConfig = {
      playerIndex: this.seat, isCurrent: alive,
      onClose: () => { if (alive()) void this.showRewards(); },
      onMoveSpell: () => {},
      onSpell: (characters, passive) => {
        const action = { kind: "alph-spell", revision, characters, ...(passive === undefined ? {} : { passive }) } as const;
        if (!alive() || !this.validAction(this.seat, action)) return false;
        this.returnToAlph = true;
        this.submit(action);
        return true;
      },
    };
    await globalScene.ui.setModeWithoutClear(UiMode.ALPH_WALL, config);
  }

  private openDowsing(group?: DowsingGroup): void {
    globalScene.ui.clearText();
    const token = ++this.presentation;
    const revision = this.rewardRevision;
    const alive = () => this.auxiliaryMenuCurrent(token, revision);
    this.local.phase.openDowsingScreen(() => false, group, {
      isCurrent: alive,
      onClose: () => { if (alive()) void this.showRewards(); },
      onSelect: (group, item) => {
        const action = { kind: "dowsing", revision, group, ...(item === undefined ? {} : { item }) } as const;
        if (!alive() || !this.validAction(this.seat, action)) return false;
        this.returnToDowsing = group;
        this.submit(action);
        return true;
      },
    });
  }

  private choosePartnerRevive(action: Extract<PrivateRewardAction, { kind: "pick" | "buy" }>, type: PartnerPokemonReviveModifierType): void {
    const ui = globalScene.ui;
    const token = ++this.presentation;
    const alive = () => !this.exiting && !this.pausing && !this.pending && !this.locked
      && token === this.presentation && action.revision === this.rewardRevision;
    const partners = globalScene.getActivePlayerIndexes().filter(owner => owner !== this.seat
      && globalScene.getPlayerParty(owner).some(p => !type.selectFilter?.(p)));
    if (!partners.length) { ui.playError(); return; }
    void ui.setModeWithoutClear(UiMode.OPTION_SELECT, { options: [
      ...partners.map(targetOwner => ({ label: `Use on ${globalScene.getPlayerDisplayName(targetOwner)}'s team`, handler: () => {
        if (!alive()) return false;
        const party = globalScene.getPlayerParty(targetOwner);
        const displayedIds = party.map(p => p.id);
        void ui.setModeWithoutClear(UiMode.PARTY, PartyUiMode.MODIFIER, -1, (index: number, option: PartyOption) => {
          if (!alive()) return;
          if (option === PartyOption.CANCEL || displayedIds[index] === undefined) { void this.showRewards(); return; }
          const choice = { ...action, targetOwner, pokemonId: displayedIds[index] };
          if (this.validAction(this.seat, choice)) this.submit(choice);
          else { ui.playError(); void this.showRewards(); }
        }, type.selectFilter, undefined, undefined, undefined, undefined,
        { playerIndex: targetOwner, inputPlayerIndex: this.seat });
        return true;
      } })),
      { label: i18next.t("menu:cancel"), handler: () => { if (alive()) void this.showRewards(); return true; } },
    ] });
  }

  private choosePokemon(
    action: Extract<PrivateRewardAction, { kind: "pick" | "buy" }>,
    type: PokemonModifierType,
  ): void {
    if (type instanceof FusePokemonModifierType) {
      this.chooseFusion(action, type);
      return;
    }
    const party = globalScene.getPlayerParty(this.seat);
    const sample = party[0] && this.makeModifier(type, party[0], 0);
    const simple = sample && this.simple(sample);
    if (!simple && !canBagRewardType(type, this.seat)) {
      this.handoff();
      return;
    }
    const move = type instanceof PokemonMoveModifierType;
    const tm = type instanceof TmModifierType;
    const memory = type instanceof RememberMoveModifierType;
    const partyMode = move ? PartyUiMode.MOVE_MODIFIER : tm ? PartyUiMode.TM_MODIFIER
      : memory ? PartyUiMode.REMEMBER_MOVE_MODIFIER
      : type instanceof EvolutionItemModifierType ? PartyUiMode.EVO_ITEM_MODIFIER
      : type instanceof FormChangeItemModifierType ? PartyUiMode.FORM_CHANGE_ITEM_MODIFIER : PartyUiMode.MODIFIER;
    void globalScene.ui.setModeWithoutClear(
      UiMode.PARTY,
      partyMode,
      -1,
      (index: number, option: PartyOption) => {
        if (option === PartyOption.CANCEL || index >= party.length) {
          void this.showRewards();
          return;
        }
        if (!simple) {
          this.handoff();
          return;
        }
        this.submit({
          ...action,
          pokemonId: party[index].id,
          ...(move ? { moveIndex: option - PartyOption.MOVE_1 } : {}),
          ...(memory ? { rememberMoveId: party[index].getLearnableLevelMoves()[option]?.[1] } : {}),
        });
      },
      type.selectFilter,
      move ? type.moveSelectFilter : undefined,
      tm ? type.moveId : undefined,
      move,
      canBagRewardType(type, this.seat) ? () => this.submit({ ...action, bag: true }) : undefined,
      { playerIndex: this.seat },
    );
  }

  private chooseFusion(action: Extract<PrivateRewardAction, { kind: "pick" | "buy" }>, type: FusePokemonModifierType): void {
    if (!this.fusionEnabled) { this.handoff(); return; }
    const party = globalScene.getPlayerParty(this.seat);
    const token = ++this.presentation;
    const alive = () => !this.exiting && !this.pausing && !this.pending && !this.locked
      && this.presentation === token && this.local.revision === action.revision;
    void globalScene.ui.setModeWithoutClear(UiMode.FUSION_SUMMARY, party.slice(),
      (bodyIndex?: number, donorIndex?: number, options?: FusionOptions) => {
        if (!alive()) return;
        const body = bodyIndex === undefined ? undefined : party[bodyIndex];
        const donor = donorIndex === undefined ? undefined : party[donorIndex];
        if (!body || !donor || !options) { void this.showRewards(); return; }
        const choice = { ...action, pokemonId: body.id, fusion: { donorId: donor.id, choices: rewardFusionChoices(options) } };
        if (this.validAction(this.seat, choice)) this.submit(choice);
        else void this.showRewards();
      }, type.selectFilter);
  }

  private async finish(): Promise<void> {
    if (this.exiting) return;
    this.exiting = this.pausing = this.locked = true;
    this.presentation++;
    globalScene.ui.getMessageHandler().dismissLevelUpStats();
    await globalScene.ui.dismissPrivateDraft();
    applyWindowAppearance(5);
    if (this.transition === "pause") {
      globalScene.phaseManager.unshiftPhase(
        new PrivatePauseMenuPhase(
          this.transitionOwner,
          () => {
            globalScene.phaseManager.unshiftPhase(
              new PrivateRewardPhase(this.sessions, this.attempt + 1, this.shopOnly, this.encounterRewards, this.initialRewardSettings),
            );
          },
          0,
          0,
        ),
      );
    } else if (this.transition === "handoff") {
      this.queueFallback();
    }
    globalScene.clearInputOwner();
    this.end();
  }

  private queueFallback(): void {
    for (const session of this.sessions) {
      // A shared-menu handoff must preserve choices already paid for, even on a finished seat.
      for (const step of session.progression) {
        const pokemon = globalScene.getPlayerParty(session.owner).find(p => p.id === step.pokemonId);
        if (!pokemon) continue;
        const index = globalScene.getPlayerParty(session.owner).indexOf(pokemon);
        if (step.kind === "move" && step.tm === "bag")
          globalScene.phaseManager.unshiftPhase(globalScene.phaseManager.create("LearnMovePhase", index, step.moveId,
            LearnMoveType.BAG_TM, -1, session.owner, learned => {
              if (!learned) return;
              const tms = globalScene.getPlayerBagTms(session.owner);
              const tm = tms.find(tm => tm.moveId === step.moveId);
              if (tm && --tm.quantity === 0) tms.splice(tms.indexOf(tm), 1);
            }));
        else if (step.kind === "move")
          globalScene.phaseManager.unshiftNew(
            "LearnMovePhase",
            index,
            step.moveId,
            step.tm ? LearnMoveType.TM : step.memory ? LearnMoveType.MEMORY : undefined,
            step.memory?.cost ?? -1,
            session.owner,
          );
        else if (step.kind === "form")
          globalScene.phaseManager.unshiftNew("FormChangePhase", pokemon, step.formChange, false, session.owner);
        else if (step.kind === "pen-pal")
          globalScene.phaseManager.unshiftNew("PenPalRevealPhase", pokemon, false, step.reveal);
        else if (step.kind === "evolution")
          globalScene.phaseManager.unshiftNew(
            "EvolutionPhase",
            pokemon,
            step.evolution,
            step.lastLevel,
            true,
            session.owner,
          );
        else
          globalScene.phaseManager.unshiftNew(
            "MessagePhase",
            step.kind === "message"
              ? step.text
              : i18next.t("battle:levelUp", { pokemonName: getPokemonNameWithAffix(pokemon), level: step.level }),
          );
      }
      if (!session.done)
        globalScene.phaseManager.unshiftPhase(
          session.phase.copy().resumePrivateReward(session.rng, session.locked, session.waveSeed),
        );
    }
  }

  private fallback(): void {
    this.queueFallback();
    this.end();
  }
}
