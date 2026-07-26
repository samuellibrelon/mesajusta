import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  ensureFreshAnonymousSession,
  SupabaseSessionError,
} from "./client";

const nowSeconds = Math.floor(Date.now() / 1000);

function session(token: string, expiresAt = nowSeconds + 3_600) {
  return {
    access_token: token,
    expires_at: expiresAt,
    user: { id: "user-1" },
  };
}

function clientWith(options?: {
  currentSession?: ReturnType<typeof session> | null;
  refreshedSession?: ReturnType<typeof session> | null;
  signedInSession?: ReturnType<typeof session> | null;
  getSessionError?: Error | null;
  refreshError?: Error | null;
  signInError?: Error | null;
}) {
  const currentSession =
    options && "currentSession" in options
      ? options.currentSession
      : session("valid-token");
  const auth = {
    getSession: vi.fn().mockResolvedValue({
      data: { session: currentSession },
      error: options?.getSessionError ?? null,
    }),
    refreshSession: vi.fn().mockResolvedValue({
      data: {
        session: options?.refreshedSession ?? session("refreshed-token"),
      },
      error: options?.refreshError ?? null,
    }),
    signInAnonymously: vi.fn().mockResolvedValue({
      data: {
        session: options?.signedInSession ?? session("anonymous-token"),
      },
      error: options?.signInError ?? null,
    }),
  };

  return {
    auth,
    client: { auth } as unknown as SupabaseClient,
  };
}

describe("sessão anônima do Supabase", () => {
  it("reutiliza uma sessão existente e válida", async () => {
    const { client, auth } = clientWith();

    await expect(ensureFreshAnonymousSession(client)).resolves.toEqual({
      accessToken: "valid-token",
      userId: "user-1",
      expiresAt: nowSeconds + 3_600,
    });
    expect(auth.refreshSession).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("cria usuário anônimo quando a sessão não existe", async () => {
    const { client, auth } = clientWith({ currentSession: null });

    await expect(ensureFreshAnonymousSession(client)).resolves.toMatchObject({
      accessToken: "anonymous-token",
      userId: "user-1",
    });
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(auth.refreshSession).not.toHaveBeenCalled();
  });

  it("renova uma sessão que expira nos próximos 60 segundos", async () => {
    const { client, auth } = clientWith({
      currentSession: session("old-token", nowSeconds + 30),
      refreshedSession: session("new-token", nowSeconds + 3_600),
    });

    await expect(ensureFreshAnonymousSession(client)).resolves.toMatchObject({
      accessToken: "new-token",
    });
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("retorna erro tipado quando o login anônimo falha", async () => {
    const { client } = clientWith({
      currentSession: null,
      signedInSession: null,
      signInError: new Error("remote signin failure"),
    });

    await expect(ensureFreshAnonymousSession(client)).rejects.toEqual(
      expect.objectContaining<Partial<SupabaseSessionError>>({
        code: "AUTH_ANONYMOUS_SIGNIN_FAILED",
      }),
    );
  });

  it("retorna erro tipado quando a renovação falha", async () => {
    const { client } = clientWith({
      currentSession: session("old-token", nowSeconds + 30),
      refreshedSession: null,
      refreshError: new Error("remote refresh failure"),
    });

    await expect(ensureFreshAnonymousSession(client)).rejects.toEqual(
      expect.objectContaining<Partial<SupabaseSessionError>>({
        code: "AUTH_SESSION_REFRESH_FAILED",
      }),
    );
  });

  it("compartilha a mesma renovação entre chamadas concorrentes", async () => {
    let resolveRefresh:
      | ((value: {
          data: { session: ReturnType<typeof session> };
          error: null;
        }) => void)
      | undefined;
    const refreshResult = new Promise<{
      data: { session: ReturnType<typeof session> };
      error: null;
    }>((resolve) => {
      resolveRefresh = resolve;
    });
    const { client, auth } = clientWith({
      currentSession: session("old-token", nowSeconds + 30),
    });
    auth.refreshSession.mockReturnValue(refreshResult);

    const first = ensureFreshAnonymousSession(client);
    const second = ensureFreshAnonymousSession(client);
    resolveRefresh?.({
      data: { session: session("shared-token", nowSeconds + 3_600) },
      error: null,
    });

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult.accessToken).toBe("shared-token");
    expect(secondResult.accessToken).toBe("shared-token");
    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  });
});
