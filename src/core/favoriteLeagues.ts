import { useEffect, useState } from 'react';
import { FavoriteLeagueEntry } from './types.js';
import { cleanStr, getSlugForCode, matchesLeague } from './leagueMapper.js';

export const FAVORITE_LEAGUES_STORAGE_KEY = 'apex_favorite_leagues_v1';
const FAVORITE_LEAGUES_EVENT = 'apex:favorite-leagues-updated';

let inMemoryFavorites: FavoriteLeagueEntry[] | null = null;
let hasLocalMutation = false;

export function parseLeagueCountryAndName(
  rawName?: string,
  explicitCountry?: string,
  fallbackCode?: string
): { name: string; country?: string } {
  const trimmed = String(rawName || fallbackCode || '').trim();
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0) {
    const prefix = trimmed.slice(0, colonIdx).trim();
    const suffix = trimmed.slice(colonIdx + 1).trim();
    if (suffix) {
      return {
        country: explicitCountry?.trim() || prefix,
        name: suffix,
      };
    }
  }
  return {
    name: trimmed,
    country: explicitCountry?.trim() || undefined,
  };
}

export function formatFavoriteLeagueDisplayName(entry: {
  name: string;
  country?: string;
  code?: string;
}): string {
  const name = (entry.name || entry.code || '').trim();
  const country = (entry.country || '').trim();
  if (
    country &&
    country.toLowerCase() !== 'global' &&
    country.toLowerCase() !== 'international' &&
    !name.toLowerCase().startsWith(country.toLowerCase())
  ) {
    return `${country}: ${name}`;
  }
  return name;
}

function sanitizeFavoriteEntry(raw: any): FavoriteLeagueEntry | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const val = raw.trim();
    if (!val) return null;
    const parsed = parseLeagueCountryAndName(val);
    return {
      code: val,
      name: parsed.name,
      country: parsed.country,
      addedAt: Date.now(),
    };
  }
  if (typeof raw !== 'object') return null;
  const code = String(raw.code || raw.name || '').trim();
  const rawName = String(raw.name || raw.code || '').trim();
  if (!code && !rawName) return null;
  const parsed = parseLeagueCountryAndName(rawName, raw.country, code);
  return {
    code: code || rawName,
    name: parsed.name || code,
    country: parsed.country,
    addedAt: typeof raw.addedAt === 'number' && Number.isFinite(raw.addedAt) ? raw.addedAt : Date.now(),
  };
}

function readFromStorage(): FavoriteLeagueEntry[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return inMemoryFavorites || [];
  }
  try {
    const raw = localStorage.getItem(FAVORITE_LEAGUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: FavoriteLeagueEntry[] = [];
    for (const item of parsed) {
      const clean = sanitizeFavoriteEntry(item);
      if (clean && !list.some((existing) => isSameFavoriteEntry(existing, clean))) {
        list.push(clean);
      }
    }
    return list;
  } catch {
    return [];
  }
}

function writeToStorage(entries: FavoriteLeagueEntry[]): void {
  inMemoryFavorites = entries;
  if (typeof window === 'undefined') return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FAVORITE_LEAGUES_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(FAVORITE_LEAGUES_EVENT));
}

export function isSameFavoriteEntry(a: FavoriteLeagueEntry, b: FavoriteLeagueEntry): boolean {
  return isFavoriteLeagueMatch(a, b.code, formatFavoriteLeagueDisplayName(b));
}

export function getFavoriteLeagues(): FavoriteLeagueEntry[] {
  if (inMemoryFavorites === null) {
    inMemoryFavorites = readFromStorage();
  }
  return inMemoryFavorites;
}

export function setFavoriteLeagues(entries: FavoriteLeagueEntry[], markMutated = true): FavoriteLeagueEntry[] {
  if (markMutated) hasLocalMutation = true;
  const deduped: FavoriteLeagueEntry[] = [];
  for (const item of entries) {
    const clean = sanitizeFavoriteEntry(item);
    if (clean && !deduped.some((existing) => isSameFavoriteEntry(existing, clean))) {
      deduped.push(clean);
    }
  }
  writeToStorage(deduped);
  return deduped;
}

/**
 * Hydrates client favorites from server EngineSettings when client storage has not been initialized
 * or mutated locally in this session.
 */
export function syncFavoriteLeaguesFromSettings(serverFavorites?: FavoriteLeagueEntry[] | null): FavoriteLeagueEntry[] {
  if (!Array.isArray(serverFavorites)) return getFavoriteLeagues();

  const hasStoredKey =
    typeof localStorage !== 'undefined' && localStorage.getItem(FAVORITE_LEAGUES_STORAGE_KEY) !== null;

  if (hasLocalMutation || hasStoredKey) {
    return getFavoriteLeagues();
  }

  return setFavoriteLeagues(serverFavorites, false);
}

