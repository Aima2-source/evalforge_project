import type {
  CIGateResponse,
  EvalRunResult,
  FaultConfig,
  FaultStateMap,
  FaultType,
  StoredRun,
  SweepRunResult,
} from "./types";

export const FAULT_META: Record<
  FaultType,
  {
    label: string;
    shortLabel: string;
    description: string;
    paramLabel?: string;
    paramKey?: "max_sigma" | "max_drop_rate" | "max_spike_ms";
    defaultParam?: number;
    minParam?: number;
    maxParam?: number;
    stepParam?: number;
  }
> = {
  gaussian_noise: {
    label: "Gaussian Noise",
    shortLabel: "Noise",
    description: "Zero-mean Gaussian perturbation scaled by severity × max_sigma.",
    paramLabel: "max_sigma",
    paramKey: "max_sigma",
    defaultParam: 2.6,
    minParam: 0.5,
    maxParam: 6.0,
    stepParam: 0.1,
  },
  packet_dropout: {
    label: "Packet Dropout",
    shortLabel: "Dropout",
    description: "Drops telemetry frames to null / truncates tail reading visibility.",
    paramLabel: "max_drop_rate",
    paramKey: "max_drop_rate",
    defaultParam: 0.9,
    minParam: 0.1,
    maxParam: 0.95,
    stepParam: 0.05,
  },
  latency_spike: {
    label: "Latency Spike",
    shortLabel: "Latency",
    description: "Injects heavy-tailed transport stalls against candidate deadline_ms.",
    paramLabel: "max_spike_ms",
    paramKey: "max_spike_ms",
    defaultParam: 2100,
    minParam: 250,
    maxParam: 5000,
    stepParam: 50,
  },
  schema_corruption: {
    label: "Schema Corruption",
    shortLabel: "Schema",
    description: "Mutates JSON keys/types, truncates prompt framing, inserts ±999 glitches.",
  },
};

export function buildFaultConfigsFromState(
  state: FaultStateMap,
  seed: number
): FaultConfig[] {
  const order: FaultType[] = [
    "gaussian_noise",
    "packet_dropout",
    "latency_spike",
    "schema_corruption",
  ];
  const faults: FaultConfig[] = [];

  for (const faultType of order) {
    const cfg = state[faultType];
    if (!cfg || !cfg.enabled || cfg.severity <= 0) {
      continue;
    }
    const params: Record<string, number> = {};
    if (faultType === "gaussian_noise" && cfg.max_sigma !== undefined) {
      params.max_sigma = cfg.max_sigma;
    }
    if (faultType === "packet_dropout" && cfg.max_drop_rate !== undefined) {
      params.max_drop_rate = cfg.max_drop_rate;
    }
    if (faultType === "latency_spike" && cfg.max_spike_ms !== undefined) {
      params.max_spike_ms = cfg.max_spike_ms;
    }
    faults.push({
      fault_type: faultType,
      severity: Number(cfg.severity.toFixed(2)),
      seed,
      params,
    });
  }
  return faults;
}

export function createDefaultFaultState(): FaultStateMap {
  return {
    gaussian_noise: { enabled: true, severity: 0.45, max_sigma: 2.6 },
    packet_dropout: { enabled: true, severity: 0.25, max_drop_rate: 0.9 },
    latency_spike: { enabled: false, severity: 0.5, max_spike_ms: 2100 },
    schema_corruption: { enabled: false, severity: 0.4 },
  };
}

/**
 * Deterministic preview generator for the Signal & Prompt Studio panel.
 * Reflects how clean vs faulted signals look for sample index and seed.
 */
