import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Award, ChevronRight, Star } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FeaturedTipDTO,
  FeaturedTipComboOptionDTO,
  Fixture,
  MarketOption,
  BetSelection,
} from '../core/types.js';
import { formatMatchDateTime } from '../core/dateUtils.js';
import { EngineService } from '../services/engineService.js';
import {
  isLeagueFavorited,
  toggleFavoriteLeague,
  useFavoriteLeagues,
} from '../core/favoriteLeagues.js';
import { isDisallowedMarketKey } from '../core/marketEvaluator.js';
import {
  Card,
  FavoriteStarButton,
  LoadingState,
  SectionHeader,
  SegmentedTabs,
  SegmentedTabItem,
} from './ui/index.js';

interface DailyFeaturedTipProps {
  onSelectDetail?: (fixture: Fixture) => void;
  onAddSelection?: (selection: BetSelection) => void;
  onAddCombo?: (selections: BetSelection[]) => void;
  selectedSelections?: BetSelection[];
  refreshKey?: number;
}

type FeaturedMarketCategory =
  | 'ALL'
  | '1X2'
  | 'DOUBLE_CHANCE'
  | 'OVER_UNDER'
  | 'BTTS'
  | 'COMBOS'
  | 'TEAM_GOALS'
  | 'SPECIALS';

type ComboSubFilter = 'ALL' | 'WIN_GOALS' | 'DC_GOALS' | 'BTTS_COMBOS';

const MARKET_CATEGORY_META: Array<{ id: Exclude<FeaturedMarketCategory, 'ALL'>; label: string }> = [
  { id: '1X2', label: '1X2' },
  { id: 'DOUBLE_CHANCE', label: 'Double Chance' },
  { id: 'OVER_UNDER', label: 'O/U' },
  { id: 'BTTS', label: 'BTTS' },
  { id: 'COMBOS', label: 'Combos' },
  { id: 'TEAM_GOALS', label: 'Team Markets' },
  { id: 'SPECIALS', label: 'Specials' },
];

const COMBO_SUBFILTER_META: Array<{ id: ComboSubFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'WIN_GOALS', label: 'Win & Goals' },
  { id: 'DC_GOALS', label: 'DC & Goals' },
  { id: 'BTTS_COMBOS', label: 'BTTS Combos' },
];

function getMarketCategory(key: MarketOption['key']): Exclude<FeaturedMarketCategory, 'ALL'> {
  if (key === 'HOME_WIN' || key === 'DRAW' || key === 'AWAY_WIN') return '1X2';
  if (key.startsWith('DOUBLE_CHANCE_') || key.startsWith('DNB_')) return 'DOUBLE_CHANCE';
  if (key.startsWith('OVER_') || key.startsWith('UNDER_')) return 'OVER_UNDER';
  if (key.startsWith('BTTS_')) return 'BTTS';
  if (key.startsWith('COMBO_') || key === 'HOME_WIN_TO_NIL' || key === 'AWAY_WIN_TO_NIL') return 'COMBOS';
  if (key.startsWith('HOME_') || key.startsWith('AWAY_')) return 'TEAM_GOALS';
  return 'SPECIALS';
}

function getComboSubGroup(key: string): Exclude<ComboSubFilter, 'ALL'> {
  if (key.includes('BTTS')) return 'BTTS_COMBOS';
  if (key.startsWith('COMBO_1X_') || key.startsWith('COMBO_X2_') || key.startsWith('COMBO_12_')) return 'DC_GOALS';
  return 'WIN_GOALS';
}

function computeClientFallbackOdds(prob: number): number {
  const raw = prob > 0 ? 1 / prob : 1.5;
  return Number(Math.max(1.02, Math.min(50, raw)).toFixed(2));
}

