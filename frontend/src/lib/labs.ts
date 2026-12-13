import type { LabDefinition, RoleSession } from "./roles";
import type {
  CandidateMetrics,
  DiffEvaluationBundle,
  FaultConfig,
} from "./types";

export const BUILTIN_STUDENT_LABS: LabDefinition[] = [
  {
    id: "lab-01-noise",
    code: "LAB 01",
    title: "Noise Filtering & Kalman Resilience",
    subtitle: "Signal smoothing vs. raw single-reading thresholding",
    objective:
      "Compare how unguarded thresholding reacts to zero-mean Gaussian sensor noise versus a 1D scalar Kalman filter and hybrid guardrail.",
    objectiveRomanUrdu:
      "Dekhain ke Gaussian noise ke waqt raw threshold baseline kaise ghalat readings par fail hota hai, jabke 1D Kalman filter aur hybrid pipeline signal ko smooth kar ke sahi faisla karte hain.",
    source: "builtin",
    candidateIds: [
      "raw-threshold-baseline",
      "kalman-dsp-chain",
      "hybrid-guarded-pipeline",
    ],
    numSamples: 12,
    seed: 42,
    deadlineMs: 1500,
    faults: [
      {
        fault_type: "gaussian_noise",
        severity: 0.45,
        seed: 42,
        params: { max_sigma: 2.6 },
      },
    ],
    rubric: {
      min_accuracy: 0.8,
      min_fault_survival_rate: 0.85,
      max_p95_latency_ms: 1500,
    },
    sampleSignalHint: "1.02, 0.98, 1.05, 0.96, 1.01, 2.95, 3.12, 3.08",
  },
  {
    id: "lab-02-dropout",
    code: "LAB 02",
    title: "Packet Dropout & Signal Recovery",
    subtitle: "Missing telemetry frames and predict-only state bridging",
    objective:
      "Inject packet dropout so tail readings become null. Observe why strict frame readers crash while Kalman prediction bridges missing ticks.",
    objectiveRomanUrdu:
      "Packet dropout inject karne par aakhri telemetry frames null ho jate hain. Dekhain ke unguarded baseline kaise error deta hai aur Kalman predict-only step missing packets ke bawajood state recover kar leta hai.",
    source: "builtin",
    candidateIds: [
      "raw-threshold-baseline",
      "kalman-dsp-chain",
      "openrouter-llama-3.2-3b",
      "hybrid-guarded-pipeline",
    ],
    numSamples: 14,
    seed: 101,
    deadlineMs: 1500,
    faults: [
      {
        fault_type: "packet_dropout",
        severity: 0.45,
        seed: 101,
        params: { max_drop_rate: 0.9 },
      },
    ],
    rubric: {
      min_accuracy: 0.75,
      min_fault_survival_rate: 0.8,
      max_p95_latency_ms: 1500,
    },
    sampleSignalHint: "0.97, 1.03, 1.01, 0.99, 2.88, 3.10, 3.05, 3.14",
  },
  {
    id: "lab-03-schema",
    code: "LAB 03",
    title: "LLM Prompt & Schema Robustness",
    subtitle: "Corrupted JSON envelopes, sentinel spikes, and latency guardrails",
    objective:
      "Evaluate OpenRouter free-tier LLMs alongside the Hybrid Guarded Pipeline when JSON keys mutate, ±999 sentinels appear, and latency spikes threaten deadlines.",
    objectiveRomanUrdu:
      "Jab JSON keys kharab ho jayen, ±999 glitch spikes aayen, aur network latency barh jaye, to dekhein ke bare LLM models aur Hybrid Guarded Pipeline kaise react karte hain.",
    source: "builtin",
    candidateIds: [
      "raw-threshold-baseline",
      "kalman-dsp-chain",
      "openrouter-llama-3.2-3b",
      "openrouter-qwen-2.5-7b",
      "hybrid-guarded-pipeline",
    ],
    numSamples: 12,
    seed: 42,
    deadlineMs: 1500,
    faults: [
      {
        fault_type: "schema_corruption",
        severity: 0.6,
        seed: 42,
        params: {},
      },
      {
        fault_type: "latency_spike",
        severity: 0.45,
        seed: 42,
        params: { max_spike_ms: 2100 },
      },
    ],
    rubric: {
      min_accuracy: 0.75,
      min_fault_survival_rate: 0.85,
      max_p95_latency_ms: 1500,
    },
    sampleSignalHint: "1.01, 0.99, 1.04, 1.02, 2.85, 2.94, 3.11, 3.09",
  },
];

export interface ConceptExplanationStep {
  stepNumber: string;
  titleEn: string;
  titleUr: string;
  bodyEn: string;
  bodyUr: string;
  formula?: string;
}

