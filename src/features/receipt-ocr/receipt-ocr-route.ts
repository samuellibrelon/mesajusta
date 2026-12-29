import { captchaErrorMessages } from "@/lib/captcha/captcha";
import {
  ImageValidationError,
  MAX_PROCESSED_IMAGE_BYTES,
  validateImageBytes,
} from "./image-validation";
import {
  authenticateReceiptRequest,
  ReceiptAuthenticationError,
  type ReceiptAuthenticationDependencies,
} from "./receipt-ocr-auth";
import type {
  OcrMode,
  ReceiptExtractionProvider,
  ReceiptOcrErrorCode,
  ReceiptOcrFailure,
  ReceiptOcrSuccess,
} from "./receipt-ocr-types";

export interface OcrRouteConfig {
  enabled: boolean;
  apiKeyConfigured: boolean;
  standardModel: string;
  fallbackModel: string;
  safetySalt: string;
}

export interface OcrAttemptReservation {
  attemptId: string;
  remainingHour: number;
  remainingDay: number;
  isNew: boolean;
  status: string;
}

export interface OcrAttemptFinish {
  attemptId: string;
  status: "succeeded" | "failed";
  provider: string | null;
  model: string | null;
  imageBytes: number | null;
  durationMs: number | null;
  detectedItems: number | null;
  errorCode: string | null;
}

export interface OcrAuthenticatedContext {
  userId: string;
  reserve(requestId: string, mode: OcrMode): Promise<OcrAttemptReservation>;
  finish(input: OcrAttemptFinish): Promise<void>;
}

export interface ReceiptOcrRouteDependencies {
  getConfig(): OcrRouteConfig;
  authentication: ReceiptAuthenticationDependencies;
  createAuthenticatedContext(
    accessToken: string,
    userId: string,
  ): OcrAuthenticatedContext;
  createProvider(): ReceiptExtractionProvider;
  createSafetyIdentifier(userId: string, salt: string): string | undefined;
  now(): number;
}

class RouteError extends Error {
  constructor(
    readonly code: ReceiptOcrErrorCode,
    readonly status: number,
    message: string,
    readonly canTryAdvanced = false,
  ) {
    super(message);
  }
}

const errorMessages: Record<ReceiptOcrErrorCode, string> = {
  OCR_DISABLED: "A leitura por imagem está indisponível no momento.",
  OPENAI_NOT_CONFIGURED: "A leitura por imagem ainda não foi configurada.",
  ADVANCED_NOT_CONFIGURED: "A leitura avançada não está configurada.",
  AUTH_SESSION_MISSING: "Uma sessão válida é necessária para iniciar a leitura.",
  AUTH_SESSION_REFRESH_FAILED:
    "Não foi possível renovar sua sessão. Tente novamente.",
  AUTH_TOKEN_INVALID: "O token da sessão não é válido.",
  AUTH_RETRY_FAILED: "Não foi possível restabelecer sua sessão.",
  AUTH_ANONYMOUS_SIGNIN_FAILED:
    "Não foi possível iniciar uma sessão anônima.",
  ...captchaErrorMessages,
  AUTH_HEADER_MALFORMED: "O cabeçalho de autenticação é inválido.",
  AUTH_TOKEN_PROJECT_MISMATCH:
    "A sessão pertence a uma configuração diferente.",
  IMAGE_REQUIRED: "Selecione uma imagem da comanda.",
  MULTIPLE_IMAGES: "Envie apenas uma imagem por leitura.",
  EMPTY_FILE: "O arquivo está vazio.",
  INVALID_IMAGE_TYPE: "O arquivo enviado não é uma imagem compatível.",
  UNSUPPORTED_IMAGE: "Não foi possível ler este formato de imagem.",
  IMAGE_TOO_LARGE: "A imagem excede o limite de 3,5 MB.",
  IMAGE_TOO_SMALL: "A imagem é pequena demais para leitura.",
  IMAGE_DIMENSIONS_TOO_LARGE: "As dimensões da imagem excedem o limite.",
  INVALID_REQUEST_ID: "A identificação da solicitação é inválida.",
  INVALID_MODE: "O modo de leitura é inválido.",
  RATE_LIMITED: "Você atingiu o limite de leituras. Tente novamente mais tarde.",
  GLOBAL_LIMIT_REACHED:
    "As leituras por imagem de hoje se esgotaram. Você pode cadastrar os itens manualmente e criar a mesa normalmente.",
  REQUEST_IN_PROGRESS: "Esta imagem já está sendo processada.",
  OCR_TIMEOUT: "A leitura demorou demais. Tente novamente.",
  PROVIDER_UNAVAILABLE: "O serviço de leitura está indisponível no momento.",
  INVALID_PROVIDER_RESPONSE: "A leitura retornou um resultado inválido.",
  NO_ITEMS_DETECTED: "Nenhuma linha da comanda foi reconhecida.",
  NETWORK_ERROR: "Falha de rede durante a leitura.",
  CANCELLED: "A leitura foi cancelada.",
  UNKNOWN_ERROR: "Não foi possível ler a comanda. Tente novamente.",
};

