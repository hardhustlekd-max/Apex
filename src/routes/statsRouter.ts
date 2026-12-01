import { Router } from 'express';
import { db } from '../core/db.js';
import { predictionsDb } from '../core/predictionsDb.js';
import { getSqliteDbStats, getSqliteGateState, isSqliteEnabled } from '../core/sqliteClient.js';
import { collectEngineStatsSummary } from '../services/syncJobService.js';
import {
  auditSettledPredictions,
  runRealModelWalkForwardBacktest,
} from '../core/backtestEngine.js';

export const statsRouter = Router();

statsRouter.get('/', async (_req, res) => {
  try {
    if (!isSqliteEnabled()) {
      const gate = getSqliteGateState();
      return res.json({
        success: true,
        sqliteBlocked: true,
        sqliteGate: gate,
        stats: {
          totalMatches: 0,
          totalTeams: 0,
          dbSizeMB: getSqliteDbStats().sizeMB,
          sqliteStats: getSqliteDbStats(),
          rawFeedsCount: 0,
          upcomingCount: 0,
          predictionsCount: 0,
          upcomingPredictionsCount: 0,
          historicalCount: 0,
          historicalPredictionsCount: 0,
          leagues: [],
        },
      });
    }
    await db.init();
    await predictionsDb.init();
    const stats = await collectEngineStatsSummary();
    res.json({
      success: true,
      sqliteBlocked: false,
      sqliteGate: getSqliteGateState(),
      stats,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to get stats' });
  }
});

statsRouter.get('/calibration', async (req, res) => {
  try {
    if (!isSqliteEnabled()) {
      return res.json({
        success: true,
        sqliteBlocked: true,
        sqliteGate: getSqliteGateState(),
        calibration: null,
      });
    }
    await db.init();
    await predictionsDb.init();

    const runWalkForward = req.query.runWalkForward === '1' || req.query.refresh === '1';
    const maxMatches = req.query.maxMatches ? Number(req.query.maxMatches) : 350;
    const modelVersion = typeof req.query.version === 'string' && req.query.version.trim()
      ? req.query.version.trim()
      : 'baseline_v1';

    const settledAudit = auditSettledPredictions();
    let latestWalkForward = db.getLatestModelBacktestReport('WALK_FORWARD_REAL');
    if (runWalkForward) {
      const summary = runRealModelWalkForwardBacktest(undefined, {
        maxEvalMatches: Number.isFinite(maxMatches) ? maxMatches : 350,
        modelVersion,
        persist: true,
      });
      latestWalkForward = {
        id: `wf_${modelVersion}_latest`,
        scope: 'WALK_FORWARD_REAL',
        modelVersion,
        matchesEvaluated: summary.evaluatedMatches,
        summary,
        createdAt: summary.createdAt,
      };
    }

    const history = db.getModelBacktestHistory(10);

    res.json({
      success: true,
      sqliteBlocked: false,
      calibration: {
        settledAudit,
        latestWalkForward,
        history,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to compute calibration metrics' });
  }
});