function summarizeFaultsEn(faults: FaultConfig[]): string {
  if (faults.length === 0) {
    return "No faults were injected; both runs operated on clean nominal (~1.0 mV) and anomaly (~2.65–3.65 mV) windows.";
  }
  const parts = faults.map((f) => {
    if (f.fault_type === "gaussian_noise") {
      const maxSigma = Number(f.params?.max_sigma ?? 2.6);
      const sigma = (f.severity * maxSigma).toFixed(2);
      return `Gaussian Noise (severity ${f.severity.toFixed(2)} -> sigma=${sigma} mV added across every signal tick)`;
    }
    if (f.fault_type === "packet_dropout") {
      const maxDrop = Number(f.params?.max_drop_rate ?? 0.9);
      const prob = Math.min(0.95, f.severity * maxDrop);
      return `Packet Dropout (severity ${f.severity.toFixed(2)} -> ~${Math.round(prob * 100)}% frames set to null)`;
    }
    if (f.fault_type === "latency_spike") {
      return `Latency Spike (severity ${f.severity.toFixed(2)} -> heavy-tailed upstream delay added against deadline)`;
    }
    return `Schema Corruption (severity ${f.severity.toFixed(2)} -> mutated JSON keys, stringified numbers, and ±999 sentinel glitches)`;
  });
  return `Injected ${parts.join("; ")}.`;
}

function summarizeFaultsUr(faults: FaultConfig[]): string {
  if (faults.length === 0) {
    return "Koi fault inject nahi kiya gaya; dono runs bilkul saaf nominal (~1.0 mV) aur anomaly (~2.65–3.65 mV) signals par chale.";
  }
  const parts = faults.map((f) => {
    if (f.fault_type === "gaussian_noise") {
      const maxSigma = Number(f.params?.max_sigma ?? 2.6);
      const sigma = (f.severity * maxSigma).toFixed(2);
      return `Gaussian Noise (severity ${f.severity.toFixed(2)} -> har sample point mein sigma=${sigma} mV random shor shamil hua)`;
    }
    if (f.fault_type === "packet_dropout") {
      const maxDrop = Number(f.params?.max_drop_rate ?? 0.9);
      const prob = Math.min(0.95, f.severity * maxDrop);
      return `Packet Dropout (severity ${f.severity.toFixed(2)} -> taqreeban ${Math.round(prob * 100)}% packets null/drop hue)`;
    }
    if (f.fault_type === "latency_spike") {
      return `Latency Spike (severity ${f.severity.toFixed(2)} -> network delay barhne se deadline breach ka khatra paida hua)`;
    }
    return `Schema Corruption (severity ${f.severity.toFixed(2)} -> JSON ki 'reading' key badal gayi, values string ban gayin, aur ±999 glitch spikes aayen)`;
  });
  return `Is run mein yeh faults lagaye gaye: ${parts.join("; ")}.`;
}

function buildPipelineOutcomeEn(
  faultedMetrics: CandidateMetrics[],
  baselineMetrics: CandidateMetrics[]
): string {
  const baseMap = new Map(baselineMetrics.map((m) => [m.candidate_id, m]));
  return faultedMetrics
    .map((m) => {
      const base = baseMap.get(m.candidate_id);
      const acc = `${(m.accuracy * 100).toFixed(1)}%`;
      const surv = `${(m.fault_survival_rate * 100).toFixed(1)}%`;
      const p95 = `${m.p95_latency_ms.toFixed(1)} ms`;
      const basePart = base
        ? ` (down from ${(base.accuracy * 100).toFixed(1)}% baseline)`
        : "";
      if (m.candidate_id === "raw-threshold-baseline") {
        return `• ${m.candidate_name}: accuracy ${acc}${basePart}, survival ${surv}. Because it reads only raw payload["reading"] without filtering or key recovery, noise flips threshold decisions and dropout/schema corruption causes parse failures.`;
      }
      if (m.candidate_id === "kalman-dsp-chain") {
        return `• ${m.candidate_name}: accuracy ${acc}, survival ${surv}, P95 ${p95}. Its 1D Kalman filter averages out Gaussian noise, propagates predict-only state over null dropouts, and rejects ±999 glitches via innovation gating.`;
      }
      if (m.candidate_id === "hybrid-guarded-pipeline") {
        return `• ${m.candidate_name}: accuracy ${acc}, survival ${surv}, P95 ${p95}. Stage 1 repairs broken JSON keys, Stage 2 runs Kalman smoothing, Stage 3 invokes the LLM only when confidence is borderline and budget remains, and Stage 4 guards the output.`;
      }
      return `• ${m.candidate_name} (${m.dominant_mode}): accuracy ${acc}, survival ${surv}, P95 ${p95}. Cloud LLM inference pays full transport delay and degrades when unguarded JSON schemas are corrupted or total latency exceeds deadline_ms.`;
    })
    .join("\n");
}

