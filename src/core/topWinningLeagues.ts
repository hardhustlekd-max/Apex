import { isFavoriteLeagueMatch } from './favoriteLeagues.js';

export interface TopWinningLeagueInput {
  code?: string;
  name: string;
  country?: string;
  won: number;
  lost: number;
  voidCount?: number;
}

export interface TopWinningLeagueStat {
  code: string;
  name: string;
  country?: string;
  won: number;
  lost: number;
  voidCount: number;
  settled: number;
  winRate: number;
  wilsonScore: number;
  isTopWinning: boolean;
  topWinningRank?: number;
}

export interface TopWinningLeagueRef {
  code?: string;
  name: string;
  country?: string;
  won: number;
  lost: number;
  settled: number;
  winRate: number;
  topWinningRank: number;
}

/**
 * Wilson lower-bound score (z = 1.28 ~ 90% one-sided confidence) to rank
 * leagues by prediction history win rate while factoring in sample size.
 */
export function computeWilsonLowerBound(
  won: number,
  settled: number,
  z = 1.28
): number {
  if (!Number.isFinite(won) || !Number.isFinite(settled) || settled <= 0 || won <= 0) {
    return 0;
  }
  const p = Math.min(1, Math.max(0, won / settled));
  const z2 = z * z;
  const denom = 1 + z2 / settled;
  const center = p + z2 / (2 * settled);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * settled)) / settled);
  return Math.max(0, Number(((center - margin) / denom).toFixed(6)));
}

/**
 * Computes win-rate & Wilson confidence rankings across leagues from historical
 * evaluation outcomes and marks up to `maxTopCount` qualifying Top Winning Leagues.
 */
export function rankTopWinningLeagues<T extends TopWinningLeagueInput>(
  items: T[],
  maxTopCount = 15
): Array<T & TopWinningLeagueStat> {
  const enriched: Array<T & TopWinningLeagueStat> = items.map((item) => {
    const won = Math.max(0, Number(item.won || 0));
    const lost = Math.max(0, Number(item.lost || 0));
    const voidCount = Math.max(0, Number(item.voidCount || 0));
    const settled = won + lost;
    const winRate = settled > 0 ? Number(((won / settled) * 100).toFixed(1)) : 0;
    const wilsonScore = computeWilsonLowerBound(won, settled, 1.28);

    return {
      ...item,
      code: String(item.code || item.name || '').trim(),
      name: String(item.name || item.code || 'Unknown League').trim(),
      country: item.country,
      won,
      lost,
      voidCount,
      settled,
      winRate,
      wilsonScore,
      isTopWinning: false,
      topWinningRank: undefined,
    };
  });

  const eligible = enriched.filter((entry) => entry.settled > 0 && entry.won > 0);
  if (eligible.length === 0) {
    return enriched;
  }

  // Prefer statistically solid winners (settled >= 3, winRate >= 55%, won > lost)
  const strongPool = eligible.filter(
    (entry) => entry.settled >= 3 && entry.winRate >= 55 && entry.won > entry.lost
  );

  let pool: Array<T & TopWinningLeagueStat>;
  if (strongPool.length >= 3) {
    pool = strongPool;
  } else {
    const positiveWinningPool = eligible.filter(
      (entry) => entry.winRate >= 55 && entry.won > entry.lost
    );
    if (positiveWinningPool.length > 0) {
      pool = positiveWinningPool;
    } else {
      const halfOrBetterPool = eligible.filter(
        (entry) => entry.winRate >= 50 && entry.won >= entry.lost
      );
      if (halfOrBetterPool.length > 0) {
        pool = halfOrBetterPool;
      } else {
        pool = eligible.slice(0, Math.min(5, eligible.length));
      }
    }
  }

  const sortedPool = pool
    .slice()
    .sort((a, b) => {
      const wilsonDiff = b.wilsonScore - a.wilsonScore;
      if (Math.abs(wilsonDiff) > 1e-6) return wilsonDiff;
      if (b.won !== a.won) return b.won - a.won;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.settled !== a.settled) return b.settled - a.settled;
      return a.name.localeCompare(b.name);
    })
    .slice(0, Math.max(1, maxTopCount));

  sortedPool.forEach((entry, idx) => {
    entry.isTopWinning = true;
    entry.topWinningRank = idx + 1;
  });

  return enriched;
}

export function extractTopWinningRefs<T extends TopWinningLeagueStat>(
  ranked: T[]
): TopWinningLeagueRef[] {
  return ranked
    .filter((entry) => entry.isTopWinning && entry.topWinningRank !== undefined)
    .slice()
    .sort((a, b) => (a.topWinningRank ?? 999) - (b.topWinningRank ?? 999))
    .map((entry) => ({
      code: entry.code,
      name: entry.name,
      country: entry.country,
      won: entry.won,
      lost: entry.lost,
      settled: entry.settled,
      winRate: entry.winRate,
      topWinningRank: entry.topWinningRank!,
    }));
}

export function matchesTopWinningLeagueRefs(
  leagueCode: string | undefined,
  leagueName: string | undefined,
  refs: Array<Pick<TopWinningLeagueRef, 'code' | 'name' | 'country'>>,
  explicitCountry?: string
): boolean {
  if (!refs || refs.length === 0) return false;
  return refs.some((ref) =>
    isFavoriteLeagueMatch(
      {
        code: ref.code || ref.name,
        name: ref.name,
        country: ref.country,
      },
      leagueCode,
      leagueName,
      explicitCountry
    )
  );
}