export const DailyFeaturedTip: React.FC<DailyFeaturedTipProps> = ({
  onSelectDetail,
  onAddSelection,
  onAddCombo,
  selectedSelections = [],
  refreshKey = 0,
}) => {
  const [tips, setTips] = useState<FeaturedTipDTO[]>([]);
  const [comboMarketsByFixture, setComboMarketsByFixture] = useState<Record<string, FeaturedTipComboOptionDTO[]>>({});
  const [loadingCombosForFixture, setLoadingCombosForFixture] = useState<Record<string, boolean>>({});
  const [expandedTipKeys, setExpandedTipKeys] = useState<Record<string, boolean>>({});
  const [comboSubFilters, setComboSubFilters] = useState<Record<string, ComboSubFilter>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [marketFilter, setMarketFilter] = useState<FeaturedMarketCategory>('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const favorites = useFavoriteLeagues();
  const hasLoadedRef = useRef<boolean>(false);

  useEffect(() => {
    let isCancelled = false;
    async function loadFeaturedTips() {
      try {
        if (!hasLoadedRef.current) {
          setIsLoading(true);
        }
        const res = await EngineService.getFeaturedTips(refreshKey > 0);
        if (!isCancelled) {
          const sanitizedTips = (res.tips || []).filter((tip) => {
            const key = String(tip.market?.key || '').toUpperCase();
            if (isDisallowedMarketKey(key)) return false;
            if (tip.convictionTier === 'SKIP') return false;
            const prob = Number(tip.market?.probability ?? 0);
            const isTwoWayNonCombo =
              key.startsWith('OVER_') ||
              key.startsWith('UNDER_') ||
              key.startsWith('BTTS_') ||
              key.startsWith('DOUBLE_CHANCE_') ||
              key.startsWith('HOME_') ||
              key.startsWith('AWAY_') ||
              key.startsWith('MULTIGOALS_');
            if (prob < (isTwoWayNonCombo ? 0.55 : 0.45)) return false;
            const ev = Number(tip.evEdge ?? tip.market?.evEdge ?? 0);
            return Number.isFinite(ev) && ev > 0 && tip.hasScrapedOdds && tip.odds > 1.01;
          });
          setTips(sanitizedTips);
          if (res.comboMarketsByFixture) {
            setComboMarketsByFixture(res.comboMarketsByFixture);
          }
          hasLoadedRef.current = true;
        }
      } catch (err) {
        console.error('Error loading featured EV+ tips from server:', err);
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }
    void loadFeaturedTips();
    return () => {
      isCancelled = true;
    };
  }, [refreshKey]);

  const loadComboOptionsFallback = useCallback(
    async (fixtureId: string) => {
      if (comboMarketsByFixture[fixtureId]?.length || loadingCombosForFixture[fixtureId]) return;
      setLoadingCombosForFixture((prev) => ({ ...prev, [fixtureId]: true }));
      try {
        const detail = await EngineService.getMatchDetail(fixtureId);
        if (detail?.markets?.length) {
          const mOdds = detail.marketOdds;
          const combos: FeaturedTipComboOptionDTO[] = detail.markets
            .filter(
              (m) =>
                m.key.startsWith('COMBO_') &&
                !isDisallowedMarketKey(m.key) &&
                m.probability >= 0.45 &&
                m.isPositiveEV === true &&
                typeof m.evEdge === 'number' &&
                m.evEdge > 0 &&
                typeof m.marketOdds === 'number' &&
                m.marketOdds > 1.01
            )
            .map((m) => ({
              market: m,
              odds: Number((m.marketOdds || computeClientFallbackOdds(m.probability)).toFixed(2)),
              hasScrapedOdds: Boolean(mOdds && m.marketOdds),
              evEdge: m.evEdge,
              fairOdds: computeClientFallbackOdds(m.probability),
              isPositiveEV: true,
              kellyStakeFraction: m.kellyStakeFraction,
            }))
            .sort((a, b) => (b.evEdge ?? 0) - (a.evEdge ?? 0) || b.market.probability - a.market.probability);
          setComboMarketsByFixture((prev) => ({ ...prev, [fixtureId]: combos }));
        }
      } catch (err) {
        console.warn('Failed to load match EV+ combo options:', err);
      } finally {
        setLoadingCombosForFixture((prev) => ({ ...prev, [fixtureId]: false }));
      }
    },
    [comboMarketsByFixture, loadingCombosForFixture]
  );

  const toggleTipAccordion = (tipKey: string, fixture: Fixture, existingCombos: FeaturedTipComboOptionDTO[]) => {
    const nextExpanded = !expandedTipKeys[tipKey];
    setExpandedTipKeys((prev) => ({ ...prev, [tipKey]: nextExpanded }));
    if (nextExpanded && existingCombos.length === 0) {
      void loadComboOptionsFallback(fixture.id);
    }
  };

  const availableMarketTabs = useMemo<SegmentedTabItem<FeaturedMarketCategory>[]>(() => {
    const counts: Record<Exclude<FeaturedMarketCategory, 'ALL'>, number> = {
      '1X2': 0,
      DOUBLE_CHANCE: 0,
      OVER_UNDER: 0,
      BTTS: 0,
      COMBOS: 0,
      TEAM_GOALS: 0,
      SPECIALS: 0,
    };

    for (const tip of tips) {
      counts[getMarketCategory(tip.market.key)] += 1;
    }

    const tabs: SegmentedTabItem<FeaturedMarketCategory>[] = [
      { id: 'ALL', label: 'All EV+', count: tips.length },
    ];

    for (const meta of MARKET_CATEGORY_META) {
      if (counts[meta.id] > 0) {
        tabs.push({
          id: meta.id,
          label: meta.label,
          count: counts[meta.id],
        });
      }
    }

    return tabs;
  }, [tips]);

  useEffect(() => {
    if (marketFilter !== 'ALL' && !availableMarketTabs.some((t) => t.id === marketFilter)) {
      setMarketFilter('ALL');
    }
  }, [availableMarketTabs, marketFilter]);

  useEffect(() => {
    if (favoritesOnly && favorites.length === 0) {
      setFavoritesOnly(false);
    }
  }, [favoritesOnly, favorites.length]);

  const favoriteTipsCount = useMemo(() => {
    if (favorites.length === 0) return 0;
    return tips.filter((tip) =>
      isLeagueFavorited(tip.fixture.league, tip.fixture.leagueName, favorites)
    ).length;
  }, [tips, favorites]);

  const filteredTips = useMemo(() => {
    let base =
      marketFilter === 'ALL'
        ? tips
        : tips.filter((tip) => getMarketCategory(tip.market.key) === marketFilter);

    if (favoritesOnly && favorites.length > 0) {
      base = base.filter((tip) =>
        isLeagueFavorited(tip.fixture.league, tip.fixture.leagueName, favorites)
      );
    }

    if (favorites.length === 0) return base;
    const favList: FeaturedTipDTO[] = [];
    const restList: FeaturedTipDTO[] = [];
    for (const tip of base) {
      if (isLeagueFavorited(tip.fixture.league, tip.fixture.leagueName, favorites)) {
        favList.push(tip);
      } else {
        restList.push(tip);
      }
    }
    return [...favList, ...restList];
  }, [tips, marketFilter, favoritesOnly, favorites]);

  const uniqueMatchComboTips = useMemo(() => {
    const seen = new Set<string>();
    const unique: FeaturedTipDTO[] = [];
    for (const tip of filteredTips) {
      if (seen.has(tip.fixture.id)) continue;
      seen.add(tip.fixture.id);
      unique.push(tip);
    }
    return unique;
  }, [filteredTips]);

  const filteredTotalOdds = useMemo(() => {
    if (uniqueMatchComboTips.length === 0) return 1.0;
    return Number(uniqueMatchComboTips.reduce((acc, tip) => acc * tip.odds, 1.0).toFixed(2));
  }, [uniqueMatchComboTips]);

  const avgEvPercent = useMemo(() => {
    if (filteredTips.length === 0) return 0;
    const avg = filteredTips.reduce((acc, tip) => acc + (tip.evEdge ?? tip.market.evEdge ?? 0), 0) / filteredTips.length;
    return avg * 100;
  }, [filteredTips]);

  if (isLoading) {
    return <LoadingState variant="spinner" minHeight="min-h-[7.75rem]" label="Scanning EV+ edges..." />;
  }

  if (tips.length === 0) {
    return (
      <Card surface="default" padding="none" radius="2xl" className="overflow-hidden">
        <div className="min-h-[2.5rem] px-3.5 py-2 bg-theme-card-elevated flex items-center justify-between gap-2 flex-wrap">
          <SectionHeader
            title="Featured EV+ Tips"
            icon={<Award className="w-4 h-4" />}
            size="md"
          />
          <span className="text-xs font-medium text-theme-sub">
            Positive Expected Value · Melbet Odds
          </span>
        </div>
        <div className="py-8 px-4 text-center text-sm text-theme-sub">
          No EV+ bet predictions currently exceed the value threshold against live Melbet odds.
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Market Filter + Favorites Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
        <SegmentedTabs<FeaturedMarketCategory>
          items={availableMarketTabs}
          value={marketFilter}
          onChange={setMarketFilter}
          variant="card"
          size="md"
          ariaLabel="Filter featured EV+ tips by market"
          className="max-w-full flex-1 min-w-0"
        />
        {favorites.length > 0 && (
          <button
            type="button"
            onClick={() => setFavoritesOnly((prev) => !prev)}
            aria-pressed={favoritesOnly}
            title={favoritesOnly ? 'Show EV+ tips from all leagues' : 'Show EV+ tips only from favorite leagues'}
            className={`h-[2.125rem] px-3 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 inline-flex items-center gap-1.5 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent ${
              favoritesOnly
                ? 'bg-theme-primary text-theme-primary-text border-transparent font-semibold'
                : 'bg-theme-card border-theme-subdued text-theme-main hover:bg-theme-card-elevated font-medium'
            }`}
          >
            <Star
              strokeWidth={1.9}
              className={`w-3 h-3 shrink-0 ${
                favoritesOnly ? 'fill-current' : 'fill-current text-theme-primary'
              }`}
            />
            <span>Favorites</span>
            <span className="tabular-nums opacity-80">({favoriteTipsCount})</span>
          </button>
        )}
      </div>

      <Card surface="default" padding="none" radius="2xl" className="overflow-hidden">
        <div className="min-h-[2.5rem] px-3.5 py-2 bg-theme-card-elevated flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <SectionHeader
              title="Featured EV+ Tips"
              icon={<Award className="w-4 h-4" />}
              size="md"
            />
            <span className="hidden sm:inline text-xs font-medium text-theme-sub">
              Melbet Odds · Avg +{avgEvPercent.toFixed(1)}% EV
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-sm tabular-nums flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="text-theme-sub font-medium">Total Odds:</span>
              <span className="font-bold text-theme-primary">{filteredTotalOdds.toFixed(2)}x</span>
              <span aria-hidden="true" className="text-theme-dim">·</span>
              <span className="text-xs text-theme-sub font-medium">
                {filteredTips.length} {filteredTips.length === 1 ? 'EV+ bet' : 'EV+ bets'}
                {uniqueMatchComboTips.length !== filteredTips.length
                  ? ` (${uniqueMatchComboTips.length} matches)`
                  : ''}
              </span>
            </div>
            {onAddCombo && uniqueMatchComboTips.length > 0 && (() => {
              const allInSlip = uniqueMatchComboTips.every(({ fixture, market }) =>
                selectedSelections.some((s) => s.fixtureId === fixture.id && s.marketKey === market.key)
              );
              return (
                <button
                  type="button"
                  onClick={() =>
                    onAddCombo(
                      uniqueMatchComboTips.map(({ fixture, market, odds }) => ({
                        fixtureId: fixture.id,
                        homeTeam: fixture.homeTeam,
                        awayTeam: fixture.awayTeam,
                        leagueName: fixture.leagueName,
                        marketKey: market.key,
                        marketName: market.name,
                        odds: Number(odds.toFixed(2)),
                        matchDate: fixture.matchDate,
                        kickOffTime: fixture.kickOffTime,
                        timestamp: fixture.timestamp,
                        score: fixture.score,
                      }))
                    )
                  }
                  className={`h-[1.875rem] px-3 rounded-xl text-xs font-semibold flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent whitespace-nowrap ${
                    allInSlip
                      ? 'bg-theme-primary text-theme-primary-text'
                      : 'bg-theme-primary/15 text-theme-primary hover:bg-theme-primary hover:text-theme-primary-text'
                  }`}
                >
                  <span>{allInSlip ? 'Combo in Slip' : `Add ${uniqueMatchComboTips.length}-Fold Combo`}</span>
                </button>
              );
            })()}
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subdued)]">
          {filteredTips.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-2">
              <p className="text-sm text-theme-sub">
                No EV+ predictions currently match your favorite leagues filter.
              </p>
              {favoritesOnly && (
                <button
                  type="button"
                  onClick={() => setFavoritesOnly(false)}
                  className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer rounded-lg px-2.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                >
                  Show All EV+ Tips
                </button>
              )}
            </div>
          ) : (
          filteredTips.map((tipItem) => {
            const { fixture, market, odds } = tipItem;
            const tipKey = `${fixture.id}_${market.key}`;
            const accordionId = `tip-combos-${tipKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const { timeStr } = formatMatchDateTime(fixture.matchDate, fixture.kickOffTime, fixture.timestamp);
            const probPercent = (market.probability * 100).toFixed(1);
            const evPercent = ((tipItem.evEdge ?? market.evEdge ?? 0) * 100).toFixed(1);
            const fairOdds = tipItem.fairOdds ?? computeClientFallbackOdds(market.probability);
            const kellyPct = ((tipItem.kellyStakeFraction ?? market.kellyStakeFraction ?? 0) * 100).toFixed(1);
            const isExpanded = Boolean(expandedTipKeys[tipKey]);
            const comboOptions = (tipItem.comboMarkets ?? comboMarketsByFixture[fixture.id] ?? []).filter(
              (c) => (c.evEdge ?? c.market.evEdge ?? 0) > 0
            );
            const isLoadingCombos = Boolean(loadingCombosForFixture[fixture.id]);
            const activeComboSubFilter = comboSubFilters[tipKey] ?? 'ALL';
            const filteredComboOptions =
              activeComboSubFilter === 'ALL'
                ? comboOptions
                : comboOptions.filter((c) => getComboSubGroup(c.market.key) === activeComboSubFilter);
            const isTipSelected = selectedSelections.some(
              (s) => s.fixtureId === fixture.id && s.marketKey === market.key
            );
            const isFavLeague = isLeagueFavorited(fixture.league, fixture.leagueName, favorites);

            return (
              <div key={tipKey} className="bg-theme-card">
                {/* Tip Header Row */}
                <div className="min-h-[3.625rem] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-theme-card-elevated transition-colors group">
                  <div className="flex-1 min-w-0 flex items-start gap-2">
                    <FavoriteStarButton
                      size="xs"
                      className="-ml-1 mt-0.5"
                      isFavorite={isFavLeague}
                      label={fixture.leagueName}
                      onToggle={() =>
                        toggleFavoriteLeague({
                          code: fixture.league,
                          name: fixture.leagueName,
                        })
                      }
                    />
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectDetail && onSelectDetail(fixture)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && onSelectDetail) {
                          e.preventDefault();
                          onSelectDetail(fixture);
                        }
                      }}
                      className="flex-1 min-w-0 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent"
                    >
                      <div className="flex items-center gap-1.5 text-xs text-theme-sub flex-wrap">
                        <span className="truncate font-medium">{fixture.leagueName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums shrink-0 font-normal">{timeStr}</span>
                      {tipItem.leagueAccuracy !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className="tabular-nums font-medium text-theme-sub"
                            title={`Historical prediction model accuracy for ${fixture.leagueName}: ${tipItem.leagueAccuracy}% (${tipItem.leagueWonMatches ?? 0} won / ${tipItem.leagueSettledMatches ?? 0} settled)`}
                          >
                            {tipItem.leagueAccuracy.toFixed(0)}% League Acc{tipItem.leagueSettledMatches ? ` (${tipItem.leagueSettledMatches})` : ''}
                          </span>
                        </>
                      )}
                      {(tipItem.convictionTier === 'ELITE' || tipItem.convictionTier === 'HIGH') && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              tipItem.convictionTier === 'ELITE' ? 'text-theme-primary' : 'text-theme-success'
                            }`}
                          >
                            {tipItem.convictionTier === 'ELITE' ? 'Elite Match' : 'High Conf.'}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-base font-semibold text-theme-main truncate mt-0.5 tracking-[-0.01em] group-hover:text-theme-primary transition-colors">
                      {fixture.homeTeam} <span className="text-theme-sub font-normal">vs</span> {fixture.awayTeam}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1 text-sm tabular-nums flex-wrap">
                      <span className="font-semibold text-theme-model-pick">
                        {market.name}
                      </span>
                      <span aria-hidden="true" className="text-theme-dim">·</span>
                      <span className="text-theme-primary font-semibold">
                        Melbet @{odds.toFixed(2)}
                      </span>
                      <span aria-hidden="true" className="text-theme-dim">·</span>
                      <span className="text-xs text-theme-sub font-medium">
                        Fair @{fairOdds.toFixed(2)}
                      </span>
                      {Number(kellyPct) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-theme-dim">·</span>
                          <span className="text-xs text-theme-sub font-medium">
                            Kelly {kellyPct}%
                          </span>
                        </>
                      )}
                      {tipItem.steamDelta !== undefined && Math.abs(tipItem.steamDelta) >= 0.015 && (
                        <>
                          <span aria-hidden="true" className="text-theme-dim">·</span>
                          <span
                            className={`text-xs font-medium ${
                              tipItem.steamDelta > 0 ? 'text-theme-success' : 'text-theme-dim'
                            }`}
                            title="Melbet implied probability change since opening line"
                          >
                            Steam {tipItem.steamDelta > 0 ? '+' : ''}
                            {(tipItem.steamDelta * 100).toFixed(1)}%
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTipAccordion(tipKey, fixture, comboOptions);
                        }}
                        aria-expanded={isExpanded}
                        aria-controls={accordionId}
                        className={`h-[1.875rem] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent whitespace-nowrap ${
                          isExpanded
                            ? 'bg-theme-primary/15 text-theme-primary'
                            : 'bg-theme-subtle text-theme-sub hover:text-theme-main hover:bg-theme-card-elevated'
                        }`}
                        title="Expand EV+ combo bet options"
                      >
                        <span>EV+ Combos{comboOptions.length > 0 ? ` (${comboOptions.length})` : ''}</span>
                      </button>

                      {onAddSelection && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddSelection({
                              fixtureId: fixture.id,
                              homeTeam: fixture.homeTeam,
                              awayTeam: fixture.awayTeam,
                              leagueName: fixture.leagueName,
                              marketKey: market.key,
                              marketName: market.name,
                              odds: Number(odds.toFixed(2)),
                              matchDate: fixture.matchDate,
                              kickOffTime: fixture.kickOffTime,
                              timestamp: fixture.timestamp,
                              score: fixture.score,
                            });
                          }}
                          className={`h-[1.875rem] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent whitespace-nowrap ${
                            isTipSelected
                              ? 'bg-theme-primary text-theme-primary-text'
                              : 'bg-theme-subtle text-theme-main hover:bg-theme-primary/10 hover:text-theme-primary'
                          }`}
                          title="Add to Bet Slip"
                          aria-label="Add to Bet Slip"
                        >
                          <span>{isTipSelected ? 'Added' : '+ Slip'}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <div className="text-right">
                        <div className="text-lg font-bold text-theme-success leading-none tracking-[-0.015em]">
                          +{evPercent}% EV
                        </div>
                        <div className="text-2xs font-medium text-theme-sub mt-0.5">
                          {probPercent}% Model
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-theme-sub group-hover:text-theme-primary transition-colors duration-150" />
                    </div>
                  </div>
                </div>

                {/* Expandable EV+ Combo Bet Options Accordion */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      id={accordionId}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden bg-theme-subtle/40"
                    >
                      <div className="px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-theme-main">
                            EV+ Combo Bet Options
                          </span>
                          <span aria-hidden="true" className="text-theme-dim">·</span>
                          <span className="text-theme-sub tabular-nums">
                            {comboOptions.length} EV+ markets
                          </span>
                        </div>

                        {comboOptions.length > 0 && (
                          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-0.5 bg-theme-card rounded-lg">
                            {COMBO_SUBFILTER_META.map((sub) => {
                              const subCount =
                                sub.id === 'ALL'
                                  ? comboOptions.length
                                  : comboOptions.filter((c) => getComboSubGroup(c.market.key) === sub.id).length;
                              if (sub.id !== 'ALL' && subCount === 0) return null;
                              const isSubActive = activeComboSubFilter === sub.id;
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() =>
                                    setComboSubFilters((prev) => ({
                                      ...prev,
                                      [tipKey]: sub.id,
                                    }))
                                  }
                                  className={`h-[1.5rem] px-2.5 rounded-md text-2xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                                    isSubActive
                                      ? 'bg-theme-primary text-theme-primary-text'
                                      : 'text-theme-sub hover:text-theme-main'
                                  }`}
                                >
                                  {sub.label} ({subCount})
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {isLoadingCombos ? (
                        <div className="py-5 px-4 text-center text-xs text-theme-sub">
                          Loading EV+ combos...
                        </div>
                      ) : filteredComboOptions.length === 0 ? (
                        <div className="py-5 px-4 text-center text-xs text-theme-sub">
                          No EV+ combo markets for this match
                        </div>
                      ) : (
                        <div className="px-3 pb-3 pt-1 grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-[22.5rem] overflow-y-auto overscroll-contain">
                          {filteredComboOptions.map((combo) => {
                            const comboProbPct = (combo.market.probability * 100).toFixed(1);
                            const comboEvPct = ((combo.evEdge ?? combo.market.evEdge ?? 0) * 100).toFixed(1);
                            const isComboSelected = selectedSelections.some(
                              (s) => s.fixtureId === fixture.id && s.marketKey === combo.market.key
                            );

                            return (
                              <div
                                key={combo.market.key}
                                className="rounded-xl bg-theme-card hover:bg-theme-card-elevated px-3 py-2 flex items-center justify-between gap-2.5 transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-theme-main truncate" title={combo.market.name}>
                                    {combo.market.name}
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5 text-2xs tabular-nums flex-wrap">
                                    <span className="font-bold text-theme-success">
                                      +{comboEvPct}% EV
                                    </span>
                                    <span aria-hidden="true" className="text-theme-dim">·</span>
                                    <span className="font-semibold text-theme-primary">
                                      @{combo.odds.toFixed(2)}
                                    </span>
                                    <span aria-hidden="true" className="text-theme-dim">·</span>
                                    <span className="font-medium text-theme-sub">
                                      {comboProbPct}% Model
                                    </span>
                                  </div>
                                </div>

                                {onAddSelection && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAddSelection({
                                        fixtureId: fixture.id,
                                        homeTeam: fixture.homeTeam,
                                        awayTeam: fixture.awayTeam,
                                        leagueName: fixture.leagueName,
                                        marketKey: combo.market.key,
                                        marketName: combo.market.name,
                                        odds: Number(combo.odds.toFixed(2)),
                                        matchDate: fixture.matchDate,
                                        kickOffTime: fixture.kickOffTime,
                                        timestamp: fixture.timestamp,
                                        score: fixture.score,
                                      })
                                    }
                                    className={`h-[1.625rem] px-2.5 rounded-lg text-2xs font-semibold flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent whitespace-nowrap ${
                                      isComboSelected
                                        ? 'bg-theme-primary text-theme-primary-text'
                                        : 'bg-theme-subtle text-theme-main hover:bg-theme-primary/15 hover:text-theme-primary'
                                    }`}
                                    aria-label={`${isComboSelected ? 'Remove' : 'Add'} ${combo.market.name} to Bet Slip`}
                                  >
                                    <span>{isComboSelected ? 'Added' : '+ Slip'}</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
          )}
        </div>
      </Card>
    </div>
  );
};


