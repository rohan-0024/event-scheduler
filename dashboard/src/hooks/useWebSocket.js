// ============================================
// ChronoQ — WebSocket Hook
// ============================================

import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Custom hook for WebSocket connection with auto-reconnect.
 * @param {string} url - WebSocket URL
 * @returns {{ connected, lastEvent, subscribe }}
 */
export function useWebSocket(url) {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState(null);
  const wsRef = useRef(null);
  const listenersRef = useRef(new Map());
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);

  const connect = useCallback(() => {
    try {
      const token = localStorage.getItem('chronoq_token');
      const wsUrl = token ? `${url}?token=${token}` : url;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        reconnectAttemptRef.current = 0;
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          setLastEvent(parsed);

          // Notify specific listeners
          const typeListeners = listenersRef.current.get(parsed.type) || [];
          typeListeners.forEach((cb) => cb(parsed.data, parsed));

          // Notify wildcard listeners
          const wildcard = listenersRef.current.get('*') || [];
          wildcard.forEach((cb) => cb(parsed.data, parsed));
        } catch {
          // Ignore parse errors
        }
      };

      ws.onclose = () => {
        setConnected(false);
        // Exponential backoff reconnect
        const delay = Math.min(1000 * Math.pow(2, reconnectAttemptRef.current), 30000);
        reconnectAttemptRef.current++;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      // Connection failed, will retry
    }
  }, [url]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect]);

  /**
   * Subscribe to a specific event type.
   * @param {string} eventType - Event type to listen for, or '*' for all
   * @param {Function} callback - Callback function
   * @returns {Function} Unsubscribe function
   */
  const subscribe = useCallback((eventType, callback) => {
    if (!listenersRef.current.has(eventType)) {
      listenersRef.current.set(eventType, []);
    }
    listenersRef.current.get(eventType).push(callback);

    return () => {
      const listeners = listenersRef.current.get(eventType) || [];
      listenersRef.current.set(
        eventType,
        listeners.filter((cb) => cb !== callback)
      );
    };
  }, []);

  return { connected, lastEvent, subscribe };
}
