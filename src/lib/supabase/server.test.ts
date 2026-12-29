import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({
  createClient: vi.fn(() => ({ auth: {}, rpc: vi.fn() })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("./config", () => ({
  isSupabaseConfigured: () => true,
  supabaseConfig: {
    url: "https://exampleprojectref000.supabase.co",
    publishableKey: "sb_publishable_test",
  },
}));

import {
  createSupabaseAuthClient,
  createSupabaseRpcClient,
} from "./server";

describe("cliente Supabase server-side", () => {
  beforeEach(() => {
    createClient.mockClear();
  });

  it("cria o cliente de validação com URL, publishable key e auth isolado", () => {
    createSupabaseAuthClient();

    expect(createClient).toHaveBeenCalledExactlyOnceWith(
      "https://exampleprojectref000.supabase.co",
      "sb_publishable_test",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      },
    );
    const options = createClient.mock.calls[0]?.[2];
    expect(options).not.toHaveProperty("global");
    expect(options).not.toHaveProperty("accessToken");
  });

  it("isola o Authorization global no cliente posterior das RPCs", () => {
    createSupabaseRpcClient("user-jwt");

    expect(createClient).toHaveBeenCalledWith(
      "https://exampleprojectref000.supabase.co",
      "sb_publishable_test",
      expect.objectContaining({
        global: {
          headers: {
            Authorization: "Bearer user-jwt",
          },
        },
      }),
    );
  });
});
