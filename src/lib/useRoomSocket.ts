import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveRoomSession, RoomSnapshot } from '../types';

export function useRoomSocket(session: ActiveRoomSession | null, authToken?: string | null) {
  const [roomState, setRoomState] = useState<RoomSnapshot | null>(session?.initialState ?? null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setRoomState(session?.initialState ?? null);
    setErrorMsg(null);
  }, [session?.code, session?.playerId]);

  useEffect(() => {
    if (!session) {
      setConnected(false);
      return;
    }

    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'room:auth',
            code: session.code,
            playerId: session.playerId,
            token: session.playerToken,
            authToken: authToken || undefined,
          })
        );
      };

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(String(ev.data)) as {
            type: string;
            state?: RoomSnapshot;
            message?: string;
          };
          if (data.type === 'room:state' && data.state) {
            setRoomState(data.state);
            setErrorMsg(null);
          } else if (data.type === 'room:error' && data.message) {
            setErrorMsg(data.message);
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setConnected(false);
        reconnectTimerRef.current = window.setTimeout(connect, 1800);
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [session?.code, session?.playerId, session?.playerToken, authToken]);

  const sendAction = useCallback((type: string, payload?: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
    } else {
      setErrorMsg('Reconnecting to room… please try again in a moment.');
    }
  }, []);

  const clearError = useCallback(() => setErrorMsg(null), []);

  const applyRoomState = useCallback((nextState: RoomSnapshot) => {
    setRoomState(nextState);
    setErrorMsg(null);
  }, []);

  return { roomState, connected, errorMsg, clearError, sendAction, applyRoomState };
}
