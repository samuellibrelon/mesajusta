"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency } from "@/lib/billing/currency";
import { BillItemsEditor } from "./bill-items-editor";
import { ReceiptOcrFlow } from "@/features/receipt-ocr/components/receipt-ocr-flow";
import {
  mapReceiptExtractionToDraftItems,
  reconcileReceiptDrafts,
} from "@/features/receipt-ocr/receipt-draft-mapper";
import type {
  DraftReviewMeta,
  OcrAvailability,
  ReceiptExtraction,
  ReceiptOcrSuccess,
  ReceiptQualityMetrics,
} from "@/features/receipt-ocr/receipt-ocr-types";
import { createRoom, RoomError } from "../room-api";
import {
  calculateDraftTotal,
  normalizeDisplayName,
  validateDisplayName,
  validateDraftItems,
} from "../room-validation";
import type { DraftRoomItem } from "../room-types";

const initialDraft: DraftRoomItem = {
  id: "initial-item",
  name: "",
  splitMode: "unit",
  quantity: "1",
  unitPrice: "",
  totalPrice: "",
};

export function CreateRoomForm({
  ocrAvailability,
}: {
  ocrAvailability: OcrAvailability;
}) {
  const router = useRouter();
  const [hostName, setHostName] = useState("");
  const [establishmentName, setEstablishmentName] = useState("");
  const [items, setItems] = useState<DraftRoomItem[]>([{ ...initialDraft }]);
  const [entryMode, setEntryMode] = useState<"manual" | "ocr">("manual");
  const [extraction, setExtraction] = useState<ReceiptExtraction | null>(null);
  const [review, setReview] = useState<DraftReviewMeta[]>([]);
  const [ocrWarnings, setOcrWarnings] = useState<string[]>([]);
  const [differenceAccepted, setDifferenceAccepted] = useState(false);
  const [qualityMetrics, setQualityMetrics] =
    useState<ReceiptQualityMetrics | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const totalCents = useMemo(() => calculateDraftTotal(items), [items]);
  const reconciliation = useMemo(
    () =>
      extraction
        ? reconcileReceiptDrafts(items, extraction.receiptTotalCents)
        : null,
    [extraction, items],
  );
  const reviewCount = review.filter(
    ({ draftId, needsReview }) =>
      needsReview && items.some(({ id }) => id === draftId),
  ).length;

  function updateItems(
    next: DraftRoomItem[],
    kind: "edit" | "add" | "remove" = "edit",
  ) {
    setItems(next);
    setErrors({});
    setDifferenceAccepted(false);
    setQualityMetrics((current) =>
      current
        ? {
            ...current,
            edits: current.edits + (kind === "edit" ? 1 : 0),
            addedItems: current.addedItems + (kind === "add" ? 1 : 0),
            removedItems: current.removedItems + (kind === "remove" ? 1 : 0),
            finalDifferenceCents: extraction
              ? reconcileReceiptDrafts(next, extraction.receiptTotalCents)
                  .differenceCents
              : null,
          }
        : null,
    );
  }

  function applyExtraction(result: ReceiptOcrSuccess) {
    const mapping = mapReceiptExtractionToDraftItems(result.extraction);
    const initialReconciliation = reconcileReceiptDrafts(
      mapping.items,
      result.extraction.receiptTotalCents,
    );
    setExtraction(result.extraction);
    setItems(mapping.items);
    setReview(mapping.review);
    setOcrWarnings(mapping.warnings);
    setDifferenceAccepted(false);
    setErrors({});
    if (!establishmentName && result.extraction.establishmentName) {
      setEstablishmentName(result.extraction.establishmentName);
    }
    setQualityMetrics({
      detectedItems: result.extraction.items.length,
      reviewItems: mapping.review.filter(({ needsReview }) => needsReview)
        .length,
      detectedTotalCents: result.extraction.receiptTotalCents,
      initialDifferenceCents: initialReconciliation.differenceCents,
      finalDifferenceCents: initialReconciliation.differenceCents,
      edits: 0,
      addedItems: 0,
      removedItems: 0,
    });
  }

  function discardOcr() {
    setExtraction(null);
    setReview([]);
    setOcrWarnings([]);
    setDifferenceAccepted(false);
    setEntryMode("manual");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const nameError = validateDisplayName(hostName);
    if (nameError) nextErrors.hostName = nameError;
    if (establishmentName.trim().length > 80) {
      nextErrors.establishmentName = "Use no máximo 80 caracteres.";
    }
    const itemValidation = validateDraftItems(items);
    Object.assign(nextErrors, itemValidation.errors);
    if (
      reconciliation?.differenceCents !== null &&
      reconciliation?.differenceCents !== 0 &&
      !differenceAccepted
    ) {
      nextErrors.ocrDifference =
        "Confirme que revisou a diferença antes de continuar.";
    }

    if (Object.keys(nextErrors).length > 0 || !itemValidation.valid) {
      setErrors(nextErrors);
      setSubmitError("Revise os campos destacados antes de criar a mesa.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      const result = await createRoom(
        normalizeDisplayName(hostName),
        establishmentName.trim().replace(/\s+/g, " "),
        itemValidation.items,
      );
      router.push(`/mesa/${result.code}`);
    } catch (error) {
      setSubmitError(
        error instanceof RoomError
          ? error.message
          : "Não foi possível criar a mesa. Verifique sua conexão.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="room-form" onSubmit={handleSubmit} noValidate>
      <section className="room-form-card" aria-labelledby="host-title">
        <span className="demo-kicker">Passo 1</span>
        <h2 id="host-title">Quem está criando a mesa?</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="host-name">Seu nome ou apelido</label>
            <input
              id="host-name"
              value={hostName}
              onChange={(event) => setHostName(event.target.value)}
              maxLength={30}
              autoComplete="nickname"
              aria-invalid={Boolean(errors.hostName)}
              aria-describedby={errors.hostName ? "host-name-error" : undefined}
            />
            {errors.hostName ? (
              <span id="host-name-error" className="field-error">
                {errors.hostName}
              </span>
            ) : null}
          </div>
          <div className="field">
            <label htmlFor="establishment">
              Bar ou restaurante <span>(opcional)</span>
            </label>
            <input
              id="establishment"
              value={establishmentName}
              onChange={(event) => setEstablishmentName(event.target.value)}
              maxLength={80}
              autoComplete="organization"
              aria-invalid={Boolean(errors.establishmentName)}
            />
            {errors.establishmentName ? (
              <span className="field-error">{errors.establishmentName}</span>
            ) : null}
          </div>
        </div>
      </section>

      <section className="room-form-card" aria-labelledby="entry-method-title">
        <span className="demo-kicker">Passo 2</span>
        <h2 id="entry-method-title">Como deseja cadastrar a comanda?</h2>
        <div className="entry-method-options">
          <button
            className={entryMode === "ocr" ? "entry-method--active" : ""}
            type="button"
            onClick={() => setEntryMode("ocr")}
            aria-pressed={entryMode === "ocr"}
          >
            <strong>Fotografar comanda</strong>
            <span>Use uma leitura assistida e revise todos os dados.</span>
          </button>
          <button
            className={entryMode === "manual" ? "entry-method--active" : ""}
            type="button"
            onClick={() => setEntryMode("manual")}
            aria-pressed={entryMode === "manual"}
          >
            <strong>Cadastrar manualmente</strong>
            <span>Digite os itens sem enviar nenhuma imagem.</span>
          </button>
        </div>
      </section>

      {entryMode === "ocr" ? (
        <ReceiptOcrFlow
          availability={ocrAvailability}
          extraction={extraction}
          onExtraction={applyExtraction}
          onDiscard={discardOcr}
        />
      ) : null}

      {entryMode === "manual" || extraction ? (
        <section className="room-form-card" aria-labelledby="items-editor-title">
          <div className="editor-heading">
            <div>
              <span className="demo-kicker">
                {extraction ? "Passo 3 — Revisão" : "Passo 3"}
              </span>
              <h2 id="items-editor-title">
                {extraction ? "Revise os itens identificados" : "Cadastre a comanda"}
              </h2>
            </div>
            <span className="demo-count">{items.length}/50 itens</span>
          </div>
          <p className="room-form-help">
            Itens por unidade usam quantidade e preço unitário. Porções, taxas e
            couvert podem ser cadastrados como compartilhados.
          </p>

          {extraction && reconciliation ? (
            <div className="ocr-reconciliation" aria-live="polite">
              <dl>
                <div>
                  <dt>Total detectado</dt>
                  <dd>
                    {extraction.receiptTotalCents === null
                      ? "Não identificado"
                      : formatCurrency(extraction.receiptTotalCents)}
                  </dd>
                </div>
                <div>
                  <dt>Subtotal detectado</dt>
                  <dd>
                    {extraction.subtotalCents === null
                      ? "Não identificado"
                      : formatCurrency(extraction.subtotalCents)}
                  </dd>
                </div>
                <div>
                  <dt>Taxa de serviço</dt>
                  <dd>{formatCurrency(extraction.serviceChargeCents ?? 0)}</dd>
                </div>
                <div>
                  <dt>Desconto</dt>
                  <dd>{formatCurrency(extraction.discountCents ?? 0)}</dd>
                </div>
                <div>
                  <dt>Soma dos itens</dt>
                  <dd>{formatCurrency(reconciliation.itemsTotalCents)}</dd>
                </div>
                <div>
                  <dt>Itens para revisar</dt>
                  <dd>{reviewCount}</dd>
                </div>
              </dl>
              {reconciliation.reconciled === true ? (
                <p className="ocr-reconciled">Os valores conferem.</p>
              ) : reconciliation.differenceCents !== null ? (
                <div className="ocr-divergence">
                  <strong>
                    A soma dos itens está diferente do total da comanda.
                  </strong>
                  <p>
                    {reconciliation.differenceCents < 0 ? "Faltam " : "Excede "}
                    {formatCurrency(Math.abs(reconciliation.differenceCents))}.
                  </p>
                  <label>
                    <input
                      type="checkbox"
                      checked={differenceAccepted}
                      onChange={(event) =>
                        setDifferenceAccepted(event.target.checked)
                      }
                    />
                    Revisei os valores e desejo continuar.
                  </label>
                  {errors.ocrDifference ? (
                    <span className="field-error">
                      {errors.ocrDifference}
                    </span>
                  ) : null}
                </div>
              ) : (
                <p>O total da comanda não foi identificado. Revise os itens.</p>
              )}
              {ocrWarnings.length ? (
                <ul className="ocr-warnings">
                  {ocrWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <BillItemsEditor
            items={items}
            errors={errors}
            review={review}
            onChange={updateItems}
          />

          {qualityMetrics ? (
            <p className="ocr-quality-summary">
              {qualityMetrics.detectedItems} itens detectados ·{" "}
              {qualityMetrics.reviewItems} marcados para revisão ·{" "}
              {qualityMetrics.edits} edições realizadas
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="create-total-card" aria-live="polite">
        <div>
          <span>Total da conta</span>
          <strong>{formatCurrency(totalCents)}</strong>
        </div>
        <button
          className="button button--primary"
          type="submit"
          disabled={submitting || (entryMode === "ocr" && !extraction)}
        >
          {submitting ? "Criando mesa…" : "Criar mesa e gerar código"}
        </button>
      </section>
      {submitError ? (
        <p className="room-submit-error" role="alert">
          {submitError}
        </p>
      ) : null}
    </form>
  );
}
