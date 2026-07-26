import {
  fingerprintAccessToken,
  inspectJwt,
} from "@/lib/auth/token-diagnostics";

export type ReceiptAuthenticationErrorCode =
  | "AUTH_HEADER_MALFORMED"
  | "AUTH_TOKEN_INVALID"
  | "AUTH_TOKEN_PROJECT_MISMATCH";

export interface ReceiptAuthUser {
  id: string;
  isAnonymous: boolean;
}

export interface ReceiptAuthErrorDetails {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
}

export interface ReceiptAuthenticationDependencies {
  serverProjectRef: string | null;
  getUser(accessToken: string): Promise<{
    user: ReceiptAuthUser | null;
    error: ReceiptAuthErrorDetails | null;
  }>;
}

export interface AuthenticatedReceiptRequest {
  accessToken: string;
  user: ReceiptAuthUser;
  tokenFingerprint: string;
  issuerProjectRef: string;
}

export class ReceiptAuthenticationError extends Error {
  constructor(
    readonly code: ReceiptAuthenticationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ReceiptAuthenticationError";
  }
}

function sanitizeAuthErrorMessage(message: string | undefined): string {
  if (!message) return "Authentication failed.";
  return message
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
    .replace(/eyJ[A-Za-z0-9._-]+/g, "[jwt redacted]")
    .replace(/sb_(?:publishable|secret)_[A-Za-z0-9_-]+/g, "[key redacted]");
}

function safeRequestId(request: Request): string | null {
  const value = request.headers.get("x-mesajusta-request-id");
  return value && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

export async function authenticateReceiptRequest(
  request: Request,
  dependencies: ReceiptAuthenticationDependencies,
): Promise<AuthenticatedReceiptRequest> {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer ([^\s]+)$/);
  if (!match) {
    throw new ReceiptAuthenticationError(
      "AUTH_HEADER_MALFORMED",
      "O cabeçalho de autenticação é inválido.",
    );
  }

  const accessToken = match[1];
  const tokenFingerprint = await fingerprintAccessToken(accessToken);
  const diagnostics = inspectJwt(accessToken);
  const requestId = safeRequestId(request);

  if (process.env.NODE_ENV !== "production") {
    console.warn(
      "[MesaJusta] Diagnóstico seguro do JWT recebido",
      JSON.stringify({
        operation: "receipt_ocr_auth",
        requestId,
        tokenFingerprint,
        tokenSegmentCount: diagnostics.tokenSegmentCount,
        issuerProjectRef: diagnostics.issuerProjectRef,
        serverProjectRef: dependencies.serverProjectRef,
        hasSubject: diagnostics.hasSubject,
        role: diagnostics.role,
        expiresAt: diagnostics.expiresAt,
        tokenExpired: diagnostics.tokenExpired,
        authorizationScheme: "Bearer",
      }),
    );
  }

  if (
    diagnostics.tokenSegmentCount !== 3 ||
    !diagnostics.issuerProjectRef ||
    !diagnostics.hasSubject
  ) {
    throw new ReceiptAuthenticationError(
      "AUTH_TOKEN_INVALID",
      "O token da sessão não é válido.",
    );
  }

  if (
    !dependencies.serverProjectRef ||
    diagnostics.issuerProjectRef !== dependencies.serverProjectRef
  ) {
    throw new ReceiptAuthenticationError(
      "AUTH_TOKEN_PROJECT_MISMATCH",
      "O token pertence a outro projeto.",
    );
  }

  const { user, error } = await dependencies.getUser(accessToken);
  if (error || !user) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[MesaJusta] Supabase Auth rejeitou o JWT",
        JSON.stringify({
          operation: "receipt_ocr_auth_get_user",
          requestId,
          tokenFingerprint,
          name: error?.name ?? null,
          code: error?.code ?? null,
          status: error?.status ?? null,
          message: sanitizeAuthErrorMessage(error?.message),
        }),
      );
    }
    throw new ReceiptAuthenticationError(
      "AUTH_TOKEN_INVALID",
      "O token da sessão não é válido.",
    );
  }

  return {
    accessToken,
    user,
    tokenFingerprint,
    issuerProjectRef: diagnostics.issuerProjectRef,
  };
}
