import { TriageRequestSchema, type TriageResponse } from "@ktt/shared";
import { triageWithOpenAI } from "@ktt/model-adapter";
import { heuristicTriage } from "@ktt/triage-engines";

export const runtime = "nodejs";

function redactSecrets(input: string): string {
  const patterns: Array<[RegExp, string]> = [
    [/Bearer\s+[A-Za-z0-9\-\._~\+\/]+=*/g, "Bearer [REDACTED]"],
    [/(token|password|secret|client_secret)\s*[:=]\s*([\"']?)[^\"'\n\r\s]+\2/gi, "$1: [REDACTED]"],
    [/(-----BEGIN [A-Z ]+-----)[\s\S]*?(-----END [A-Z ]+-----)/g, "$1\n[REDACTED]\n$2"]
  ];
  return patterns.reduce((acc, [re, repl]) => acc.replace(re, repl), input);
}

function buildInputText(params: {
  message: string;
  context?: Record<string, unknown>;
  artifacts?: Record<string, unknown>;
}): string {
  const { message, context = {}, artifacts = {} } = params;

  const ctxLines: string[] = [];
  for (const [k, v] of Object.entries(context)) {
    if (v === undefined || v === null || String(v).trim() === "") continue;
    ctxLines.push(`${k}: ${String(v)}`);
  }

  const artifactLines: string[] = [];
  for (const [k, v] of Object.entries(artifacts)) {
    if (v === undefined || v === null || String(v).trim() === "") continue;
    artifactLines.push(`### ${k}\n${String(v)}`);
  }

  const parts: string[] = [];
  parts.push(`User message:\n${message}`);
  if (ctxLines.length) parts.push(`Context:\n${ctxLines.join("\n")}`);
  if (artifactLines.length) parts.push(`Artifacts:\n${artifactLines.join("\n\n")}`);

  return redactSecrets(parts.join("\n\n"));
}

function safeProviderNote(note: string, base: TriageResponse): TriageResponse {
  return {
    ...base,
    summary: `${note} ${base.summary}`.trim()
  };
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = TriageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { mode, message, context, artifacts } = parsed.data;
  const inputText = buildInputText({ message, context: context ?? {}, artifacts: artifacts ?? {} });

  // If no key is configured, return heuristic.
  if (!process.env.OPENAI_API_KEY) {
    const out = heuristicTriage({ mode, text: inputText });
    return Response.json(
      safeProviderNote(
        "OPENAI_API_KEY is not set, so the server returned a heuristic triage response.",
        out
      )
    );
  }

  try {
    const out = await triageWithOpenAI({ mode, inputText });
    return Response.json(out);
  } catch (err: any) {
    const status = err?.status ?? err?.code;
    const code = err?.error?.code ?? err?.code;

    const out = heuristicTriage({ mode, text: inputText });

    if (String(status) === "429" || String(code) === "insufficient_quota") {
      return Response.json(
        safeProviderNote(
          "OpenAI API quota/rate limit was hit (HTTP 429), so the server returned a heuristic triage response.",
          out
        )
      );
    }

    return Response.json(
      safeProviderNote(
        "Triage failed in the model pipeline; returning heuristic triage response.",
        out
      )
    );
  }
}
