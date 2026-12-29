"use client";

import { useEffect, useReducer, useRef } from "react";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import {
  captchaReducer,
  initialCaptchaState,
  isCaptchaEnabled,
  runWithCaptchaToken,
} from "@/lib/captcha/captcha";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function useCaptcha() {
  const [state, dispatch] = useReducer(captchaReducer, initialCaptchaState);
  const widgetRef = useRef<TurnstileInstance | null>(null);

  useEffect(() => {
    if (!isCaptchaEnabled()) return;
    // Emite a sessão inicial e avisa se ela surgir ou deixar de existir,
    // por exemplo quando uma renovação é recusada.
    const { data } = getSupabaseBrowserClient().auth.onAuthStateChange(
      (_event, session) =>
        dispatch({ type: "session_changed", hasSession: Boolean(session) }),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  function reset() {
    dispatch({ type: "reset" });
    widgetRef.current?.reset();
  }

  return {
    state,
    dispatch,
    widgetRef,
    reset,
    run: <T,>(action: (captchaToken?: string) => Promise<T>) =>
      runWithCaptchaToken(state.token, action, reset),
  };
}

export type CaptchaController = ReturnType<typeof useCaptcha>;
export type RunWithCaptcha = CaptchaController["run"];
