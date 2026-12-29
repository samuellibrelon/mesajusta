/**
 * Lógica do CAPTCHA sem dependência de React, para ser testável em ambiente
 * node. A Secret Key do Turnstile fica somente no painel do Supabase.
 */
export type CaptchaErrorCode = "AUTH_CAPTCHA_REQUIRED" | "AUTH_CAPTCHA_FAILED";

export const captchaErrorMessages: Record<CaptchaErrorCode, string> = {
  AUTH_CAPTCHA_REQUIRED:
    "Conclua a verificação de segurança antes de continuar.",
  AUTH_CAPTCHA_FAILED:
    "A verificação de segurança não foi aceita. Refaça a verificação e tente novamente.",
};

export function isCaptchaErrorCode(code: unknown): code is CaptchaErrorCode {
  return code === "AUTH_CAPTCHA_REQUIRED" || code === "AUTH_CAPTCHA_FAILED";
}

export function getTurnstileSiteKey(): string {
  // A referência precisa ser literal para o Next.js incluí-la no bundle.
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
}

export function isCaptchaEnabled(): boolean {
  return getTurnstileSiteKey() !== "";
}

export type CaptchaProblem = "expired" | "error" | "unavailable";

export interface CaptchaState {
  /** `null` enquanto a sessão armazenada ainda não foi consultada. */
  hasSession: boolean | null;
  token: string | null;
  problem: CaptchaProblem | null;
}

export type CaptchaEvent =
  | { type: "session_changed"; hasSession: boolean }
  | { type: "verified"; token: string }
  | { type: "problem"; problem: CaptchaProblem }
  | { type: "reset" };

export const initialCaptchaState: CaptchaState = {
  hasSession: null,
  token: null,
  problem: null,
};

export function captchaReducer(
  state: CaptchaState,
  event: CaptchaEvent,
): CaptchaState {
  switch (event.type) {
    case "session_changed":
      if (state.hasSession === event.hasSession) return state;
      return { hasSession: event.hasSession, token: null, problem: null };
    case "verified":
      return { ...state, token: event.token, problem: null };
    case "problem":
      return { ...state, token: null, problem: event.problem };
    case "reset":
      return { ...state, token: null, problem: null };
  }
}

/** O widget só é necessário para criar uma sessão, nunca para renová-la. */
export function shouldShowCaptcha(
  state: CaptchaState,
  enabled = isCaptchaEnabled(),
): boolean {
  return enabled && state.hasSession === false;
}

export function captchaStatusMessage(state: CaptchaState): string {
  if (state.token) return "Verificação concluída.";
  switch (state.problem) {
    case "expired":
      return "A verificação expirou e será refeita.";
    case "error":
      return "Não foi possível concluir a verificação. Tente novamente.";
    case "unavailable":
      return "A verificação não carregou. Confira sua conexão ou bloqueadores e recarregue a página.";
    default:
      return "Aguardando a verificação de segurança.";
  }
}

/**
 * O token é de uso único: depois de uma ação que o recebeu, com sucesso ou
 * falha, ele é descartado e o widget precisa gerar outro.
 */
export async function runWithCaptchaToken<T>(
  token: string | null,
  action: (captchaToken?: string) => Promise<T>,
  onConsumed: () => void,
): Promise<T> {
  try {
    return await action(token ?? undefined);
  } finally {
    if (token) onConsumed();
  }
}
