import { globalScene } from "#app/global-scene";
import { getMissfitToyMoves } from "#balance/missfit-toy";
import { PokemonMove } from "#moves/pokemon-move";
import { SpeciesId } from "#enums/species-id";
import type { EnemyPokemon } from "#field/pokemon";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";
import { canUsePrivateRewards } from "#phases/private-reward-phase";
import type { CustomModifierSettings } from "#modifiers/modifier-type";

/** Generate first, then replace the weakest member only when that trainer already owns six. */
export function prepareJollyRocketParty(): void {
  const battle = globalScene.currentBattle;
  if (!battle.trainer?.jollyRocket) return;
  // Dynamic grunt templates read currentBattle; resolve again now that the new battle is installed.
  battle.enemyLevels = battle.trainer.getPartyLevels(battle.waveIndex);
  if (!battle.enemyLevels.length) return;
  battle.enemyLevels.forEach((_level, index) => {
    battle.enemyParty[index] = battle.trainer!.genPartyMember(index);
  });
  const originalIndexes = new Map(battle.enemyParty.map((p, index) => [p.id, battle.trainer!.originalIndexes[index] ?? index]));
  const owners = [...new Set(battle.enemyParty.map(p => p.trainerSlot))];
  const parties = owners.map(owner => {
    const party = battle.enemyParty.filter(p => p.trainerSlot === owner);
    const level = Math.max(1, Math.round(party.reduce((sum, p) => sum + p.level, 0) / party.length));
    const toy = globalScene.addEnemyPokemon(getPokemonSpecies(SpeciesId.MISSFIT_TOY), level, owner);
    toy.passive = true;
    toy.passiveIndex = 0;
    toy.moveset = getMissfitToyMoves(level).map(move => new PokemonMove(move));
    if (party.length >= 6) {
      const weakest = party.reduce((a, b) => b.level < a.level
        || (b.level === a.level && b.getSpeciesForm().baseTotal < a.getSpeciesForm().baseTotal) ? b : a);
      party[party.indexOf(weakest)] = toy;
      weakest.destroy();
    } else {
      party.push(toy);
    }
    return party;
  });
  // Keep each trainer's lead in its field lane, as the normal multiplayer generator does.
  const result: EnemyPokemon[] = [];
  for (let index = 0; index < Math.max(...parties.map(p => p.length)); index++) {
    for (const party of parties) if (party[index]) result.push(party[index]);
  }
  battle.enemyParty = result;
  result.forEach((pokemon, index) => { pokemon.initialTeamIndex = index; });
  battle.enemyLevels = result.map(p => p.level);
  battle.trainer.originalIndexes = Object.fromEntries(result.map((p, index) => [index, originalIndexes.get(p.id) ?? index]));
}

export function grantJollyVictoryGift(): string[] {
  const battle = globalScene.currentBattle;
  const winter = globalScene.seasonalEncounters.winter;
  if (battle.trainer?.jolly && !battle.trainer.jollyRocket && winter.resolved
    && battle.waveIndex > winter.lastRewardedWave) {
    winter.lastRewardedWave = battle.waveIndex;
    const owners = globalScene.getActivePlayerIndexes();
    const settings: CustomModifierSettings = {
      fillRemaining: true, allowBonusRewards: false, rerollMultiplier: -1,
      rewardSeedOffset: 500000, offerJingleBell: true,
    };
    if (canUsePrivateRewards(true)) {
      globalScene.phaseManager.unshiftNew("PrivateRewardPhase", undefined, 0, false, {
        key: `jolly-trainer-gift:${battle.waveIndex}`,
        settings: Object.fromEntries(owners.map(owner => [owner, settings])),
      });
    } else {
      for (const owner of owners) globalScene.phaseManager.unshiftNew("SelectModifierPhase", 0, undefined, settings, false, owner);
    }
    return [i18next.t("mysteryEncounters/jollyRocket:trainerGift")];
  }
  if (!battle.trainer?.jollyRocket || !winter.grantGift(battle.waveIndex)) return [];
  globalScene.updateModifiers(true);
  return [i18next.t("battle:jollyGiftFound", { count: winter.gifts })];
}
