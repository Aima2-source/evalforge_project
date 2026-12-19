"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  HelpCircle,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { sendAssistantChat } from "@/lib/api";
import type { AssistantContext, ExecutionMode } from "@/lib/types";

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: ExecutionMode;
  model?: string;
  suggestions?: string[];
}

interface EvalForgeAssistantProps {
  apiBaseUrl: string;
  backendOnline: boolean;
  context: AssistantContext;
}

const DEFAULT_STARTER_PROMPTS = [
  "Ye poori app kis kaam ki hai?",
  "Apni CSV / JSON file kaise upload aur test karun?",
  "Mujhe step-by-step pehla test chalana sikhao",
  "Rank A, Kalman aur Pareto kya hota hai?",
];

function buildOfflineFallbackReply(
  question: string,
  language: "auto" | "en" | "ur"
): string {
  const isUr =
    language === "ur" ||
    (language === "auto" &&
      /\b(kya|kaise|kaisa|mjhe|mujhe|samjh|file|chala|kaun|ha|hai|karun|batao)\b/i.test(
        question
      ));

  if (isUr) {
    return (
      "Abhi backend offline ya busy hai, lekin aap ye simple steps follow kar sakti hain:\n" +
      "1. Agar Login screen par hain: **01 · STUDENT WORKSPACE** par **Quick Demo** dabaein.\n" +
      "2. Agar apni file test karni hai: Upar bar mein **Upload CSV / JSON** dabaein (ya **Sample CSV** download kar ke dekh lein).\n" +
      "3. Phir top-right par green **Run Lab Eval** button dabaein aur neeche **Roman Urdu** button se result ka matlab parhein."
    );
  }

  return (
    "The backend guide endpoint is currently unreachable, so here is the quick path:\n" +
    "1. On the landing page, click **Quick Demo** on **01 · STUDENT WORKSPACE**.\n" +
    "2. To test your own data, click **Upload CSV / JSON** (or **Sample CSV**) in the top dataset bar.\n" +
    "3. Click green **Run Lab Eval** at top-right to compare pipelines and view your Rank badge."
  );
}

