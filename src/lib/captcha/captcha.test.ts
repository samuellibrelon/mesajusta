import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captchaReducer,
  captchaStatusMessage,
  initialCaptchaState,
  isCaptchaEnabled,
  runWithCaptchaToken,
  shouldShowCaptcha,
} from "./captcha";

const withoutSession = captchaReducer(initialCaptchaState, {
  type: "session_changed",
  hasSession: false,
});
const verified = captchaReducer(withoutSession, {
  type: "verified",
  token: "token-1",
});

describe("configuração do CAPTCHA", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "", "   "])("fica desligado com site key %j", (value) => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", value);
    expect(isCaptchaEnabled()).toBe(false);
    expect(shouldShowCaptcha(withoutSession)).toBe(false);
  });

  it("fica ligado com site key", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
    expect(isCaptchaEnabled()).toBe(true);
    expect(shouldShowCaptcha(withoutSession)).toBe(true);
  });
});

describe("estado do widget", () => {
  it("não aparece antes de consultar a sessão nem quando ela existe", () => {
    expect(shouldShowCaptcha(initialCaptchaState, true)).toBe(false);
    const signedIn = captchaReducer(verified, {
      type: "session_changed",
      hasSession: true,
    });
    expect(shouldShowCaptcha(signedIn, true)).toBe(false);
    expect(signedIn.token).toBeNull();
  });

  it("volta a aparecer se a sessão deixar de existir", () => {
    const signedIn = captchaReducer(verified, {
      type: "session_changed",
      hasSession: true,
    });
    const signedOut = captchaReducer(signedIn, {
      type: "session_changed",
      hasSession: false,
    });
    expect(shouldShowCaptcha(signedOut, true)).toBe(true);
  });

  it("preserva o token quando o mesmo estado de sessão é reemitido", () => {
    expect(
      captchaReducer(verified, { type: "session_changed", hasSession: false }),
    ).toBe(verified);
  });

  it.each(["expired", "error", "unavailable"] as const)(
    "descarta o token e explica o problema %s",
    (problem) => {
      const next = captchaReducer(verified, { type: "problem", problem });
      expect(next.token).toBeNull();
      expect(captchaStatusMessage(next)).not.toBe(
        captchaStatusMessage(withoutSession),
      );
    },
  );

  it("limpa token e problema ao reiniciar", () => {
    expect(captchaReducer(verified, { type: "reset" })).toEqual(withoutSession);
  });
});

describe("uso único do token", () => {
  it("entrega o token e o descarta após sucesso", async () => {
    const action = vi.fn().mockResolvedValue("ok");
    const onConsumed = vi.fn();
    await expect(
      runWithCaptchaToken("token-1", action, onConsumed),
    ).resolves.toBe("ok");
    expect(action).toHaveBeenCalledExactlyOnceWith("token-1");
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });

  it("descarta o token também após falha", async () => {
    const onConsumed = vi.fn();
    await expect(
      runWithCaptchaToken(
        "token-1",
        () => Promise.reject(new Error("falha")),
        onConsumed,
      ),
    ).rejects.toThrow("falha");
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });

  it("não reinicia um desafio em andamento quando não havia token", async () => {
    const action = vi.fn().mockResolvedValue("ok");
    const onConsumed = vi.fn();
    await runWithCaptchaToken(null, action, onConsumed);
    expect(action).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(onConsumed).not.toHaveBeenCalled();
  });
});
