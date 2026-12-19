import type {
  AssistantChatRequest,
  AssistantChatResponse,
  CandidateInfo,
  CIGateRequest,
  CIGateResponse,
  DatasetParseRequest,
  EvalRequest,
  EvalRunResult,
  HealthResponse,
  ParsedDatasetResponse,
  PresetSpec,
  RunSummary,
  StoredRun,
  SweepRequest,
  SweepRunResult,
} from "./types";

const LOCAL_API_BASE_URL = "http://localhost:8000/api/v1";
export const PRODUCTION_API_BASE_URL = "https://evalforge-backend.vercel.app/api/v1";

const RAW_ENV_API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "";

/** Normalize an API base URL and append `/api/v1` when given a bare origin. */
export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.pathname === "" || parsed.pathname === "/") {
      return `${parsed.origin}/api/v1`;
    }
  } catch {
    // Keep relative paths or partial inputs as trimmed.
  }
  return trimmed;
}

/** Return true when a URL targets loopback localhost rather than a remote host. */
export function isLocalhostUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "[::1]"
    );
  } catch {
    return /localhost|127\.0\.0\.1/i.test(url);
  }
}

export const DEFAULT_API_BASE_URL = RAW_ENV_API_BASE_URL
  ? normalizeApiBaseUrl(RAW_ENV_API_BASE_URL)
  : LOCAL_API_BASE_URL;

/**
 * Resolve the active backend API base URL without allowing a localhost
 * fallback to override deployed origins when NEXT_PUBLIC_API_BASE_URL is unset.
 */
export function resolveApiBaseUrl(): string {
  const envUrl = RAW_ENV_API_BASE_URL
    ? normalizeApiBaseUrl(RAW_ENV_API_BASE_URL)
    : "";

  if (typeof window !== "undefined") {
    const isDeployedHost = !isLocalhostUrl(window.location.origin);
    if (envUrl && !(isDeployedHost && isLocalhostUrl(envUrl))) {
      return envUrl;
    }
    if (isDeployedHost) {
      return PRODUCTION_API_BASE_URL;
    }
  }

  return envUrl || LOCAL_API_BASE_URL;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const normalizedBase = normalizeApiBaseUrl(baseUrl);
  const response = await fetch(`${normalizedBase}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status} ${response.statusText}`;
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload?.detail === "string") {
        detail = payload.detail;
      } else if (payload?.detail !== undefined) {
        detail = JSON.stringify(payload.detail);
      }
    } catch {
      // Ignore parse failures on error bodies.
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export function fetchHealth(baseUrl: string): Promise<HealthResponse> {
  return requestJson<HealthResponse>(baseUrl, "/health");
}

export function fetchCandidates(baseUrl: string): Promise<CandidateInfo[]> {
  return requestJson<CandidateInfo[]>(baseUrl, "/candidates");
}

export function fetchPresets(baseUrl: string): Promise<PresetSpec[]> {
  return requestJson<PresetSpec[]>(baseUrl, "/presets");
}

export function parseDataset(
  baseUrl: string,
  payload: DatasetParseRequest
): Promise<ParsedDatasetResponse> {
  return requestJson<ParsedDatasetResponse>(baseUrl, "/datasets/parse", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function sendAssistantChat(
  baseUrl: string,
  payload: AssistantChatRequest
): Promise<AssistantChatResponse> {
  return requestJson<AssistantChatResponse>(baseUrl, "/assistant/chat", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function runEvaluate(
  baseUrl: string,
  payload: EvalRequest
): Promise<EvalRunResult> {
  return requestJson<EvalRunResult>(baseUrl, "/evaluate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function runSweep(
  baseUrl: string,
  payload: SweepRequest
): Promise<SweepRunResult> {
  return requestJson<SweepRunResult>(baseUrl, "/sweep", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchRuns(
  baseUrl: string,
  limit = 50
): Promise<RunSummary[]> {
  return requestJson<RunSummary[]>(baseUrl, `/runs?limit=${limit}`);
}

export function fetchRunById(
  baseUrl: string,
  runId: string
): Promise<StoredRun> {
  return requestJson<StoredRun>(
    baseUrl,
    `/runs/${encodeURIComponent(runId)}`
  );
}

export function evaluateCiGate(
  baseUrl: string,
  runId: string,
  payload: CIGateRequest
): Promise<CIGateResponse> {
  return requestJson<CIGateResponse>(
    baseUrl,
    `/runs/${encodeURIComponent(runId)}/ci-gate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}
