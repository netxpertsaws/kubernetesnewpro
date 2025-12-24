import { buildInstructions } from "@ktt/prompts";
import {
  TriageResponseSchema,
  type Mode,
  type TriageResponse
} from "@ktt/shared";

function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  if (!key) {
    throw new Error("GEMINI_API_KEY (or GOOGLE_API_KEY) is not set");
  }
  return key;
}

function getGeminiModel(): string {
  // Default aligns with official docs examples; can be overridden.
  return process.env.GEMINI_MODEL ?? "gemini-2.5-flash-lite";
}

function extractJsonObject(text: string): unknown {
  // Best-effort extraction when the model includes leading/trailing text.
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) {
    const slice = text.slice(first, last + 1);
    return JSON.parse(slice);
  }
  return JSON.parse(text);
}

export async function triageWithGemini(params: {
  mode: Mode;
  inputText: string;
}): Promise<TriageResponse> {
  const { mode, inputText } = params;
  const apiKey = getGeminiApiKey();
  const model = getGeminiModel();
  const instructions = buildInstructions(mode);

  // REST call per Gemini API docs.
  // Endpoint: https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=...
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const bodyCamel = {
    // Per the API schema, this is `systemInstruction` (a Content object).
    systemInstruction: {
      parts: [{ text: instructions }]
    },
    contents: [
      {
        role: "user",
        parts: [{ text: inputText }]
      }
    ],
    generationConfig: {
      // Force JSON output.
      responseMimeType: "application/json"
    }
  };

  const bodySnake = {
    system_instruction: {
      parts: [{ text: instructions }]
    },
    contents: bodyCamel.contents,
    generationConfig: {
      response_mime_type: "application/json"
    }
  };

  async function post(body: unknown): Promise<any> {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`Gemini generateContent failed: HTTP ${resp.status} ${resp.statusText} ${errText}`);
    }

    return resp.json();
  }

  // The docs show camelCase in the JSON schema but some REST examples use snake_case.
  // Try camelCase first; if it fails, try snake_case.
  let json: any;
  try {
    json = await post(bodyCamel);
  } catch (e: any) {
    const msg = String(e?.message ?? "");
    if (msg.includes("system_instruction") || msg.includes("response_mime_type") || msg.includes("Unknown name")) {
      json = await post(bodySnake);
    } else {
      throw e;
    }
  }

  // Gemini API response typically has candidates[0].content.parts[].text
  const text: string =
    json?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text).filter(Boolean).join("")?.trim?.() ?? "";
  if (!text) {
    return {
      mode,
      confidence: "uncertain",
      summary: "No output returned from Gemini.",
      triageCards: [],
      evidenceUsed: [],
      nextArtifactsNeeded: []
    };
  }

  // Parse JSON into the shared response schema.
  try {
    const json = extractJsonObject(text);
    const parsed = TriageResponseSchema.safeParse(json);
    if (parsed.success) {
      return { ...parsed.data, mode };
    }
  } catch {
    // ignore and fall back
  }

  // Final fallback: keep the model's raw text in summary.
  const candidate: TriageResponse = {
    mode,
    confidence: "uncertain",
    summary: text,
    triageCards: [],
    evidenceUsed: [],
    nextArtifactsNeeded: []
  };
  const safe = TriageResponseSchema.safeParse(candidate);
  return safe.success ? safe.data : candidate;
}