function buildPipelineOutcomeUr(
  faultedMetrics: CandidateMetrics[],
  baselineMetrics: CandidateMetrics[]
): string {
  const baseMap = new Map(baselineMetrics.map((m) => [m.candidate_id, m]));
  return faultedMetrics
    .map((m) => {
      const base = baseMap.get(m.candidate_id);
      const acc = `${(m.accuracy * 100).toFixed(1)}%`;
      const surv = `${(m.fault_survival_rate * 100).toFixed(1)}%`;
      const p95 = `${m.p95_latency_ms.toFixed(1)} ms`;
      const basePart = base
        ? ` (clean baseline ${(base.accuracy * 100).toFixed(1)}% se)`
        : "";
      if (m.candidate_id === "raw-threshold-baseline") {
        return `• ${m.candidate_name}: accuracy ${acc}${basePart}, survival ${surv}. Yeh sirf aakhri raw reading dekhta hai—koi filter ya JSON repair nahi karta—is liye shor, packet drop ya schema fault par foran fail ho jata hai.`;
      }
      if (m.candidate_id === "kalman-dsp-chain") {
        return `• ${m.candidate_name}: accuracy ${acc}, survival ${surv}, P95 ${p95}. 1D Kalman filter random shor ko kam karta hai, null packets par predict-only step se signal bachata hai, aur ±999 glitches ko innovation gate se rok leta hai.`;
      }
      if (m.candidate_id === "hybrid-guarded-pipeline") {
        return `• ${m.candidate_name}: accuracy ${acc}, survival ${surv}, P95 ${p95}. Stage 1 kharab JSON ko theek karta hai, Stage 2 Kalman filter chalata hai, Stage 3 sirf zaroorat aur time budget hone par LLM call karta hai, aur Stage 4 output ko validate karta hai.`;
      }
      return `• ${m.candidate_name} (${m.dominant_mode}): accuracy ${acc}, survival ${surv}, P95 ${p95}. LLM pipeline ko poori network latency bardasht karni parti hai aur bina sanitizer ke corrupted JSON parse karne mein accuracy girti hai.`;
    })
    .join("\n");
}

