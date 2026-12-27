import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { connectDB } from './db.js';
import { requireAuth } from './middleware/auth.js';
import { handleMcpPost, handleMcpUnsupported } from './mcp/server.js';
import authRoutes from './routes/auth.js';
import evalRoutes from './routes/eval.js';
import commerceRoutes from './routes/commerce.js';
import genieRoutes from './routes/genie.js';
import { getActiveLlmProvider } from './services/genieAgent.js';
import { resumeActiveOrderSimulations } from './services/orderSimulator.js';
import { Restaurant } from './models/Restaurant.js';
import { Dish } from './models/Dish.js';

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Mcp-Session-Id'],
    exposedHeaders: ['Mcp-Session-Id'],
  })
);
app.use(express.json({ limit: '2mb' }));

// Ensure MongoDB connection is ready on every request (idempotent for serverless cold starts)
app.use(async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (err) {
    return next(err);
  }
});

// Health check
app.get('/api/health', async (req, res) => {
  try {
    const [restaurants, dishes] = await Promise.all([
      Restaurant.estimatedDocumentCount(),
      Dish.estimatedDocumentCount(),
    ]);
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const baseUrl = host ? `${proto}://${host}` : config.publicUrl;
    return res.json({
      status: 'ok',
      service: 'twiggy-genie',
      restaurants,
      dishes,
      mcp_endpoint: `${baseUrl}/mcp`,
      eval_token_endpoint: `${baseUrl}/api/eval/token`,
      agent: getActiveLlmProvider(),
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', error: err.message });
  }
});

// Required contract: POST /api/eval/token (creates fresh user, returns { token })
app.use('/api/eval', evalRoutes);

// Auth & profile
app.use('/api/auth', authRoutes);

// Commerce REST API
app.use('/api', commerceRoutes);

// Genie AI agent (streaming SSE + history + suggestions)
app.use('/api/genie', genieRoutes);

// Remote Streamable HTTP MCP endpoint at /mcp (authenticated per user via Bearer token)
app.post('/mcp', requireAuth, handleMcpPost);
app.get('/mcp', handleMcpUnsupported);
app.delete('/mcp', handleMcpUnsupported);

// Centralized error handler
app.use((err, req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[server] Error:', err);
  }
  return res.status(status).json({
    error: err.message || 'Internal server error',
    code: err.code || 'INTERNAL_ERROR',
  });
});

async function start() {
  await connectDB();
  await resumeActiveOrderSimulations();
  app.listen(config.port, () => {
    const llm = getActiveLlmProvider();
    console.log(`[server] Twiggy Genie API listening on http://localhost:${config.port}`);
    console.log(`[server] MCP endpoint ready at       http://localhost:${config.port}/mcp`);
    console.log(`[server] Eval token endpoint at      http://localhost:${config.port}/api/eval/token`);
    console.log(`[server] Genie agent mode:           ${llm.provider} (${llm.model})`);
  });
}

// Export Express app for Vercel Serverless; only bind a port when running standalone.
export default app;

if (!process.env.VERCEL) {
  start().catch((err) => {
    console.error('[server] Failed to start:', err);
    process.exit(1);
  });
}

