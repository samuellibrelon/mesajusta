"use client";

import { captchaErrorMessages, isCaptchaErrorCode } from "@/lib/captcha/captcha";
import {
  ensureFreshAnonymousSession,
  getSupabaseBrowserClient,
  recoverAnonymousSession,
  refreshFreshAnonymousSession,
  SupabaseSessionError,
  type FreshAnonymousSession,
} from "@/lib/supabase/client";
import {
  fingerprintAccessToken,
  getSupabaseProjectRef,
  inspectJwt,
} from "@/lib/auth/token-diagnostics";
import { supabaseConfig } from "@/lib/supabase/config";
import type {
  OcrMode,
  ReceiptOcrFailure,
  ReceiptOcrSuccess,
} from "./receipt-ocr-types";

export class ReceiptOcrApiError extends Error {
  constructor(
    readonly code: ReceiptOcrFailure["code"],
    message: string,
    readonly status: number,
    readonly canTryAdvanced = false,
  ) {
    super(message);
    this.name = "ReceiptOcrApiError";
  }
}

export interface ExtractReceiptInput {
  image: File;
  mode: OcrMode;
  requestId: string;
  signal: AbortSignal;
  captchaToken?: string;
}

interface AuthDiagnostic {
  operation: string;
  code: string;
  status: number;
  stage: string;
  requestId: string;
  hasSession: boolean;
  expiresInSeconds: number | null;
  retryAttempt: number;
}

function logAuthDiagnostic(diagnostic: AuthDiagnostic) {
  if (process.env.NODE_ENV !== "production") {
    console.warn("[MesaJusta] Falha segura na sessão do OCR", diagnostic);
  }
}

function expiresInSeconds(session: FreshAnonymousSession): number {
  return Math.max(0, session.expiresAt - Math.floor(Date.now() / 1000));
}

function authError(
  error: unknown,
  requestId: string,
  diagnostic?: {
    stage?: string;
    retryAttempt?: number;
    hasSession?: boolean;
  },
): ReceiptOcrApiError {
  const code =
    error instanceof SupabaseSessionError
      ? error.code
      : "AUTH_TOKEN_INVALID";
  const message = isCaptchaErrorCode(code)
    ? captchaErrorMessages[code]
    : code === "AUTH_ANONYMOUS_SIGNIN_FAILED"
      ? "Não foi possível iniciar sua sessão. Tente novamente."
      : "Não foi possível restabelecer sua sessão. Tente novamente.";

  logAuthDiagnostic({
    operation: "receipt_ocr_auth",
    code,
    status: 401,
    stage: diagnostic?.stage ?? "prepare_session",
    requestId,
    hasSession:
      diagnostic?.hasSession ??
      (code !== "AUTH_SESSION_MISSING" &&
        code !== "AUTH_ANONYMOUS_SIGNIN_FAILED" &&
        !isCaptchaErrorCode(code)),
    expiresInSeconds: null,
    retryAttempt: diagnostic?.retryAttempt ?? 0,
  });
  return new ReceiptOcrApiError(code, message, 401);
}

function createRequestBody(input: ExtractReceiptInput): FormData {
  const formData = new FormData();
  formData.set("image", input.image);
  formData.set("mode", input.mode);
  formData.set("requestId", input.requestId);
  return formData;
}

async function logClientTokenDiagnostic(
  accessToken: string,
  requestId: string,
) {
  if (process.env.NODE_ENV === "production") return;

  const diagnostics = inspectJwt(accessToken);
  console.warn("[MesaJusta] Diagnóstico seguro do JWT enviado", {
    operation: "receipt_ocr_auth",
    requestId,
    tokenFingerprint: await fingerprintAccessToken(accessToken),
    tokenSegmentCount: diagnostics.tokenSegmentCount,
    issuerProjectRef: diagnostics.issuerProjectRef,
    serverProjectRef: getSupabaseProjectRef(supabaseConfig.url),
    hasSubject: diagnostics.hasSubject,
    role: diagnostics.role,
    expiresAt: diagnostics.expiresAt,
    tokenExpired: diagnostics.tokenExpired,
    authorizationScheme: "Bearer",
  });
}

async function sendRequest(
  input: ExtractReceiptInput,
  accessToken: string,
): Promise<Response> {
  if (input.signal.aborted) {
    throw new ReceiptOcrApiError("CANCELLED", "A leitura foi cancelada.", 499);
  }

  try {
    await logClientTokenDiagnostic(accessToken, input.requestId);
    return await fetch("/api/ocr/receipt", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "X-MesaJusta-Request-Id": input.requestId,
      },
      body: createRequestBody(input),
      cache: "no-store",
      signal: input.signal,
    });
  } catch {
    if (input.signal.aborted) {
      throw new ReceiptOcrApiError(
        "CANCELLED",
        "A leitura foi cancelada.",
        499,
      );
    }
    throw new ReceiptOcrApiError(
      "NETWORK_ERROR",
      "Falha de rede durante a leitura.",
      0,
    );
  }
}

export async function extractReceipt(
  input: ExtractReceiptInput,
): Promise<ReceiptOcrSuccess> {
  const client = getSupabaseBrowserClient();
  let session: FreshAnonymousSession;
  try {
    session = await ensureFreshAnonymousSession(client, input.captchaToken);
  } catch (error) {
    throw authError(error, input.requestId);
  }

  let response = await sendRequest(input, session.accessToken);
  if (response.status === 401) {
    logAuthDiagnostic({
      operation: "receipt_ocr_fetch",
      code: "AUTH_TOKEN_INVALID",
      status: 401,
      stage: "route_authentication",
      requestId: input.requestId,
      hasSession: true,
      expiresInSeconds: expiresInSeconds(session),
      retryAttempt: 0,
    });

    if (input.signal.aborted) {
      throw new ReceiptOcrApiError("CANCELLED", "A leitura foi cancelada.", 499);
    }

    try {
      session = await refreshFreshAnonymousSession(client);
    } catch (error) {
      throw authError(error, input.requestId, {
        stage: "refresh_session",
        retryAttempt: 1,
        hasSession: true,
      });
    }

    response = await sendRequest(input, session.accessToken);
    if (response.status === 401) {
      logAuthDiagnostic({
        operation: "receipt_ocr_fetch",
        code: "AUTH_RETRY_FAILED",
        status: 401,
        stage: "route_authentication",
        requestId: input.requestId,
        hasSession: true,
        expiresInSeconds: expiresInSeconds(session),
        retryAttempt: 1,
      });
      throw new ReceiptOcrApiError(
        "AUTH_RETRY_FAILED",
        "Não foi possível restabelecer sua sessão. Tente novamente.",
        401,
      );
    }
  }

  let payload: ReceiptOcrSuccess | ReceiptOcrFailure;
  try {
    payload = (await response.json()) as ReceiptOcrSuccess | ReceiptOcrFailure;
  } catch {
    throw new ReceiptOcrApiError(
      "UNKNOWN_ERROR",
      "Não foi possível interpretar a resposta da leitura.",
      response.status,
    );
  }

  if (!response.ok || !payload.ok) {
    const failure = payload as ReceiptOcrFailure;
    throw new ReceiptOcrApiError(
      failure.code,
      failure.message,
      response.status,
      failure.canTryAdvanced,
    );
  }
  return payload;
}

export async function restoreReceiptOcrSession(
  captchaToken?: string,
): Promise<void> {
  try {
    await recoverAnonymousSession(getSupabaseBrowserClient(), captchaToken);
  } catch (error) {
    throw authError(error, "manual-session-recovery", {
      stage: "manual_recovery",
    });
  }
}
