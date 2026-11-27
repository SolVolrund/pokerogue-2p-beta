import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { TerrainType } from "#data/terrain";
import { BattlerTagLapseType } from "#enums/battler-tag-lapse-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { HitResult } from "#enums/hit-result";
import { SwitchType } from "#enums/switch-type";
import { WeatherType } from "#enums/weather-type";
import { TurnEndEvent } from "#events/battle-scene";
import type { Pokemon } from "#field/pokemon";
import {
  EnemyStatusEffectHealChanceModifier,
  EnemyTurnHealModifier,
  GammaRayBurstModifier,
  ShinyBadgeModifier,
  StickyBarbModifier,
  TurnHealModifier,
  TurnHeldItemTransferModifier,
  TurnStatusEffectModifier,
} from "#modifiers/modifier";
import { FieldPhase } from "#phases/field-phase";
import {
  FIELD_BLESSING_DAMAGE_RATIO,
  getPersistentFieldBlessing,
  isShadowyAuraDamageImmune,
} from "#utils/field-blessings";
import { toDmgValue } from "#utils/common";
import i18next from "i18next";

export class TurnEndPhase extends FieldPhase {
  public readonly phaseName = "TurnEndPhase";
  public upcomingInterlude = false;

  start() {
    super.start();

    globalScene.currentBattle.incrementTurn();
    globalScene.eventTarget.dispatchEvent(new TurnEndEvent(globalScene.currentBattle.turn));
    globalScene.phaseManager.dynamicQueueManager.clearLastTurnOrder();

    globalScene.phaseManager.hideAbilityBar();

    const handlePokemon = (pokemon: Pokemon) => {
      if (!pokemon.switchOutStatus) {
        pokemon.lapseTags(BattlerTagLapseType.TURN_END);

        globalScene.applyModifiersForPokemon(TurnHealModifier, pokemon, pokemon);

        if (globalScene.arena.terrain?.terrainType === TerrainType.GRASSY && pokemon.isGrounded()) {
          globalScene.phaseManager.unshiftNew(
            "PokemonHealPhase",
            pokemon.getBattlerIndex(),
            toDmgValue(pokemon.getMaxHp() / 16),
            {
              message: i18next.t("battle:turnEndHpRestore", {
                pokemonName: getPokemonNameWithAffix(pokemon),
              }),
            },
          );
        }

        if (!pokemon.isPlayer()) {
          globalScene.applyEnemyModifiersForPokemon(EnemyTurnHealModifier, pokemon, pokemon);
          globalScene.applyEnemyModifierForPokemon(EnemyStatusEffectHealChanceModifier, pokemon, pokemon);
        }

        ShinyBadgeModifier.applyBattleBond(pokemon, "status");

        applyAbAttrs("PostTurnAbAttr", { pokemon });
      }

      globalScene.applyModifiersForPokemon(TurnStatusEffectModifier, pokemon, pokemon);
      globalScene.applyModifiersForPokemon(StickyBarbModifier, pokemon, pokemon);
      globalScene.applyModifiersForPokemon(TurnHeldItemTransferModifier, pokemon, pokemon);
      globalScene.applyModifiersForPokemon(GammaRayBurstModifier, pokemon, pokemon);

      pokemon.lapseTag(BattlerTagType.EMBARGO);

      pokemon.tempSummonData.turnCount++;
      pokemon.tempSummonData.waveTurnCount++;
    };

    if (!this.upcomingInterlude) {
      this.executeForAll(handlePokemon);
      this.applyPartyBondRevives();
      this.applyShadowyAuraDamage();

      globalScene.arena.lapseTags();
    }

    if (globalScene.arena.weather && !globalScene.arena.weather.lapse()) {
      globalScene.arena.trySetWeather(WeatherType.NONE);
      globalScene.arena.triggerWeatherBasedFormChangesToNormal();
    }

    if (globalScene.arena.terrain && !globalScene.arena.terrain.lapse()) {
      globalScene.arena.trySetTerrain(TerrainType.NONE);
    }

    this.end();
  }

  private applyPartyBondRevives(): void {
    const playerIndexes = globalScene.twoPlayerMode
      ? globalScene.getActivePlayerIndexes()
      : [globalScene.activePlayerIndex];

    const playerParties = playerIndexes.map(index => globalScene.getPlayerParty(index));
    const parties: Pokemon[][] = globalScene.twoPlayerVsMode ? playerParties : [playerParties.flat()];
    parties.push(globalScene.getEnemyParty());
    let enemyRevived = false;
    for (const party of parties) {
      // Never bring an already defeated team back into the battle.
      if (!party.some(pokemon => !pokemon.isFainted())) {
        continue;
      }
      for (const pokemon of party) {
        if (!pokemon.isOnField() && pokemon.isFainted(true)) {
          ShinyBadgeModifier.tryPartyBondRevive(pokemon);
          enemyRevived ||= pokemon.isEnemy() && !pokemon.isFainted();
        }
      }
    }
    if (enemyRevived) {
      this.queueRevivedEnemySummons();
    }
  }

  private queueRevivedEnemySummons(): void {
    if (!globalScene.currentBattle.trainer) {
      return;
    }
    const manager = globalScene.phaseManager;
    const party = globalScene.getEnemyParty();
    const field = globalScene.getEnemyField();
    field.forEach((pokemon, fieldIndex) => {
      if (pokemon.isOnField()
        || manager.hasPhaseOfType("SummonPhase", phase => !phase.isPlayer() && phase.getPokemon() === pokemon)
        || manager.hasPhaseOfType("SwitchSummonPhase", phase => !phase.isPlayer() && phase.getPokemon() === pokemon)) {
        return;
      }
      // A defeated lane retains its last Pokemon in the party's field positions.
      // It can revive there itself, or need a replacement from that trainer's reserves.
      if (pokemon.isAllowedInBattle()) {
        manager.pushNew("SummonPhase", fieldIndex, false);
      } else if (party.slice(field.length).some(reserve => reserve.trainerSlot === pokemon.trainerSlot
        && !reserve.isOnField() && reserve.isAllowedInBattle())) {
        manager.pushNew("SwitchSummonPhase", SwitchType.SWITCH, fieldIndex, -1, false, false);
      }
    });
  }

  private applyShadowyAuraDamage(): void {
    if (getPersistentFieldBlessing() !== "shadowy_aura") {
      return;
    }

    this.executeForAll((pokemon: Pokemon) => {
      if (pokemon.switchOutStatus || isShadowyAuraDamageImmune(pokemon)) {
        return;
      }

      const damage = toDmgValue(pokemon.getMaxHp() / FIELD_BLESSING_DAMAGE_RATIO);
      globalScene.phaseManager.queueMessage(`${pokemon.getNameToRender()} was buffeted by the shadowy aura!`);
      pokemon.damageAndUpdate(damage, { result: HitResult.INDIRECT, ignoreSegments: true });
    });
  }
}
