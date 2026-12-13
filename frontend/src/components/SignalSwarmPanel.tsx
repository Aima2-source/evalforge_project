"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import type { DiffEvaluationBundle, FaultConfig } from "@/lib/types";
import { ParticleSwarmCanvas } from "./ParticleSwarmCanvas";

interface SignalSwarmPanelProps {
  activeFaults: FaultConfig[];
  pulseKey: number;
  isEvaluating: boolean;
  diffBundle: DiffEvaluationBundle | null;
}

export function SignalSwarmPanel({
  activeFaults,
  pulseKey,
  isEvaluating,
  diffBundle,
}: SignalSwarmPanelProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [ecoMode, setEcoMode] = useState(false);

  const faultIntensity = useMemo(() => {
    if (activeFaults.length === 0) return 0.05;
    const maxSev = Math.max(...activeFaults.map((f) => f.severity));
    const avgSev =
      activeFaults.reduce((sum, f) => sum + f.severity, 0) / activeFaults.length;
    return Number(Math.min(1, 0.65 * maxSev + 0.35 * avgSev).toFixed(2));
  }, [activeFaults]);

  const particleCount = ecoMode ? 14000 : 32000;
  const dustCount = ecoMode ? 2000 : 4500;

  const recommended = diffBundle?.faulted.candidate_metrics.find(
    (m) => m.candidate_id === diffBundle.faulted.recommended_candidate_id
  );

  return (
    <section className="border border-[#2C2825] bg-[#141312] text-[#F5F1EB]">
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2825] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-3.5 w-3.5 text-[#E5A93C]" />
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#FAF8F5]">
            3D Signal Swarm Topology
          </h3>
          <span
            className={`border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
              isEvaluating
                ? "border-[#E5A93C] bg-[#D97706]/25 text-[#FBBF24]"
                : faultIntensity >= 0.4
                  ? "border-[#B45309] bg-[#B45309]/25 text-[#FBBF24]"
                  : "border-[#0284C7] bg-[#0284C7]/20 text-[#38BDF8]"
            }`}
          >
            {isEvaluating
              ? "EVAL PULSE ACTIVE"
              : activeFaults.length > 0
                ? `FAULT SCATTER · ${Math.round(faultIntensity * 100)}%`
                : "COHERENT STREAM"}
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => setEcoMode((v) => !v)}
            className="border border-[#2C2825] bg-[#1E1C1A] px-2 py-0.5 text-[#D6D3D1] hover:border-[#E5A93C]"
          >
            {(particleCount + dustCount).toLocaleString()} pts ({ecoMode ? "Eco" : "Full"})
          </button>
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            className="inline-flex items-center gap-1 border border-[#2C2825] bg-[#1E1C1A] px-2 py-0.5 text-[#FAF8F5] hover:border-[#E5A93C]"
          >
            {isOpen ? (
              <>
                <ChevronUp className="h-3 w-3" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" />
                <span>Expand</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isOpen && (
        <div>
          <div className="relative h-56 w-full sm:h-64">
            <ParticleSwarmCanvas
              particleCount={particleCount}
              dustCount={dustCount}
              faultIntensity={faultIntensity}
              pulseKey={pulseKey}
              isEvaluating={isEvaluating}
              enableOrbit
            />

            {/* Minimal Non-Obstructive Telemetry HUD */}
            <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#D6D3D1]">
              <div className="flex items-center gap-3 bg-[#0A0908]/80 px-2.5 py-1 border border-[#2C2825]">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-2.5 bg-[#0284C7]" />
                  Baseline Signal
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-2.5 bg-[#E5A93C]" />
                  Fault Perturbation
                </span>
              </div>

              <div className="bg-[#0A0908]/80 px-2.5 py-1 border border-[#2C2825]">
                {recommended
                  ? `Last Run: ${recommended.candidate_id} · ${(recommended.fault_survival_rate * 100).toFixed(0)}% survival`
                  : "Drag to orbit · Move cursor for field gravity"}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