export function isFavoriteLeagueMatch(
  fav: Pick<FavoriteLeagueEntry, 'code' | 'name' | 'country'>,
  leagueCode?: string,
  leagueName?: string,
  explicitCountry?: string
): boolean {
  const favCodeClean = fav.code ? cleanStr(fav.code) : '';
  const itemCodeClean = leagueCode ? cleanStr(leagueCode) : '';

  if (favCodeClean && itemCodeClean && favCodeClean === itemCodeClean) {
    return true;
  }

  // Canonical slug equivalence (e.g. E0 <-> england_premier_league <-> ENG-PL)
  if (fav.code && leagueCode) {
    const favSlug = cleanStr(getSlugForCode(fav.code));
    const itemSlug = cleanStr(getSlugForCode(leagueCode));
    if (favSlug && itemSlug && favSlug === itemSlug) {
      return true;
    }
  }

  const fullFavName = formatFavoriteLeagueDisplayName(fav);
  const fullItemName =
    explicitCountry && leagueName && !leagueName.toLowerCase().startsWith(explicitCountry.toLowerCase())
      ? `${explicitCountry}: ${leagueName}`
      : leagueName || '';

  const favFullClean = cleanStr(fullFavName);
  const itemFullClean = cleanStr(fullItemName);

  if (favFullClean && itemFullClean && favFullClean === itemFullClean) {
    return true;
  }

  // Country-safe name fallback: avoid matching "England: Premier League" to "Ukraine: Premier League"
  if (fav.country && explicitCountry) {
    if (cleanStr(fav.country) !== cleanStr(explicitCountry)) {
      return false;
    }
  } else if (fav.country && fullItemName.includes(':')) {
    const itemPrefix = cleanStr(fullItemName.split(':')[0]);
    const favCountryClean = cleanStr(fav.country);
    if (itemPrefix && favCountryClean && itemPrefix !== favCountryClean) {
      return false;
    }
  }

  // Check canonical alias match using qualified query first, then code if distinct/canonical
  if (favFullClean && matchesLeague(leagueCode, fullItemName, fullFavName)) {
    return true;
  }

  if (fav.code && fav.code !== fav.name && matchesLeague(leagueCode, fullItemName, fav.code)) {
    return true;
  }

  return false;
}

export function isLeagueFavorited(
  leagueCode?: string,
  leagueName?: string,
  favorites?: FavoriteLeagueEntry[],
  explicitCountry?: string
): boolean {
  const list = favorites ?? getFavoriteLeagues();
  if (!list || list.length === 0) return false;
  return list.some((fav) => isFavoriteLeagueMatch(fav, leagueCode, leagueName, explicitCountry));
}

export function matchesAnyFavoriteLeague(
  leagueCode: string | undefined,
  leagueName: string | undefined,
  favorites: Array<string | Pick<FavoriteLeagueEntry, 'code' | 'name' | 'country'>>
): boolean {
  if (!favorites || favorites.length === 0) return false;
  return favorites.some((fav) => {
    if (typeof fav === 'string') {
      return matchesLeague(leagueCode, leagueName, fav);
    }
    return isFavoriteLeagueMatch(fav, leagueCode, leagueName);
  });
}

export function toggleFavoriteLeague(input: {
  code?: string;
  name?: string;
  country?: string;
}): { favorites: FavoriteLeagueEntry[]; added: boolean; entry: FavoriteLeagueEntry } {
  const parsed = parseLeagueCountryAndName(input.name || input.code, input.country, input.code);
  const candidate: FavoriteLeagueEntry = {
    code: (input.code || parsed.name || '').trim(),
    name: parsed.name || (input.code || '').trim(),
    country: parsed.country,
    addedAt: Date.now(),
  };

  const current = getFavoriteLeagues();
  const fullCandidateName = formatFavoriteLeagueDisplayName(candidate);
  const existingIdx = current.findIndex((fav) =>
    isFavoriteLeagueMatch(fav, candidate.code, fullCandidateName, candidate.country)
  );

  if (existingIdx >= 0) {
    const next = current.filter((_, idx) => idx !== existingIdx);
    setFavoriteLeagues(next, true);
    return { favorites: next, added: false, entry: candidate };
  }

  const next = [candidate, ...current];
  setFavoriteLeagues(next, true);
  return { favorites: next, added: true, entry: candidate };
}

export function buildFavoriteFilterTokens(favorites?: FavoriteLeagueEntry[]): string[] {
  const list = favorites ?? getFavoriteLeagues();
  return list
    .map((f) => {
      const code = (f.code || '').trim();
      const full = formatFavoriteLeagueDisplayName(f);
      return code || full;
    })
    .filter(Boolean);
}

export function subscribeFavoriteLeagues(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = () => listener();
  const handleStorage = (e: StorageEvent) => {
    if (e.key === FAVORITE_LEAGUES_STORAGE_KEY) {
      inMemoryFavorites = readFromStorage();
      listener();
    }
  };
  window.addEventListener(FAVORITE_LEAGUES_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(FAVORITE_LEAGUES_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useFavoriteLeagues(): FavoriteLeagueEntry[] {
  const [favorites, setFavorites] = useState<FavoriteLeagueEntry[]>(() => getFavoriteLeagues());

  useEffect(() => {
    setFavorites(getFavoriteLeagues());
    return subscribeFavoriteLeagues(() => {
      setFavorites(getFavoriteLeagues());
    });
  }, []);

  return favorites;
}
