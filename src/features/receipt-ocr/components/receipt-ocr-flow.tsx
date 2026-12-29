"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { RunWithCaptcha } from "@/components/captcha/use-captcha";
import { formatCurrency } from "@/lib/billing/currency";
import {
  extractReceipt,
  ReceiptOcrApiError,
  restoreReceiptOcrSession,
} from "../receipt-ocr-api";
import {
  ImagePreparationError,
  prepareReceiptImage,
  type PreparedReceiptImage,
} from "../image-preprocessing";
import type {
  OcrAvailability,
  OcrMode,
  ReceiptExtraction,
  ReceiptOcrSuccess,
} from "../receipt-ocr-types";
import { confidenceLabel } from "../receipt-ocr-validation";
import { OcrConsent } from "./ocr-consent";

const accept =
  "image/jpeg,image/png,image/webp,image/heic,image/heif";
const processingMessages = [
  "Enviando imagem…",
  "Identificando os itens…",
  "Organizando valores…",
  "Finalizando resultado…",
];
const recoverableAuthCodes = new Set([
  "AUTH_SESSION_MISSING",
  "AUTH_SESSION_REFRESH_FAILED",
  "AUTH_TOKEN_INVALID",
  "AUTH_RETRY_FAILED",
  "AUTH_ANONYMOUS_SIGNIN_FAILED",
]);

interface ReceiptOcrFlowProps {
  availability: OcrAvailability;
  extraction: ReceiptExtraction | null;
  /** Compartilha o widget de CAPTCHA do formulário de criação. */
  runWithCaptcha: RunWithCaptcha;
  onExtraction(result: ReceiptOcrSuccess): void;
  onDiscard(): void;
}

