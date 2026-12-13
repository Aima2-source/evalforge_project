"use client";

import { useEffect, useRef, useState } from "react";

export function TelemetryLatticeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ rx: number; ry: number }>({ rx: 0.48, ry: -0.36 });
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#141312";
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural grid lines
      ctx.strokeStyle = "rgba(220, 212, 200, 0.08)";
      ctx.lineWidth = 1;
      for (let gx = 24; gx < width; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 24; gy < height; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      const cols = 22;
      const rows = 9;
      const tiltX = pointerRef.current.rx;
      const tiltY = pointerRef.current.ry;
      const cosY = Math.cos(tiltY);
      const sinY = Math.sin(tiltY);
      const cosX = Math.cos(tiltX);
      const sinX = Math.sin(tiltX);

      const project = (x: number, y: number, z: number): [number, number] => {
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        const fov = 420 / (420 + z2 + 120);
        return [width * 0.5 + x1 * fov, height * 0.54 + y2 * fov];
      };

      // Render 3D wireframe lattice surface (Fault perturbation harmonic)
      for (let r = 0; r < rows; r++) {
        const zNorm = (r / (rows - 1)) * 2 - 1;
        const zWorld = zNorm * 95;
        ctx.beginPath();
        for (let c = 0; c < cols; c++) {
          const xNorm = (c / (cols - 1)) * 2 - 1;
          const xWorld = xNorm * 145;
          const cleanWave = Math.sin(xNorm * 3.1 + phase) * 14;
          const faultHarmonic =
            Math.cos(xNorm * 9.0 - phase * 1.4 + zNorm * 2.2) *
            (r === 4 ? 10 : 7);
          const yWorld = -(cleanWave + faultHarmonic) * (1 - Math.abs(zNorm) * 0.35);
          const [px, py] = project(xWorld, yWorld, zWorld);
          if (c === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle =
          r === 4
            ? "rgba(217, 119, 6, 0.85)"
            : "rgba(245, 241, 235, 0.16)";
        ctx.lineWidth = r === 4 ? 1.6 : 0.9;
        ctx.stroke();
      }

      // Cross-ribs along X
      ctx.strokeStyle = "rgba(245, 241, 235, 0.1)";
      ctx.lineWidth = 0.8;
      for (let c = 0; c < cols; c += 2) {
        const xNorm = (c / (cols - 1)) * 2 - 1;
        const xWorld = xNorm * 145;
        ctx.beginPath();
        for (let r = 0; r < rows; r++) {
          const zNorm = (r / (rows - 1)) * 2 - 1;
          const zWorld = zNorm * 95;
          const cleanWave = Math.sin(xNorm * 3.1 + phase) * 14;
          const faultHarmonic =
            Math.cos(xNorm * 9.0 - phase * 1.4 + zNorm * 2.2) *
            (r === 4 ? 10 : 7);
          const yWorld = -(cleanWave + faultHarmonic) * (1 - Math.abs(zNorm) * 0.35);
          const [px, py] = project(xWorld, yWorld, zWorld);
          if (r === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Highlighted Kalman Recovered Spine in forest emerald (#34D399 / #1E4D3B glow-free crisp stroke)
      ctx.beginPath();
      for (let c = 0; c < cols; c++) {
        const xNorm = (c / (cols - 1)) * 2 - 1;
        const xWorld = xNorm * 145;
        const yWorld = -Math.sin(xNorm * 3.1 + phase) * 18;
        const [px, py] = project(xWorld, yWorld, 0);
        if (c === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = "#4ADE80";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      phase += 0.022;
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        pointerRef.current = { rx: 0.48, ry: -0.36 };
      }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        pointerRef.current = {
          rx: 0.48 - ny * 0.45,
          ry: -0.36 + nx * 0.65,
        };
      }}
      className="relative overflow-hidden border border-[#2C2825] bg-[#141312]"
    >
      <div className="flex items-center justify-between border-b border-[#2C2825] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-[#A8A29E]">
        <span>3D Telemetry Lattice · Kalman vs Fault Harmonic</span>
        <span className={hovered ? "text-[#4ADE80]" : "text-[#D97706]"}>
          {hovered ? "Interactive Tilt" : "Live Signal"}
        </span>
      </div>
      <canvas ref={canvasRef} className="block h-48 w-full cursor-crosshair sm:h-52" />
      <div className="flex items-center justify-between border-t border-[#2C2825] px-3 py-1.5 font-mono text-[10px] text-[#A8A29E]">
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-3 bg-[#4ADE80]" />
            Kalman State
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-3 bg-[#D97706]" />
            Fault Perturbation
          </span>
        </span>
        <span>60 FPS CANVAS</span>
      </div>
    </div>
  );
}