export function buildPreviewSignal(
  seed: number,
  sampleIndex: number,
  faults: FaultConfig[],
  customSignalOverride?: number[] | null,
  uploadedSample?: {
    signal: (number | null)[];
    ground_truth_label?: "nominal" | "anomaly" | null;
  } | null
): {
  clean: number[];
  faulted: (number | null)[];
  label: "nominal" | "anomaly";
  delayMs: number;
  corruptedSchema: boolean;
} {
  const uploadedNums =
    uploadedSample?.signal
      ?.map((v) => (typeof v === "number" ? v : null))
      .filter((v): v is number => v !== null) ?? null;

  const isAnomaly =
    uploadedSample?.ground_truth_label !== undefined &&
    uploadedSample?.ground_truth_label !== null
      ? uploadedSample.ground_truth_label === "anomaly"
      : sampleIndex % 2 === 1;
  const pseudo = (idx: number, salt: number) => {
    const raw = Math.sin((seed + 11) * 12.9898 + sampleIndex * 78.233 + idx * 43.17 + salt * 19.3) * 43758.5453;
    return raw - Math.floor(raw);
  };

  const clean: number[] =
    customSignalOverride && customSignalOverride.length >= 4
      ? customSignalOverride
      : uploadedNums && uploadedNums.length >= 1
        ? uploadedNums
        : Array.from({ length: 16 }, (_, idx) => {
            const jitter = (pseudo(idx, 1) - 0.5) * 0.14;
            if (!isAnomaly) {
              return Number((1.0 + jitter).toFixed(3));
            }
            const level = idx < 5 && sampleIndex % 4 === 3 ? 1.0 : 3.15;
            return Number((level + jitter).toFixed(3));
          });

  let faulted: (number | null)[] = [...clean];
  let delayMs = 0;
  let corruptedSchema = false;

  for (const fault of faults) {
    if (fault.severity <= 0) continue;
    if (fault.fault_type === "gaussian_noise") {
      const maxSigma = Number(fault.params.max_sigma ?? 2.6);
      const sigma = fault.severity * maxSigma;
      faulted = faulted.map((val, idx) => {
        if (val === null) return null;
        const approxNormal = (pseudo(idx, 2) + pseudo(idx, 3) + pseudo(idx, 4) - 1.5) * 1.15 * sigma;
        return Number((val + approxNormal).toFixed(3));
      });
    } else if (fault.fault_type === "packet_dropout") {
      const maxDrop = Number(fault.params.max_drop_rate ?? 0.9);
      const dropProb = Math.min(0.95, fault.severity * maxDrop);
      faulted = faulted.map((val, idx) =>
        val === null || pseudo(idx, 5) < dropProb ? null : val
      );
    } else if (fault.fault_type === "latency_spike") {
      const maxSpike = Number(fault.params.max_spike_ms ?? 2100);
      delayMs += Number((maxSpike * Math.pow(fault.severity, 1.3)).toFixed(1));
    } else if (fault.fault_type === "schema_corruption") {
      corruptedSchema = true;
      if (fault.severity >= 0.45 && faulted.length > 0) {
        const glitchIdx = Math.floor(pseudo(0, 7) * faulted.length);
        faulted[glitchIdx] = 999.0;
      }
    }
  }

  return {
    clean,
    faulted,
    label: isAnomaly ? "anomaly" : "nominal",
    delayMs,
    corruptedSchema,
  };
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRunAsJson(
  run: StoredRun,
  baseline?: EvalRunResult | null,
  ciGate?: CIGateResponse | null
) {
  const payload = baseline
    ? { generated_at: new Date().toISOString(), baseline, faulted: run, ci_gate: ciGate ?? null }
    : { generated_at: new Date().toISOString(), run, ci_gate: ciGate ?? null };
  triggerDownload(
    `evalforge-${run.run_id}.json`,
    JSON.stringify(payload, null, 2),
    "application/json"
  );
}

export function exportRunAsMarkdown(
  run: StoredRun,
  baseline?: EvalRunResult | null,
  ciGate?: CIGateResponse | null
) {
  const lines: string[] = [
    `# EvalForge Evaluation Report — ${run.run_id}`,
    "",
    `- **Run Type:** \`${run.run_type}\``,
    `- **Created At:** ${run.created_at}`,
    `- **Seed:** \`${run.seed}\``,
    `- **Recommended Candidate:** \`${run.recommended_candidate_id ?? "N/A"}\``,
    "",
  ];

  if (run.run_type === "evaluate") {
    const evalRun = run as EvalRunResult;
    const baseMap = new Map(
      (baseline?.candidate_metrics ?? []).map((m) => [m.candidate_id, m])
    );

    lines.push("## Fault Configuration");
    if (evalRun.faults.length === 0) {
      lines.push("- Clean baseline (no faults injected)");
    } else {
      for (const f of evalRun.faults) {
        lines.push(`- \`${f.fault_type}\`: severity=${f.severity}`);
      }
    }
    lines.push("");
    lines.push("## Candidate Benchmark Matrix");
    lines.push(
      "| Candidate | Kind | Mode | Accuracy | Survival | P50 (ms) | P95 (ms) | Pareto |"
    );
    lines.push("| --- | --- | --- | ---: | ---: | ---: | ---: | --- |");

    for (const m of evalRun.candidate_metrics) {
      const base = baseMap.get(m.candidate_id);
      const accStr = base
        ? `${(base.accuracy * 100).toFixed(1)}% -> ${(m.accuracy * 100).toFixed(1)}%`
        : `${(m.accuracy * 100).toFixed(1)}%`;
      lines.push(
        `| \`${m.candidate_id}\` | ${m.kind} | ${m.dominant_mode} | ${accStr} | ${(
          m.fault_survival_rate * 100
        ).toFixed(1)}% | ${m.p50_latency_ms.toFixed(2)} | ${m.p95_latency_ms.toFixed(
          2
        )} | ${m.is_pareto_optimal ? "Optimal" : "Dominated"} |`
      );
    }
  } else {
    const sweepRun = run as SweepRunResult;
    lines.push(`- **Fault Types:** ${sweepRun.fault_types.join(", ")}`);
    lines.push(`- **Severities:** ${sweepRun.severities.join(", ")}`);
    lines.push("");
    lines.push("## Breaking Points");
    lines.push("| Candidate | Breaking Severity | Max Survivable | Reason |");
    lines.push("| --- | ---: | ---: | --- |");
    for (const bp of sweepRun.breaking_points) {
      lines.push(
        `| \`${bp.candidate_id}\` | ${
          bp.breaking_severity !== null ? bp.breaking_severity.toFixed(2) : "None"
        } | ${bp.max_survivable_severity.toFixed(2)} | ${bp.reason ?? "Held across all levels"} |`
      );
    }
  }

  if (ciGate) {
    lines.push("");
    lines.push(`## CI Gate Result (${ciGate.passed ? "PASSED" : "FAILED"})`);
    lines.push(`- Candidate: \`${ciGate.candidate_id}\``);
    lines.push(`- Summary: ${ciGate.summary}`);
    for (const chk of ciGate.checks) {
      lines.push(
        `- \`${chk.metric_name}\`: ${chk.actual_value} (threshold ${chk.threshold}) — ${
          chk.passed ? "PASS" : "FAIL"
        }`
      );
    }
  }

  triggerDownload(`evalforge-${run.run_id}.md`, lines.join("\n"), "text/markdown");
}

export function exportRunAsCsv(run: StoredRun) {
  const rows: string[] = [];
  if (run.run_type === "evaluate") {
    rows.push(
      "run_id,candidate_id,kind,mode,accuracy,fault_survival_rate,p50_latency_ms,p95_latency_ms,mean_latency_ms,mae,is_pareto_optimal"
    );
    for (const m of run.candidate_metrics) {
      rows.push(
        [
          run.run_id,
          m.candidate_id,
          m.kind,
          m.dominant_mode,
          m.accuracy,
          m.fault_survival_rate,
          m.p50_latency_ms,
          m.p95_latency_ms,
          m.mean_latency_ms,
          m.mae ?? "",
          m.is_pareto_optimal,
        ].join(",")
      );
    }
  } else {
    rows.push(
      "run_id,severity,candidate_id,kind,accuracy,fault_survival_rate,p50_latency_ms,p95_latency_ms,is_pareto_optimal"
    );
    for (const pt of run.points) {
      for (const m of pt.candidate_metrics) {
        rows.push(
          [
            run.run_id,
            pt.severity,
            m.candidate_id,
            m.kind,
            m.accuracy,
            m.fault_survival_rate,
            m.p50_latency_ms,
            m.p95_latency_ms,
            m.is_pareto_optimal,
          ].join(",")
        );
      }
    }
  }

  triggerDownload(`evalforge-${run.run_id}.csv`, rows.join("\n"), "text/csv");
}

export function downloadSampleCsvTemplate() {
  const csv = [
    "timestamp,reading,label",
    "t-01,1.02,nominal",
    "t-02,0.98,nominal",
    "t-03,1.05,nominal",
    "t-04,0.97,nominal",
    "t-05,1.01,nominal",
    "t-06,0.99,nominal",
    "t-07,2.95,anomaly",
    "t-08,3.12,anomaly",
    "t-09,3.08,anomaly",
    "t-10,2.88,anomaly",
  ].join("\n");
  triggerDownload("evalforge-sample-sensor.csv", csv, "text/csv");
}

export function downloadSampleJsonTemplate() {
  const json = JSON.stringify(
    {
      samples: [
        {
          sample_id: "sensor-01",
          signal: [1.01, 0.99, 1.03, 0.98, 1.02],
          label: "nominal",
        },
        {
          sample_id: "sensor-02",
          signal: [0.97, 1.02, 1.0, 0.99, 1.01],
          label: "nominal",
        },
        {
          sample_id: "sensor-03",
          signal: [1.0, 1.04, 2.85, 3.1, 3.06],
          label: "anomaly",
        },
        {
          sample_id: "sensor-04",
          signal: [2.95, 3.15, 3.09, 3.18, 3.12],
          label: "anomaly",
        },
      ],
    },
    null,
    2
  );
  triggerDownload("evalforge-sample-records.json", json, "application/json");
}
