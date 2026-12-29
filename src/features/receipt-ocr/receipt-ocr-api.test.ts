import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  ensureFreshAnonymousSession,
  recoverAnonymousSession,
  refreshFreshAnonymousSession,
} = vi.hoisted(() => ({
  ensureFreshAnonymousSession: vi.fn(),
  recoverAnonymousSession: vi.fn(),
  refreshFreshAnonymousSession: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  ensureFreshAnonymousSession,
  refreshFreshAnonymousSession,
  recoverAnonymousSession,
  getSupabaseBrowserClient: () => ({ auth: {} }),
  SupabaseSessionError: class SupabaseSessionError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));

import { SupabaseSessionError } from "@/lib/supabase/client";
import {
  extractReceipt,
  ReceiptOcrApiError,
  restoreReceiptOcrSession,
} from "./receipt-ocr-api";

const validSession = {
  accessToken: "current-token",
  userId: "user-1",
  expiresAt: Math.floor(Date.now() / 1000) + 3_600,
};
const refreshedSession = {
  ...validSession,
  accessToken: "refreshed-token",
};

function input(signal = new AbortController().signal) {
  return {
    image: new File(["image"], "receipt.jpg", { type: "image/jpeg" }),
    mode: "standard" as const,
    requestId: "request-1",
    signal,
  };
}

function successResponse() {
  return Response.json({
    ok: true,
    requestId: "request-1",
    attemptId: "attempt-1",
    mode: "standard",
    model: "gpt-4o-mini",
    extraction: { items: [] },
    remainingHour: 4,
    remainingDay: 19,
  });
}

function failureResponse(status: number, code = "UNKNOWN_ERROR") {
  return Response.json(
    {
      ok: false,
      code,
      message: "Falha controlada.",
    },
    { status },
  );
}

describe("cliente OCR", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    ensureFreshAnonymousSession.mockReset().mockResolvedValue(validSession);
    refreshFreshAnonymousSession
      .mockReset()
      .mockResolvedValue(refreshedSession);
  });

  it("preserva requestId e payload standard", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      successResponse(),
    );

    await extractReceipt(input());

    const init = fetchMock.mock.calls[0]?.[1];
    const form = init?.body as FormData;
    expect(form.get("requestId")).toBe("request-1");
    expect(form.get("mode")).toBe("standard");
  });

  it("usa o token renovado no retry após o primeiro 401", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(failureResponse(401, "AUTH_TOKEN_INVALID"))
      .mockResolvedValueOnce(successResponse());

    await extractReceipt(input());

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({
      Authorization: "Bearer current-token",
      "X-MesaJusta-Request-Id": "request-1",
    });
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toEqual({
      Authorization: "Bearer refreshed-token",
      "X-MesaJusta-Request-Id": "request-1",
    });
    expect(refreshFreshAnonymousSession).toHaveBeenCalledTimes(1);
  });

  it("encerra após o segundo 401 sem entrar em loop", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(failureResponse(401, "AUTH_TOKEN_INVALID"));

    await expect(extractReceipt(input())).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptOcrApiError>>({
        code: "AUTH_RETRY_FAILED",
        status: 401,
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(refreshFreshAnonymousSession).toHaveBeenCalledTimes(1);
  });

  it("mantém o mesmo requestId nos dois fetches", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(failureResponse(401, "AUTH_TOKEN_INVALID"))
      .mockResolvedValueOnce(successResponse());

    await extractReceipt(input());

    const firstForm = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    const secondForm = fetchMock.mock.calls[1]?.[1]?.body as FormData;
    expect(firstForm.get("requestId")).toBe("request-1");
    expect(secondForm.get("requestId")).toBe("request-1");
  });

  it("não tenta novamente quando a requisição é cancelada", async () => {
    const controller = new AbortController();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementationOnce(async () => {
        controller.abort();
        return failureResponse(401, "AUTH_TOKEN_INVALID");
      });

    await expect(extractReceipt(input(controller.signal))).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptOcrApiError>>({
        code: "CANCELLED",
        status: 499,
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refreshFreshAnonymousSession).not.toHaveBeenCalled();
  });

  it.each([429, 503])("não tenta novamente após HTTP %i", async (status) => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(failureResponse(status));

    await expect(extractReceipt(input())).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptOcrApiError>>({ status }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refreshFreshAnonymousSession).not.toHaveBeenCalled();
  });

  it("não inclui tokens no payload enviado", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(successResponse());

    await extractReceipt(input());

    const form = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect([...form.keys()]).toEqual(["image", "mode", "requestId"]);
    expect([...form.values()].join(" ")).not.toContain("current-token");
  });

  it("não expõe tokens nem cabeçalhos nos diagnósticos", async () => {
    const consoleMock = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      failureResponse(401, "AUTH_TOKEN_INVALID"),
    );

    await expect(extractReceipt(input())).rejects.toBeInstanceOf(
      ReceiptOcrApiError,
    );

    const diagnostics = JSON.stringify(consoleMock.mock.calls);
    expect(diagnostics).not.toContain("current-token");
    expect(diagnostics).not.toContain("refreshed-token");
    expect(diagnostics).not.toContain("Authorization");
    expect(diagnostics).not.toContain("refresh_token");
  });

  it("repassa o token do CAPTCHA somente para criar a sessão", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(successResponse());

    await extractReceipt({ ...input(), captchaToken: "captcha-token" });
    await restoreReceiptOcrSession("captcha-token");

    expect(ensureFreshAnonymousSession).toHaveBeenCalledWith(
      expect.anything(),
      "captcha-token",
    );
    expect(recoverAnonymousSession).toHaveBeenCalledWith(
      expect.anything(),
      "captcha-token",
    );
    const form = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect([...form.values()]).not.toContain("captcha-token");
  });

  it.each(["AUTH_CAPTCHA_REQUIRED", "AUTH_CAPTCHA_FAILED"] as const)(
    "expõe %s com mensagem própria e não envia a imagem",
    async (code) => {
      const fetchMock = vi.spyOn(globalThis, "fetch");
      ensureFreshAnonymousSession.mockRejectedValue(
        new SupabaseSessionError(code, code),
      );

      await expect(extractReceipt(input())).rejects.toMatchObject({
        code,
        message: expect.stringContaining("verificação de segurança"),
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("transforma abort do cliente em erro tipado", async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      controller.abort();
      throw new DOMException("Aborted", "AbortError");
    });

    await expect(extractReceipt(input(controller.signal))).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptOcrApiError>>({
        code: "CANCELLED",
        status: 499,
      }),
    );
  });
});
