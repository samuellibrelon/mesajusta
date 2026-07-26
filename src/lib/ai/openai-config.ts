import "server-only";
import { parseOpenAiOcrConfig } from "./openai-config-values";

export function getOpenAiOcrConfig() {
  return parseOpenAiOcrConfig(process.env);
}

export function getOcrAvailability() {
  const config = getOpenAiOcrConfig();
  return {
    enabled: config.enabled,
    configured: Boolean(config.apiKey),
    advancedAvailable: Boolean(config.fallbackModel),
  };
}
