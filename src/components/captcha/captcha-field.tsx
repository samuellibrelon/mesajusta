"use client";

import { useState, type Dispatch, type RefObject } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import {
  captchaStatusMessage,
  getTurnstileSiteKey,
  shouldShowCaptcha,
  type CaptchaEvent,
  type CaptchaState,
} from "@/lib/captcha/captcha";

/** Largura mínima do formato flexível do Turnstile. */
const FLEXIBLE_MIN_WIDTH = 300;

interface CaptchaFieldProps {
  state: CaptchaState;
  dispatch: Dispatch<CaptchaEvent>;
  widgetRef: RefObject<TurnstileInstance | null>;
  onRetry(): void;
}

export function CaptchaField({
  state,
  dispatch,
  widgetRef,
  onRetry,
}: CaptchaFieldProps) {
  const [size, setSize] = useState<"flexible" | "compact" | null>(null);

  if (!shouldShowCaptcha(state)) return null;

  // Em celulares estreitos o formato flexível ultrapassaria o cartão.
  function measure(node: HTMLDivElement | null) {
    if (node && size === null) {
      setSize(node.clientWidth < FLEXIBLE_MIN_WIDTH ? "compact" : "flexible");
    }
  }

  return (
    <div
      className="captcha-field"
      role="group"
      aria-labelledby="captcha-title"
      ref={measure}
    >
      <strong id="captcha-title">Verificação de segurança</strong>
      {size ? (
        <Turnstile
          ref={widgetRef}
          siteKey={getTurnstileSiteKey()}
          options={{
            language: "pt-br",
            responseField: false,
            size,
            theme: "light",
          }}
          scriptOptions={{
            onError: () => dispatch({ type: "problem", problem: "unavailable" }),
          }}
          onSuccess={(token) => dispatch({ type: "verified", token })}
          onExpire={() => dispatch({ type: "problem", problem: "expired" })}
          onTimeout={() => dispatch({ type: "problem", problem: "expired" })}
          onError={() => dispatch({ type: "problem", problem: "error" })}
          onUnsupported={() =>
            dispatch({ type: "problem", problem: "unavailable" })
          }
        />
      ) : null}
      <p className="captcha-status" role="status">
        {captchaStatusMessage(state)}
      </p>
      {state.problem === "error" ? (
        <button
          className="button button--secondary"
          type="button"
          onClick={onRetry}
        >
          Refazer verificação
        </button>
      ) : null}
    </div>
  );
}
