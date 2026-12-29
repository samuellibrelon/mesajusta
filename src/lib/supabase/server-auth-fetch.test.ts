import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./config", () => ({
  isSupabaseConfigured: () => true,
  supabaseConfig: {
    url: "https://exampleprojectref000.supabase.co",
    publishableKey: "sb_publishable_test",
  },
}));

import { createSupabaseAuthClient } from "./server";

function matchingProjectJwt() {
  const encode = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    iss: "https://exampleprojectref000.supabase.co/auth/v1",
    sub: "anonymous-user",
    role: "authenticated",
    exp: 4_102_444_800,
    is_anonymous: true,
  })}.signature`;
}

describe("getUser server-side com fetch mockado", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envia publishable key como apikey e o JWT exato como Bearer", async () => {
    const accessToken = matchingProjectJwt();
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        id: "anonymous-user",
        aud: "authenticated",
        role: "authenticated",
        is_anonymous: true,
        app_metadata: {},
        user_metadata: {},
        created_at: "2026-07-26T00:00:00.000Z",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = createSupabaseAuthClient();
    const {
      data: { user },
      error,
    } = await client.auth.getUser(accessToken);

    expect(error).toBeNull();
    expect(user?.is_anonymous).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(url).toBe(
      "https://exampleprojectref000.supabase.co/auth/v1/user",
    );
    expect(headers.get("apikey")).toBe("sb_publishable_test");
    expect(headers.get("authorization")).toBe(`Bearer ${accessToken}`);
    expect(headers.get("authorization")).not.toBe(
      "Bearer sb_publishable_test",
    );
  });
});