/** Render simple **bold** and `code` spans safely without raw HTML injection. */
function FormattedMessageText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, lineIdx) => {
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={lineIdx} className={line.trim() === "" ? "h-1" : ""}>
            {parts.map((part, idx) => {
              if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
                return (
                  <strong key={idx} className="font-semibold text-[#1C1917]">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
                return (
                  <code
                    key={idx}
                    className="border border-[#DCD4C8] bg-[#EFE9E0] px-1 py-0.5 font-mono text-[10px] text-[#1C1917]"
                  >
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return <span key={idx}>{part}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

function makeWelcomeEntry(role: string | null | undefined): ChatEntry {
  const onLanding = !role || role === "login_screen";
  return {
    id: "welcome",
    role: "assistant",
    mode: "simulated_fallback",
    model: "scoba-guide",
    content: onLanding
      ? "Assalam-o-Alaikum! Main **Scoba** hoon, aapka EvalForge AI guide.\nAgar aapko samajh nahi aa raha ke ye app kya karti hai, kaunsa role select karein, ya apni **CSV/JSON file** kaise test karein — bas neeche sawal likhein ya quick button dabaein (Roman Urdu ya English dono mein pooch sakti hain)."
      : "Assalam-o-Alaikum! Main **Scoba** hoon, aapka EvalForge AI guide.\nKisi bhi button, score (**Rank A**, **P95**, **Pareto**), ya **Upload CSV / JSON** ke baare mein seedha poochhein — main step-by-step guide karunga.",
    suggestions: DEFAULT_STARTER_PROMPTS,
  };
}

export function EvalForgeAssistant({
  apiBaseUrl,
  backendOnline,
  context,
}: EvalForgeAssistantProps) {
  const shouldReduceMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState<"auto" | "ur" | "en">("auto");
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>(() => [
    makeWelcomeEntry(context.user_role),
  ]);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const submitQuestion = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    const nextHistory = [...messages, userMsg]
      .filter((m) => m.id !== "welcome")
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setDraft("");
    setIsSending(true);

    try {
      const response = await sendAssistantChat(apiBaseUrl, {
        message: trimmed,
        history: nextHistory.slice(0, -1),
        context: {
          ...context,
          language,
        },
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: response.reply,
          mode: response.mode,
          model: response.model,
          suggestions: response.suggested_prompts,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: buildOfflineFallbackReply(trimmed, language),
          mode: "simulated_fallback",
          model: "scoba-offline-guide",
          suggestions: DEFAULT_STARTER_PROMPTS.slice(0, 3),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(draft);
  };

  const handleClearChat = () => {
    setMessages([makeWelcomeEntry(context.user_role)]);
  };

  const lastAssistantWithSuggestions = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.suggestions && m.suggestions.length > 0);
  const activeSuggestions =
    lastAssistantWithSuggestions?.suggestions ?? DEFAULT_STARTER_PROMPTS;

  const contextSummaryParts = [
    context.user_role && context.user_role !== "login_screen"
      ? context.user_role.toUpperCase()
      : "LOGIN SCREEN",
    context.dataset_name ? `FILE: ${context.dataset_name}` : null,
  ].filter(Boolean);

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2.5">
      <AnimatePresence>
        {isOpen && (
          <motion.section
            aria-label="Scoba — EvalForge AI Guide Chatbot"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="flex h-[510px] w-[min(410px,calc(100vw-2rem))] flex-col border border-[#1C1917] bg-[#FAF8F5] shadow-[0_18px_45px_-18px_rgba(28,25,23,0.38)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#1C1917] bg-[#181615] px-3.5 py-2.5 text-[#FAF8F5]">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center border border-[#D99B26]/60 bg-[#1E4D3B] text-[#FAF8F5]">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div>
                  <div className="font-mono text-xs font-semibold uppercase tracking-wider">
                    Scoba · AI Guide
                  </div>
                  <div className="font-mono text-[9px] text-[#A8A29E]">
                    {contextSummaryParts.join(" · ")}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Language Preference Toggle */}
                <div className="flex border border-[#44403C] bg-[#262321] p-0.5 font-mono text-[9px]">
                  {(
                    [
                      { id: "auto", label: "Auto" },
                      { id: "ur", label: "Urdu" },
                      { id: "en", label: "EN" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLanguage(opt.id)}
                      className={`px-1.5 py-0.5 transition-colors ${
                        language === opt.id
                          ? "bg-[#D99B26] font-semibold text-[#181615]"
                          : "text-[#D6D3D1] hover:text-[#FAF8F5]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear chat"
                  className="p-1 text-[#A8A29E] hover:text-[#FAF8F5]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Close chatbot"
                  className="p-1 text-[#A8A29E] hover:text-[#FAF8F5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Message Stream */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F5F1EB] p-3 text-xs text-[#1C1917]">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[90%] border px-3 py-2 ${
                        isUser
                          ? "border-[#163B2D] bg-[#1E4D3B] text-[#FAF8F5]"
                          : "border-[#DCD4C8] bg-[#FAF8F5] text-[#1C1917]"
                      }`}
                    >
                      {isUser ? (
                        <p className="leading-relaxed">{msg.content}</p>
                      ) : (
                        <FormattedMessageText text={msg.content} />
                      )}
                    </div>
                    {!isUser && msg.mode && (
                      <span className="mt-1 font-mono text-[9px] uppercase text-[#78716C]">
                        {msg.mode === "live"
                          ? `Scoba Live (${msg.model ?? "OpenRouter"})`
                          : "Scoba Built-in Guide"}
                      </span>
                    )}
                  </div>
                );
              })}

              {isSending && (
                <div className="flex items-start">
                  <div className="border border-[#DCD4C8] bg-[#FAF8F5] px-3 py-2 font-mono text-[11px] text-[#57534E]">
                    Soch raha hoon / Checking guide...
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            <div className="border-t border-[#DCD4C8] bg-[#EFE9E0] px-3 py-2">
              <div className="mb-1 flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-[#57534E]">
                <HelpCircle className="h-3 w-3" />
                <span>Quick Help Prompts</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {activeSuggestions.slice(0, 3).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isSending}
                    onClick={() => void submitQuestion(q)}
                    className="border border-[#C6BCB0] bg-[#FAF8F5] px-2 py-1 text-left text-[10px] font-medium text-[#1C1917] transition-colors hover:border-[#1E4D3B] hover:bg-[#EAF1EE] disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Form */}
            <form
              onSubmit={handleFormSubmit}
              className="flex items-center gap-2 border-t border-[#DCD4C8] bg-[#FAF8F5] p-2.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Scoba se poochhein: CSV kaise test karun? Ya ye app kya hai?"
                className="min-w-0 flex-1 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1.5 text-xs text-[#1C1917] placeholder:text-[#78716C] focus:border-[#1E4D3B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSending || !draft.trim()}
                className="inline-flex shrink-0 items-center gap-1 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1.5 font-mono text-[11px] font-medium text-[#FAF8F5] hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3 w-3" />
                <span>Ask</span>
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="flex items-center gap-2.5 border border-[#1C1917] bg-[#181615] px-3.5 py-2.5 text-[#FAF8F5] shadow-[0_10px_28px_-10px_rgba(28,25,23,0.55)] transition-transform hover:-translate-y-0.5 hover:bg-[#1E4D3B]"
      >
        <span
          className={`h-2 w-2 rounded-full ${
            backendOnline ? "bg-[#34D399]" : "bg-[#D99B26]"
          }`}
        />
        <MessageSquare className="h-4 w-4 text-[#D99B26]" />
        <div className="text-left leading-tight">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider">
            {isOpen ? "Close Scoba" : "Scoba · Ask Help"}
          </div>
          <div className="font-mono text-[9px] text-[#D6D3D1]">
            Roman Urdu & English
          </div>
        </div>
      </button>
    </div>
  );
}
