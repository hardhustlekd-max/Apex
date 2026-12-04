import React, { useState, useEffect, useMemo } from 'react';
import { Ban, Globe, Search, Star, Trophy } from 'lucide-react';
import { LeagueOptionDTO } from '../core/types.js';
import { EngineService } from '../services/engineService.js';
import {
  isLeagueFavorited,
  toggleFavoriteLeague,
  useFavoriteLeagues,
} from '../core/favoriteLeagues.js';
import { Badge, FavoriteStarButton, Input, Modal, SegmentedTabs } from './ui/index.js';

interface LeagueSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedLeague: string;
  onSelectLeague: (code: string) => void;
  leagues?: LeagueOptionDTO[];
}

type LeagueModalTab = 'ALL' | 'TOP_WINNING' | 'MOST_LOSING' | 'FAVORITES';

export const LeagueSelectorModal: React.FC<LeagueSelectorModalProps> = ({
  isOpen,
  onClose,
  selectedLeague,
  onSelectLeague,
  leagues: providedLeagues,
}) => {
  const [search, setSearch] = useState('');
  const [activeFilterTab, setActiveFilterTab] = useState<LeagueModalTab>('ALL');
  const [loadedLeagues, setLoadedLeagues] = useState<LeagueOptionDTO[]>([]);
  const favorites = useFavoriteLeagues();

  useEffect(() => {
    if (!isOpen && (!providedLeagues || providedLeagues.length === 0)) return;
    if (providedLeagues && providedLeagues.length > 0) {
      setLoadedLeagues(providedLeagues);
      return;
    }
    let cancelled = false;
    EngineService.getLeaguesCatalog().then((list) => {
      if (!cancelled && Array.isArray(list)) {
        setLoadedLeagues(list);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, providedLeagues]);

  const effectiveLeagues = providedLeagues && providedLeagues.length > 0 ? providedLeagues : loadedLeagues;

  const mergedLeagues = useMemo(() => {
    const list = [...effectiveLeagues];
    for (const fav of favorites) {
      const exists = list.some((l) =>
        isLeagueFavorited(l.code, l.name, [fav], l.country)
      );
      if (!exists) {
        list.push({
          code: fav.code,
          name: fav.name,
          country: fav.country || 'International',
        });
      }
    }
    return list;
  }, [effectiveLeagues, favorites]);

  const topWinningLeagues = useMemo(() => {
    return mergedLeagues
      .filter((l) => l.isTopWinning)
      .slice()
      .sort((a, b) => (a.topWinningRank ?? 999) - (b.topWinningRank ?? 999));
  }, [mergedLeagues]);

  const topWinningAggregate = useMemo(() => {
    let won = 0;
    let settled = 0;
    for (const l of topWinningLeagues) {
      won += l.historyWon || 0;
      settled += l.historySettled || 0;
    }
    const winRate = settled > 0 ? Number(((won / settled) * 100).toFixed(1)) : 0;
    return { count: topWinningLeagues.length, won, settled, winRate };
  }, [topWinningLeagues]);

  const mostLosingLeagues = useMemo(() => {
    return mergedLeagues
      .filter((l) => l.isMostLosing)
      .slice()
      .sort((a, b) => (a.mostLosingRank ?? 999) - (b.mostLosingRank ?? 999));
  }, [mergedLeagues]);

  const mostLosingAggregate = useMemo(() => {
    let lost = 0;
    let settled = 0;
    for (const l of mostLosingLeagues) {
      lost += l.historyLost || 0;
      settled += l.historySettled || 0;
    }
    const lossRate = settled > 0 ? Number(((lost / settled) * 100).toFixed(1)) : 0;
    return { count: mostLosingLeagues.length, lost, settled, lossRate };
  }, [mostLosingLeagues]);

  const filteredLeagues = useMemo(() => {
    const q = search.toLowerCase().trim();
    const sourceList =
      activeFilterTab === 'TOP_WINNING'
        ? topWinningLeagues
        : activeFilterTab === 'MOST_LOSING'
        ? mostLosingLeagues
        : mergedLeagues;
    const matched = sourceList.filter((l) => {
      const isFav = isLeagueFavorited(l.code, l.name, favorites, l.country);
      if (activeFilterTab === 'FAVORITES' && !isFav) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        (l.country && l.country.toLowerCase().includes(q)) ||
        l.code.toLowerCase().includes(q)
      );
    });

    if (activeFilterTab === 'TOP_WINNING' || activeFilterTab === 'MOST_LOSING') {
      return matched;
    }

    // Pin favorites to top while preserving order within each group
    const favItems: LeagueOptionDTO[] = [];
    const otherItems: LeagueOptionDTO[] = [];
    for (const l of matched) {
      if (isLeagueFavorited(l.code, l.name, favorites, l.country)) {
        favItems.push(l);
      } else {
        otherItems.push(l);
      }
    }
    return [...favItems, ...otherItems];
  }, [search, mergedLeagues, topWinningLeagues, mostLosingLeagues, favorites, activeFilterTab]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-xl"
      title="Leagues"
      icon={<Globe className="w-4 h-4 stroke-[2.25]" />}
      closeLabel="Close league selector"
      bodyClassName="flex flex-col flex-1 min-h-0 overflow-hidden"
    >
      {/* Search & League Scope Tabs */}
      <div className="px-3 sm:px-3.5 pt-2.5 pb-2 shrink-0 space-y-2">
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          placeholder="Search by league name or country..."
          leftIcon={<Search className="w-3.5 h-3.5" />}
          inputSize="md"
          autoFocus
        />

        <SegmentedTabs<LeagueModalTab>
          items={[
            { id: 'ALL', label: 'All', count: mergedLeagues.length },
            { id: 'TOP_WINNING', label: 'Top Winning', count: topWinningLeagues.length },
            { id: 'MOST_LOSING', label: 'Most Losing', count: mostLosingLeagues.length },
            { id: 'FAVORITES', label: 'Favorites', count: favorites.length },
          ]}
          value={activeFilterTab}
          onChange={setActiveFilterTab}
          variant="subtle"
          size="xs"
          className="w-full"
          ariaLabel="Filter leagues list"
        />
      </div>

      {/* Leagues List */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-3.5 pb-3 overscroll-contain">
        <div className="rounded-xl bg-theme-card divide-y divide-[var(--border-subdued)] overflow-hidden">
          {activeFilterTab === 'ALL' && (
            <button
              type="button"
              onClick={() => {
                onSelectLeague('ALL');
                onClose();
              }}
              className={`w-full min-h-[2.125rem] text-left flex items-center justify-between px-3 py-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-theme-subtle ${
                selectedLeague === 'ALL'
                  ? 'bg-theme-primary-subtle font-semibold text-theme-primary'
                  : 'hover:bg-theme-subtle/70 font-medium text-theme-main'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-theme-primary shrink-0" />
                <span className="text-base">All Leagues Worldwide</span>
              </div>
            </button>
          )}

          {(activeFilterTab === 'ALL' || activeFilterTab === 'TOP_WINNING') &&
            topWinningAggregate.count > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSelectLeague('TOP_WINNING');
                  onClose();
                }}
                className={`w-full min-h-[2.125rem] text-left flex items-center justify-between gap-2 px-3 py-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-theme-subtle ${
                  selectedLeague === 'TOP_WINNING'
                    ? 'bg-theme-primary-subtle font-semibold text-theme-primary'
                    : 'hover:bg-theme-subtle/70 font-medium text-theme-main'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy strokeWidth={2} className="w-3.5 h-3.5 text-theme-success shrink-0" />
                  <span className="text-base truncate">All Top Winning Leagues</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {topWinningAggregate.settled > 0 && (
                    <Badge variant="success" size="xs">
                      {topWinningAggregate.winRate}% win
                    </Badge>
                  )}
                  <span className="text-xs tabular-nums text-theme-sub">
                    {topWinningAggregate.count}
                  </span>
                </div>
              </button>
            )}

          {(activeFilterTab === 'ALL' || activeFilterTab === 'MOST_LOSING') &&
            mostLosingAggregate.count > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSelectLeague('EXCLUDE_LOSING');
                  onClose();
                }}
                className={`w-full min-h-[2.125rem] text-left flex items-center justify-between gap-2 px-3 py-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-theme-subtle ${
                  selectedLeague === 'EXCLUDE_LOSING'
                    ? 'bg-theme-primary-subtle font-semibold text-theme-primary'
                    : 'hover:bg-theme-subtle/70 font-medium text-theme-main'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Ban strokeWidth={2} className="w-3.5 h-3.5 text-theme-danger shrink-0" />
                  <span className="text-base truncate">Exclude Most Losing Leagues</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {mostLosingAggregate.settled > 0 && (
                    <Badge variant="danger" size="xs">
                      {mostLosingAggregate.lossRate}% loss · {mostLosingAggregate.count} excl
                    </Badge>
                  )}
                </div>
              </button>
            )}

          {activeFilterTab !== 'TOP_WINNING' &&
            activeFilterTab !== 'MOST_LOSING' &&
            favorites.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSelectLeague('FAVORITES');
                  onClose();
                }}
                className={`w-full min-h-[2.125rem] text-left flex items-center justify-between px-3 py-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-theme-subtle ${
                  selectedLeague === 'FAVORITES'
                    ? 'bg-theme-primary-subtle font-semibold text-theme-primary'
                    : 'hover:bg-theme-subtle/70 font-medium text-theme-main'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Star strokeWidth={1.9} className="w-3 h-3 fill-current text-theme-primary shrink-0" />
                  <span className="text-base">All Favorite Leagues</span>
                </div>
                <span className="text-xs tabular-nums text-theme-sub shrink-0">
                  {favorites.length}
                </span>
              </button>
            )}

          {filteredLeagues.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-theme-sub">
              {activeFilterTab === 'TOP_WINNING'
                ? 'No settled prediction history wins yet. Evaluate completed matches to rank top winning leagues.'
                : activeFilterTab === 'MOST_LOSING'
                ? 'No net-losing leagues found in prediction history.'
                : activeFilterTab === 'FAVORITES'
                ? 'No favorite leagues yet. Star any league to pin it here.'
                : 'No leagues found'}
            </div>
          ) : (
            filteredLeagues.map((league, idx) => {
              const isSelected =
                selectedLeague.toUpperCase() === league.code.toUpperCase() ||
                selectedLeague.toLowerCase() === league.name.toLowerCase();
              const isFav = isLeagueFavorited(league.code, league.name, favorites, league.country);
              const hasHistoryStats =
                typeof league.historySettled === 'number' && league.historySettled > 0;
              const showLosingView = activeFilterTab === 'MOST_LOSING' || league.isMostLosing;

              return (
                <div
                  key={`${league.code}-${idx}`}
                  className={`w-full min-h-[2.25rem] flex items-center justify-between gap-2 pr-2 transition-colors ${
                    isSelected
                      ? 'bg-theme-primary-subtle'
                      : 'hover:bg-theme-subtle/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectLeague(league.code);
                      onClose();
                    }}
                    className={`flex-1 min-w-0 text-left flex items-center justify-between gap-2 px-3 py-1.5 cursor-pointer focus-visible:outline-none focus-visible:bg-theme-subtle ${
                      isSelected
                        ? 'font-semibold text-theme-primary'
                        : 'font-medium text-theme-main'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {league.isTopWinning && league.topWinningRank !== undefined ? (
                        <span className="text-2xs font-bold tabular-nums text-theme-success shrink-0 min-w-[1.25rem]">
                          #{league.topWinningRank}
                        </span>
                      ) : league.isMostLosing && league.mostLosingRank !== undefined ? (
                        <span className="text-2xs font-bold tabular-nums text-theme-danger shrink-0 min-w-[1.25rem]">
                          #{league.mostLosingRank}
                        </span>
                      ) : (
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isSelected ? 'bg-theme-primary' : 'bg-theme-sub/60'
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex items-baseline gap-1.5 truncate">
                        <span className="text-base truncate">{league.name}</span>
                        <span className="text-xs font-normal text-theme-sub truncate shrink-0">
                          {league.country || 'International'}
                        </span>
                      </div>
                    </div>

                    {hasHistoryStats && (
                      <Badge
                        variant={
                          league.isTopWinning
                            ? 'success'
                            : showLosingView
                            ? 'danger'
                            : 'default'
                        }
                        size="xs"
                        title={`Prediction History: ${league.historyWon ?? 0} Won, ${league.historyLost ?? 0} Lost (${league.historySettled} settled)`}
                      >
                        {activeFilterTab === 'MOST_LOSING'
                          ? `${league.historyLossRate ?? 0}% loss`
                          : `${league.historyWinRate ?? 0}%`}{' '}
                        · {league.historyWon ?? 0}W-{league.historyLost ?? 0}L
                      </Badge>
                    )}
                  </button>

                  <FavoriteStarButton
                    isFavorite={isFav}
                    size="sm"
                    label={league.name}
                    onToggle={() =>
                      toggleFavoriteLeague({
                        code: league.code,
                        name: league.name,
                        country: league.country,
                      })
                    }
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
};
