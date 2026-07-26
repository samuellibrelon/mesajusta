import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseConfig } from "./config";

const serverAuthOptions = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
} as const;

function assertConfigured() {
  if (!isSupabaseConfigured()) throw new Error("SUPABASE_NOT_CONFIGURED");
}

export function createSupabaseAuthClient(): SupabaseClient {
  assertConfigured();
  return createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    auth: serverAuthOptions,
  });
}

export function createSupabaseRpcClient(accessToken: string): SupabaseClient {
  assertConfigured();
  return createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: serverAuthOptions,
  });
}
