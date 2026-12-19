"""Beginner-friendly EvalForge guide assistant with OpenRouter + bilingual fallback."""

from __future__ import annotations

import re

from app.adapters.openrouter_client import OpenRouterClient
from app.domain.schemas import AssistantChatRequest, AssistantChatResponse, AssistantContext

_ROMAN_URDU_MARKERS = re.compile(
    r"\b(kya|kaise|kaisa|kaisi|mjhe|mujhe|samjh|samajh|chala|chalana|karun|karo|krni|krna|"
    r"karni|karna|batao|bataen|chahiye|kaunsa|konsa|kidher|kahan|nahi|nhi|ha|hai|hain|mein|"
    r"aur|apni|isko|iss|sab|pehle|pehla|baad|wala|wali|kaam|madad|pooch|poch|sakta|sakti)\b",
    re.IGNORECASE,
)

_SYSTEM_PROMPT = """You are the built-in EvalForge Assistant, a friendly, patient tutor helping complete beginners use EvalForge without technical overwhelm.

WHAT EVALFORGE DOES (PLAIN EXPLANATION):
- EvalForge tests 5 sensor & AI decision pipelines (Raw Threshold Baseline, Kalman DSP Chain, OpenRouter Llama 3.2 3B, OpenRouter Qwen 2.5 7B, Hybrid Guarded Pipeline) by injecting real-world problems:
  1. Gaussian Noise (sensor static / random jitter)
  2. Packet Dropout (missing frames / dropped packets -> null)
  3. Latency Spike (slow internet/API delays beyond deadline_ms)
  4. Schema Corruption (broken JSON keys, string numbers, +/-999 glitch spikes)
- It runs a clean Baseline vs. Fault-Injected evaluation and scores Accuracy, Fault Survival Rate, P50/P95 Latency (ms), Rank A/B/C/F, Pareto Optimal winner, and CI Quality Gate pass/fail.

UI GUIDE FOR USERS:
- Login Screen: Click Student, Teacher, AI Engineer, or System Architect card and click Quick Demo (or enter Name & ID).
- Top File Upload Bar (available across ALL roles & tabs): Click "Upload CSV / JSON" (or drag & drop a .csv, .json, or .jsonl file), or click "Sample CSV" / "Sample JSON" to download a template. EvalForge auto-detects columns/labels and normalizes ranges automatically, then runs all evaluations and sweeps on that file! Click "Clear File" to return to synthetic data.
- Student Guided Labs: Pick LAB 01 (Noise), LAB 02 (Dropout), or LAB 03 (LLM & Schema) -> click "Run Lab Eval" -> check Rank A/B/C/F -> switch "Step-by-Step Concept Breakdown" to "Roman Urdu" or "English" -> Download MD/JSON Lab Report.
- Stress Sweep Lab: Tests multiple fault strengths (0% -> 80%) to find exact breaking points.
- Teacher: Creates custom lab challenges/rubrics and grades student JSON reports.
- Architect: Inspects per-stage timing breakdown and SLA compliance.

COMMUNICATION RULES:
1. If the user writes in Roman Urdu (e.g. "kya", "kaise", "mjhe", "file") or language preference is "ur", reply in clear, warm Roman Urdu mixed with exact English button names so they can find every button easily. Otherwise reply in clear, simple English.
2. Keep replies concise, practical, and structured with numbered steps or short bullets. Never overwhelm with math unless asked.
3. Always mention the exact UI button or tab name they should click next based on their live context."""


def _is_roman_urdu(message: str, ctx: AssistantContext) -> bool:
    if ctx.language == "ur":
        return True
    if ctx.language == "en":
        return False
    return bool(_ROMAN_URDU_MARKERS.search(message))


