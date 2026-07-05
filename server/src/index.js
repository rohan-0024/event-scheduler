// ============================================
// ChronoQ — API Server Entry Point
// ============================================

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';

import { apiLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { initWebSocket } from './websocket/index.js';
import schedulerService from './services/scheduler.service.js';
import logger from './utils/logger.js';

// Route imports
import authRoutes from './routes/auth.routes.js';
import projectRoutes from './routes/project.routes.js';
import queueRoutes from './routes/queue.routes.js';
import jobRoutes from './routes/job.routes.js';
import workerRoutes from './routes/worker.routes.js';

const app = express();
const server = createServer(app);

// ── Global Middleware ────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting (applied to all API routes)
app.use('/api/', apiLimiter);

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (req.path.startsWith('/api/')) {
      logger.debug(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
    }
  });
  next();
});

// ── API Routes (v1) ─────────────────────────
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', projectRoutes);
app.use('/api/v1', queueRoutes);
app.use('/api/v1', jobRoutes);
app.use('/api/v1', workerRoutes);

// ── Health Check ────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'chronoq-api',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ── Error Handling ──────────────────────────
app.use('/api/*', notFoundHandler);
app.use(errorHandler);

// ── Initialize WebSocket ────────────────────
initWebSocket(server);

// ── Start Scheduler Service ─────────────────
schedulerService.start();

// ── Start Server ────────────────────────────
const PORT = parseInt(process.env.PORT, 10) || 3000;

server.listen(PORT, () => {
  logger.info(`
╔══════════════════════════════════════════════════╗
║                                                  ║
║   ⏱️  ChronoQ API Server                         ║
║                                                  ║
║   🌐  HTTP:  http://localhost:${PORT}               ║
║   🔌  WS:    ws://localhost:${PORT}/ws              ║
║   📊  Health: http://localhost:${PORT}/api/health   ║
║                                                  ║
╚══════════════════════════════════════════════════╝
  `);
});

// ── Graceful Shutdown ───────────────────────
function shutdown(signal) {
  logger.info(`${signal} received — shutting down gracefully...`);
  schedulerService.stop();
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
  // Force close after 10s
  setTimeout(() => process.exit(1), 10000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
