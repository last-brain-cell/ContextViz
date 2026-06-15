export interface Project {
  id: string;
  dirName: string;
  path: string;
  label: string;
  sessionCount: number;
  lastModified: string | null;
}

export interface SessionSummary {
  sessionId: string;
  firstPrompt: string | null;
  messageCount: number | null;
  created: string | null;
  modified: string | null;
  gitBranch: string | null;
  isSidechain: boolean;
  sizeBytes: number;
}

export interface Stop {
  index: number;
  uuid: string;
  timestamp: string | null;
  model: string | null;
  total: number;
  inputTokens: number;
  cacheRead: number;
  cacheCreation: number;
  outputTokens: number;
  label: string | null;
}

export interface SessionDetail {
  sessionId: string;
  title: string | null;
  models: string[];
  turnCount: number;
  peakTotal: number;
  contextWindow: number;
  stops: Stop[];
}

export interface TimelineEvent {
  index: number;
  tool: string;
  target: string | null;
  offsetMs: number;
  durationMs: number;
  isError: boolean;
}

export interface RabbitHole {
  tool: string;
  count: number;
  startIndex: number;
  endIndex: number;
  totalMs: number;
  explore: boolean;
}

export interface Timeline {
  sessionId: string;
  events: TimelineEvent[];
  rabbitHoles: RabbitHole[];
  toolCounts: Record<string, number>;
  totalToolMs: number;
  spanMs: number;
}

export interface Subagent {
  agentId: string;
  agentType: string;
  description: string | null;
  toolUseId: string | null;
  model: string | null;
  turnCount: number;
  peakContext: number;
  outputTokens: number;
  toolCalls: number;
  costUsd: number;
  durationMs: number;
}

export interface SubagentReport {
  sessionId: string;
  subagents: Subagent[];
  totals: { count: number; costUsd: number; outputTokens: number; toolCalls: number };
}

export interface FileVersion {
  version: number;
  bytes: number;
  mtimeMs: number;
}

export interface FileChange {
  path: string;
  label: string;
  hash: string;
  versionCount: number;
  versions: FileVersion[];
  added: number;
  removed: number;
  currentExists: boolean;
}

export interface FileHistory {
  sessionId: string;
  files: FileChange[];
  totals: { filesTouched: number; added: number; removed: number };
}

export interface FileDiff {
  fromV: number;
  toV: number;
  added: number;
  removed: number;
  diff: string[];
}

export interface PrAutopsy {
  projectId: string;
  prNumber: number;
  prUrl: string | null;
  repo: string | null;
  totals: {
    cost: number;
    sessions: number;
    spanDays: number;
    errors: number;
    turns: number;
    filesChanged: number;
    added: number;
    removed: number;
    rabbitHoles: number;
    firstMs: number | null;
    lastMs: number | null;
  };
  sessions: {
    sessionId: string;
    sessionShort: string;
    cost: number;
    errors: number;
    turns: number;
    firstMs: number | null;
    lastMs: number | null;
    firstPrompt: string | null;
    models: string[];
  }[];
  files: { path: string; label: string; added: number; removed: number }[];
}

export interface ErrorGroup {
  signature: string;
  sample: string;
  tool: string;
  count: number;
  sessions: number;
  topResolution: string | null;
  topResolutionCount: number;
}

export interface ErrorIntel {
  projectId: string;
  totals: { recurring: number; occurrences: number };
  errors: ErrorGroup[];
}

export interface SecurityFinding {
  category: "secret" | "command";
  label: string;
  severity: "critical" | "high" | "medium";
  where: string;
  sessionId: string;
  sessionShort: string;
  preview: string | null;
  detail: string | null;
}

export interface Security {
  projectId: string;
  findings: SecurityFinding[];
  totals: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    secrets: number;
    commands: number;
    riskScore: number;
  };
}

