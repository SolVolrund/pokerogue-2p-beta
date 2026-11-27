import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { modifierTypes } from "#data/data-lists";
import type { PlayerPokemon, Pokemon } from "#field/pokemon";
import type { DestinyKnotModifierType } from "#modifiers/modifier-type";
import { randSeedItem, randSeedShuffle } from "#utils/common";
import {
  getSoulLinkThreadColor,
  getThreadParty,
  invalidateThreadInventories,
  isSoulLinkEnabled,
  refreshSoulBondHpForParties,
  THREAD_COLORS,
  type ThreadColor,
} from "#utils/soul-bond";

function attachThread(pokemon: PlayerPokemon, color: ThreadColor): void {
  const owner = globalScene.getPlayerIndexForPokemon(pokemon);
  if (owner === undefined) {
    throw new Error("Soul Link recruit has no party owner");
  }
  const generator = modifierTypes.DESTINY_KNOT();
  generator.id = "DESTINY_KNOT";
  const type = generator.generateType([pokemon], [color]) as DestinyKnotModifierType;
  const thread = type.newModifier(pokemon);
  thread.isTransferable = false;
  if (!globalScene.addModifier(thread, true, false, false, true, undefined, owner)) {
    throw new Error("Could not assign Soul Link Thread");
  }
  invalidateThreadInventories();
}

/** Called after confirmed party insertion, never for previews or rejected recruits. */
export function assignSoulLinkThread(pokemon: PlayerPokemon, inheritedColor?: ThreadColor): void {
  if (!isSoulLinkEnabled() || getSoulLinkThreadColor(pokemon)) {
    return;
  }
  const owner = globalScene.getPlayerIndexForPokemon(pokemon);
  if (owner === undefined) {
    throw new Error("Soul Link recruit has no party owner");
  }
  const colors = getThreadParty(owner)
    .filter(p => p !== pokemon)
    .map(getSoulLinkThreadColor);
  const count = (color: ThreadColor) => colors.filter(c => c === color).length;
  const unmatched = THREAD_COLORS.filter(color => count(color) === 1);
  const available = unmatched.length > 0 ? unmatched : THREAD_COLORS.filter(color => count(color) === 0);
  // Isolate this draw from local menus and unrelated reward RNG in private mode.
  globalScene.executeWithSeedOffset(
    () => {
      const color = inheritedColor ?? (available.length > 0 ? randSeedItem(available) : undefined);
      if (!color || count(color) >= 2) {
        throw new Error("No available Soul Link Thread colour");
      }
      attachThread(pokemon, color);
    },
    pokemon.metWave ?? 0,
    `${globalScene.seed}:soul-link:${owner}:${pokemon.id}`,
  );
  refreshSoulBondHpForParties();
  globalScene.updateModifiers(true, true, owner);
}

/** Prefer cross-player starter pairs in co-op, then pair any same-player leftovers. */
export function assignSoulLinkStarterThreads(): boolean {
  if (!isSoulLinkEnabled()) {
    return true;
  }
  const owners = globalScene.getActivePlayerIndexes();
  if (
    owners.some(
      owner =>
        globalScene.getPlayerParty(owner).length < 2
        || !globalScene.getPlayerParty(owner).some(p => !p.isFainted() && p.isAllowedInChallenge()),
    )
  ) {
    return false;
  }
  // Do not reroll existing bonds if startup is resumed or retried.
  if (owners.some(owner => globalScene.getPlayerParty(owner).some(p => getSoulLinkThreadColor(p)))) {
    return owners.every(owner => globalScene.getPlayerParty(owner).some(p => p.isAllowedInBattle()));
  }
  globalScene.executeWithSeedOffset(
    () => {
      const leftovers: PlayerPokemon[] = [];
      const used = new Map<PlayerIndex, Set<ThreadColor>>();
      const pair = (pokemon: PlayerPokemon, partner?: PlayerPokemon) => {
        const owner = globalScene.getPlayerIndexForPokemon(pokemon)!;
        const scope = globalScene.twoPlayerMode && !globalScene.twoPlayerVsMode ? 0 : owner;
        const colors = used.get(scope) ?? new Set<ThreadColor>();
        used.set(scope, colors);
        const color = randSeedItem(THREAD_COLORS.filter(c => !colors.has(c)));
        colors.add(color);
        attachThread(pokemon, color);
        if (partner) {
          attachThread(partner, color);
        }
      };
      const parties = owners.map(owner =>
        [...globalScene.getPlayerParty(owner)].sort(
          (a, b) => Number(b.isAllowedInChallenge()) - Number(a.isAllowedInChallenge()),
        ),
      );
      if (globalScene.twoPlayerMode && !globalScene.twoPlayerVsMode) {
        const remaining = randSeedShuffle(parties);
        // Pair the largest remaining parties to maximize cross-player bonds.
        // Seeded tie order is shared by every client; party arrays are copies.
        while (true) {
          remaining.sort((a, b) => b.length - a.length);
          if (remaining.length < 2 || remaining[1].length === 0) {
            break;
          }
          pair(remaining[0].shift()!, remaining[1].shift()!);
        }
      }
      for (const party of parties) {
        for (let i = 0; i + 1 < party.length; i += 2) {
          pair(party[i], party[i + 1]);
        }
        if (party.length % 2) {
          leftovers.push(party.at(-1)!);
        }
      }
      const shuffled = randSeedShuffle(leftovers);
      for (let i = 0; i < shuffled.length; i += globalScene.twoPlayerVsMode ? 1 : 2) {
        pair(shuffled[i], globalScene.twoPlayerVsMode ? undefined : shuffled[i + 1]);
      }
    },
    0,
    `${globalScene.seed}:soul-link-starters`,
  );
  refreshSoulBondHpForParties();
  for (const owner of owners) {
    globalScene.updateModifiers(true, true, owner);
  }
  return owners.every(owner => globalScene.getPlayerParty(owner).some(p => p.isAllowedInBattle()));
}

/** Evaluate the final roster without mutating live parties or triggering stat changes. */
export function isSoulLinkPartyChangeSafe(parties: Map<PlayerIndex, readonly Pokemon[]>): boolean {
  if (!isSoulLinkEnabled()) {
    return true;
  }
  const owners = globalScene.getActivePlayerIndexes();
  const partyFor = (owner: PlayerIndex) => parties.get(owner) ?? globalScene.getPlayerParty(owner);
  return owners.every(owner => {
    const scope =
      globalScene.twoPlayerMode && !globalScene.twoPlayerVsMode
        ? owners.flatMap(index => [...partyFor(index)])
        : partyFor(owner);
    return partyFor(owner).some(pokemon => {
      if (pokemon.isFainted() || !pokemon.isAllowedInChallenge()) {
        return false;
      }
      const color = getSoulLinkThreadColor(pokemon);
      const holders = color ? scope.filter(p => getSoulLinkThreadColor(p) === color) : [];
      return holders.length === 2 && holders.every(p => !p.isFainted());
    });
  });
}

export function canReleaseSoulLinkPokemon(pokemon: Pokemon): boolean {
  if (!isSoulLinkEnabled()) {
    return true;
  }
  const owner = globalScene.getPlayerIndexForPokemon(pokemon);
  return (
    owner !== undefined
    && isSoulLinkPartyChangeSafe(new Map([[owner, globalScene.getPlayerParty(owner).filter(p => p !== pokemon)]]))
  );
}
