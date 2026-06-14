import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Live-tail a session: open an SSE stream and invalidate that session's queries
 * whenever its transcript changes on disk. Returns connection state + a tick that
 * increments on each update (so callers can e.g. follow the latest turn).
 */
export function useLiveSession(projectId: string, sessionId: string, enabled: boolean) {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    const url = `/api/projects/${projectId}/sessions/${sessionId}/events`;
    const es = new EventSource(url);

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = () => {
      qc.invalidateQueries({
        predicate: (q) => q.queryKey.includes(sessionId),
      });
      setTick((t) => t + 1);
    };

    return () => {
      es.close();
      setConnected(false);
    };
  }, [enabled, projectId, sessionId, qc]);

  return { connected, tick };
}
