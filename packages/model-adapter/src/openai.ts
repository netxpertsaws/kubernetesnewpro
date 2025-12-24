import OpenAI from "openai";

export function getOpenAIClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set");
  }
  return new OpenAI({ apiKey });
}

export function getModelNames() {
  // Default to the latest GPT-5 family model unless overridden.
  const model = process.env.OPENAI_MODEL ?? "gpt-5.2";
  const structuredModel = process.env.OPENAI_STRUCTURED_MODEL ?? model;
  return { model, structuredModel };
}
