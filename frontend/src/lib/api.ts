import type {
  ContextBreakdown,
  Economics,
  ErrorIntel,
  Evolution,
  EvolutionDiff,
  EvolutionFile,
  FileDiff,
  FileHistory,
  Ledger,
  Memoization,
  PrAutopsy,
  Project,
  Recommendations,
  Security,
  Redundancy,
  SessionDetail,
  SessionGraph,
  SessionSummary,
  SubagentReport,
  Timeline,
} from "./types";

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  ledger: () => getJSON<Ledger>("/api/ledger"),
  allGraph: () => getJSON<SessionGraph>("/api/graph"),
  projects: () => getJSON<{ projects: Project[] }>("/api/projects").then((d) => d.projects),
  sessions: (projectId: string) =>
    getJSON<{ sessions: SessionSummary[] }>(
      `/api/projects/${projectId}/sessions`,
    ).then((d) => d.sessions),
  memoization: (projectId: string) =>
    getJSON<Memoization>(`/api/projects/${projectId}/memoization`),
  security: (projectId: string) =>
    getJSON<Security>(`/api/projects/${projectId}/security`),
  errors: (projectId: string) =>
    getJSON<ErrorIntel>(`/api/projects/${projectId}/errors`),
  prAutopsy: (projectId: string, prNumber: number) =>
    getJSON<PrAutopsy>(`/api/projects/${projectId}/pr/${prNumber}`),
  evolutionFiles: (projectId: string) =>
    getJSON<{ files: EvolutionFile[] }>(`/api/projects/${projectId}/file-evolution/files`),
  evolution: (projectId: string, path: string) =>
    getJSON<Evolution>(`/api/projects/${projectId}/file-evolution?path=${encodeURIComponent(path)}`),
  evolutionDiff: (
    projectId: string,
    a: { sessionId: string; hash: string; version: number },
    b: { sessionId: string; hash: string; version: number },
  ) =>
    getJSON<EvolutionDiff>(
      `/api/projects/${projectId}/file-evolution/diff?a_session=${a.sessionId}&a_hash=${a.hash}&a_ver=${a.version}&b_session=${b.sessionId}&b_hash=${b.hash}&b_ver=${b.version}`,
    ),
  sessionDetail: (projectId: string, sessionId: string) =>
    getJSON<SessionDetail>(`/api/projects/${projectId}/sessions/${sessionId}`),
  context: (projectId: string, sessionId: string, leaf: string) =>
    getJSON<ContextBreakdown>(
      `/api/projects/${projectId}/sessions/${sessionId}/context?leaf=${encodeURIComponent(leaf)}`,
    ),
  economics: (projectId: string, sessionId: string) =>
    getJSON<Economics>(`/api/projects/${projectId}/sessions/${sessionId}/economics`),
  recommendations: (projectId: string, sessionId: string) =>
    getJSON<Recommendations>(
      `/api/projects/${projectId}/sessions/${sessionId}/recommendations`,
    ),
  timeline: (projectId: string, sessionId: string) =>
    getJSON<Timeline>(`/api/projects/${projectId}/sessions/${sessionId}/timeline`),
  subagents: (projectId: string, sessionId: string) =>
    getJSON<SubagentReport>(`/api/projects/${projectId}/sessions/${sessionId}/subagents`),
  redundancy: (projectId: string, sessionId: string) =>
    getJSON<Redundancy>(`/api/projects/${projectId}/sessions/${sessionId}/redundancy`),
  fileHistory: (projectId: string, sessionId: string) =>
    getJSON<FileHistory>(`/api/projects/${projectId}/sessions/${sessionId}/filehistory`),
  fileDiff: (projectId: string, sessionId: string, hash: string, from: number, to: number) =>
    getJSON<FileDiff>(
      `/api/projects/${projectId}/sessions/${sessionId}/filehistory/diff?hash=${hash}&from=${from}&to=${to}`,
    ),
  fileVersionContent: (projectId: string, sessionId: string, hash: string, version: number) =>
    getJSON<{ hash: string; version: number; content: string }>(
      `/api/projects/${projectId}/sessions/${sessionId}/filehistory/content?hash=${hash}&version=${version}`,
    ),
  graph: (projectId: string, sessionId: string) =>
    getJSON<SessionGraph>(`/api/projects/${projectId}/sessions/${sessionId}/graph`),
  projectGraph: (projectId: string) =>
    getJSON<SessionGraph>(`/api/projects/${projectId}/graph`),
  restoreVersion: async (
    projectId: string,
    sessionId: string,
    body: { path: string; hash: string; version: number },
  ) => {
    const res = await fetch(
      `/api/projects/${projectId}/sessions/${sessionId}/filehistory/restore`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || `${res.status}`);
    return res.json() as Promise<{ restored: string; version: number; bytes: number }>;
  },
};
