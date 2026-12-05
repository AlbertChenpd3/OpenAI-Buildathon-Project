// Owner: Backend. Server-only OpenAI helper (Responses API + Structured Outputs).
import OpenAI from "openai";

// Model IDs confirmed in openai SDK v7.71. Override with env vars if needed.
export const VISION_MODEL = process.env.OPENAI_VISION_MODEL || "gpt-6.2-sol";
export const PLAN_MODEL = process.env.OPENAI_PLAN_MODEL || "gpt-6-luna";

let client: OpenAI | null = null;
function getClient(): OpenAI {
  // Lazy so `next build` works without OPENAI_API_KEY.
  if (!client) client = new OpenAI({ timeout: 50_000, maxRetries: 0 });
  return client;
}

export async function structured<T>(opts: {
  model: string;
  system: string;
  user: OpenAI.Responses.ResponseInputMessageContentList | string;
  name: string;
  schema: Record<string, unknown>;
}): Promise<T> {
  const started = Date.now();
  try {
    const res = await getClient().responses.create({
      model: opts.model,
      input: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      text: { format: { type: "json_schema", name: opts.name, schema: opts.schema, strict: true } },
    });
    return JSON.parse(res.output_text) as T;
  } finally {
    console.log(`[openai] ${opts.name} in ${Date.now() - started} ms`);
  }
}

export function openAIErrorMessage(error: unknown, fallback: string): string {
  if (!process.env.OPENAI_API_KEY) return "OPENAI_API_KEY is not configured";
  if (error instanceof OpenAI.APIConnectionTimeoutError) return "OpenAI request timed out";
  if (error instanceof OpenAI.APIConnectionError) return "Could not connect to OpenAI";
  if (error instanceof OpenAI.APIError && error.status) {
    return `OpenAI request failed (HTTP ${error.status})`;
  }
  if (error instanceof SyntaxError) return "OpenAI did not return valid JSON";
  return fallback;
}
