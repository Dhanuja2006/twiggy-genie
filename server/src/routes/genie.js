import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { ChatSession } from '../models/ChatSession.js';
import { runGenieTurn, getTimeSuggestions, getActiveLlmProvider } from '../services/genieAgent.js';
import { getUserUsuals } from '../services/commerce.js';

const router = express.Router();
router.use(requireAuth);

router.get('/history', async (req, res, next) => {
  try {
    const session = await ChatSession.findOne({ user_id: req.user._id }).lean();
    const usuals = await getUserUsuals(req.user);
    return res.json({
      messages: session?.messages || [],
      pending_state: session?.pending_state || null,
      suggestions: getTimeSuggestions(req.user),
      usuals,
      agent: getActiveLlmProvider(),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset', async (req, res, next) => {
  try {
    await ChatSession.findOneAndUpdate(
      { user_id: req.user._id },
      { $set: { messages: [], pending_state: null } },
      { upsert: true }
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/suggestions', async (req, res, next) => {
  try {
    const usuals = await getUserUsuals(req.user);
    return res.json({
      ...getTimeSuggestions(req.user),
      usuals,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Streaming Genie chat endpoint (SSE over POST).
 * Events: tool_start, tool_result, token, preview, order, done, error
 */
router.post('/chat', async (req, res) => {
  const { message, stream = true } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'message is required.' });
  }

  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const baseUrl = host ? `${proto}://${host}` : undefined;

  if (!stream) {
    try {
      const output = await runGenieTurn({
        user: req.user,
        token: req.token,
        message: String(message),
        baseUrl,
      });
      return res.json(output);
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Genie error' });
    }
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event, data) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runGenieTurn({
      user: req.user,
      token: req.token,
      message: String(message),
      baseUrl,
      onEvent: sendEvent,
    });
  } catch (err) {
    console.error('[genie] chat stream error:', err);
    sendEvent('error', { error: err.message || 'Genie encountered an error.' });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

export default router;

