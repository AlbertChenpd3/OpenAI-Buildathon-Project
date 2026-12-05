// Owner: Backend. Server-only OpenAI helper (Responses API + Structured Outputs).
import OpenAI from "openai";

// Model IDs confirmed in openai SDK v7.71. Override with env vars if needed.
export const VISION_MODEL = process.env.OPENAI_VISION_MODEL || "gpt-6.2-sol";
export const PLAN_MODEL = process.env.OPENAI_PLAN_MODEL || "gpt-6-luna";

let client: OpenAI | null = null;
function getClient(): OpenAI {
  // Lazy so `next build` works without OPENAI_API_KEY.
  if (!client) client = new OpenAI();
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
  const res = await getClient().responses.create({
    model: opts.model,
    input: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    text: { format: { type: "json_schema", name: opts.name, schema: opts.schema, strict: true } },
  });
  const raw = res.output_text;
  console.log(`[openai] ${opts.name} via ${opts.model} in ${Date.now() - started} ms`);
  try {
    return JSON.parse(raw) as T;
  } catch {
    console.error(`[openai] ${opts.name}: unparseable output:`, raw);
    throw new Error("The model returned invalid JSON");
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
