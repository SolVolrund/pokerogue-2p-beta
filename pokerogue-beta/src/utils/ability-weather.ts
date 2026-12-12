import { globalScene } from "#app/global-scene";
import { AbilityId } from "#enums/ability-id";
import { WeatherType, weatherMatches } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";

/** Weather seen by personal sun-dependent abilities, without changing the field. */
export function getAbilityWeather(pokemon: Pokemon): WeatherType {
  if (pokemon.hasAbility(AbilityId.MEGA_SOL)) {
    return WeatherType.SUNNY;
  }
  return globalScene.arena.weather?.isEffectSuppressed() ? WeatherType.NONE : globalScene.arena.weatherType;
}

export function getSunCondition(pokemon: Pokemon): boolean {
  return weatherMatches(getAbilityWeather(pokemon), [WeatherType.SUNNY, WeatherType.HARSH_SUN]);
}
