import { Router } from 'express';
import { AuthenticatedRequest, ensureAuthSchemaReady, requireAuth, auth, latestResetTokens } from '../core/auth.js';
import { fromNodeHeaders } from 'better-auth/node';
import {
  authDb,
  countUsers,
  getUserPreferences,
  hasAnyAdminUser,
  saveUserPreferences,
  ensureHardcodedVerificationCode,
} from '../core/authDb.js';
import { FavoriteLeagueEntry } from '../core/types.js';

export const accountRouter = Router();

accountRouter.post('/request-reset', async (req, res) => {
  try {
    await ensureAuthSchemaReady();
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email) {
      res.status(400).json({ success: false, error: 'Email address is required.' });
      return;
    }
    const userRow = authDb.prepare('SELECT id FROM "user" WHERE email = ?').get(email) as { id?: string } | undefined;
    if (!userRow?.id) {
      res.json({ success: true, message: 'If the email exists, verification code is ready.' });
      return;
    }
    await auth.api.requestPasswordReset({
      body: { email },
      headers: fromNodeHeaders(req.headers),
    });
    ensureHardcodedVerificationCode(email);
    res.json({ success: true, message: 'Verification code generated.' });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to request password reset',
    });
  }
});

accountRouter.post('/reset-password', async (req, res) => {
  try {
    await ensureAuthSchemaReady();
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!email || !code || !newPassword) {
      res.status(400).json({ success: false, error: 'Email, verification code, and new password are required.' });
      return;
    }
    if (code !== '654321') {
      res.status(400).json({ success: false, error: 'Invalid verification code.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ success: false, error: 'Password must be at least 8 characters.' });
      return;
    }

    let realToken = latestResetTokens.get(email);
    if (!realToken) {
      await auth.api.requestPasswordReset({
        body: { email },
        headers: fromNodeHeaders(req.headers),
      });
      realToken = latestResetTokens.get(email);
    }

    if (!realToken) {
      const userRow = authDb.prepare('SELECT id FROM "user" WHERE email = ?').get(email) as { id?: string } | undefined;
      if (userRow?.id) {
        const row = authDb.prepare('SELECT identifier FROM verification WHERE value = ?').get(userRow.id) as { identifier?: string } | undefined;
        if (row?.identifier) {
          realToken = row.identifier.replace('reset-password:', '');
        }
      }
    }

    if (!realToken) {
      res.status(400).json({ success: false, error: 'Password reset session expired or not found. Please re-enter email.' });
      return;
    }

    await auth.api.resetPassword({
      body: {
        token: realToken,
        newPassword,
      },
      headers: fromNodeHeaders(req.headers),
    });

    res.json({ success: true, message: 'Password reset successfully in database.' });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to reset password',
    });
  }
});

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
