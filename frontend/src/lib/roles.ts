import type { CIGateRequest, FaultConfig, FaultStateMap } from "./types";

export type UserRole = "student" | "teacher" | "engineer" | "architect";

export interface RoleSession {
  role: UserRole;
  displayName: string;
  identifier: string;
  signedInAt: string;
}

export interface LabDefinition {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  objective: string;
  objectiveRomanUrdu: string;
  source: "builtin" | "teacher";
  authorName?: string;
  candidateIds: string[];
  numSamples: number;
  seed: number;
  deadlineMs: number;
  faults: FaultConfig[];
  rubric: CIGateRequest;
  sampleSignalHint: string;
}

export interface RoleDefinition {
  role: UserRole;
  label: string;
  shortLabel: string;
  idFieldLabel: string;
  idPlaceholder: string;
  summary: string;
  highlights: string[];
}

export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  student: {
    role: "student",
    label: "Student",
    shortLabel: "Student",
    idFieldLabel: "Student ID / Roll No.",
    idPlaceholder: "e.g. CS-2026-041",
    summary:
      "Guided fault-injection labs, live baseline vs. fault diffs, bilingual concept explanations, and downloadable lab reports.",
    highlights: [
      "Guided Labs 01–03 & Teacher challenges",
      "Bilingual English / Roman Urdu breakdown",
      "Step checklist & Markdown/JSON lab export",
    ],
  },
  teacher: {
    role: "teacher",
    label: "Teacher / Educator",
    shortLabel: "Educator",
    idFieldLabel: "Faculty / Cohort ID",
    idPlaceholder: "e.g. FAC-EE-302",
    summary:
      "Author custom lab challenges and CI grading rubrics, run reference solutions, and grade student runs.",
    highlights: [
      "Publish custom fault challenges to students",
      "Live FastAPI reference grading via /ci-gate",
      "Import & grade exported student JSON reports",
    ],
  },
  engineer: {
    role: "engineer",
    label: "AI / Software Engineer",
    shortLabel: "Engineer",
    idFieldLabel: "Engineer Handle",
    idPlaceholder: "e.g. dev-aima",
    summary:
      "Full low-level fault parameter tuning, per-sample raw JSON traces, multi-severity sweeps, and Pareto analysis.",
    highlights: [
      "Full FaultConfig parameter controls",
      "Sample diff waterfall & raw JSON traces",
      "Breaking-point stress sweeps & CI gates",
    ],
  },
  architect: {
    role: "architect",
    label: "System Architect",
    shortLabel: "Architect",
    idFieldLabel: "Architect / Team ID",
    idPlaceholder: "e.g. ARCH-CORE-01",
    summary:
      "Evaluate end-to-end stage latency distribution, cost/reliability trade-offs, Pareto dominance, and SLA compliance.",
    highlights: [
      "Per-stage timing waterfall across candidates",
      "Latency, survival & cost trade-off matrix",
      "SLA gate & circuit-breaker telemetry",
    ],
  },
};

export const ROLE_ORDER: UserRole[] = [
  "student",
  "teacher",
  "engineer",
  "architect",
];

export const DEMO_SESSIONS: Record<UserRole, Omit<RoleSession, "signedInAt">> = {
  student: {
    role: "student",
    displayName: "Aima Tariq",
    identifier: "CS-2026-014",
  },
  teacher: {
    role: "teacher",
    displayName: "Dr. Samina Khan",
    identifier: "FAC-EE-402",
  },
  engineer: {
    role: "engineer",
    displayName: "Aima Engineer",
    identifier: "eng-evalforge",
  },
  architect: {
    role: "architect",
    displayName: "Zain Architect",
    identifier: "ARCH-SYS-01",
  },
};

export function faultConfigsToStateMap(faults: FaultConfig[]): FaultStateMap {
  const next: FaultStateMap = {
    gaussian_noise: { enabled: false, severity: 0.45, max_sigma: 2.6 },
    packet_dropout: { enabled: false, severity: 0.25, max_drop_rate: 0.9 },
    latency_spike: { enabled: false, severity: 0.5, max_spike_ms: 2100 },
    schema_corruption: { enabled: false, severity: 0.4 },
  };
  for (const fault of faults) {
    const prev = next[fault.fault_type];
    next[fault.fault_type] = {
      ...prev,
      enabled: fault.severity > 0,
      severity: fault.severity,
      max_sigma:
        fault.fault_type === "gaussian_noise" &&
        typeof fault.params?.max_sigma === "number"
          ? fault.params.max_sigma
          : prev.max_sigma,
      max_drop_rate:
        fault.fault_type === "packet_dropout" &&
        typeof fault.params?.max_drop_rate === "number"
          ? fault.params.max_drop_rate
          : prev.max_drop_rate,
      max_spike_ms:
        fault.fault_type === "latency_spike" &&
        typeof fault.params?.max_spike_ms === "number"
          ? fault.params.max_spike_ms
          : prev.max_spike_ms,
    };
  }
  return next;
}
