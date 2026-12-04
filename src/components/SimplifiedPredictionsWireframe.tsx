import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Fixture, LeagueGroupDTO } from '../core/types.js';
import { formatMatchDateTime } from '../core/dateUtils.js';
import {
  isLeagueFavorited,
  toggleFavoriteLeague,
  useFavoriteLeagues,
} from '../core/favoriteLeagues.js';
import {
  formatLeagueRuleBadge,
  resolveTierRuleFallback,
} from '../core/leagueRules.js';
import { Badge, FavoriteStarButton, PaginationBar, TeamAvatar } from './ui/index.js';

interface SimplifiedPredictionsWireframeProps {
  fixtures: Fixture[];
  groups?: LeagueGroupDTO[];
  onSelectDetail: (fixture: Fixture) => void;
  marketFilter?: string;
  sortBy?: 'DEFAULT' | 'PROB_DESC' | 'PROB_ASC' | 'HOME_DESC' | 'DRAW_DESC' | 'AWAY_DESC';
  onSelectSortBy?: (s: 'DEFAULT' | 'PROB_DESC' | 'PROB_ASC' | 'HOME_DESC' | 'DRAW_DESC' | 'AWAY_DESC') => void;
  selectedFixtureId?: string | number;
}

export const SimplifiedPredictionsWireframe: React.FC<SimplifiedPredictionsWireframeProps> = ({
  fixtures,
  groups,
  onSelectDetail,
  marketFilter = 'MOST_LIKELY',
  sortBy = 'DEFAULT',
  onSelectSortBy,
  selectedFixtureId,
}) => {
  const listTopRef = useRef<HTMLDivElement>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [leagueListPage, setLeagueListPage] = useState<number>(1);
  const [leagueListPageSize, setLeagueListPageSize] = useState<number>(10);
  const [expandedLeagues, setExpandedLeagues] = useState<Record<string, boolean>>({});
  const [leaguePages, setLeaguePages] = useState<Record<string, number>>({});
  const favorites = useFavoriteLeagues();

  // Server already deduplicates and sorts fixtures by active sortBy/marketFilter
  const orderedFixtures = fixtures;

  // O(N) Map reconstruction from server-ordered LeagueGroupDTO[] (zero client sorting or scoring)
  const groupedByLeague = useMemo(() => {
    interface LeagueGroupView {
      leagueKey: string;
      leagueName: string;
      subDivision?: string;
      headerKey: string;
      fixtures: Fixture[];
    }

    const partitionFavoritesFirst = (list: LeagueGroupView[]): LeagueGroupView[] => {
      if (favorites.length === 0) return list;
      const favList: LeagueGroupView[] = [];
      const restList: LeagueGroupView[] = [];
      for (const grp of list) {
        if (isLeagueFavorited(grp.leagueKey, grp.leagueName, favorites)) {
          favList.push(grp);
        } else {
          restList.push(grp);
        }
      }
      return [...favList, ...restList];
    };

    if (groups && groups.length > 0) {
      const fixtureById = new Map<string, Fixture>();
      for (const f of orderedFixtures) {
        if (f.id) fixtureById.set(f.id, f);
      }

      const hydrated: LeagueGroupView[] = [];
      for (const g of groups) {
        const matched: Fixture[] = [];
        for (const id of g.fixtureIds) {
          const item = fixtureById.get(id);
          if (item) matched.push(item);
        }
        if (matched.length > 0) {
          hydrated.push({
            leagueKey: g.leagueKey,
            leagueName: g.leagueName,
            subDivision: g.subDivision,
            headerKey: g.headerKey,
            fixtures: matched,
          });
        }
      }
      if (hydrated.length > 0) {
        return partitionFavoritesFirst(hydrated);
      }
    }

    const groupMap = new Map<string, LeagueGroupView>();
    for (const fixture of orderedFixtures) {
      const leagueKey = fixture.league || fixture.leagueName || 'Other';
      const leagueName = fixture.leagueName || fixture.league || 'Other Competition';
      const subDivision = fixture.stage || fixture.leagueName || fixture.league;
      const headerKey = `${leagueKey}_${subDivision}`;

      let group = groupMap.get(headerKey);
      if (!group) {
        group = {
          leagueKey,
          leagueName,
          subDivision,
          headerKey,
          fixtures: [],
        };
        groupMap.set(headerKey, group);
      }
      group.fixtures.push(fixture);
    }
    return partitionFavoritesFirst(Array.from(groupMap.values()));
  }, [orderedFixtures, groups, favorites]);

  const leagueGroupsSignature = useMemo(
    () => groupedByLeague.map((g) => g.headerKey).join('|'),
    [groupedByLeague]
  );

  useEffect(() => {
    setCurrentPage(1);
    setLeagueListPage(1);
    setLeaguePages({});
  }, [marketFilter, sortBy, leagueGroupsSignature]);

  useEffect(() => {
    setExpandedLeagues((prev) => {
      const next: Record<string, boolean> = {};
      for (const g of groupedByLeague) {
        next[g.headerKey] = prev[g.headerKey] ?? true;
      }
      return next;
    });
  }, [groupedByLeague]);

  const toggleLeagueExpand = (headerKey: string) => {
    setExpandedLeagues((prev) => ({
      ...prev,
      [headerKey]: !prev[headerKey],
    }));
  };

  const totalPages = Math.max(1, Math.ceil(orderedFixtures.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  const paginatedFixtures = useMemo(() => {
    const startIndex = (safeCurrentPage - 1) * pageSize;
    return orderedFixtures.slice(startIndex, startIndex + pageSize);
  }, [orderedFixtures, safeCurrentPage, pageSize]);

  const startItemIndex = orderedFixtures.length === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endItemIndex = Math.min(safeCurrentPage * pageSize, orderedFixtures.length);

  const totalLeaguePages = Math.max(1, Math.ceil(groupedByLeague.length / leagueListPageSize));
  const safeLeagueListPage = Math.min(leagueListPage, totalLeaguePages);

  useEffect(() => {
    if (leagueListPage > totalLeaguePages && totalLeaguePages > 0) {
      setLeagueListPage(totalLeaguePages);
    }
  }, [totalLeaguePages, leagueListPage]);

  const leagueStartIdx = (safeLeagueListPage - 1) * leagueListPageSize;
  const paginatedLeagues = useMemo(() => {
    return groupedByLeague.slice(leagueStartIdx, leagueStartIdx + leagueListPageSize);
  }, [groupedByLeague, leagueStartIdx, leagueListPageSize]);

  const leagueStartDisplay = groupedByLeague.length === 0 ? 0 : leagueStartIdx + 1;
  const leagueEndDisplay = Math.min(
    safeLeagueListPage * leagueListPageSize,
    groupedByLeague.length
  );



  const renderFixtureRow = (fixture: Fixture, showLeagueInRow: boolean, index = 0) => {
    const isLive = fixture.status === 'LIVE';
    const isSelected = selectedFixtureId !== undefined && String(selectedFixtureId) === String(fixture.id);
    const kickOff = formatMatchDateTime(fixture.matchDate, fixture.kickOffTime || '19:00', fixture.timestamp).timeStr;
    const hasPred = fixture.hasPrediction ?? Boolean(fixture.prediction || fixture.probs);
    const probs = fixture.probs;

    const homeProb = hasPred && probs ? probs.home : null;
    const drawProb = hasPred && probs ? probs.draw : null;
    const awayProb = hasPred && probs ? probs.away : null;
    const over25 = hasPred && probs ? probs.over25 : null;
    const under25 = hasPred && probs ? probs.under25 : null;
    const bttsYes = hasPred && probs ? probs.bttsYes : null;
    const bttsNo = hasPred && probs ? probs.bttsNo : null;

    const pick = (() => {
      if (!hasPred) return null;
      if (marketFilter !== 'MOST_LIKELY' && fixture.activeMarketPick) {
        return {
          type: 'MARKET',
          shortLabel: fixture.activeMarketPick.shortLabel,
          label: fixture.activeMarketPick.label,
          probabilityPercent: fixture.activeMarketPick.probabilityPercent,
          probabilityFormatted: fixture.activeMarketPick.probabilityFormatted,
        };
      }
      if (marketFilter === 'COMBOS' && fixture.comboPick) {
        return {
          type: 'COMBO',
          shortLabel: fixture.comboPick.shortLabel,
          label: fixture.comboPick.label,
          probabilityPercent: fixture.comboPick.probabilityPercent,
          probabilityFormatted: fixture.comboPick.probabilityFormatted,
        };
      }
      if (marketFilter === 'DOUBLE_CHANCE') {
        if (fixture.dcPick) {
          return {
            type: fixture.dcPick.shortLabel,
            shortLabel: fixture.dcPick.shortLabel,
            label: fixture.dcPick.label,
            probabilityPercent: fixture.dcPick.probabilityPercent,
            probabilityFormatted: fixture.dcPick.probabilityFormatted,
          };
        }
        if (homeProb !== null && drawProb !== null && awayProb !== null) {
          const dc1X = Math.min(99, homeProb + drawProb);
          const dcX2 = Math.min(99, awayProb + drawProb);
          const bestDc = [
            { sl: '1X', label: `${fixture.homeTeam} or Draw (1X)`, pct: dc1X },
            { sl: 'X2', label: `Draw or ${fixture.awayTeam} (X2)`, pct: dcX2 },
          ].sort((a, b) => b.pct - a.pct)[0];
          return {
            type: bestDc.sl,
            shortLabel: bestDc.sl,
            label: bestDc.label,
            probabilityPercent: bestDc.pct,
            probabilityFormatted: `${bestDc.pct.toFixed(1)}%`,
          };
        }
      }
      if (marketFilter === 'OVER_UNDER' && over25 !== null && under25 !== null) {
        const isOver = over25 >= under25;
        const pct = isOver ? over25 : under25;
        return {
          type: isOver ? 'O2.5' : 'U2.5',
          shortLabel: isOver ? 'O2.5' : 'U2.5',
          label: isOver ? 'Over 2.5 Goals' : 'Under 2.5 Goals',
          probabilityPercent: pct,
          probabilityFormatted: `${pct.toFixed(1)}%`,
        };
      }
      if (marketFilter === 'BTTS' && bttsYes !== null && bttsNo !== null) {
        const isYes = bttsYes >= bttsNo;
        const pct = isYes ? bttsYes : bttsNo;
        return {
          type: isYes ? 'BTTS_Y' : 'BTTS_N',
          shortLabel: isYes ? 'GG' : 'NG',
          label: isYes ? 'Both Teams To Score (Yes)' : 'Both Teams To Score (No)',
          probabilityPercent: pct,
          probabilityFormatted: `${pct.toFixed(1)}%`,
        };
      }
      if (marketFilter === 'MOST_LIKELY' && fixture.highestPick) {
        const sl =
          fixture.highestPick.type === 'BTTS_Y'
            ? 'GG'
            : fixture.highestPick.type === 'BTTS_N'
            ? 'NG'
            : fixture.highestPick.shortLabel;
        return {
          ...fixture.highestPick,
          shortLabel: sl,
        };
      }
      return fixture.authoritativePick || null;
    })();

    return (
      <div
        key={`${fixture.id}_${index}`}
        role="button"
        tabIndex={0}
        onClick={() => onSelectDetail(fixture)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectDetail(fixture);
          }
        }}
        className={`group flex items-center justify-between min-h-[2.375rem] px-2.5 py-1 border-b border-theme-subdued last:border-b-0 transition-all duration-150 cursor-pointer gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent ${
          isSelected
            ? 'bg-theme-primary-subtle'
            : isLive
            ? 'bg-rose-50/30 dark:bg-rose-950/20 hover:bg-rose-50/60 dark:hover:bg-rose-950/40'
            : 'bg-transparent hover:bg-theme-subtle'
        }`}
      >
        {/* Match Info Column */}
        <div className="flex-1 flex flex-col justify-center min-w-0 pr-1">
          {/* Home Team */}
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <TeamAvatar src={fixture.homeBadge} name={fixture.homeTeam} size="xs" />
              <span
                className="font-semibold text-sm truncate whitespace-nowrap text-theme-main"
                title={fixture.homeTeam}
              >
                {fixture.homeTeam}
              </span>
            </div>
            {fixture.score && fixture.score.home !== undefined && (
              <span
                className={`tabular-nums text-sm shrink-0 font-bold ${
                  isLive
                    ? 'min-w-[1.25rem] h-[1.125rem] inline-flex items-center justify-center px-1.5 rounded-sm bg-theme-live text-white text-xs leading-none'
                    : 'min-w-[0.875rem] text-right text-theme-main'
                }`}
              >
                {fixture.score.home}
              </span>
            )}
          </div>

          {/* Away Team */}
          <div className="flex items-center justify-between gap-1.5 min-w-0 mt-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <TeamAvatar src={fixture.awayBadge} name={fixture.awayTeam} size="xs" />
              <span
                className="font-normal text-sm truncate whitespace-nowrap text-theme-sub"
                title={fixture.awayTeam}
              >
                {fixture.awayTeam}
              </span>
            </div>
            {fixture.score && fixture.score.away !== undefined && (
              <span
                className={`tabular-nums text-sm shrink-0 font-bold ${
                  isLive
                    ? 'min-w-[1.25rem] h-[1.125rem] inline-flex items-center justify-center px-1.5 rounded-sm bg-theme-live text-white text-xs leading-none'
                    : 'min-w-[0.875rem] text-right text-theme-main'
                }`}
              >
                {fixture.score.away}
              </span>
            )}
          </div>

          {/* Subtext info: Kickoff time, Status, League */}
          <div className="flex items-center gap-1.5 mt-0.5 text-xs font-normal tabular-nums whitespace-nowrap min-w-0 truncate">
            {isLive ? (
              <span className="h-[1rem] inline-flex items-center gap-1 px-2 rounded-sm bg-theme-live text-white font-bold text-2xs leading-none animate-pulse shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                <span>LIVE {fixture.minute ? `${fixture.minute}'` : ''}</span>
              </span>
            ) : null}
            {showLeagueInRow && (
              <>
                <span
                  className="text-theme-sub truncate max-w-[5.625rem] font-normal"
                  title={fixture.leagueName || fixture.league}
                >
                  {fixture.leagueName || fixture.league}
                </span>
                <span aria-hidden="true" className="text-theme-dim shrink-0">·</span>
              </>
            )}
            {!isLive && (
              <span className="text-theme-dim shrink-0 font-normal tabular-nums">
                {kickOff}
              </span>
            )}
          </div>
        </div>

        {/* Prediction Data Columns */}
        <div className="flex items-center justify-end gap-1 sm:gap-2.5 shrink-0">
          {/* Section 1: Highest Probability Pick */}
          {(() => {
            const tier = marketFilter === 'MOST_LIKELY' ? fixture.mostLikelyOutcome?.convictionTier : undefined;
            const reason = marketFilter === 'MOST_LIKELY' ? fixture.mostLikelyOutcome?.selectionReason : undefined;
            const isTwoWayCoinFlip =
              (marketFilter === 'OVER_UNDER' || marketFilter === 'BTTS' || marketFilter === 'DOUBLE_CHANCE') &&
              Boolean(pick && pick.probabilityPercent < 55);
            const isSkipPick = tier === 'SKIP' || isTwoWayCoinFlip;
            return (
              <div
                className="w-[3.75rem] sm:w-[6.25rem] flex items-center justify-center shrink-0"
                title={
                  isSkipPick
                    ? reason || 'Skipped — coin-flip / low-conviction match with no actionable edge'
                    : pick
                    ? `Model Pick: ${pick.label} (${pick.probabilityFormatted})${tier ? ` [${tier}]` : ''}${reason ? ` — ${reason}` : ''}`
                    : 'No Prediction in Database'
                }
              >
                {pick && hasPred ? (
                  isSkipPick ? (
                    <span className="min-w-[2.5rem] px-2 h-[1.3125rem] inline-flex items-center justify-center rounded-md text-2xs leading-none font-semibold bg-theme-subtle text-theme-dim whitespace-nowrap">
                      SKIP
                    </span>
                  ) : (
                    <div className="flex items-center justify-center gap-1 tabular-nums">
                      <span className="min-w-[2rem] max-w-[3.75rem] sm:max-w-[4.625rem] truncate px-1.5 h-[1.3125rem] flex items-center justify-center rounded-md text-2xs leading-none font-bold whitespace-nowrap shrink-0 tabular-nums bg-theme-model-pick text-theme-model-pick-text">
                        {pick.shortLabel || pick.type || '1'}
                      </span>
                      <span className="hidden sm:inline-block w-[1.5625rem] text-right text-xs font-semibold text-theme-main tabular-nums">
                        {pick.probabilityPercent.toFixed(0)}%
                      </span>
                    </div>
                  )
                ) : (
                  <span className="text-sm font-normal text-theme-dim">
                    -
                  </span>
                )}
              </div>
            );
          })()}

          {/* Section 2: Borderless Tabular Probabilities */}
          <div className="flex items-center justify-end gap-0.5 tabular-nums text-sm shrink-0 whitespace-nowrap">
            {marketFilter === 'OVER_UNDER' ? (
              <>
                <span
                  className={`w-[2rem] sm:w-[2.25rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    over25 && over25 >= 50
                      ? 'bg-theme-primary-subtle text-theme-primary font-semibold'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {over25 !== null ? over25.toFixed(0) : '-'}
                </span>
                <span
                  className={`w-[2rem] sm:w-[2.25rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    under25 && under25 >= 50
                      ? 'bg-theme-primary-subtle text-theme-primary font-semibold'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {under25 !== null ? under25.toFixed(0) : '-'}
                </span>
              </>
            ) : marketFilter === 'BTTS' ? (
              <>
                <span
                  className={`w-[2rem] sm:w-[2.25rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    bttsYes && bttsYes >= 50
                      ? 'bg-theme-primary-subtle text-theme-primary font-semibold'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {bttsYes !== null ? bttsYes.toFixed(0) : '-'}
                </span>
                <span
                  className={`w-[2rem] sm:w-[2.25rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    bttsNo && bttsNo >= 50
                      ? 'bg-theme-primary-subtle text-theme-primary font-semibold'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {bttsNo !== null ? bttsNo.toFixed(0) : '-'}
                </span>
              </>
            ) : (
              <>
                <span
                  className={`w-[1.625rem] sm:w-[1.875rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    homeProb && homeProb >= 50
                      ? 'bg-theme-primary-subtle text-theme-primary font-semibold'
                      : homeProb && homeProb >= 35
                      ? 'text-theme-main font-medium'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {homeProb !== null ? homeProb.toFixed(0) : '-'}
                </span>
                <span
                  className={`w-[1.625rem] sm:w-[1.875rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    drawProb && drawProb >= 35
                      ? 'bg-amber-500/12 text-theme-warning font-semibold'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {drawProb !== null ? drawProb.toFixed(0) : '-'}
                </span>
                <span
                  className={`w-[1.625rem] sm:w-[1.875rem] h-[1.3125rem] flex items-center justify-center rounded-md text-sm whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    awayProb && awayProb >= 50
                      ? 'bg-theme-primary-subtle text-theme-primary font-semibold'
                      : awayProb && awayProb >= 35
                      ? 'text-theme-main font-medium'
                      : 'text-theme-sub font-normal'
                  }`}
                >
                  {awayProb !== null ? awayProb.toFixed(0) : '-'}
                </span>
              </>
            )}
          </div>


        </div>
      </div>
    );
  };

  const isPercentageSortActive = sortBy && sortBy !== 'DEFAULT';
  const areAllLeaguesExpanded =
    paginatedLeagues.length > 0 && paginatedLeagues.every((g) => !!expandedLeagues[g.headerKey]);

  const handleToggleAllLeagues = () => {
    setExpandedLeagues((prev) => {
      const next = { ...prev };
      for (const g of paginatedLeagues) {
        next[g.headerKey] = !areAllLeaguesExpanded;
      }
      return next;
    });
  };

  return (
    <div ref={listTopRef} className="w-full max-w-full space-y-2.5 text-theme-main font-sans">
      {orderedFixtures.length === 0 ? (
        <div className="p-6 text-center text-theme-sub bg-theme-card glass-surface border border-theme-subdued rounded-2xl font-medium text-sm">
          No matches found
        </div>
      ) : isPercentageSortActive ? (
        <div className="rounded-2xl overflow-hidden bg-theme-card glass-surface border border-theme-subdued transition-colors">
          <div className="bg-theme-card-elevated border-b border-theme-subdued flex items-center justify-between px-2.5 sm:px-3 py-1.5 gap-1.5 select-none min-h-[2.375rem]">
            <div className="flex-1 flex items-center gap-1.5 min-w-0 pr-1">
              <span className="truncate whitespace-nowrap font-semibold text-base tracking-[-0.01em] text-theme-main">Matches</span>
            </div>
            <div className="flex items-center justify-end gap-1 sm:gap-2.5 shrink-0">
              <div className="w-[3.75rem] sm:w-[6.25rem] flex items-center justify-center shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onSelectSortBy?.(sortBy === 'PROB_DESC' ? 'PROB_ASC' : 'PROB_DESC')
                  }
                  className="h-[1.5rem] flex items-center justify-center gap-1 tabular-nums text-2xs font-medium text-theme-sub hover:text-theme-primary cursor-pointer rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                  title="Sort by Model Pick Probability"
                  aria-label="Sort by Model Pick Probability"
                >
                  <span>PICK</span>
                </button>
              </div>
              <div className="flex items-center justify-end gap-0.5 tabular-nums text-2xs font-medium text-theme-sub shrink-0">
                {marketFilter === 'OVER_UNDER' ? (
                  <>
                    <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">O2.5</span>
                    <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">U2.5</span>
                  </>
                ) : marketFilter === 'BTTS' ? (
                  <>
                    <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">YES</span>
                    <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">NO</span>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectSortBy?.(sortBy === 'HOME_DESC' ? 'DEFAULT' : 'HOME_DESC')
                      }
                      className={`h-[1.5rem] w-[1.625rem] sm:w-[1.875rem] flex items-center justify-center rounded-md cursor-pointer hover:text-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent ${
                        sortBy === 'HOME_DESC' ? 'text-theme-primary font-semibold' : ''
                      }`}
                      title="Sort by Home Win %"
                      aria-label="Sort by Home Win %"
                    >
                      <span>1</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectSortBy?.(sortBy === 'DRAW_DESC' ? 'DEFAULT' : 'DRAW_DESC')
                      }
                      className={`h-[1.5rem] w-[1.625rem] sm:w-[1.875rem] flex items-center justify-center rounded-md cursor-pointer hover:text-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent ${
                        sortBy === 'DRAW_DESC' ? 'text-theme-primary font-semibold' : ''
                      }`}
                      title="Sort by Draw %"
                      aria-label="Sort by Draw %"
                    >
                      <span>X</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectSortBy?.(sortBy === 'AWAY_DESC' ? 'DEFAULT' : 'AWAY_DESC')
                      }
                      className={`h-[1.5rem] w-[1.625rem] sm:w-[1.875rem] flex items-center justify-center rounded-md cursor-pointer hover:text-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent ${
                        sortBy === 'AWAY_DESC' ? 'text-theme-primary font-semibold' : ''
                      }`}
                      title="Sort by Away Win %"
                      aria-label="Sort by Away Win %"
                    >
                      <span>2</span>
                    </button>
                  </>
                )}
              </div>
              <span className="w-3.5 shrink-0" aria-hidden="true" />
            </div>
          </div>
          <div className="bg-transparent">
            {paginatedFixtures.map((fixture, idx) => renderFixtureRow(fixture, true, idx))}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {groupedByLeague.length > 1 && (
            <div className="flex items-center justify-between px-1 py-0.5 text-xs text-theme-sub">
              <span className="font-normal tabular-nums">
                {groupedByLeague.length} competitions · {orderedFixtures.length} {orderedFixtures.length === 1 ? 'match' : 'matches'}
                {totalLeaguePages > 1 ? ` · Page ${safeLeagueListPage}/${totalLeaguePages}` : ''}
              </span>
              <button
                type="button"
                onClick={handleToggleAllLeagues}
                className="h-[1.5rem] inline-flex items-center text-xs font-medium text-theme-sub hover:text-theme-primary hover:bg-theme-card transition-colors cursor-pointer px-2.5 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
              >
                <span>{areAllLeaguesExpanded ? 'Collapse all' : 'Expand all'}</span>
              </button>
            </div>
          )}

          {paginatedLeagues.map((group) => {
            const isExpanded = !!expandedLeagues[group.headerKey];
            const isCollapsed = !isExpanded;
            const panelId = `league-accordion-${group.headerKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const totalGroupMatches = group.fixtures.length;
            const showLeaguePagination = totalGroupMatches > pageSize;
            const totalGroupPages = Math.max(1, Math.ceil(totalGroupMatches / pageSize));
            const rawGroupPage = leaguePages[group.headerKey] || 1;
            const safeGroupPage = Math.min(rawGroupPage, totalGroupPages);
            const groupStartIdx = (safeGroupPage - 1) * pageSize;
            const visibleGroupFixtures = showLeaguePagination
              ? group.fixtures.slice(groupStartIdx, groupStartIdx + pageSize)
              : group.fixtures;

            const isFavLeague = isLeagueFavorited(group.leagueKey, group.leagueName, favorites);
            const groupRule =
              group.fixtures.find((f) => f.prediction?.leagueRuleContext)?.prediction?.leagueRuleContext ||
              resolveTierRuleFallback(group.leagueKey, group.leagueName, group.subDivision);
            const ruleBadge = formatLeagueRuleBadge(groupRule);
            const ruleBadgeVariant = ruleBadge.variant === 'neutral' ? 'default' : ruleBadge.variant;

            return (
              <div
                key={group.headerKey}
                className="rounded-2xl overflow-hidden bg-theme-card glass-surface border border-theme-subdued transition-colors"
              >
                {isCollapsed ? (
                  <div className="w-full min-h-[2.125rem] flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-transparent hover:bg-theme-card-elevated transition-colors select-none">
                    <FavoriteStarButton
                      size="xs"
                      isFavorite={isFavLeague}
                      label={group.leagueName}
                      onToggle={() =>
                        toggleFavoriteLeague({
                          code: group.leagueKey,
                          name: group.leagueName,
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => toggleLeagueExpand(group.headerKey)}
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className="font-semibold text-theme-main text-xs leading-snug tracking-[-0.01em] truncate"
                          title={group.subDivision || group.leagueName}
                        >
                          {group.subDivision || group.leagueName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant={ruleBadgeVariant} size="xs" title={ruleBadge.title}>
                          <span className="sm:hidden">{ruleBadge.shortTag}</span>
                          <span className="hidden sm:inline">{ruleBadge.label}</span>
                        </Badge>
                        <span className="h-[1.25rem] min-w-[1.375rem] px-1.5 rounded-md bg-theme-subtle text-theme-sub text-2xs font-medium tabular-nums flex items-center justify-center shrink-0">
                          {totalGroupMatches}
                        </span>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-theme-sub shrink-0 transition-transform duration-200 rotate-0"
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-2.5 sm:px-3 py-1.5 gap-1.5 select-none transition-colors min-h-[2.125rem] bg-theme-card-elevated border-b border-theme-subdued">
                    <div className="flex-1 flex items-center gap-1.5 min-w-0 pr-1">
                      <FavoriteStarButton
                        size="xs"
                        isFavorite={isFavLeague}
                        label={group.leagueName}
                        onToggle={() =>
                          toggleFavoriteLeague({
                            code: group.leagueKey,
                            name: group.leagueName,
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => toggleLeagueExpand(group.headerKey)}
                        aria-expanded={isExpanded}
                        aria-controls={panelId}
                        className="flex-1 min-h-[1.5rem] flex items-center gap-1.5 sm:gap-2 text-left cursor-pointer rounded-lg hover:text-theme-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent min-w-0"
                      >
                        <span className="font-semibold text-theme-main text-xs leading-snug tracking-[-0.01em] truncate sm:break-words">
                          {group.subDivision || group.leagueName}
                        </span>
                        <span className="text-theme-dim tabular-nums text-2xs font-medium shrink-0">
                          · {totalGroupMatches}
                        </span>
                        <Badge variant={ruleBadgeVariant} size="xs" title={ruleBadge.title} className="ml-auto sm:ml-0">
                          <span className="sm:hidden">{ruleBadge.shortTag}</span>
                          <span className="hidden sm:inline">{ruleBadge.label}</span>
                        </Badge>
                      </button>
                    </div>

                    <div className="flex items-center justify-end gap-1 sm:gap-2.5 shrink-0">
                      <div className="w-[3.75rem] sm:w-[6.25rem] flex items-center justify-center shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectSortBy?.('PROB_DESC')}
                          className="h-[1.5rem] flex items-center justify-center tabular-nums text-2xs font-medium text-theme-sub hover:text-theme-primary cursor-pointer rounded-md px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                          title="Click to sort table by Model Pick %"
                          aria-label="Sort table by Model Pick %"
                        >
                          <span>PICK</span>
                        </button>
                      </div>
                      <div className="flex items-center justify-end gap-0.5 tabular-nums text-2xs font-medium text-theme-sub shrink-0">
                        {marketFilter === 'OVER_UNDER' ? (
                          <>
                            <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">O2.5</span>
                            <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">U2.5</span>
                          </>
                        ) : marketFilter === 'BTTS' ? (
                          <>
                            <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">YES</span>
                            <span className="w-[2rem] sm:w-[2.25rem] h-[1.5rem] flex items-center justify-center text-center">NO</span>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectSortBy?.('HOME_DESC')}
                              className="h-[1.5rem] w-[1.625rem] sm:w-[1.875rem] flex items-center justify-center text-center shrink-0 hover:text-theme-primary cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                              title="Sort by Home Win %"
                              aria-label="Sort by Home Win %"
                            >
                              1
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectSortBy?.('DRAW_DESC')}
                              className="h-[1.5rem] w-[1.625rem] sm:w-[1.875rem] flex items-center justify-center text-center shrink-0 hover:text-theme-primary cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                              title="Sort by Draw %"
                              aria-label="Sort by Draw %"
                            >
                              X
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectSortBy?.('AWAY_DESC')}
                              className="h-[1.5rem] w-[1.625rem] sm:w-[1.875rem] flex items-center justify-center text-center shrink-0 hover:text-theme-primary cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                              title="Sort by Away Win %"
                              aria-label="Sort by Away Win %"
                            >
                              2
                            </button>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleLeagueExpand(group.headerKey)}
                        aria-expanded={isExpanded}
                        aria-controls={panelId}
                        aria-label={`Collapse ${group.subDivision || group.leagueName}`}
                        className="w-5 h-5 -mr-1 flex items-center justify-center rounded-md text-theme-sub hover:text-theme-primary hover:bg-theme-subtle transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                      >
                        <ChevronDown className="w-3.5 h-3.5 transition-transform duration-200 rotate-180" />
                      </button>
                    </div>
                  </div>
                )}

                <AnimatePresence initial={false}>
                  {!isCollapsed && (
                    <motion.div
                      key="league-matches"
                      id={panelId}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden bg-theme-card"
                    >
                      <motion.div
                        initial={{ y: -6 }}
                        animate={{ y: 0 }}
                        exit={{ y: -6 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      >
                        {visibleGroupFixtures.map((fixture, idx) => renderFixtureRow(fixture, false, idx))}
                        {showLeaguePagination && (
                          <PaginationBar
                            embedded
                            currentPage={safeGroupPage}
                            totalPages={totalGroupPages}
                            totalItems={totalGroupMatches}
                            startIndex={groupStartIdx + 1}
                            endIndex={Math.min(safeGroupPage * pageSize, totalGroupMatches)}
                            pageSize={pageSize}
                            onPageChange={(nextPage) =>
                              setLeaguePages((prev) => ({
                                ...prev,
                                [group.headerKey]: nextPage,
                              }))
                            }
                            onPageSizeChange={(size) => {
                              setPageSize(size);
                              setLeaguePages({});
                              setCurrentPage(1);
                            }}
                          />
                        )}
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom league-list pagination for grouped competitions */}
      {!isPercentageSortActive && groupedByLeague.length > 0 && (
        <PaginationBar
          currentPage={safeLeagueListPage}
          totalPages={totalLeaguePages}
          totalItems={groupedByLeague.length}
          startIndex={leagueStartDisplay}
          endIndex={leagueEndDisplay}
          pageSize={leagueListPageSize}
          pageSizeOptions={[5, 10, 20, 50]}
          itemLabel={groupedByLeague.length === 1 ? 'league' : 'leagues'}
          onPageChange={(nextPage) => {
            setLeagueListPage(nextPage);
            listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          onPageSizeChange={(size) => {
            setLeagueListPageSize(size);
            setLeagueListPage(1);
            listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      )}

      {/* Flat list pagination when percentage sort is active */}
      {isPercentageSortActive && orderedFixtures.length > pageSize && (
        <PaginationBar
          currentPage={safeCurrentPage}
          totalPages={totalPages}
          totalItems={orderedFixtures.length}
          startIndex={startItemIndex}
          endIndex={endItemIndex}
          pageSize={pageSize}
          onPageChange={(nextPage) => {
            setCurrentPage(nextPage);
            listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setLeaguePages({});
            setCurrentPage(1);
            listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      )}
    </div>
  );
};
