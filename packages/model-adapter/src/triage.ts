import { zodTextFormat } from "openai/helpers/zod";
import { buildInstructions } from "@ktt/prompts";
import {
  TriageResponseSchema,
  type Mode,
  type TriageResponse
} from "@ktt/shared";
import { getOpenAIClient, getModelNames } from "./openai.js";

export async function triageWithOpenAI(params: {
  mode: Mode;
  inputText: string;
}): Promise<TriageResponse> {
  const { mode, inputText } = params;
  const client = getOpenAIClient();
  const { model, structuredModel } = getModelNames();
  const instructions = buildInstructions(mode);

  const disableStructured = process.env.OPENAI_DISABLE_STRUCTURED === "1";

  // Prefer Structured Outputs when available, fall back gracefully.
  if (!disableStructured) {
    try {
      const response = await client.responses.parse({
        model: structuredModel,
        input: [
          { role: "system", content: instructions },
          { role: "user", content: inputText }
        ],
        text: {
          format: zodTextFormat(TriageResponseSchema, "triage")
        }
      });

      const parsed = response.output_parsed;
      if (parsed) {
        const coerced = TriageResponseSchema.safeParse(parsed);
        if (coerced.success) {
          // Harden mode consistency.
          return { ...coerced.data, mode };
        }
      }
    } catch (err) {
      // Fall through to unstructured.
    }
  }

  // Unstructured path (works on all Responses-capable models).
  // If the primary model is unavailable to this key/account, try a safe fallback model.
  const fallbackModel = process.env.OPENAI_FALLBACK_MODEL ?? "gpt-4o-mini";

  let res: any;
  try {
    res = await client.responses.create({
      model,
      instructions,
      input: inputText
    });
  } catch (err: any) {
    // If this looks like a model access issue, attempt the fallback model once.
    const status = err?.status ?? err?.code;
    if (String(status) === "403" || String(status) === "404") {
      res = await client.responses.create({
        model: fallbackModel,
        instructions,
        input: inputText
      });
    } else {
      throw err;
    }
  }


  // Attempt to coerce into the schema. If it fails, return a safe minimal response.
  const text = (res as any).output_text ?? "";

  // If the model returned JSON (common when Structured Outputs are unavailable), try to parse it.
  try {
    const maybe = JSON.parse(text);
    const parsedJson = TriageResponseSchema.safeParse(maybe);
    if (parsedJson.success) return { ...parsedJson.data, mode };
  } catch {
    // ignore
  }

  const candidate = {
    mode,
    confidence: "uncertain",
    summary: text || "No output returned from model.",
    triageCards: [],
    evidenceUsed: [],
    nextArtifactsNeeded: []
  };

  const parsed = TriageResponseSchema.safeParse(candidate);
  return parsed.success ? parsed.data : (candidate as TriageResponse);
}
