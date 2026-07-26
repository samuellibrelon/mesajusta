import { beforeEach, describe, expect, it, vi } from "vitest";
import simpleFixture from "./__fixtures__/simple-receipt.json";
import {
  createReceiptOcrPostHandler,
  type OcrAuthenticatedContext,
  type OcrRouteConfig,
  type ReceiptOcrRouteDependencies,
} from "./receipt-ocr-route";
import { validateAndNormalizeExtraction } from "./receipt-ocr-validation";
import { MAX_PROCESSED_IMAGE_BYTES } from "./image-validation";

const requestId = "11111111-1111-4111-8111-111111111111";

function jpeg(width = 1200, height = 800): Uint8Array {
  const bytes = new Uint8Array(21);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08]);
  bytes[7] = (height >> 8) & 0xff;
  bytes[8] = height & 0xff;
  bytes[9] = (width >> 8) & 0xff;
  bytes[10] = width & 0xff;
  return bytes;
}

const reserve = vi.fn();
const finish = vi.fn();
const authenticate = vi.fn();
const extract = vi.fn();

let config: OcrRouteConfig;

function dependencies(): ReceiptOcrRouteDependencies {
  return {
    getConfig: () => config,
    authenticate,
    createProvider: () => ({ name: "openai", extract }),
    createSafetyIdentifier: () => "safe-hash",
    now: () => 1_000,
  };
}

function request(options?: {
  token?: string | null;
  image?: File | null;
  mode?: string;
  id?: string;
}): Request {
  const form = new FormData();
  const image =
    options?.image === undefined
      ? new File([jpeg()], "receipt.jpg", { type: "image/jpeg" })
      : options.image;
  if (image) form.set("image", image);
  form.set("mode", options?.mode ?? "standard");
  form.set("requestId", options?.id ?? requestId);
  const headers = new Headers();
  if (options?.token !== null) {
    headers.set("Authorization", `Bearer ${options?.token ?? "valid-token"}`);
  }
  return new Request("http://localhost/api/ocr/receipt", {
    method: "POST",
    headers,
    body: form,
  });
}

async function body(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

describe("POST /api/ocr/receipt", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    config = {
      enabled: true,
      apiKeyConfigured: true,
      standardModel: "gpt-4o-mini",
      fallbackModel: "gpt-4o",
      safetySalt: "salt",
    };
    reserve.mockReset().mockResolvedValue({
      attemptId: "attempt-1",
      remainingHour: 4,
      remainingDay: 19,
      isNew: true,
      status: "reserved",
    });
    finish.mockReset().mockResolvedValue(undefined);
    const context: OcrAuthenticatedContext = {
      userId: "user-1",
      reserve,
      finish,
    };
    authenticate.mockReset().mockResolvedValue(context);
    extract.mockReset().mockResolvedValue(
      validateAndNormalizeExtraction(simpleFixture),
    );
  });

  it("retorna 401 sem token", async () => {
    const response = await createReceiptOcrPostHandler(dependencies())(
      request({ token: null }),
    );
    expect(response.status).toBe(401);
    expect(await body(response)).toMatchObject({
      code: "AUTH_SESSION_MISSING",
    });
    expect(authenticate).not.toHaveBeenCalled();
    expect(extract).not.toHaveBeenCalled();
  });

  it("retorna 401 para token inválido", async () => {
    authenticate.mockResolvedValueOnce(null);
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(401);
    expect(await body(response)).toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    expect(extract).not.toHaveBeenCalled();
  });

  it("retorna 400 sem imagem", async () => {
    const response = await createReceiptOcrPostHandler(dependencies())(
      request({ image: null }),
    );
    expect(response.status).toBe(400);
    expect(await body(response)).toMatchObject({ code: "IMAGE_REQUIRED" });
  });

  it("retorna 400 para tipo inválido", async () => {
    const invalid = new File(["<svg />"], "receipt.svg", {
      type: "image/svg+xml",
    });
    const response = await createReceiptOcrPostHandler(dependencies())(
      request({ image: invalid }),
    );
    expect(response.status).toBe(400);
    expect(await body(response)).toMatchObject({ code: "INVALID_IMAGE_TYPE" });
  });

  it("retorna 413 para imagem processada grande", async () => {
    const oversized = new Uint8Array(MAX_PROCESSED_IMAGE_BYTES + 1);
    oversized.set(jpeg());
    const response = await createReceiptOcrPostHandler(dependencies())(
      request({
        image: new File([oversized], "receipt.jpg", { type: "image/jpeg" }),
      }),
    );
    expect(response.status).toBe(413);
    expect(await body(response)).toMatchObject({ code: "IMAGE_TOO_LARGE" });
  });

  it("retorna 429 quando a reserva atinge o limite", async () => {
    reserve.mockRejectedValueOnce(new Error("OCR_RATE_LIMITED"));
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(429);
    expect(await body(response)).toMatchObject({ code: "RATE_LIMITED" });
    expect(extract).not.toHaveBeenCalled();
  });

  it("retorna 503 quando o OCR está desativado", async () => {
    config.enabled = false;
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(503);
    expect(await body(response)).toMatchObject({ code: "OCR_DISABLED" });
  });

  it("retorna 503 quando a chave está ausente", async () => {
    config.apiKeyConfigured = false;
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(503);
    expect(await body(response)).toMatchObject({
      code: "OPENAI_NOT_CONFIGURED",
    });
  });

  it("retorna 504 em timeout do provedor", async () => {
    extract.mockRejectedValueOnce(new Error("Request was aborted"));
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(504);
    expect(await body(response)).toMatchObject({ code: "OCR_TIMEOUT" });
  });

  it("retorna 502 para resposta inválida", async () => {
    extract.mockRejectedValueOnce(new Error("INVALID_PROVIDER_RESPONSE"));
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(502);
    expect(await body(response)).toMatchObject({
      code: "INVALID_PROVIDER_RESPONSE",
      canTryAdvanced: true,
    });
  });

  it("retorna 200, preserva requestId e usa o modelo standard", async () => {
    const response = await createReceiptOcrPostHandler(dependencies())(
      request(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await body(response)).toMatchObject({
      ok: true,
      requestId,
      mode: "standard",
      model: "gpt-4o-mini",
    });
    expect(reserve).toHaveBeenCalledWith(requestId, "standard");
    expect(extract).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gpt-4o-mini" }),
    );
    expect(finish).toHaveBeenCalledWith(
      expect.objectContaining({ status: "succeeded", detectedItems: 1 }),
    );
  });

  it("usa fallback somente quando o modo advanced é explícito", async () => {
    const response = await createReceiptOcrPostHandler(dependencies())(
      request({ mode: "advanced" }),
    );
    expect(response.status).toBe(200);
    expect(extract).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gpt-4o" }),
    );
    expect(reserve).toHaveBeenCalledWith(requestId, "advanced");
  });
});
