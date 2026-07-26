import { beforeEach, describe, expect, it, vi } from "vitest";
import { fingerprintAccessToken } from "@/lib/auth/token-diagnostics";
import {
  authenticateReceiptRequest,
  ReceiptAuthenticationError,
  type ReceiptAuthenticationDependencies,
} from "./receipt-ocr-auth";

const projectRef = "cuillurlawtrznekqyaq";
const requestId = "11111111-1111-4111-8111-111111111111";

function createJwt(
  issuerProjectRef = projectRef,
  payloadOverrides: Record<string, unknown> = {},
) {
  const encode = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    iss: `https://${issuerProjectRef}.supabase.co/auth/v1`,
    sub: "anonymous-user-id",
    role: "authenticated",
    exp: 4_102_444_800,
    is_anonymous: true,
    ...payloadOverrides,
  })}.test-signature`;
}

function request(authorization: string | null): Request {
  const headers = new Headers({
    "X-MesaJusta-Request-Id": requestId,
  });
  if (authorization) headers.set("Authorization", authorization);
  return new Request("http://localhost/api/ocr/receipt", { headers });
}

function dependencies(
  getUser = vi.fn().mockResolvedValue({
    user: { id: "user-1", isAnonymous: true },
    error: null,
  }),
  serverProjectRef = projectRef,
): ReceiptAuthenticationDependencies {
  return { serverProjectRef, getUser };
}

describe("authenticateReceiptRequest", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("passa exatamente o JWT para getUser e aceita usuário anônimo", async () => {
    const accessToken = createJwt();
    const getUser = vi.fn().mockResolvedValue({
      user: { id: "user-1", isAnonymous: true },
      error: null,
    });

    const result = await authenticateReceiptRequest(
      request(`Bearer ${accessToken}`),
      dependencies(getUser),
    );

    expect(getUser).toHaveBeenCalledExactlyOnceWith(accessToken);
    expect(getUser).not.toHaveBeenCalledWith(`Bearer ${accessToken}`);
    expect(getUser).not.toHaveBeenCalledWith("sb_publishable_test");
    expect(getUser).not.toHaveBeenCalledWith("refresh-token");
    expect(result.user).toEqual({ id: "user-1", isAnonymous: true });
    expect(result.accessToken).toBe(accessToken);
  });

  it.each([
    null,
    "bearer token",
    "Bearer token with spaces",
    "Basic token",
  ])("rejeita Authorization fora do formato estrito: %s", async (header) => {
    await expect(
      authenticateReceiptRequest(request(header), dependencies()),
    ).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptAuthenticationError>>({
        code: "AUTH_HEADER_MALFORMED",
      }),
    );
  });

  it("interrompe antes de getUser quando o projeto do issuer diverge", async () => {
    const getUser = vi.fn();

    await expect(
      authenticateReceiptRequest(
        request(`Bearer ${createJwt("outroprojeto")}`),
        dependencies(getUser),
      ),
    ).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptAuthenticationError>>({
        code: "AUTH_TOKEN_PROJECT_MISMATCH",
      }),
    );
    expect(getUser).not.toHaveBeenCalled();
  });

  it("avança quando issuer e configuração usam o mesmo project ref", async () => {
    const getUser = vi.fn().mockResolvedValue({
      user: { id: "anonymous-user", isAnonymous: true },
      error: null,
    });

    await expect(
      authenticateReceiptRequest(
        request(`Bearer ${createJwt(projectRef)}`),
        dependencies(getUser, projectRef),
      ),
    ).resolves.toMatchObject({
      issuerProjectRef: projectRef,
      user: { isAnonymous: true },
    });
  });

  it("produz o mesmo fingerprint no cliente e no servidor", async () => {
    const accessToken = createJwt();
    const clientFingerprint = await fingerprintAccessToken(accessToken);
    const result = await authenticateReceiptRequest(
      request(`Bearer ${accessToken}`),
      dependencies(),
    );

    expect(result.tokenFingerprint).toBe(clientFingerprint);
    expect(result.tokenFingerprint).toHaveLength(12);
  });

  it("registra explicitamente o erro seguro retornado por getUser", async () => {
    const warn = vi.spyOn(console, "warn");
    const accessToken = createJwt();
    const getUser = vi.fn().mockResolvedValue({
      user: null,
      error: {
        name: "AuthApiError",
        code: "bad_jwt",
        status: 401,
        message: `invalid JWT Bearer ${accessToken}`,
      },
    });

    await expect(
      authenticateReceiptRequest(
        request(`Bearer ${accessToken}`),
        dependencies(getUser),
      ),
    ).rejects.toEqual(
      expect.objectContaining<Partial<ReceiptAuthenticationError>>({
        code: "AUTH_TOKEN_INVALID",
      }),
    );

    const diagnosticJson = warn.mock.calls.find(
      ([message]) => message === "[MesaJusta] Supabase Auth rejeitou o JWT",
    )?.[1];
    const diagnostic = JSON.parse(String(diagnosticJson)) as Record<
      string,
      unknown
    >;
    expect(diagnostic).toMatchObject({
      name: "AuthApiError",
      code: "bad_jwt",
      status: 401,
      message: "invalid JWT Bearer [redacted]",
    });
    expect(JSON.stringify(diagnostic)).not.toContain(accessToken);
  });
});
