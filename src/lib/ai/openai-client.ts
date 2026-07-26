import "server-only";
import OpenAI from "openai";

export function createOpenAiClient(apiKey: string): OpenAI {
  return new OpenAI({
    apiKey,
    timeout: 40_000,
    maxRetries: 1,
  });
}
