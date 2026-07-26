"use client";

import { formatCurrency, parseBrlToCents } from "@/lib/billing/currency";
import type { DraftReviewMeta } from "@/features/receipt-ocr/receipt-ocr-types";
import {
  combineSimpleDuplicateDrafts,
  createDraftItem,
  duplicateDraftItem,
} from "../room-validation";
import type { DraftRoomItem } from "../room-types";

function newDraft(index: number): DraftRoomItem {
  return { ...createDraftItem(index), id: crypto.randomUUID() };
}

interface BillItemsEditorProps {
  items: DraftRoomItem[];
  errors: Record<string, string>;
  review?: DraftReviewMeta[];
  onChange(items: DraftRoomItem[], kind?: "edit" | "add" | "remove"): void;
  onConfirmReview?(draftId: string): void;
  onExcludeServiceCharge?(draftId: string): void;
}

export function BillItemsEditor({
  items,
  errors,
  review = [],
  onChange,
  onConfirmReview,
  onExcludeServiceCharge,
}: BillItemsEditorProps) {
  const combinedPreview = combineSimpleDuplicateDrafts(items);
  function updateItem(id: string, patch: Partial<DraftRoomItem>) {
    onChange(
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      "edit",
    );
  }

  function moveItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next, "edit");
  }

  function duplicateItem(item: DraftRoomItem, index: number) {
    const next = [...items];
    next.splice(index + 1, 0, duplicateDraftItem(item, crypto.randomUUID()));
    onChange(next, "add");
  }

  return (
    <div className="bill-editor">
      {items.map((item, index) => {
        const unitCents = parseBrlToCents(item.unitPrice);
        const quantity = Number(item.quantity);
        const calculated =
          item.splitMode === "unit" &&
          unitCents !== null &&
          Number.isInteger(quantity)
            ? unitCents * quantity
            : parseBrlToCents(item.totalPrice) ?? 0;
        const itemReview = review.find(({ draftId }) => draftId === item.id);

        return (
          <fieldset
            className={`bill-editor-item${itemReview?.needsReview ? " bill-editor-item--review" : ""}`}
            id={`review-item-${item.id}`}
            key={item.id}
            tabIndex={itemReview?.needsReview ? -1 : undefined}
          >
            <legend>
              Item {index + 1}
              {itemReview?.needsReview ? (
                <span className="review-badge">Revisar</span>
              ) : null}
            </legend>
            {itemReview?.needsReview &&
            item.kind !== "service_charge" &&
            itemReview.reasons.length ? (
              <ul className="ocr-review-reasons">
                {itemReview.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : null}
            {itemReview?.needsReview &&
            item.kind === "service_charge" ? (
              <div
                className="ocr-item-review-actions"
                role="group"
                aria-labelledby={`${item.id}-service-question`}
              >
                <p id={`${item.id}-service-question`}>
                  A taxa de serviço deve entrar na divisão?
                </p>
                <button
                  className="button button--primary"
                  type="button"
                  onClick={() => onConfirmReview?.(item.id)}
                >
                  Sim, incluir na divisão
                </button>
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "A taxa de serviço não será adicionada à divisão. Continuar?",
                      )
                    ) {
                      onExcludeServiceCharge?.(item.id);
                    }
                  }}
                >
                  Não incluir na divisão
                </button>
              </div>
            ) : itemReview?.needsReview ? (
              <div className="ocr-item-review-actions">
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => onConfirmReview?.(item.id)}
                >
                  Confirmar revisão
                </button>
              </div>
            ) : null}
            <div className="item-order-controls">
              <button
                type="button"
                onClick={() => moveItem(index, -1)}
                disabled={index === 0}
                aria-label={`Mover item ${index + 1} para cima`}
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => moveItem(index, 1)}
                disabled={index === items.length - 1}
                aria-label={`Mover item ${index + 1} para baixo`}
              >
                ↓
              </button>
              <button
                type="button"
                onClick={() => duplicateItem(item, index)}
                disabled={items.length >= 50}
                aria-label={`Duplicar item ${index + 1}`}
              >
                ⧉
              </button>
              {itemReview ? (
                <button
                  type="button"
                  onClick={() =>
                    updateItem(item.id, { ...itemReview.originalDraft })
                  }
                  aria-label={`Restaurar item ${index + 1}`}
                >
                  ↺
                </button>
              ) : null}
              <button
                type="button"
                className="remove-item"
                onClick={() =>
                  onChange(
                    items.filter((candidate) => candidate.id !== item.id),
                    "remove",
                  )
                }
                disabled={items.length === 1}
                aria-label={`Remover item ${index + 1}`}
              >
                ×
              </button>
            </div>
            <div className="field field--wide">
              <label htmlFor={`${item.id}-name`}>Nome do item</label>
              <input
                id={`${item.id}-name`}
                value={item.name}
                onChange={(event) =>
                  updateItem(item.id, { name: event.target.value })
                }
                maxLength={80}
                placeholder="Ex.: Burger da casa"
                aria-invalid={Boolean(errors[`item-${index}-name`])}
              />
              {errors[`item-${index}-name`] ? (
                <span className="field-error">
                  {errors[`item-${index}-name`]}
                </span>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor={`${item.id}-mode`}>Como dividir</label>
              <select
                id={`${item.id}-mode`}
                value={item.splitMode}
                onChange={(event) => {
                  const nextMode = event.target.value as "unit" | "shared";
                  if (
                    item.splitMode === "unit" &&
                    nextMode === "shared" &&
                    Number(item.quantity) > 1 &&
                    !window.confirm(
                      "Ao mudar para compartilhado, a quantidade será substituída por 1. O valor total será preservado. Continuar?",
                    )
                  ) {
                    return;
                  }
                  const currentTotal =
                    item.splitMode === "unit" ? calculated : parseBrlToCents(item.totalPrice) ?? 0;
                  updateItem(item.id, {
                    splitMode: nextMode,
                    quantity: nextMode === "shared" ? "1" : item.quantity || "1",
                    totalPrice:
                      nextMode === "shared"
                        ? `${Math.floor(currentTotal / 100)},${String(currentTotal % 100).padStart(2, "0")}`
                        : item.totalPrice,
                    unitPrice:
                      nextMode === "unit" && !item.unitPrice && currentTotal > 0
                        ? `${Math.floor(currentTotal / 100)},${String(currentTotal % 100).padStart(2, "0")}`
                        : item.unitPrice,
                  });
                }}
              >
                <option value="unit">Por unidade</option>
                <option value="shared">Compartilhado</option>
              </select>
            </div>
            {item.splitMode === "unit" ? (
              <>
                <div className="field">
                  <label htmlFor={`${item.id}-quantity`}>Quantidade</label>
                  <input
                    id={`${item.id}-quantity`}
                    type="number"
                    min="1"
                    max="99"
                    inputMode="numeric"
                    value={item.quantity}
                    onChange={(event) =>
                      updateItem(item.id, { quantity: event.target.value })
                    }
                    aria-invalid={Boolean(errors[`item-${index}-quantity`])}
                  />
                  {errors[`item-${index}-quantity`] ? (
                    <span className="field-error">
                      {errors[`item-${index}-quantity`]}
                    </span>
                  ) : null}
                </div>
                <div className="field">
                  <label htmlFor={`${item.id}-unit-price`}>
                    Preço unitário
                  </label>
                  <input
                    id={`${item.id}-unit-price`}
                    inputMode="decimal"
                    value={item.unitPrice}
                    onChange={(event) =>
                      updateItem(item.id, { unitPrice: event.target.value })
                    }
                    placeholder="R$ 0,00"
                    aria-invalid={Boolean(errors[`item-${index}-price`])}
                  />
                  {errors[`item-${index}-price`] ? (
                    <span className="field-error">
                      {errors[`item-${index}-price`]}
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="field">
                <label htmlFor={`${item.id}-total-price`}>Valor total</label>
                <input
                  id={`${item.id}-total-price`}
                  inputMode="decimal"
                  value={item.totalPrice}
                  onChange={(event) =>
                    updateItem(item.id, { totalPrice: event.target.value })
                  }
                  placeholder="R$ 0,00"
                  aria-invalid={Boolean(errors[`item-${index}-price`])}
                />
                {errors[`item-${index}-price`] ? (
                  <span className="field-error">
                    {errors[`item-${index}-price`]}
                  </span>
                ) : null}
              </div>
            )}
            <div className="item-calculated-total">
              <span>Total do item</span>
              <strong>{formatCurrency(calculated)}</strong>
            </div>
          </fieldset>
        );
      })}

      <button
        className="add-line-button"
        type="button"
        onClick={() => onChange([...items, newDraft(items.length)], "add")}
        disabled={items.length >= 50}
      >
        + Adicionar item
      </button>
      {combinedPreview.combined > 0 ? (
        <button
          className="add-line-button"
          type="button"
          onClick={() => onChange(combinedPreview.items, "edit")}
        >
          Combinar {combinedPreview.combined} linha
          {combinedPreview.combined > 1 ? "s" : ""} duplicada
          {combinedPreview.combined > 1 ? "s" : ""}
        </button>
      ) : null}
      {errors.items ? (
        <p className="field-error" role="alert">
          {errors.items}
        </p>
      ) : null}
    </div>
  );
}
