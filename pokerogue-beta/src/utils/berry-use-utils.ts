import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import type { BerryUseContext } from "#data/berry";
import type { BerryType } from "#enums/berry-type";
import { CommonAnim } from "#enums/move-anims-common";
import { BerryUsedEvent } from "#events/battle-scene";
import type { Pokemon } from "#field/pokemon";
import { BerryModifier, PreserveBerryModifier } from "#modifiers/modifier";
import { BooleanHolder } from "#utils/common";
import { areHeldItemEffectsSuppressed } from "#utils/held-item-suppression-state";
import i18next from "i18next";

export function canUseBerry(pokemon: Pokemon, queueBlockedMessage = true): boolean {
  if (!pokemon.isActive(true) || pokemon.isFainted() || areHeldItemEffectsSuppressed(pokemon)) {
    return false;
  }

  const cancelled = new BooleanHolder(false);
  pokemon.getOpponents().forEach(opp => applyAbAttrs("PreventBerryUseAbAttr", { pokemon: opp, cancelled }));
  if (cancelled.value) {
    if (queueBlockedMessage) {
      globalScene.phaseManager.queueMessage(
        i18next.t("abilityTriggers:preventBerryUse", {
          pokemonNameWithAffix: getPokemonNameWithAffix(pokemon),
        }),
      );
    }
    return false;
  }

  return true;
}

interface ConsumeBerryModifierOptions {
  readonly animate?: boolean;
  readonly applyBerryUseHealing?: boolean;
}

export function consumeBerryModifier(
  pokemon: Pokemon,
  berryModifier: BerryModifier,
  context: BerryUseContext = { trigger: "turn-end" },
  options: ConsumeBerryModifierOptions = {},
): boolean {
  if (
    berryModifier.consumed
    || berryModifier.stackCount <= 0
    || !pokemon.getHeldItems().includes(berryModifier)
    || !canUseBerry(pokemon, context.trigger === "turn-end")
  ) {
    return false;
  }

  const preserve = new BooleanHolder(false);
  globalScene.applyModifiersForPokemon(PreserveBerryModifier, pokemon, pokemon, preserve);
  const consumed = !preserve.value;
  if (consumed && !pokemon.loseHeldItem(berryModifier, false)) {
    return false;
  }

  if (options.animate ?? true) {
    globalScene.phaseManager.unshiftNew(
      "CommonAnimPhase",
      pokemon.getBattlerIndex(),
      pokemon.getBattlerIndex(),
      CommonAnim.USE_ITEM,
    );
  }

  applyAbAttrs("PostItemLostAbAttr", { pokemon });
  pokemon.recordEatenBerry(berryModifier.berryType, consumed, berryModifier);

  if (consumed) {
    applySymbiosis(pokemon, berryModifier.berryType);
  }
  if (context.trigger !== "turn-end") {
    pokemon.turnData.reactiveBerriesEaten.push(berryModifier.berryType);
  }
  globalScene.eventTarget.dispatchEvent(new BerryUsedEvent(berryModifier));
  globalScene.updateModifiers(
    pokemon.isPlayer(),
    undefined,
    pokemon.isPlayer() ? globalScene.getPlayerIndexForPokemon(pokemon) : undefined,
  );

  if (options.applyBerryUseHealing ?? true) {
    applyAbAttrs("HealFromBerryUseAbAttr", { pokemon });
  }

  return true;
}

export function tryEatBerries(pokemon: Pokemon, context: BerryUseContext = { trigger: "turn-end" }): boolean {
  const usableBerries = globalScene.findModifiersForPokemon(
    m => m instanceof BerryModifier && m.shouldApply(pokemon, context),
    pokemon,
  ) as BerryModifier[];

  if (usableBerries.length === 0) {
    return false;
  }

  if (!canUseBerry(pokemon, context.trigger === "turn-end")) {
    return false;
  }

  globalScene.phaseManager.unshiftNew(
    "CommonAnimPhase",
    pokemon.getBattlerIndex(),
    pokemon.getBattlerIndex(),
    CommonAnim.USE_ITEM,
  );

  // Split provenance is still one berry stack for triggering, including queued healing and preserved berries.
  const giftBerryTypes = new Set(usableBerries.filter(berry => berry.penPalGift).map(berry => berry.berryType));
  const selectedTypes = new Set<BerryType>();
  const selectedBerries = usableBerries.filter(berry => {
    if (!giftBerryTypes.has(berry.berryType)) {
      return true;
    }
    if (selectedTypes.has(berry.berryType)) {
      return false;
    }
    selectedTypes.add(berry.berryType);
    return true;
  });

  let ateBerry = false;
  for (const berryModifier of globalScene.applyModifiersInternal(selectedBerries, pokemon.isPlayer(), [
    pokemon,
    context,
  ])) {
    ateBerry = true;
    if (berryModifier.consumed) {
      berryModifier.consumed = false;
      pokemon.loseHeldItem(berryModifier);
      applySymbiosis(pokemon, berryModifier.berryType);
    }
    if (context.trigger !== "turn-end") {
      pokemon.turnData.reactiveBerriesEaten.push(berryModifier.berryType);
    }
    globalScene.eventTarget.dispatchEvent(new BerryUsedEvent(berryModifier));
  }

  if (!ateBerry) {
    return false;
  }

  globalScene.updateModifiers(
    pokemon.isPlayer(),
    undefined,
    pokemon.isPlayer() ? globalScene.getPlayerIndexForPokemon(pokemon) : undefined,
  );

  applyAbAttrs("HealFromBerryUseAbAttr", { pokemon });
  return true;
}

function applySymbiosis(consumer: Pokemon, berryType: BerryType): void {
  const transferred = new BooleanHolder(false);
  for (const ally of consumer.getAllies()) {
    applyAbAttrs("PostAllyBerryUsedAbAttr", { pokemon: ally, consumer, berryType, transferred });
    if (transferred.value) {
      return;
    }
  }
}
