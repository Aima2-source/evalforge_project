"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
} from "lucide-react";
import {
  downloadSampleCsvTemplate,
  downloadSampleJsonTemplate,
} from "@/lib/export";
import type { ParsedDatasetResponse } from "@/lib/types";

interface CustomDatasetBarProps {
  uploadedDataset: ParsedDatasetResponse | null;
  isParsing: boolean;
  parseError: string | null;
  backendOnline: boolean;
  onUploadFile: (file: File) => Promise<void>;
  onClearDataset: () => void;
  onDismissError: () => void;
}

export function CustomDatasetBar({
  uploadedDataset,
  isParsing,
  parseError,
  backendOnline,
  onUploadFile,
  onClearDataset,
  onDismissError,
}: CustomDatasetBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileSelection = async (file: File | undefined) => {
    if (!file) return;
    await onUploadFile(file);
  };

  const handleInputChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    await handleFileSelection(file);
    event.target.value = "";
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    await handleFileSelection(file);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => void handleDrop(e)}
      className={`border-b border-[#DCD4C8] px-4 py-2.5 transition-colors lg:px-6 ${
        isDragging
          ? "bg-[#EAF1EE]"
          : uploadedDataset
            ? "bg-[#F2F6F3]"
            : "bg-[#EFE9E0]"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.json,.jsonl,.ndjson,.txt"
        onChange={(e) => void handleInputChange(e)}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Active Dataset Summary */}
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center border ${
              uploadedDataset
                ? "border-[#1E4D3B] bg-[#1E4D3B] text-[#FAF8F5]"
                : "border-[#C6BCB0] bg-[#FAF8F5] text-[#1C1917]"
            }`}
          >
            {uploadedDataset ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
          </span>

          {uploadedDataset ? (
            <div className="min-w-0 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1E4D3B]">
                  Custom File Active
                </span>
                <span className="truncate font-mono text-xs font-semibold text-[#1C1917]">
                  {uploadedDataset.filename}
                </span>
                <span className="border border-[#B7CEC3] bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#1E4D3B]">
                  {uploadedDataset.detected_format} · {uploadedDataset.sample_count} samples
                </span>
                <span className="font-mono text-[10px] text-[#57534E]">
                  ({uploadedDataset.nominal_count} nominal / {uploadedDataset.anomaly_count} anomaly)
                </span>
                {uploadedDataset.normalized && (
                  <span className="border border-[#E8C9A6] bg-[#FBF1E6] px-1.5 py-0.5 font-mono text-[10px] text-[#B45309]">
                    Auto-Scaled
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-[#57534E]">
                {uploadedDataset.detected_schema}
                {uploadedDataset.notes[0] ? ` · ${uploadedDataset.notes[0]}` : ""}
              </div>
            </div>
          ) : (
            <div className="text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1C1917]">
                  Test Dataset: Synthetic Telemetry
                </span>
                <span className="hidden font-mono text-[10px] text-[#57534E] sm:inline">
                  | Drag & drop or upload your own .csv / .json / .jsonl file to test across all tabs
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#57534E]">
                Apni CSV ya JSON file upload karein — active hone par Student, Engineer, Teacher aur Architect sab mein yahi data test hoga.
              </div>
            </div>
          )}
        </div>

        {/* Right: Upload + Sample Templates + Clear */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!backendOnline || isParsing}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1 font-mono text-[11px] font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload className="h-3 w-3" />
            <span>{isParsing ? "Parsing..." : uploadedDataset ? "Replace File" : "Upload CSV / JSON"}</span>
          </button>

          <button
            type="button"
            onClick={downloadSampleCsvTemplate}
            title="Download sample CSV file format"
            className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-[10px] text-[#1C1917] transition-colors hover:border-[#1E4D3B]"
          >
            <Download className="h-3 w-3 text-[#57534E]" />
            <span>Sample CSV</span>
          </button>

          <button
            type="button"
            onClick={downloadSampleJsonTemplate}
            title="Download sample JSON file format"
            className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-[10px] text-[#1C1917] transition-colors hover:border-[#1E4D3B]"
          >
            <Download className="h-3 w-3 text-[#57534E]" />
            <span>Sample JSON</span>
          </button>

          {uploadedDataset && (
            <button
              type="button"
              onClick={onClearDataset}
              className="inline-flex items-center gap-1 border border-[#B45309] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[10px] font-medium text-[#B45309] transition-colors hover:bg-[#B45309] hover:text-[#FAF8F5]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Clear File</span>
            </button>
          )}
        </div>
      </div>

      {parseError && (
        <div className="mt-2 flex items-center justify-between border border-[#E5B8B8] bg-[#FCECEC] px-2.5 py-1 font-mono text-[11px] text-[#991B1B]">
          <span>Upload error: {parseError}</span>
          <button type="button" onClick={onDismissError} className="underline">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
