import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseConfig } from "./config";

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }

  browserClient ??= createBrowserClient(
    supabaseConfig.url,
    supabaseConfig.publishableKey,
  );
  return browserClient;
}

export async function ensureAnonymousUser(
  client = getSupabaseBrowserClient(),
): Promise<User> {
  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser();

  if (userError && userError.name !== "AuthSessionMissingError") {
    throw userError;
  }
  if (user) return user;

  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user) {
    throw error ?? new Error("ANONYMOUS_AUTH_FAILED");
  }
  return data.user;
}