def _format_context_block(ctx: AssistantContext) -> str:
    parts = [
        f"role={ctx.user_role or 'login_screen'}",
        f"tab={ctx.active_tab or 'landing'}",
    ]
    if ctx.active_lab_title:
        parts.append(f"active_lab={ctx.active_lab_title}")
    if ctx.dataset_name:
        parts.append(f"uploaded_file={ctx.dataset_name} ({ctx.dataset_sample_count or '?'} samples)")
    else:
        parts.append("dataset=built-in synthetic")
    if ctx.active_faults:
        parts.append(f"active_faults={', '.join(ctx.active_faults)}")
    else:
        parts.append("active_faults=none")
    if ctx.last_recommended_candidate:
        acc_str = f"{ctx.last_accuracy * 100:.1f}%" if ctx.last_accuracy is not None else "n/a"
        parts.append(f"last_result=recommended:{ctx.last_recommended_candidate} (acc={acc_str})")
    return "LIVE_UI_CONTEXT: " + " | ".join(parts)


def _suggest_followups(is_ur: bool, ctx: AssistantContext) -> list[str]:
    if not ctx.user_role or ctx.user_role == "login_screen":
        return (
            [
                "Mujhe kaunsa role choose karna chahiye?",
                "Ye app kis kaam aati hai?",
                "Apni CSV ya JSON file kaise test karun?",
            ]
            if is_ur
            else [
                "Which role should I pick first?",
                "What does EvalForge do in simple words?",
                "How do I upload and test my CSV/JSON file?",
            ]
        )
    if not ctx.dataset_name:
        return (
            [
                "Apni CSV / JSON file kaise upload aur test karun?",
                "Step-by-step pehla test kaise chalayein?",
                "Gaussian Noise, Dropout aur Schema kya hain?",
            ]
            if is_ur
            else [
                "How do I upload and test my own CSV/JSON file?",
                "Walk me through running my first test step by step",
                "Explain Gaussian Noise, Dropout, Latency & Schema",
            ]
        )
    return (
        [
            "Rank A, Accuracy aur P95 ms ka kya matlab hai?",
            "Kalman DSP aur AI pipelines mein kya farq hai?",
            "Stress Sweep Lab kya karta hai?",
        ]
        if is_ur
        else [
            "What do Rank A, Accuracy, and P95 ms mean?",
            "What is the difference between Kalman DSP and Hybrid AI?",
            "What does the Stress Sweep Lab test?",
        ]
    )