export function ReceiptOcrFlow({
  availability,
  extraction,
  runWithCaptcha,
  onExtraction,
  onDiscard,
}: ReceiptOcrFlowProps) {
  const [prepared, setPrepared] = useState<PreparedReceiptImage | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [canTryAdvanced, setCanTryAdvanced] = useState(false);
  const [candidate, setCandidate] = useState<ReceiptOcrSuccess | null>(null);
  const [authRecoveryNeeded, setAuthRecoveryNeeded] = useState(false);
  const [recoveringSession, setRecoveringSession] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  const previewUrl = prepared?.previewUrl;

  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(
      () =>
        setProcessingStep((current) =>
          Math.min(current + 1, processingMessages.length - 1),
        ),
      2_500,
    );
    return () => window.clearInterval(timer);
  }, [processing]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      controller.current?.abort();
    },
    [previewUrl],
  );

  async function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreparing(true);
    setError("");
    setSessionNotice("");
    setAuthRecoveryNeeded(false);
    setCandidate(null);
    try {
      const next = await prepareReceiptImage(file);
      if (prepared?.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
      setPrepared(next);
    } catch (caught) {
      setError(
        caught instanceof ImagePreparationError
          ? caught.message
          : "Não foi possível preparar a imagem.",
      );
    } finally {
      setPreparing(false);
    }
  }

  function removeImage() {
    controller.current?.abort();
    if (prepared?.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
    setPrepared(null);
    setCandidate(null);
    setError("");
    setSessionNotice("");
    setAuthRecoveryNeeded(false);
  }

  async function read(mode: OcrMode) {
    if (!prepared || !consent || processing) return;
    if (
      mode === "advanced" &&
      !window.confirm(
        "A leitura avançada conta como uma nova tentativa. Deseja continuar?",
      )
    ) {
      return;
    }

    const nextController = new AbortController();
    controller.current = nextController;
    setProcessing(true);
    setProcessingStep(0);
    setError("");
    setSessionNotice("");
    setAuthRecoveryNeeded(false);
    setCanTryAdvanced(false);
    try {
      const result = await runWithCaptcha((captchaToken) =>
        extractReceipt({
          image: prepared.file,
          mode,
          requestId: crypto.randomUUID(),
          signal: nextController.signal,
          captchaToken,
        }),
      );
      if (mode === "advanced" && extraction) setCandidate(result);
      else onExtraction(result);
      setCanTryAdvanced(
        availability.advancedAvailable &&
          result.extraction.overallConfidence < 0.65,
      );
    } catch (caught) {
      if (caught instanceof ReceiptOcrApiError) {
        setError(caught.message);
        setAuthRecoveryNeeded(recoverableAuthCodes.has(caught.code));
        setCanTryAdvanced(
          availability.advancedAvailable && caught.canTryAdvanced,
        );
      } else {
        setError("Não foi possível concluir a leitura.");
      }
    } finally {
      setProcessing(false);
      controller.current = null;
    }
  }

  async function restoreSession() {
    if (recoveringSession) return;
    setRecoveringSession(true);
    setError("");
    setSessionNotice("");
    try {
      await runWithCaptcha(restoreReceiptOcrSession);
      setAuthRecoveryNeeded(false);
      setSessionNotice(
        "Sessão restabelecida. Você já pode iniciar a leitura novamente.",
      );
    } catch (caught) {
      setAuthRecoveryNeeded(true);
      setError(
        caught instanceof ReceiptOcrApiError
          ? caught.message
          : "Não foi possível restabelecer sua sessão. Tente novamente.",
      );
    } finally {
      setRecoveringSession(false);
    }
  }

  if (!availability.enabled || !availability.configured) {
    return (
      <section className="ocr-unavailable" aria-live="polite">
        <strong>Leitura por imagem indisponível</strong>
        <p>
          O cadastro manual continua disponível normalmente. A integração de
          leitura precisa ser habilitada e configurada no servidor.
        </p>
      </section>
    );
  }

  return (
    <section className="ocr-flow" aria-labelledby="ocr-title">
      <div className="editor-heading">
        <div>
          <span className="demo-kicker">Imagem da comanda</span>
          <h2 id="ocr-title">Fotografe a comanda inteira</h2>
        </div>
      </div>

      <ul className="ocr-capture-tips">
        <li>Evite sombras, reflexos e cortes.</li>
        <li>Mantenha os preços legíveis.</li>
        <li>Você poderá revisar tudo antes de criar a mesa.</li>
      </ul>

      <div className="ocr-capture-actions">
        <label className="button button--primary" htmlFor="receipt-camera">
          Fotografar comanda
        </label>
        <input
          className="visually-hidden"
          id="receipt-camera"
          type="file"
          accept={accept}
          capture="environment"
          onChange={selectImage}
          disabled={preparing || processing}
        />
        <label className="button button--secondary" htmlFor="receipt-gallery">
          Selecionar da galeria
        </label>
        <input
          className="visually-hidden"
          id="receipt-gallery"
          type="file"
          accept={accept}
          onChange={selectImage}
          disabled={preparing || processing}
        />
      </div>

      {preparing ? (
        <p className="ocr-processing" role="status">
          <span className="ocr-spinner" aria-hidden="true" />
          Preparando imagem…
        </p>
      ) : null}

      {prepared ? (
        <div className="ocr-preview-card">
          <details open>
            <summary>Imagem preparada para leitura</summary>
            {/* A URL é temporária e existe apenas na memória do navegador. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="ocr-preview"
              src={prepared.previewUrl}
              alt="Prévia da comanda selecionada para leitura"
            />
          </details>
          <p>
            {prepared.width} × {prepared.height} px ·{" "}
            {(prepared.file.size / 1024 / 1024).toFixed(2)} MB
          </p>
          <div className="ocr-inline-actions">
            <button type="button" onClick={removeImage} disabled={processing}>
              Remover imagem
            </button>
          </div>
        </div>
      ) : null}

      {prepared ? (
        <OcrConsent
          checked={consent}
          disabled={processing}
          onChange={setConsent}
        />
      ) : null}

      {processing ? (
        <div className="ocr-processing" role="status" aria-live="polite">
          <span className="ocr-spinner" aria-hidden="true" />
          <div>
            <strong>{processingMessages[processingStep]}</strong>
            <p>Isso pode levar alguns segundos.</p>
          </div>
          <button type="button" onClick={() => controller.current?.abort()}>
            Cancelar
          </button>
        </div>
      ) : prepared ? (
        <div className="ocr-inline-actions">
          <button
            className="button button--primary"
            type="button"
            onClick={() => void read("standard")}
            disabled={!consent}
          >
            Iniciar leitura
          </button>
          {canTryAdvanced && availability.advancedAvailable ? (
            <button
              className="button button--secondary"
              type="button"
              onClick={() => void read("advanced")}
              disabled={!consent}
            >
              Tentar leitura avançada
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p className="room-submit-error" role="alert">
          {error}
        </p>
      ) : null}

      {authRecoveryNeeded ? (
        <div className="ocr-session-recovery" aria-live="polite">
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void restoreSession()}
            disabled={recoveringSession}
          >
            {recoveringSession
              ? "Restabelecendo sessão…"
              : "Restabelecer sessão"}
          </button>
        </div>
      ) : null}

      {sessionNotice ? (
        <p className="ocr-session-notice" role="status">
          {sessionNotice}
        </p>
      ) : null}

      {extraction ? (
        <div className="ocr-reading-summary" aria-live="polite">
          <strong>
            {confidenceLabel(
              extraction.overallConfidence,
              extraction.overallConfidence < 0.8,
            )}
          </strong>
          <span>{extraction.items.length} itens identificados</span>
          <span>
            Total detectado:{" "}
            {extraction.receiptTotalCents === null
              ? "não identificado"
              : formatCurrency(extraction.receiptTotalCents)}
          </span>
          <button type="button" onClick={onDiscard}>
            Descartar OCR e continuar manualmente
          </button>
        </div>
      ) : null}

      {candidate && extraction ? (
        <div className="ocr-comparison">
          <h3>Comparar leitura avançada</h3>
          <div>
            <p>
              Atual: {extraction.items.length} itens,{" "}
              {extraction.receiptTotalCents === null
                ? "sem total"
                : formatCurrency(extraction.receiptTotalCents)}
            </p>
            <p>
              Avançada: {candidate.extraction.items.length} itens,{" "}
              {candidate.extraction.receiptTotalCents === null
                ? "sem total"
                : formatCurrency(candidate.extraction.receiptTotalCents)}
            </p>
          </div>
          <button
            className="button button--primary"
            type="button"
            onClick={() => {
              onExtraction(candidate);
              setCandidate(null);
            }}
          >
            Usar leitura avançada
          </button>
          <button type="button" onClick={() => setCandidate(null)}>
            Manter leitura atual
          </button>
        </div>
      ) : null}
    </section>
  );
}
