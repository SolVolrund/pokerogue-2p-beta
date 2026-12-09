export enum WeatherType {
  NONE,
  SUNNY,
  RAIN,
  SANDSTORM,
  HAIL,
  SNOW,
  FOG,
  HEAVY_RAIN,
  HARSH_SUN,
  STRONG_WINDS,
  MIASMA,
  DIAMOND_DUST,
}

/** Diamond Dust supplies both snow and hail effects, but remains a single replaceable weather. */
export function weatherMatches(actual: WeatherType, expected: readonly WeatherType[]): boolean {
  return expected.includes(actual) || (actual === WeatherType.DIAMOND_DUST
    && (expected.includes(WeatherType.HAIL) || expected.includes(WeatherType.SNOW)));
}
