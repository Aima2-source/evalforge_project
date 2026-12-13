"use client";

import dynamic from "next/dynamic";
import { Component, type ErrorInfo, type ReactNode } from "react";
import type { ParticleSwarmProps } from "./ParticleSwarmScene";

const DynamicSwarmScene = dynamic(
  () => import("./ParticleSwarmScene").then((m) => m.ParticleSwarmScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#0A0908] font-mono text-[10px] uppercase tracking-widest text-[#78716C]">
        Initializing 32K GPU Particle Swarm...
      </div>
    ),
  }
);

class WebGLBoundary extends Component<
  { children: ReactNode; fallbackClassName?: string },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallbackClassName?: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Graceful fallback if WebGL context cannot be created on device.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className={`flex h-full w-full items-center justify-center bg-[#0A0908] font-mono text-[11px] text-[#A8A29E] ${
            this.props.fallbackClassName ?? ""
          }`}
        >
          WebGL 3D Particle Swarm unavailable in current renderer.
        </div>
      );
    }
    return this.props.children;
  }
}

export function ParticleSwarmCanvas(props: ParticleSwarmProps) {
  return (
    <WebGLBoundary fallbackClassName={props.className}>
      <DynamicSwarmScene {...props} />
    </WebGLBoundary>
  );
}
