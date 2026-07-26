export interface JwtDiagnostics {
  tokenSegmentCount: number;
  issuerProjectRef: string | null;
  hasSubject: boolean;
  role: string | null;
  expiresAt: number | null;
  tokenExpired: boolean | null;
}

interface JwtPayload {
  iss?: unknown;
  sub?: unknown;
  role?: unknown;
  exp?: unknown;
}

export function getSupabaseProjectRef(url: string): string | null {
  try {
    const hostname = new URL(url.trim()).hostname;
    const match = hostname.match(/^([a-z0-9]+)\.supabase\.co$/i);
    return match?.[1]?.toLocaleLowerCase("en-US") ?? null;
  } catch {
    return null;
  }
}

function decodeJwtPayload(accessToken: string): JwtPayload | null {
  const segments = accessToken.split(".");
  if (segments.length !== 3 || !segments[1]) return null;

  try {
    const base64 = segments[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(segments[1].length / 4) * 4, "=");
    return JSON.parse(atob(base64)) as JwtPayload;
  } catch {
    return null;
  }
}

export function inspectJwt(
  accessToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): JwtDiagnostics {
  const payload = decodeJwtPayload(accessToken);
  const expiresAt =
    typeof payload?.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp
      : null;
  const issuerProjectRef =
    typeof payload?.iss === "string"
      ? getSupabaseProjectRef(
          payload.iss.replace(/\/auth\/v1\/?$/i, ""),
        )
      : null;

  return {
    tokenSegmentCount: accessToken.split(".").length,
    issuerProjectRef,
    hasSubject:
      typeof payload?.sub === "string" && payload.sub.trim().length > 0,
    role: typeof payload?.role === "string" ? payload.role : null,
    expiresAt,
    tokenExpired: expiresAt === null ? null : expiresAt <= nowSeconds,
  };
}

export async function fingerprintAccessToken(
  accessToken: string,
): Promise<string> {
  const bytes = new TextEncoder().encode(accessToken);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 12);
}
