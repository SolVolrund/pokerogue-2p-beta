import type { Battle } from "#app/battle";
import { BattleType } from "#enums/battle-type";
import { MysteryEncounterMode } from "#enums/mystery-encounter-mode";
import { MysteryEncounterType } from "#enums/mystery-encounter-type";

const privateTrainerEncounters = new Set([
  MysteryEncounterType.JOLLY_ROCKET,
  MysteryEncounterType.A_TRAINERS_TEST,
  MysteryEncounterType.BUG_TYPE_SUPERFAN,
  MysteryEncounterType.CHEFS_ON_VACATION,
  MysteryEncounterType.MYSTERIOUS_CHALLENGERS,
  MysteryEncounterType.PALLET_EXHIBITION,
  MysteryEncounterType.DEJA_VU,
  MysteryEncounterType.WEIRD_DREAM,
  MysteryEncounterType.LIFE_IS_WONDERFUL,
]);

const privateWildEncounters = new Set([
  MysteryEncounterType.CLOWNING_AROUND,
  MysteryEncounterType.TRASH_TO_TREASURE,
  MysteryEncounterType.ABSOLUTE_AVARICE,
  MysteryEncounterType.BERRIES_ABOUND,
  MysteryEncounterType.DANCING_LESSONS,
  MysteryEncounterType.FIGHT_OR_FLIGHT,
  MysteryEncounterType.FIERY_FALLOUT,
  MysteryEncounterType.SLUMBERING_SNORLAX,
  MysteryEncounterType.THE_STRONG_STUFF,
  MysteryEncounterType.UNCOMMON_BREED,
  MysteryEncounterType.DARK_DEAL,
  MysteryEncounterType.GTS_MALFUNCTION,
  MysteryEncounterType.TELEPORTING_HIJINKS,
]);

export function isPrivateTrainerEncounterBattle(battle: Battle): boolean {
  return battle.mysteryEncounter?.encounterMode === MysteryEncounterMode.TRAINER_BATTLE
    && isPrivateEncounterBattle(battle);
}

export function isPrivateWildEncounterBattle(battle: Battle): boolean {
  return (battle.mysteryEncounter?.encounterMode === MysteryEncounterMode.WILD_BATTLE
    || battle.mysteryEncounter?.encounterMode === MysteryEncounterMode.BOSS_BATTLE)
    && isPrivateEncounterBattle(battle);
}

/** Opt in audited combat only; opening menus and custom turn/faint handlers stay sequential. */
export function isPrivateEncounterBattle(battle: Battle): boolean {
  const encounter = battle.mysteryEncounter;
  if (battle.battleType !== BattleType.MYSTERY_ENCOUNTER || !encounter
    || encounter.skipToFightInput || encounter.skipEnemyBattleTurns
    || encounter.onTurnStart || encounter.onPokemonFaint
    || battle.mysteryEncounterEnemySidePlayerIndexes?.length) return false;
  if (encounter.encounterMode === MysteryEncounterMode.TRAINER_BATTLE) {
    return !!battle.trainer && privateTrainerEncounters.has(encounter.encounterType);
  }
  return (encounter.encounterMode === MysteryEncounterMode.WILD_BATTLE || encounter.encounterMode === MysteryEncounterMode.BOSS_BATTLE)
    && privateWildEncounters.has(encounter.encounterType);
}
