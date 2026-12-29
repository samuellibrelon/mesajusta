"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CaptchaField } from "@/components/captcha/captcha-field";
import { useCaptcha } from "@/components/captcha/use-captcha";
import { formatRoomCode, isValidRoomCode, normalizeRoomCode } from "@/lib/room-code";
import { joinRoom, RoomError } from "../room-api";
import { normalizeDisplayName, validateDisplayName } from "../room-validation";

export function JoinRoomForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const captcha = useCaptcha();
  const [code, setCode] = useState(formatRoomCode(initialCode));
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!isValidRoomCode(code)) {
      nextErrors.code = "Digite o código de 8 caracteres da mesa.";
    }
    const nameError = validateDisplayName(name);
    if (nameError) nextErrors.name = nameError;
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      const result = await captcha.run((captchaToken) =>
        joinRoom(
          normalizeRoomCode(code),
          normalizeDisplayName(name),
          captchaToken,
        ),
      );
      router.push(`/mesa/${result.code}`);
    } catch (error) {
      setSubmitError(
        error instanceof RoomError
          ? error.message
          : "Não foi possível entrar. Verifique sua conexão e tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="join-card" onSubmit={handleSubmit} noValidate>
      <span className="local-badge">Entrar sem cadastro</span>
      <h1>Chegue junto à mesa.</h1>
      <p>Use o código compartilhado pelo anfitrião e diga como quer aparecer.</p>
      <div className="field">
        <label htmlFor="room-code">Código da mesa</label>
        <input
          id="room-code"
          className="code-input"
          value={code}
          onChange={(event) => {
            setCode(formatRoomCode(event.target.value));
            setErrors({});
          }}
          maxLength={9}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="ABCD-7K9M"
          aria-invalid={Boolean(errors.code)}
          aria-describedby={errors.code ? "room-code-error" : undefined}
        />
        {errors.code ? <span id="room-code-error" className="field-error">{errors.code}</span> : null}
      </div>
      <div className="field">
        <label htmlFor="display-name">Seu nome ou apelido</label>
        <input
          id="display-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setErrors({});
          }}
          maxLength={30}
          autoComplete="nickname"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "display-name-error" : undefined}
        />
        {errors.name ? <span id="display-name-error" className="field-error">{errors.name}</span> : null}
      </div>
      <CaptchaField
        state={captcha.state}
        dispatch={captcha.dispatch}
        widgetRef={captcha.widgetRef}
        onRetry={captcha.reset}
      />
      <button className="button button--primary" type="submit" disabled={submitting}>
        {submitting ? "Entrando…" : "Entrar na mesa"}
      </button>
      {submitError ? <p className="room-submit-error" role="alert">{submitError}</p> : null}
      <small>
        Você não precisa de e-mail, senha ou aplicativo. A participação fica
        vinculada apenas a este navegador.
      </small>
    </form>
  );
}
