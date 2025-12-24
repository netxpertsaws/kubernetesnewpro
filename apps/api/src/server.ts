import express from "express";
import cors from "cors";
import pino from "pino";
import { randomUUID } from "node:crypto";
import { TriageRequestSchema, type TriageResponse } from "@ktt/shared";
import { triageWithGemini, triageWithOpenAI } from "@ktt/model-adapter";
import { heuristicTriage } from "@ktt/triage-engines";

const log = pino({ level: process.env.LOG_LEVEL ?? "info" });

function redactSecrets(input: string): string {
  // Best-effort redaction for common secrets in kubectl outputs.
  const patterns: Array<[RegExp, string]> = [
    [/Bearer\s+[A-Za-z0-9\-\._~\+\/]+=*/g, "Bearer [REDACTED]"],
    [/(token|password|secret|client_secret)\s*[:=]\s*([\"']?)[^\"'\n\r\s]+\2/gi, "$1: [REDACTED]"],
    [/(-----BEGIN [A-Z ]+-----)[\s\S]*?(-----END [A-Z ]+-----)/g, "$1\n[REDACTED]\n$2"]
  ];
  let out = input;
  for (const [re, repl] of patterns) out = out.replace(re, repl);
  return out;
}

function buildInputText(req: {
  message: string;
  context?: Record<string, unknown>;
  artifacts?: Record<string, unknown>;
}): string {
  const parts: string[] = [];
  parts.push("USER MESSAGE:\n" + req.message.trim());

  if (req.context && Object.keys(req.context).length) {
    parts.push("\nCONTEXT (json):\n" + JSON.stringify(req.context, null, 2));
  }

  if (req.artifacts && Object.keys(req.artifacts).length) {
    const a = req.artifacts as Record<string, string>;
    const sections: string[] = [];
    for (const key of ["events", "describe", "logs", "yaml", "metrics"]) {
      if (a[key]) {
        const chunk = String(a[key]);
        // Limit per section to keep prompt size bounded.
        const limited = chunk.length > 12000 ? chunk.slice(0, 12000) + "\n...[TRUNCATED]" : chunk;
        sections.push(`\n===== ${key.toUpperCase()} =====\n${limited}`);
      }
    }
    if (sections.length) parts.push("\nARTIFACTS:" + sections.join("\n"));
  }

  return redactSecrets(parts.join("\n"));
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? "*",
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

/**
 * Lightweight request logging middleware (avoids pino-http type issues in NodeNext builds).
 * Adds: X-Request-Id header and request/response timing log.
 */
app.use((req, res, next) => {
  const start = Date.now();
  const reqId = (req.headers["x-request-id"] as string | undefined) ?? randomUUID();

  // Attach a child logger to request for convenience.
  (req as any).id = reqId;
  (req as any).log = log.child({ reqId });

  res.setHeader("X-Request-Id", reqId);
  res.on("finish", () => {
    (req as any).log.info(
      { method: req.method, url: req.originalUrl, statusCode: res.statusCode, responseTime: Date.now() - start },
      "http"
    );
  });

  next();
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "@ktt/api", time: new Date().toISOString() });
});

app.post("/triage", async (req, res) => {
  const parsed = TriageRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid request",
      details: parsed.error.flatten()
    });
  }

  const { mode, message, context, artifacts } = parsed.data;
  const inputText = buildInputText({ message, context: context ?? {}, artifacts: artifacts ?? {} });

  try {
    // Provider selection order:
    // 1) OpenAI (OPENAI_API_KEY)
    // 2) Gemini  (GEMINI_API_KEY/GOOGLE_API_KEY)
    // NOTE: This makes OPENAI_API_KEY the primary switch. If both keys are set,
    // OpenAI is used.
    if (process.env.OPENAI_API_KEY) {
      const out = await triageWithOpenAI({ mode, inputText });
      return res.json(out);
    }

    const hasGeminiKey = !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
    if (hasGeminiKey) {
      const out = await triageWithGemini({ mode, inputText });
      return res.json(out);
    }

    const fallback: TriageResponse = heuristicTriage({ mode, text: inputText });
    fallback.summary =
      "No model API key is set (GEMINI_API_KEY/GOOGLE_API_KEY or OPENAI_API_KEY), so the API returned a heuristic triage response. " +
      fallback.summary;
    return res.json(fallback);
  } catch (err: any) {
    log.error({ err }, "triage_failed");
    const fallback: TriageResponse = heuristicTriage({ mode, text: inputText });
    const status = (err as any)?.status ?? (err as any)?.code ?? "";
    const rawMsg = (err as any)?.message ?? String(err);
    // Best-effort secret redaction if a key-like token appears in an error string.
    const msg = rawMsg.replace(/sk-[A-Za-z0-9]{10,}/g, "sk-[REDACTED]");
    fallback.summary = `Triage failed in model pipeline (${status}): ${msg}. Returning heuristic triage response. ` + fallback.summary;
    return res.status(200).json(fallback);
  }
});

const port = Number(process.env.PORT ?? 8080);
app.listen(port, "0.0.0.0", () => {
  log.info({ port }, "KTT API listening");
});