function json(
  body: ReceiptOcrFailure | ReceiptOcrSuccess,
  status: number,
): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function safeDiagnosticRequestId(request: Request): string | null {
  const value = request.headers.get("x-mesajusta-request-id") ?? "";
  return isUuid(value) ? value : null;
}

/** Erros de RPC do Supabase são objetos comuns, não instâncias de Error. */
function readErrorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : "";
}

function mapImageError(error: ImageValidationError): RouteError {
  const code = error.code as ReceiptOcrErrorCode;
  const status = code === "IMAGE_TOO_LARGE" ? 413 : 400;
  return new RouteError(code, status, errorMessages[code] ?? errorMessages.UNKNOWN_ERROR);
}

function mapProviderError(
  error: unknown,
  request: Request,
  advancedAvailable: boolean,
): RouteError {
  if (request.signal.aborted) {
    return new RouteError("CANCELLED", 499, errorMessages.CANCELLED);
  }
  const message = error instanceof Error ? error.message : "";
  if (message.includes("NO_ITEMS_DETECTED")) {
    return new RouteError(
      "NO_ITEMS_DETECTED",
      502,
      errorMessages.NO_ITEMS_DETECTED,
      advancedAvailable,
    );
  }
  if (message.includes("INVALID_PROVIDER_RESPONSE") || message.includes("Zod")) {
    return new RouteError(
      "INVALID_PROVIDER_RESPONSE",
      502,
      errorMessages.INVALID_PROVIDER_RESPONSE,
      advancedAvailable,
    );
  }
  if (message.includes("TIMEOUT") || message.includes("aborted")) {
    return new RouteError("OCR_TIMEOUT", 504, errorMessages.OCR_TIMEOUT);
  }
  return new RouteError(
    "PROVIDER_UNAVAILABLE",
    502,
    errorMessages.PROVIDER_UNAVAILABLE,
    advancedAvailable,
  );
}

