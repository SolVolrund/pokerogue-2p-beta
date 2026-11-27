import { globalScene } from "#app/global-scene";
import { MoveId } from "#enums/move-id";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon, Pokemon } from "#field/pokemon";
import { EvolutionPhase } from "#phases/evolution-phase";
import type { PartyUiHandler } from "#ui/party-ui-handler";
import { randInt } from "#utils/common";
import { canRevealPenPalMew, canTransformPenPalMew } from "#utils/pen-pal-identity";
import i18next from "i18next";

/** Evolution presentation, but a reversible identity swap with no evolution or Dex rewards. */
export class PenPalRevealPhase extends EvolutionPhase {
  public readonly phaseName = "PenPalRevealPhase";

  declare public pokemon: PlayerPokemon;
  private readonly firstReveal: boolean;

  constructor(
    pokemon: PlayerPokemon,
    private readonly modal = false,
    private readonly reveal = true,
    // Private menus play only the presentation; their transaction commits the actual swap.
    private readonly previewComplete?: () => void,
    private readonly presentationAlive: () => boolean = () => true,
  ) {
    super(pokemon, null, pokemon.level, false);
    this.firstReveal = reveal && !pokemon.penPal?.revealed;
  }

  override validate(): boolean {
    return globalScene.getPlayerParty(this.playerIndex).includes(this.pokemon)
      && (this.reveal ? canRevealPenPalMew(this.pokemon) : canTransformPenPalMew(this.pokemon));
  }

  override async start(): Promise<void> {
    if (!this.validate()) { this.end(); return; }
    await super.start();
  }

  override setMode(): Promise<void> {
    return this.modal ? globalScene.ui.setOverlayMode(UiMode.EVOLUTION_SCENE) : super.setMode();
  }

  protected override claimInput(): void {
    if (!this.previewComplete) super.claimInput();
  }

  protected override isPresentationActive(): boolean {
    return this.presentationAlive();
  }

  protected override getIntroText(): string {
    return i18next.t(this.firstReveal ? "modifier:penPalMewRevealStart" : "modifier:penPalTransformStart",
      { pokemonName: this.preEvolvedPokemonName });
  }

  protected override getCompletionText(target: Pokemon): string {
    return i18next.t(this.firstReveal ? "modifier:penPalMewReveal" : "modifier:penPalTransformDone",
      { pokemonName: this.preEvolvedPokemonName, speciesName: target.species.name });
  }

  protected override getTransformationPreview(): Promise<Pokemon> {
    return this.pokemon.getPossiblePenPalForm(this.reveal);
  }

  protected override async applyTransformation(): Promise<void> {
    if (!this.previewComplete) await this.pokemon.changePenPalForm(this.reveal);
  }

  protected override playTransformationSpray(): void {
    if (this.previewComplete) {
      // Only the owner sees a private preview; its delayed particles must not advance gameplay RNG.
      globalScene.animations.doSpray(this.evolutionBaseBg, this.evolutionContainer, randInt);
    } else {
      super.playTransformationSpray();
    }
  }

  protected override queuePostTransformation(): void {
    if (this.previewComplete) return;
    if (this.firstReveal) {
      const index = globalScene.getPlayerParty(this.playerIndex).indexOf(this.pokemon);
      globalScene.phaseManager.unshiftNew("LearnMovePhase", index, MoveId.YES, undefined, -1, this.playerIndex);
    }
    if (!this.modal) globalScene.phaseManager.unshiftNew("EndEvolutionPhase");
  }

  override end(): void {
    this.evolutionOverlay?.destroy();
    if (this.previewComplete) {
      this.previewComplete();
    } else if (this.modal) {
      void globalScene.ui.revertMode().then(() => {
        if (globalScene.ui.getMode() === UiMode.PARTY) {
          const party = globalScene.ui.getHandler() as PartyUiHandler;
          party.clearPartySlots();
          party.populatePartySlots();
        }
        super.end();
      });
    } else {
      super.end();
    }
  }
}
