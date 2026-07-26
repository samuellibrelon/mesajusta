"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency, parseBrlToCents } from "@/lib/billing/currency";
import { createRoom, RoomError } from "../room-api";
import {
  calculateDraftTotal,
  createDraftItem,
  normalizeDisplayName,
  validateDisplayName,
  validateDraftItems,
} from "../room-validation";
import type { DraftRoomItem } from "../room-types";

function newDraft(index: number): DraftRoomItem {
  return { ...createDraftItem(index), id: crypto.randomUUID() };
}

export function CreateRoomForm() {
  const router = useRouter();
  const [hostName, setHostName] = useState("");
  const [establishmentName, setEstablishmentName] = useState("");
  const [items, setItems] = useState<DraftRoomItem[]>([newDraft(0)]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const totalCents = useMemo(() => calculateDraftTotal(items), [items]);

  function updateItem(id: string, patch: Partial<DraftRoomItem>) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
    setErrors({});
  }

  function moveItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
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
            {errors.hostName ? <span id="host-name-error" className="field-error">{errors.hostName}</span> : null}
          </div>
          <div className="field">
            <label htmlFor="establishment">Bar ou restaurante <span>(opcional)</span></label>
            <input
              id="establishment"
              value={establishmentName}
              onChange={(event) => setEstablishmentName(event.target.value)}
              maxLength={80}
              autoComplete="organization"
              aria-invalid={Boolean(errors.establishmentName)}
            />
            {errors.establishmentName ? <span className="field-error">{errors.establishmentName}</span> : null}
          </div>
        </div>
      </section>

      <section className="room-form-card" aria-labelledby="items-editor-title">
        <div className="editor-heading">
          <div>
            <span className="demo-kicker">Passo 2</span>
            <h2 id="items-editor-title">Cadastre a comanda</h2>
          </div>
          <span className="demo-count">{items.length}/50 itens</span>
        </div>
        <p className="room-form-help">
          Itens por unidade usam quantidade e preço unitário. Porções, taxas e
          couvert podem ser cadastrados como compartilhados.
        </p>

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
            return (
              <fieldset className="bill-editor-item" key={item.id}>
                <legend>Item {index + 1}</legend>
                <div className="item-order-controls">
                  <button type="button" onClick={() => moveItem(index, -1)} disabled={index === 0} aria-label={`Mover item ${index + 1} para cima`}>↑</button>
                  <button type="button" onClick={() => moveItem(index, 1)} disabled={index === items.length - 1} aria-label={`Mover item ${index + 1} para baixo`}>↓</button>
                  <button type="button" className="remove-item" onClick={() => setItems((current) => current.filter((candidate) => candidate.id !== item.id))} disabled={items.length === 1} aria-label={`Remover item ${index + 1}`}>×</button>
                </div>
                <div className="field field--wide">
                  <label htmlFor={`${item.id}-name`}>Nome do item</label>
                  <input
                    id={`${item.id}-name`}
                    value={item.name}
                    onChange={(event) => updateItem(item.id, { name: event.target.value })}
                    maxLength={80}
                    placeholder="Ex.: Burger da casa"
                    aria-invalid={Boolean(errors[`item-${index}-name`])}
                  />
                  {errors[`item-${index}-name`] ? <span className="field-error">{errors[`item-${index}-name`]}</span> : null}
                </div>
                <div className="field">
                  <label htmlFor={`${item.id}-mode`}>Como dividir</label>
                  <select
                    id={`${item.id}-mode`}
                    value={item.splitMode}
                    onChange={(event) => updateItem(item.id, { splitMode: event.target.value as "unit" | "shared" })}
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
                        onChange={(event) => updateItem(item.id, { quantity: event.target.value })}
                        aria-invalid={Boolean(errors[`item-${index}-quantity`])}
                      />
                      {errors[`item-${index}-quantity`] ? <span className="field-error">{errors[`item-${index}-quantity`]}</span> : null}
                    </div>
                    <div className="field">
                      <label htmlFor={`${item.id}-unit-price`}>Preço unitário</label>
                      <input
                        id={`${item.id}-unit-price`}
                        inputMode="decimal"
                        value={item.unitPrice}
                        onChange={(event) => updateItem(item.id, { unitPrice: event.target.value })}
                        placeholder="R$ 0,00"
                        aria-invalid={Boolean(errors[`item-${index}-price`])}
                      />
                      {errors[`item-${index}-price`] ? <span className="field-error">{errors[`item-${index}-price`]}</span> : null}
                    </div>
                  </>
                ) : (
                  <div className="field">
                    <label htmlFor={`${item.id}-total-price`}>Valor total</label>
                    <input
                      id={`${item.id}-total-price`}
                      inputMode="decimal"
                      value={item.totalPrice}
                      onChange={(event) => updateItem(item.id, { totalPrice: event.target.value })}
                      placeholder="R$ 0,00"
                      aria-invalid={Boolean(errors[`item-${index}-price`])}
                    />
                    {errors[`item-${index}-price`] ? <span className="field-error">{errors[`item-${index}-price`]}</span> : null}
                  </div>
                )}
                <div className="item-calculated-total">
                  <span>Total do item</span>
                  <strong>{formatCurrency(calculated)}</strong>
                </div>
              </fieldset>
            );
          })}
        </div>

        <button
          className="add-line-button"
          type="button"
          onClick={() => setItems((current) => [...current, newDraft(current.length)])}
          disabled={items.length >= 50}
        >
          + Adicionar item
        </button>
        {errors.items ? <p className="field-error" role="alert">{errors.items}</p> : null}
      </section>

      <section className="create-total-card" aria-live="polite">
        <div>
          <span>Total da conta</span>
          <strong>{formatCurrency(totalCents)}</strong>
        </div>
        <button className="button button--primary" type="submit" disabled={submitting}>
          {submitting ? "Criando mesa…" : "Criar mesa e gerar código"}
        </button>
      </section>
      {submitError ? <p className="room-submit-error" role="alert">{submitError}</p> : null}
    </form>
  );
}