export function createReceiptOcrPostHandler(
  dependencies: ReceiptOcrRouteDependencies,
) {
  return async function POST(request: Request): Promise<Response> {
    const config = dependencies.getConfig();
    let attempt: OcrAttemptReservation | null = null;
    let auth: OcrAuthenticatedContext | null = null;
    let model: string | null = null;
    let imageBytes: number | null = null;
    const startedAt = dependencies.now();

    try {
      if (!config.enabled) {
        throw new RouteError("OCR_DISABLED", 503, errorMessages.OCR_DISABLED);
      }
      if (!config.apiKeyConfigured) {
        throw new RouteError(
          "OPENAI_NOT_CONFIGURED",
          503,
          errorMessages.OPENAI_NOT_CONFIGURED,
        );
      }

      try {
        const authenticated = await authenticateReceiptRequest(
          request,
          dependencies.authentication,
        );
        auth = dependencies.createAuthenticatedContext(
          authenticated.accessToken,
          authenticated.user.id,
        );
      } catch (error) {
        if (error instanceof ReceiptAuthenticationError) {
          throw new RouteError(
            error.code,
            401,
            errorMessages[error.code],
          );
        }
        throw error;
      }

      const contentLength = Number(request.headers.get("content-length") ?? 0);
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_PROCESSED_IMAGE_BYTES + 256 * 1024
      ) {
        throw new RouteError(
          "IMAGE_TOO_LARGE",
          413,
          errorMessages.IMAGE_TOO_LARGE,
        );
      }

      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        throw new RouteError("IMAGE_REQUIRED", 400, errorMessages.IMAGE_REQUIRED);
      }
      const images = formData
        .getAll("image")
        .filter((entry): entry is File => entry instanceof File);
      if (images.length === 0) {
        throw new RouteError("IMAGE_REQUIRED", 400, errorMessages.IMAGE_REQUIRED);
      }
      if (images.length > 1) {
        throw new RouteError(
          "MULTIPLE_IMAGES",
          400,
          errorMessages.MULTIPLE_IMAGES,
        );
      }

      const modeValue = formData.get("mode") ?? "standard";
      if (modeValue !== "standard" && modeValue !== "advanced") {
        throw new RouteError("INVALID_MODE", 400, errorMessages.INVALID_MODE);
      }
      const mode: OcrMode = modeValue;
      if (mode === "advanced" && !config.fallbackModel) {
        throw new RouteError(
          "ADVANCED_NOT_CONFIGURED",
          400,
          errorMessages.ADVANCED_NOT_CONFIGURED,
        );
      }

      const requestId = String(formData.get("requestId") ?? "");
      if (!isUuid(requestId)) {
        throw new RouteError(
          "INVALID_REQUEST_ID",
          400,
          errorMessages.INVALID_REQUEST_ID,
        );
      }

      const image = images[0];
      const bytes = new Uint8Array(await image.arrayBuffer());
      imageBytes = bytes.length;
      let validated;
      try {
        validated = validateImageBytes(bytes, image.type);
      } catch (error) {
        if (error instanceof ImageValidationError) throw mapImageError(error);
        throw error;
      }

      try {
        attempt = await auth.reserve(requestId, mode);
      } catch (error) {
        const message = readErrorMessage(error);
        if (message.includes("OCR_GLOBAL_LIMIT_REACHED")) {
          throw new RouteError(
            "GLOBAL_LIMIT_REACHED",
            429,
            errorMessages.GLOBAL_LIMIT_REACHED,
          );
        }
        if (message.includes("OCR_RATE_LIMITED")) {
          throw new RouteError(
            "RATE_LIMITED",
            429,
            errorMessages.RATE_LIMITED,
          );
        }
        throw error;
      }
      if (!attempt.isNew) {
        throw new RouteError(
          "REQUEST_IN_PROGRESS",
          409,
          errorMessages.REQUEST_IN_PROGRESS,
        );
      }

      model =
        mode === "advanced" ? config.fallbackModel : config.standardModel;
      const provider = dependencies.createProvider();
      const timeoutController = new AbortController();
      const timeout = setTimeout(() => timeoutController.abort("TIMEOUT"), 45_000);
      const signal = AbortSignal.any([request.signal, timeoutController.signal]);

      try {
        const extraction = await provider.extract({
          imageBytes: bytes,
          mimeType: validated.mimeType,
          model,
          safetyIdentifier: dependencies.createSafetyIdentifier(
            auth.userId,
            config.safetySalt,
          ),
          signal,
        });
        const durationMs = Math.min(120_000, dependencies.now() - startedAt);
        await auth.finish({
          attemptId: attempt.attemptId,
          status: "succeeded",
          provider: provider.name,
          model,
          imageBytes,
          durationMs,
          detectedItems: extraction.items.length,
          errorCode: null,
        });
        return json(
          {
            ok: true,
            requestId,
            attemptId: attempt.attemptId,
            mode,
            model,
            extraction,
            remainingHour: attempt.remainingHour,
            remainingDay: attempt.remainingDay,
          },
          200,
        );
      } catch (error) {
        throw mapProviderError(error, request, Boolean(config.fallbackModel));
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      const routeError =
        error instanceof RouteError
          ? error
          : new RouteError("UNKNOWN_ERROR", 500, errorMessages.UNKNOWN_ERROR);

      if (attempt?.isNew && auth) {
        try {
          await auth.finish({
            attemptId: attempt.attemptId,
            status: "failed",
            provider: "openai",
            model,
            imageBytes,
            durationMs: Math.min(120_000, dependencies.now() - startedAt),
            detectedItems: null,
            errorCode: routeError.code,
          });
        } catch {
          // A falha de telemetria não deve substituir o erro original.
        }
      }

      if (process.env.NODE_ENV !== "production") {
        const isAuthFailure = routeError.code.startsWith("AUTH_");
        console.warn(
          isAuthFailure
            ? "[MesaJusta] Falha segura na autenticação do OCR"
            : "[MesaJusta] Falha segura no OCR",
          JSON.stringify(
            isAuthFailure
              ? {
                  operation: "receipt_ocr_auth",
                  code: routeError.code,
                  status: routeError.status,
                  stage: "route_authentication",
                  requestId: safeDiagnosticRequestId(request),
                  hasSession: routeError.code !== "AUTH_SESSION_MISSING",
                  expiresInSeconds: null,
                  retryAttempt: 0,
                }
              : {
                  operation: "receipt_ocr",
                  status: routeError.status,
                  code: routeError.code,
                  provider: "openai",
                  model,
                  attemptId: attempt?.attemptId ?? null,
                },
          ),
        );
      }

      return json(
        {
          ok: false,
          code: routeError.code,
          message: routeError.message,
          canTryAdvanced: routeError.canTryAdvanced,
        },
        routeError.status,
      );
    }
  };
}
