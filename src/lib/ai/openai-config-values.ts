export interface OpenAiOcrConfig {
  enabled: boolean;
  apiKey: string;
  standardModel: string;
  fallbackModel: string;
  safetySalt: string;
}

export function parseOpenAiOcrConfig(
  env: Record<string, string | undefined>,
): OpenAiOcrConfig {
  return {
    enabled: env.OCR_ENABLED?.trim().toLowerCase() === "true",
    apiKey: env.OPENAI_API_KEY?.trim() ?? "",
    standardModel: env.OPENAI_OCR_MODEL?.trim() || "gpt-4o-mini",
    fallbackModel: env.OPENAI_OCR_FALLBACK_MODEL?.trim() ?? "",
    safetySalt: env.OPENAI_SAFETY_SALT?.trim() ?? "",
  };
}