export function buildConceptExplanation(
  bundle: DiffEvaluationBundle | null,
  activeFaults: FaultConfig[],
  deadlineMs: number
): ConceptExplanationStep[] {
  if (!bundle) {
    return [
      {
        stepNumber: "01",
        titleEn: "Run a Baseline vs Fault Evaluation First",
        titleUr: "Pehle Baseline vs Fault Evaluation Chalayein",
        bodyEn:
          "Click 'Run Baseline vs Fault' to send both a clean run (faults=[]) and your fault-injected run to FastAPI. Once results arrive, this panel breaks down exact signal impacts, candidate outcomes, and engineering formulas.",
        bodyUr:
          "'Run Baseline vs Fault' dabayein taake FastAPI par saaf baseline aur fault-injected run dono chal sakein. Result aate hi yahan har pipeline ki wajah aur formula wazeh ho jayega.",
      },
    ];
  }

  const faultedMetrics = bundle.faulted.candidate_metrics;
  const baselineMetrics = bundle.baseline?.candidate_metrics ?? [];
  const recommended = bundle.faulted.recommended_candidate_id ?? "N/A";
  const gateSummary = bundle.ciGate
    ? `${bundle.ciGate.passed ? "PASSED" : "FAILED"} (${bundle.ciGate.summary})`
    : "Run CI Gate to verify rubric thresholds.";

  return [
    {
      stepNumber: "01",
      titleEn: "What Happened to the Telemetry & Prompt",
      titleUr: "Signal Aur Payload Par Kya Asar Hua",
      bodyEn: summarizeFaultsEn(
        bundle.faulted.faults.length > 0 ? bundle.faulted.faults : activeFaults
      ),
      bodyUr: summarizeFaultsUr(
        bundle.faulted.faults.length > 0 ? bundle.faulted.faults : activeFaults
      ),
    },
    {
      stepNumber: "02",
      titleEn: "Why Each Pipeline Passed or Failed",
      titleUr: "Har Pipeline Kyun Pass Ya Fail Hua",
      bodyEn: buildPipelineOutcomeEn(faultedMetrics, baselineMetrics),
      bodyUr: buildPipelineOutcomeUr(faultedMetrics, baselineMetrics),
    },
    {
      stepNumber: "03",
      titleEn: "Underlying Engineering Logic & Formula",
      titleUr: "Peeche Ki Engineering Logic Aur Formula",
      bodyEn: `Recommended winner: ${recommended}. CI Gate status: ${gateSummary}. The DSP and Hybrid stages combine scalar Kalman filtering (Q=0.06, R=0.40), outlier gating (|residual| > 6.5), and a latency circuit breaker keeping P95 well inside deadline=${deadlineMs}ms.`,
      bodyUr: `Is run ka best candidate ${recommended} hai. CI Gate: ${gateSummary}. DSP aur Hybrid stages scalar Kalman filter, outlier gating aur latency circuit breaker use karte hain taake deadline=${deadlineMs}ms ke andar sahih faisla ho sake.`,
      formula: [
        "x_pred = x_est ;  P_pred = P_est + Q   (Q=0.06, R=0.40)",
        "if z is None or |z - x_pred| > 6.5:  skip update (predict-only)",
        "else: K = P_pred / (P_pred + R) ;  x_est = x_pred + K * (z - x_pred)",
        "classify = 'anomaly' if |estimate - 1.0| > 0.80 else 'nominal'",
        "hybrid_bypass = (dsp_conf >= 0.78) or (remaining_budget_ms < 320)",
      ].join("\n"),
    },
  ];
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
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

export function exportStudentLabReport(params: {
  session: RoleSession;
  lab: LabDefinition;
  bundle: DiffEvaluationBundle;
  checklist: { label: string; completed: boolean }[];
  format: "markdown" | "json";
  language: "en" | "ur";
}) {
  const { session, lab, bundle, checklist, format, language } = params;
  const steps = buildConceptExplanation(
    bundle,
    bundle.faulted.faults,
    Number(bundle.faulted.metadata?.deadline_ms ?? lab.deadlineMs)
  );

  if (format === "json") {
    const payload = {
      report_type: "evalforge_student_lab_report",
      exported_at: new Date().toISOString(),
      student: {
        name: session.displayName,
        student_id: session.identifier,
      },
      lab: {
        id: lab.id,
        code: lab.code,
        title: lab.title,
        objective: lab.objective,
      },
      checklist,
      baseline_run: bundle.baseline,
      faulted_run: bundle.faulted,
      ci_gate: bundle.ciGate,
      concept_breakdown: steps,
    };
    downloadTextFile(
      `${lab.id}-${session.identifier}-report.json`,
      JSON.stringify(payload, null, 2),
      "application/json"
    );
    return;
  }

  const baseMap = new Map(
    (bundle.baseline?.candidate_metrics ?? []).map((m) => [m.candidate_id, m])
  );
  const lines: string[] = [
    `# EvalForge Student Lab Report — ${lab.code}: ${lab.title}`,
    "",
    `- **Student:** ${session.displayName} (\`${session.identifier}\`)`,
    `- **Run ID (Faulted):** \`${bundle.faulted.run_id}\``,
    `- **Run ID (Baseline):** \`${bundle.baseline?.run_id ?? "N/A"}\``,
    `- **Seed / Samples:** \`${bundle.faulted.seed}\` / \`${bundle.faulted.num_samples}\``,
    `- **Recommended Candidate:** \`${bundle.faulted.recommended_candidate_id ?? "N/A"}\``,
    "",
    "## Learning Objective",
    language === "ur" ? lab.objectiveRomanUrdu : lab.objective,
    "",
    "## Lab Checklist",
    ...checklist.map((item) => `- [${item.completed ? "x" : " "}] ${item.label}`),
    "",
    "## Baseline vs Fault-Injected Metrics",
    "| Candidate | Mode | Base Acc | Fault Acc | Survival | P95 (ms) | Pareto |",
    "| --- | --- | ---: | ---: | ---: | ---: | --- |",
    ...bundle.faulted.candidate_metrics.map((m) => {
      const base = baseMap.get(m.candidate_id);
      return `| \`${m.candidate_id}\` | ${m.dominant_mode} | ${
        base ? `${(base.accuracy * 100).toFixed(1)}%` : "—"
      } | ${(m.accuracy * 100).toFixed(1)}% | ${(
        m.fault_survival_rate * 100
      ).toFixed(1)}% | ${m.p95_latency_ms.toFixed(2)} | ${
        m.is_pareto_optimal ? "Optimal" : "Dominated"
      } |`;
    }),
    "",
  ];

  if (bundle.ciGate) {
    lines.push(`## CI Gate Evaluation (${bundle.ciGate.passed ? "PASSED" : "FAILED"})`);
    lines.push(bundle.ciGate.summary);
    lines.push("");
  }

  lines.push(`## Step-by-Step Concept Breakdown (${language === "ur" ? "Roman Urdu" : "English"})`);
  for (const step of steps) {
    lines.push(`### ${step.stepNumber}. ${language === "ur" ? step.titleUr : step.titleEn}`);
    lines.push(language === "ur" ? step.bodyUr : step.bodyEn);
    if (step.formula) {
      lines.push("```text");
      lines.push(step.formula);
      lines.push("```");
    }
    lines.push("");
  }

  downloadTextFile(
    `${lab.id}-${session.identifier}-report.md`,
    lines.join("\n"),
    "text/markdown"
  );
}