def _local_guide_fallback(request: AssistantChatRequest) -> AssistantChatResponse:
    msg = request.message.lower()
    ctx = request.context
    is_ur = _is_roman_urdu(request.message, ctx)
    suggestions = _suggest_followups(is_ur, ctx)

    # 1. Custom CSV / JSON upload help
    if any(k in msg for k in ("file", "upload", "csv", "json", "jsonl", "excel", "data", "dataset")):
        reply = (
            "Apni file test karne ke liye bas yeh 3 aasaan steps follow karein:\n"
            "1. Kisi bhi workspace ke upar bar mein **Sample CSV** ya **Sample JSON** button par click kar ke format dekh lein (ya apni numeric CSV / JSON file ready rakhein).\n"
            "2. **Upload CSV / JSON** button par click karein (ya file ko bar par drag-drop karein) — EvalForge khud columns, labels aur number ranges auto-detect kar leta hai.\n"
            "3. Jab green **Custom File Active** badge dikh jaye, to upar **Run Lab Eval** / **Run Diff Eval** (ya **Stress Sweep**) dabaein — ab poora test aapki file par chalega! Wapas jaane ke liye **Clear File** dabaein."
            if is_ur
            else "To test your own file in 3 simple steps:\n"
            "1. In the top dataset bar (visible across all tabs), click **Upload CSV / JSON** or drag & drop a `.csv`, `.json`, or `.jsonl` file (you can also click **Sample CSV** / **Sample JSON** to grab a working template).\n"
            "2. EvalForge auto-detects columns, infers `nominal`/`anomaly` labels if missing, and auto-scales arbitrary number ranges.\n"
            "3. Click **Run Lab Eval** or **Run Diff Eval** — every pipeline comparison and stress sweep will now run on your uploaded file. Click **Clear File** anytime to return to built-in data."
        )
        return AssistantChatResponse(
            reply=reply,
            mode="simulated_fallback",
            model="evalforge-builtin-guide",
            suggested_prompts=suggestions,
        )

    # 2. Step-by-step / how to start / first test
    if any(k in msg for k in ("step", "start", "shuru", "pehla", "first", "chalana", "chala", "run", "operate", "use")):
        if not ctx.user_role or ctx.user_role == "login_screen":
            reply = (
                "Shuru karne ka sabse aasaan tareeqa:\n"
                "1. Neeche **01 · STUDENT WORKSPACE** (green card) par click karein aur **Quick Demo** dabaein.\n"
                "2. Andar **LAB 01** pehle se selected hogi — seedha top right par **Run Lab Eval** (green button) dabaein.\n"
                "3. Neeche Rank (**A/B/F**) aayega, aur **Step-by-Step Concept Breakdown** mein **Roman Urdu** select kar ke result samjh lein!"
                if is_ur
                else "Easiest way to run your first test:\n"
                "1. Scroll down to card **01 · STUDENT WORKSPACE** and click **Quick Demo**.\n"
                "2. Inside the Student studio, **LAB 01** is pre-loaded — just click the green **Run Lab Eval** button at top-right.\n"
                "3. View your Rank badge below, then read **Step-by-Step Concept Breakdown** (in English or Roman Urdu) to understand what happened."
            )
        else:
            file_note_ur = (
                f"Aapki file **{ctx.dataset_name}** ({ctx.dataset_sample_count or ''} samples) load hai — "
                if ctx.dataset_name
                else ""
            )
            file_note_en = (
                f"Your uploaded file **{ctx.dataset_name}** ({ctx.dataset_sample_count or ''} samples) is active — "
                if ctx.dataset_name
                else ""
            )
            reply = (
                f"{file_note_ur}Test chalane ke liye bas yeh karein:\n"
                "1. Left panel mein **Fault Injection Controls** mein koi fault (jaise Gaussian Noise) on rakhein.\n"
                "2. Upar right corner par green **Run Lab Eval** / **Run Diff Eval** button dabaein.\n"
                "3. Neeche **A/B/C/F Grade card** dekhein ke kaunsa system pass hua, aur Student view mein **Roman Urdu** tab dabakar aasaan explanation parhein."
                if is_ur
                else f"{file_note_en}Follow these 3 steps:\n"
                "1. Make sure at least one toggle under **Fault Injection Controls** is enabled (e.g. Gaussian Noise).\n"
                "2. Click the green **Run Lab Eval** / **Run Diff Eval** button in the top-right bar.\n"
                "3. Inspect the **Rank Card**, comparison table, and diff breakdown below."
            )
        return AssistantChatResponse(
            reply=reply,
            mode="simulated_fallback",
            model="evalforge-builtin-guide",
            suggested_prompts=suggestions,
        )

    # 3. Faults explanation
    if any(k in msg for k in ("noise", "dropout", "latency", "schema", "fault", "shor", "packet", "kharab")):
        reply = (
            "EvalForge 4 tarah ki real-world problems (Faults) simulate karta hai:\n"
            "- **Gaussian Noise:** Sensor ki reading mein random shor (up/down error) daalta hai.\n"
            "- **Packet Dropout:** Beech ke kuch sensor packets gayab (`null`) kar deta hai jaise network cut ho gaya ho.\n"
            "- **Latency Spike:** Response ko slow kar deta hai check karne ke liye ke system **Deadline ms** ke andar jawab deta hai ya timeout hota hai.\n"
            "- **Schema Corruption:** JSON ke key names aur values kharab kar deta hai (`±999` glitches + text errors) taake dekha jaye kaun crash karta hai."
            if is_ur
            else "EvalForge tests 4 real-world failures (**Faults**):\n"
            "- **Gaussian Noise:** Adds random static/jitter to sensor numbers.\n"
            "- **Packet Dropout:** Drops frames to `null` as if network packets were lost.\n"
            "- **Latency Spike:** Injects heavy delays to test whether a pipeline misses its `Deadline ms` budget.\n"
            "- **Schema Corruption:** Mutates JSON keys, turns numbers into error strings, and adds `+/-999` glitch spikes."
        )
        return AssistantChatResponse(
            reply=reply,
            mode="simulated_fallback",
            model="evalforge-builtin-guide",
            suggested_prompts=suggestions,
        )

    # 4. Pipelines / Kalman vs LLM vs Hybrid
    if any(k in msg for k in ("kalman", "dsp", "hybrid", "threshold", "llama", "qwen", "pipeline", "model", "openrouter")):
        reply = (
            "Screen par 5 alag pipelines ka muqabla hota hai:\n"
            "- **Raw Threshold Baseline:** Seedha aakhri reading dekhta hai — noise ya missing packet aate hi aksar fail ho jata hai.\n"
            "- **Kalman DSP Chain:** Smart math filter lagata hai jo shor aur missing packets ko smooth kar ke sahi signal nikalta hai (bohat tez).\n"
            "- **OpenRouter Llama 3.2 3B / Qwen 2.5 7B:** AI (LLM) models jo text/JSON context parh kar faisla karte hain (lekin slow ya JSON error par sensitive).\n"
            "- **Hybrid Guarded Pipeline:** Sabse safe setup — pehle JSON saaf karta hai, phir Kalman filter chalata hai, aur zaroorat par AI + guardrail use karta hai."
            if is_ur
            else "EvalForge benchmarks 5 pipelines side-by-side:\n"
            "- **Raw Threshold Baseline:** Reads only the latest value directly — fast, but easily breaks under noise or missing frames.\n"
            "- **Kalman DSP Chain:** Uses a 1D Kalman filter + outlier gate to smooth noise and bridge dropped frames.\n"
            "- **OpenRouter Llama 3.2 3B & Qwen 2.5 7B:** Free-tier LLMs reading JSON/context (strong reasoning, higher latency).\n"
            "- **Hybrid Guarded Pipeline:** Repairs corrupted JSON + runs Kalman pre-filtering + gates LLM usage under strict deadlines."
        )
        return AssistantChatResponse(
            reply=reply,
            mode="simulated_fallback",
            model="evalforge-builtin-guide",
            suggested_prompts=suggestions,
        )

    # 5. Metrics, Rank A/B/F, Pareto, CI Gate, Sweep
    if any(k in msg for k in ("rank", "grade", "accuracy", "pareto", "p95", "p50", "mae", "gate", "sweep", "result", "score")):
        reply = (
            "Result card ke numbers ka aasaan matlab:\n"
            "- **Rank A / B / C / F:** Total score card — **A** matlab faults ke bawajood behtareen accuracy & survival.\n"
            "- **Accuracy (%):** Kitne percent samples (`nominal` vs `anomaly`) sahi pehchane gaye.\n"
            "- **Fault Survival (%):** Kitni baar pipeline bina crash ya timeout hue zinda bacha.\n"
            "- **P50 / P95 ms:** Speed (milliseconds mein) — P95 matlab 95% requests is time ke andar complete huin (jitna kam, utna tez).\n"
            "- **Pareto Optimal:** Wo winner pipeline jo accuracy aur speed dono mein best balance rakhta hai.\n"
            "- **Stress Sweep Lab:** Ek hi pipeline ko 0% se 80% fault tak badha kar dekhta hai ke exact kis level par wo toot-ta (**Breaking Point**) hai."
            if is_ur
            else "How to read your Result numbers:\n"
            "- **Rank A / B / C / F:** Overall resilience grade (**A** = high accuracy, survival, and passed CI gate).\n"
            "- **Accuracy:** Percentage of samples classified correctly (`nominal` vs `anomaly`).\n"
            "- **Fault Survival:** Percentage of samples handled without crashing, JSON errors, or timeouts.\n"
            "- **P50 / P95 ms:** Median and worst-case 95th-percentile latency in milliseconds (lower is faster).\n"
            "- **Pareto Optimal:** Best trade-off — no other pipeline is simultaneously more accurate, faster, and more reliable.\n"
            "- **Stress Sweep Lab:** Escalates fault severity (`0.0 -> 0.80`) to pinpoint each pipeline's exact breaking severity."
        )
        return AssistantChatResponse(
            reply=reply,
            mode="simulated_fallback",
            model="evalforge-builtin-guide",
            suggested_prompts=suggestions,
        )

    # 6. Roles explanation
    if any(k in msg for k in ("role", "student", "teacher", "engineer", "architect", "kaunsa", "konsa")):
        reply = (
            "Har user ke liye alag workspace hai:\n"
            "- **Student (Sabse Aasaan - Yahan Se Shuru Karein):** Guided Labs 01–03, simple Roman Urdu/English explanation aur lab report download.\n"
            "- **Teacher / Educator:** Nayi challenges banana aur Students ki JSON reports check/grade karna.\n"
            "- **AI / Software Engineer:** Poori low-level tuning, raw JSON traces, Pareto sweeps aur test history.\n"
            "- **System Architect:** Har pipeline stage ki timing aur SLA compliance check karna."
            if is_ur
            else "Choose the workspace that fits your goal:\n"
            "- **Student (Best place to start):** Guided Labs 01–03, checklist, bilingual English/Roman Urdu explanations, and lab export.\n"
            "- **Teacher / Educator:** Build custom challenges/rubrics and grade exported student reports.\n"
            "- **AI Engineer:** Full fault tuning, sample JSON traces, multi-severity Stress Sweeps & Pareto charts.\n"
            "- **System Architect:** Stage-by-stage latency waterfall and SLA thresholds."
        )
        return AssistantChatResponse(
            reply=reply,
            mode="simulated_fallback",
            model="evalforge-builtin-guide",
            suggested_prompts=suggestions,
        )

    # 7. Default overview / general beginner welcome
    reply = (
        "**EvalForge** ek testing studio hai jo check karta hai ke jab sensor data ya AI input kharab ho (shor/noise, network packet loss, delay, ya toota hua JSON) to kaunsa system sahi kaam karta hai.\n\n"
        "Agar aapko abhi samajh nahi aa raha ke kya karna hai, to:\n"
        "1. Agar **apni file** test karni hai: Upar **Upload CSV / JSON** button se apni file upload karein (ya **Sample CSV** download kar ke dekhein).\n"
        "2. Agar **demo test** chalana hai: **Student Workspace** mein **LAB 01** open kar ke top-right par green **Run Lab Eval** button dabaein.\n"
        "3. Neeche **Step-by-Step Concept Breakdown** mein **Roman Urdu** select karein — har step khud samjh aa jayega!"
        if is_ur
        else "**EvalForge** tests how reliable signal filters and AI models are when real-world data breaks (sensor noise, dropped packets, slow network latency, or corrupted JSON).\n\n"
        "Quickest way to get started:\n"
        "1. **Test your own data:** Click **Upload CSV / JSON** in the top bar (or download **Sample CSV** / **Sample JSON** first).\n"
        "2. **Run a guided demo:** Enter **Student Workspace**, keep **LAB 01** selected, and click **Run Lab Eval**.\n"
        "3. Read your **Rank Badge** and **Step-by-Step Concept Breakdown** below!"
    )
    return AssistantChatResponse(
        reply=reply,
        mode="simulated_fallback",
        model="evalforge-builtin-guide",
        suggested_prompts=suggestions,
    )


