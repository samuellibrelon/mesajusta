import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  captchaErrorMessages,
  isCaptchaEnabled,
  type CaptchaErrorCode,
} from "@/lib/captcha/captcha";
import { isSupabaseConfigured, supabaseConfig } from "./config";

let browserClient: SupabaseClient | null = null;
let sessionOperation: Promise<FreshAnonymousSession> | null = null;

const SESSION_REFRESH_WINDOW_SECONDS = 60;

export type SupabaseSessionErrorCode =
  | "AUTH_SESSION_MISSING"
  | "AUTH_SESSION_REFRESH_FAILED"
  | "AUTH_TOKEN_INVALID"
  | "AUTH_ANONYMOUS_SIGNIN_FAILED"
  | CaptchaErrorCode;

export class SupabaseSessionError extends Error {
  constructor(
    readonly code: SupabaseSessionErrorCode,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "SupabaseSessionError";
  }
}

export interface FreshAnonymousSession {
  accessToken: string;
  userId: string;
  expiresAt: number;
}

export function getSupabaseBrowserClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }

  browserClient ??= createBrowserClient(
    supabaseConfig.url,
    supabaseConfig.publishableKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    },
  );
  return browserClient;
}

function validateSession(
  session: {
    access_token?: string;
    expires_at?: number;
    user?: { id?: string };
  } | null,
): FreshAnonymousSession {
  const accessToken = session?.access_token?.trim();
  const userId = session?.user?.id?.trim();
  const expiresAt = session?.expires_at;

  if (!accessToken || !userId || !Number.isFinite(expiresAt)) {
    throw new SupabaseSessionError(
      "AUTH_TOKEN_INVALID",
      "A sessão retornada pelo Supabase não contém um token válido.",
    );
  }

  return {
    accessToken,
    userId,
    expiresAt: expiresAt as number,
  };
}

async function signInAnonymously(
  client: SupabaseClient,
  captchaToken?: string,
): Promise<FreshAnonymousSession> {
  if (isCaptchaEnabled() && !captchaToken) {
    throw new SupabaseSessionError(
      "AUTH_CAPTCHA_REQUIRED",
      captchaErrorMessages.AUTH_CAPTCHA_REQUIRED,
    );
  }

  const { data, error } = await client.auth.signInAnonymously(
    captchaToken ? { options: { captchaToken } } : undefined,
  );
  if (error?.code === "captcha_failed") {
    throw new SupabaseSessionError(
      "AUTH_CAPTCHA_FAILED",
      captchaErrorMessages.AUTH_CAPTCHA_FAILED,
      error,
    );
  }
  if (error || !data.session) {
    throw new SupabaseSessionError(
      "AUTH_ANONYMOUS_SIGNIN_FAILED",
      "Não foi possível criar uma sessão anônima.",
      error,
    );
  }
  return validateSession(data.session);
}

async function refreshSession(
  client: SupabaseClient,
): Promise<FreshAnonymousSession> {
  const { data, error } = await client.auth.refreshSession();
  if (error || !data.session) {
    throw new SupabaseSessionError(
      "AUTH_SESSION_REFRESH_FAILED",
      "Não foi possível renovar a sessão anônima.",
      error,
    );
  }
  return validateSession(data.session);
}

function shareSessionOperation(
  operation: () => Promise<FreshAnonymousSession>,
): Promise<FreshAnonymousSession> {
  if (sessionOperation) return sessionOperation;

  sessionOperation = operation().finally(() => {
    sessionOperation = null;
  });
  return sessionOperation;
}

async function readStoredSession(client: SupabaseClient) {
  const { data, error } = await client.auth.getSession();
  if (error) {
    throw new SupabaseSessionError(
      "AUTH_SESSION_MISSING",
      "Não foi possível recuperar a sessão armazenada.",
      error,
    );
  }
  return data.session;
}

export function ensureFreshAnonymousSession(
  client = getSupabaseBrowserClient(),
  captchaToken?: string,
): Promise<FreshAnonymousSession> {
  return shareSessionOperation(async () => {
    const session = await readStoredSession(client);
    if (!session) return signInAnonymously(client, captchaToken);

    const expiresAt = session.expires_at ?? 0;
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (expiresAt <= nowSeconds + SESSION_REFRESH_WINDOW_SECONDS) {
      return refreshSession(client);
    }

    return validateSession(session);
  });
}

export function refreshFreshAnonymousSession(
  client = getSupabaseBrowserClient(),
): Promise<FreshAnonymousSession> {
  return shareSessionOperation(async () => {
    const session = await readStoredSession(client);
    if (!session) {
      throw new SupabaseSessionError(
        "AUTH_SESSION_MISSING",
        "Não existe uma sessão recuperável para renovar.",
      );
    }
    return refreshSession(client);
  });
}

export function recoverAnonymousSession(
  client = getSupabaseBrowserClient(),
  captchaToken?: string,
): Promise<FreshAnonymousSession> {
  return shareSessionOperation(async () => {
    const session = await readStoredSession(client);
    return session
      ? refreshSession(client)
      : signInAnonymously(client, captchaToken);
  });
}

export async function ensureAnonymousUser(
  client = getSupabaseBrowserClient(),
  captchaToken?: string,
): Promise<User> {
  const session = await ensureFreshAnonymousSession(client, captchaToken);
  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser(session.accessToken);

  if (userError || !user) {
    throw new SupabaseSessionError(
      "AUTH_TOKEN_INVALID",
      "A sessão anônima não pôde ser validada.",
      userError,
    );
  }
  return user;
}
