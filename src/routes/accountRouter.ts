import { Router } from 'express';
import { AuthenticatedRequest, ensureAuthSchemaReady, requireAuth } from '../core/auth.js';
import {
  countUsers,
  getUserPreferences,
  hasAnyAdminUser,
  saveUserPreferences,
} from '../core/authDb.js';
import { FavoriteLeagueEntry } from '../core/types.js';

export const accountRouter = Router();

accountRouter.get('/bootstrap-status', async (_req, res) => {
  try {
    await ensureAuthSchemaReady();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const hasAdmin = hasAnyAdminUser();
    const totalUsers = countUsers();
    res.json({
      success: true,
      needsAdminBootstrap: !hasAdmin,
      totalUsers,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to inspect account bootstrap status',
    });
  }
});

accountRouter.get('/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const prefs = getUserPreferences(req.authUser!.id);
    res.json({
      success: true,
      preferences: prefs,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to load user preferences',
    });
  }
});

accountRouter.put('/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const colorTheme = typeof body.colorTheme === 'string' ? body.colorTheme.trim() : undefined;
    const favoriteLeagues = Array.isArray(body.favoriteLeagues)
      ? (body.favoriteLeagues as FavoriteLeagueEntry[])
      : undefined;

    const saved = saveUserPreferences(req.authUser!.id, {
      colorTheme,
      favoriteLeagues,
    });

    res.json({
      success: true,
      preferences: saved,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to save user preferences',
    });
  }
});