async def answer_guide_chat(
    request: AssistantChatRequest,
    openrouter_client: OpenRouterClient | None = None,
) -> AssistantChatResponse:
    """Answer a beginner's question via OpenRouter or deterministic bilingual guide fallback."""
    client = openrouter_client or OpenRouterClient()
    is_ur = _is_roman_urdu(request.message, request.context)
    suggestions = _suggest_followups(is_ur, request.context)

    if client.has_live_key:
        lang_hint = (
            "Respond in clear Roman Urdu (mixing exact English UI button names like Run Lab Eval, Upload CSV / JSON)."
            if is_ur
            else "Respond in clear, beginner-friendly English (using exact UI button names)."
        )
        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": f"{_SYSTEM_PROMPT}\n\n{_format_context_block(request.context)}\nLANGUAGE_INSTRUCTION: {lang_hint}",
            }
        ]
        for turn in request.history[-6:]:
            messages.append({"role": turn.role, "content": turn.content})
        messages.append({"role": "user", "content": request.message})

        reply_text, model_used, _ = await client.generate_chat_reply(messages=messages)
        if reply_text:
            return AssistantChatResponse(
                reply=reply_text,
                mode="live",
                model=model_used,
                suggested_prompts=suggestions,
            )

    return _local_guide_fallback(request)
