import "server-only";
import { createHash } from "node:crypto";
import { createOpenAiClient } from "@/lib/ai/openai-client";
import { getOpenAiOcrConfig } from "@/lib/ai/openai-config";
import { OpenAIReceiptExtractionProvider } from "@/lib/ai/receipt-extraction-provider";
import { getSupabaseProjectRef } from "@/lib/auth/token-diagnostics";
import { supabaseConfig } from "@/lib/supabase/config";
import {
  createSupabaseAuthClient,
  createSupabaseRpcClient,
} from "@/lib/supabase/server";
import type {
  OcrAttemptFinish,
  OcrAttemptReservation,
  ReceiptOcrRouteDependencies,
} from "./receipt-ocr-route";
import type { OcrMode } from "./receipt-ocr-types";

function asReservation(data: unknown): OcrAttemptReservation {
  const value = data as Record<string, unknown>;
  return {
    attemptId: String(value.attempt_id),
    remainingHour: Number(value.remaining_hour),
    remainingDay: Number(value.remaining_day),
    isNew: Boolean(value.is_new),
    status: String(value.status),
  };
}

export const receiptOcrRouteDependencies: ReceiptOcrRouteDependencies = {
  getConfig() {
    const config = getOpenAiOcrConfig();
    return {
      enabled: config.enabled,
      apiKeyConfigured: Boolean(config.apiKey),
      standardModel: config.standardModel,
      fallbackModel: config.fallbackModel,
      safetySalt: config.safetySalt,
    };
  },

  authentication: {
    serverProjectRef: getSupabaseProjectRef(supabaseConfig.url),
    async getUser(accessToken) {
      const client = createSupabaseAuthClient();
      const {
        data: { user },
        error,
      } = await client.auth.getUser(accessToken);

      return {
        user: user
          ? {
              id: user.id,
              isAnonymous: Boolean(user.is_anonymous),
            }
          : null,
        error: error
          ? {
              name: error.name,
              code: error.code,
              status: error.status,
              message: error.message,
            }
          : null,
      };
    },
  },

  createAuthenticatedContext(accessToken, userId) {
    const client = createSupabaseRpcClient(accessToken);

    return {
      userId,
      async reserve(requestId: string, mode: OcrMode) {
        const { data, error: reserveError } = await client.rpc(
          "reserve_ocr_attempt",
          {
            p_request_id: requestId,
            p_mode: mode,
          },
        );
        if (reserveError) throw reserveError;
        return asReservation(data);
      },
      async finish(input: OcrAttemptFinish) {
        const { error: finishError } = await client.rpc("finish_ocr_attempt", {
          p_attempt_id: input.attemptId,
          p_status: input.status,
          p_provider: input.provider,
          p_model: input.model,
          p_image_bytes: input.imageBytes,
          p_duration_ms: input.durationMs,
          p_detected_items: input.detectedItems,
          p_error_code: input.errorCode,
        });
        if (finishError) throw finishError;
      },
    };
  },

  createProvider() {
    const config = getOpenAiOcrConfig();
    return new OpenAIReceiptExtractionProvider(createOpenAiClient(config.apiKey));
  },

  createSafetyIdentifier(userId, salt) {
    if (!salt) {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          "[MesaJusta] OPENAI_SAFETY_SALT ausente; safety_identifier omitido.",
        );
      }
      return undefined;
    }
    return createHash("sha256").update(`${userId}${salt}`).digest("hex");
  },

  now: () => Date.now(),
};