export interface Ledger {
  totals: {
    spend: number;
    saved: number;
    wouldBe: number;
    savedPct: number;
    output: number;
    prompt: number;
    sessions: number;
    projects: number;
    prs: number;
    costPerPr: number | null;
  };
  byProject: {
    label: string;
    projectId: string | null;
    path: string;
    spend: number;
    saved: number;
    sessions: number;
    prs: number;
    costPerPr: number | null;
  }[];
  byDay: { day: string; spend: number; sessions: number }[];
  shipped: {
    prUrl: string;
    prNumber: number | null;
    repo: string | null;
    projectLabel: string | null;
    projectId: string | null;
    ms: number | null;
    cost: number;
    sessions: number;
  }[];
  topSessions: {
    sessionId: string;
    projectId: string | null;
    projectLabel: string;
    cost: number;
    saved: number;
    output: number;
    turns: number;
    durationMs: number;
    firstPrompt: string | null;
  }[];
}

export interface EvolutionFile {
  path: string;
  label: string;
  sessions: number;
  versions: number;
  lastMs: number;
}

export interface EvolutionStep {
  sessionId: string;
  sessionShort: string;
  hash: string;
  version: number;
  bytes: number;
  mtimeMs: number;
  step: number;
}

export interface Evolution {
  projectId: string;
  path: string;
  label: string;
  sessions: number;
  totalVersions: number;
  timeline: EvolutionStep[];
}

export interface EvolutionDiff {
  added: number;
  removed: number;
  diff: string[];
}

export interface MemoFile {
  path: string;
  label: string;
  sessions: number;
  reads: number;
  tokens: number;
  redundantReads: number;
  redundantTokens: number;
  estCostUsd: number;
}

export interface Memoization {
  projectId: string;
  sessionsScanned: number;
  totals: {
    filesTracked: number;
    totalReadTokens: number;
    totalRedundantTokens: number;
    estCostUsd: number;
  };
  files: MemoFile[];
}

export interface RedundancyGroup {
  kind: "reread" | "duplicate";
  tool: string;
  target: string | null;
  label: string;
  totalCount: number;
  redundantCount: number;
  wastedTokens: number;
  wastedCostUsd: number;
  occurrenceTurns: number[];
}

export interface Redundancy {
  sessionId: string;
  model: string | null;
  totals: {
    groups: number;
    wastedTokens: number;
    wastedCostUsd: number;
    redundantFetches: number;
  };
  groups: RedundancyGroup[];
}

export type Confidence = "exact" | "derived" | "estimated";

export interface XrayItem {
  id: string;
  label: string;
  tokens: number;
  pct: number;
  detail: string | null;
  addedAtTurn: number | null;
  confidence: Confidence;
}

export interface XrayCategory {
  key: string;
  label: string;
  tokens: number;
  pct: number;
  confidence: Confidence;
  items: XrayItem[];
}

export interface EconomicsTurn {
  index: number;
  costUsd: number;
  cacheRead: number;
  cacheCreation: number;
  freshInput: number;
  output: number;
}

export interface Economics {
  sessionId: string;
  models: string[];
  totalCostUsd: number;
  costWithoutCacheUsd: number;
  savedUsd: number;
  savedPct: number;
  cacheHitRate: number;
  tokens: {
    freshInput: number;
    cacheRead: number;
    cacheCreation: number;
    output: number;
  };
  perTurn: EconomicsTurn[];
}

export type Severity = "danger" | "warn" | "good" | "info";

export interface Recommendation {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  evidence: string;
  suggestedAction: string;
  impactTokens: number;
}

export interface Recommendations {
  sessionId: string;
  peakLeaf?: string;
  recommendations: Recommendation[];
}

export interface ContextBreakdown {
  leaf: string;
  model: string | null;
  contextWindow: number;
  total: number;
  exact: {
    inputTokens: number;
    cacheRead: number;
    cacheCreation: number;
    outputTokens: number;
  };
  usingTiktoken: boolean;
  categories: XrayCategory[];
}

export interface GraphNode {
  id: string;
  label: string;
  path: string;
  reads: number;
  writes: number;
  totalAccesses: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface SessionGraph {
  nodeCount: number;
  edgeCount: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}
