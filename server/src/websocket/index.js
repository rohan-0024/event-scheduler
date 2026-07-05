// ============================================
// ChronoQ — WebSocket Server
// ============================================

import { WebSocketServer } from 'ws';
import { verifyToken } from '../middleware/auth.js';
import logger from '../utils/logger.js';

/** @type {Set<import('ws').WebSocket>} */
const clients = new Set();

/** @type {WebSocketServer | null} */
let wss = null;

/**
 * Initialize WebSocket server on an existing HTTP server.
 * @param {import('http').Server} server
 */
export function initWebSocket(server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    // Optional: authenticate WebSocket connections
    const url = new URL(req.url, `http://${req.headers.host}`);
    const token = url.searchParams.get('token');

    if (token) {
      try {
        const user = verifyToken(token);
        ws.userId = user.id;
      } catch {
        // Allow unauthenticated connections for public metrics
      }
    }

    clients.add(ws);
    logger.debug(`WebSocket client connected (total: ${clients.size})`);

    // Send initial connection confirmation
    ws.send(JSON.stringify({
      type: 'connection',
      data: { status: 'connected', timestamp: new Date().toISOString() },
    }));

    ws.on('close', () => {
      clients.delete(ws);
      logger.debug(`WebSocket client disconnected (total: ${clients.size})`);
    });

    ws.on('error', (err) => {
      logger.error('WebSocket client error', err);
      clients.delete(ws);
    });

    // Ping/pong keepalive
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
  });

  // Keepalive interval — detect dead connections
  const keepalive = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) {
        clients.delete(ws);
        return ws.terminate();
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, 30_000);

  wss.on('close', () => {
    clearInterval(keepalive);
  });

  logger.info('WebSocket server initialized on /ws');
}

/**
 * Broadcast an event to all connected clients.
 * @param {string} eventType - Event type from WS_EVENTS
 * @param {object} data - Event payload
 */
export function broadcast(eventType, data) {
  if (!wss) return;

  const message = JSON.stringify({
    type: eventType,
    data,
    timestamp: new Date().toISOString(),
  });

  clients.forEach((client) => {
    if (client.readyState === 1) { // WebSocket.OPEN
      client.send(message);
    }
  });
}

/**
 * Get current WebSocket connection count.
 */
export function getConnectionCount() {
  return clients.size;
}
