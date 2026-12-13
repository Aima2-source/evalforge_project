import type {
  CandidateInfo,
  CIGateRequest,
  CIGateResponse,
  EvalRequest,
  EvalRunResult,
  HealthResponse,
  PresetSpec,
  RunSummary,
  StoredRun,
  SweepRequest,
  SweepRunResult,
} from "./types";

export const DEFAULT_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";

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
  const normalizedBase = baseUrl.replace(/\/+$/, "");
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
