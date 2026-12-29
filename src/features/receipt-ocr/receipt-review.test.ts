import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BillItemsEditor } from "@/features/rooms/components/bill-items-editor";
import { calculateDraftTotal, validateDraftItems } from "@/features/rooms/room-validation";
import {
  mapReceiptExtractionToDraftItems,
  reconcileReceiptDrafts,
} from "./receipt-draft-mapper";
import {
  canSubmitReviewedDraft,
  confirmDraftReview,
  excludeDraftFromReview,
  firstPendingReviewId,
  focusPendingReviewElement,
  hasUnacceptedDifference,
  pendingReviewCount,
} from "./receipt-review";
import type {
  DraftReviewMeta,
  ReceiptExtraction,
} from "./receipt-ocr-types";

function extraction(): ReceiptExtraction {
  return {
    establishmentName: "Bar da Praça",
    documentType: "receipt",
    currency: "BRL",
    receiptTotalCents: 49840,
    subtotalCents: 44500,
    serviceChargeCents: 5340,
    discountCents: null,
    overallConfidence: 0.95,
    items: [
      {
        sourceText: "CONSUMO 445,00",
        name: "Consumo",
        quantity: 1,
        unitPriceCents: null,
        totalCents: 44500,
        suggestedSplitMode: "shared",
        confidence: 0.95,
        needsReview: false,
        notes: null,
      },
    ],
    warnings: [],
  };
}

function mapped() {
  return mapReceiptExtractionToDraftItems(extraction());
}

function serviceState() {
  const mapping = mapped();
  const service = mapping.items.find(
    ({ kind }) => kind === "service_charge",
  );
  const serviceReview = mapping.review.find(
    ({ draftId }) => draftId === service?.id,
  );
  if (!service || !serviceReview) throw new Error("SERVICE_FIXTURE_INVALID");
  return { ...mapping, service, serviceReview };
}

function genericPendingState() {
  const state = serviceState();
  const item = state.items[0];
  const genericReview: DraftReviewMeta = {
    draftId: item.id,
    sourceItem: extraction().items[0],
    needsReview: true,
    reasons: ["Confirme os valores identificados."],
    originalDraft: { ...item },
  };
  return {
    items: state.items,
    review: [genericReview, state.serviceReview],
    genericReview,
  };
}

describe("revisão explícita dos itens OCR", () => {
  it("1. taxa de serviço começa pendente", () => {
    expect(serviceState().serviceReview.needsReview).toBe(true);
  });

  it("2. incluir taxa mantém o item", () => {
    const state = serviceState();
    confirmDraftReview(state.review, state.service.id);
    expect(state.items).toContainEqual(state.service);
  });

  it("3. incluir taxa mantém o valor extraído", () => {
    const state = serviceState();
    confirmDraftReview(state.review, state.service.id);
    expect(state.service.totalPrice).toBe("53,40");
  });

  it("4. incluir taxa limpa needsReview", () => {
    const state = serviceState();
    const review = confirmDraftReview(state.review, state.service.id);
    expect(
      review.find(({ draftId }) => draftId === state.service.id)?.needsReview,
    ).toBe(false);
  });

  it("5. incluir taxa mantém shared como padrão", () => {
    const state = serviceState();
    confirmDraftReview(state.review, state.service.id);
    expect(state.service.splitMode).toBe("shared");
  });

  it("6. não incluir remove a taxa do payload final", () => {
    const state = serviceState();
    const next = excludeDraftFromReview(
      state.items,
      state.review,
      state.service.id,
    );
    const payload = validateDraftItems(next.items).items;
    expect(payload.some(({ name }) => name === "Taxa de serviço")).toBe(false);
  });

  it("7. exclusão recalcula a soma", () => {
    const state = serviceState();
    const next = excludeDraftFromReview(
      state.items,
      state.review,
      state.service.id,
    );
    expect(calculateDraftTotal(state.items)).toBe(49840);
    expect(calculateDraftTotal(next.items)).toBe(44500);
  });

  it("8. exclusão pode gerar divergência", () => {
    const state = serviceState();
    const next = excludeDraftFromReview(
      state.items,
      state.review,
      state.service.id,
    );
    expect(reconcileReceiptDrafts(next.items, 49840)).toMatchObject({
      differenceCents: 5340,
      reconciled: false,
    });
  });

  it("9. divergência continua exigindo confirmação global", () => {
    const state = serviceState();
    const next = excludeDraftFromReview(
      state.items,
      state.review,
      state.service.id,
    );
    const reconciliation = reconcileReceiptDrafts(next.items, 49840);
    expect(
      canSubmitReviewedDraft({
        fieldsValid: true,
        ...next,
        reconciliation,
        differenceAccepted: false,
      }),
    ).toBe(false);
    expect(
      canSubmitReviewedDraft({
        fieldsValid: true,
        ...next,
        reconciliation,
        differenceAccepted: true,
      }),
    ).toBe(true);
  });

  it("10. item genérico pode ser confirmado sem edição", () => {
    const state = genericPendingState();
    const before = { ...state.items[0] };
    const review = confirmDraftReview(
      state.review,
      state.genericReview.draftId,
    );
    expect(state.items[0]).toEqual(before);
    expect(review[0].needsReview).toBe(false);
  });

  it("11. confirmação reduz pendingReviewCount", () => {
    const state = genericPendingState();
    expect(pendingReviewCount(state.review, state.items)).toBe(2);
    const review = confirmDraftReview(
      state.review,
      state.genericReview.draftId,
    );
    expect(pendingReviewCount(review, state.items)).toBe(1);
  });

  it("12. criação permanece bloqueada com pendência", () => {
    const state = serviceState();
    expect(
      canSubmitReviewedDraft({
        fieldsValid: true,
        review: state.review,
        items: state.items,
        reconciliation: reconcileReceiptDrafts(state.items, 49840),
        differenceAccepted: false,
      }),
    ).toBe(false);
  });

  it("13. criação é liberada após a última confirmação", () => {
    const state = serviceState();
    const review = confirmDraftReview(state.review, state.service.id);
    expect(
      canSubmitReviewedDraft({
        fieldsValid: true,
        review,
        items: state.items,
        reconciliation: reconcileReceiptDrafts(state.items, 49840),
        differenceAccepted: false,
      }),
    ).toBe(true);
  });

  it("cadastro manual, sem leitura, não exige confirmar diferença", () => {
    expect(hasUnacceptedDifference(null, false)).toBe(false);
  });

  it("só exige confirmação quando há diferença conhecida", () => {
    const { items } = serviceState();
    const divergent = reconcileReceiptDrafts(items, 1);
    expect(hasUnacceptedDifference(divergent, false)).toBe(true);
    expect(hasUnacceptedDifference(divergent, true)).toBe(false);
    expect(
      hasUnacceptedDifference(reconcileReceiptDrafts(items, null), false),
    ).toBe(false);
  });

  it("14. campos inválidos continuam bloqueando", () => {
    const state = serviceState();
    const review = confirmDraftReview(state.review, state.service.id);
    expect(
      canSubmitReviewedDraft({
        fieldsValid: false,
        review,
        items: state.items,
        reconciliation: reconcileReceiptDrafts(state.items, 49840),
        differenceAccepted: false,
      }),
    ).toBe(false);
  });

  it("15. revisar próximo item localiza, rola e foca a pendência", () => {
    const state = serviceState();
    const focus = vi.fn();
    const scrollIntoView = vi.fn();
    const draftId = firstPendingReviewId(state.review, state.items);
    const getElementById = vi.fn(() => ({ focus, scrollIntoView }));

    expect(draftId).toBe(state.service.id);
    expect(
      focusPendingReviewElement(
        draftId ?? "",
        { getElementById },
        true,
      ),
    ).toBe(true);
    expect(getElementById).toHaveBeenCalledWith(
      `review-item-${state.service.id}`,
    );
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "auto",
      block: "center",
    });
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("16. confirmação usa botões nativos acessíveis por teclado", () => {
    const state = serviceState();
    const markup = renderToStaticMarkup(
      createElement(BillItemsEditor, {
        items: state.items,
        errors: {},
        review: state.review,
        onChange: vi.fn(),
        onConfirmReview: vi.fn(),
        onExcludeServiceCharge: vi.fn(),
      }),
    );
    expect(markup).toContain(
      '<button class="button button--primary" type="button">Sim, incluir na divisão</button>',
    );
    expect(markup).toContain("Não incluir na divisão");
    expect(markup).toContain('role="group"');
  });

  it("17. decisão local não adiciona propriedade ao payload da RPC", () => {
    const state = serviceState();
    const review = confirmDraftReview(state.review, state.service.id);
    expect(review.at(-1)?.needsReview).toBe(false);
    const payload = validateDraftItems(state.items).items;
    expect(payload.at(-1)).toEqual({
      name: "Taxa de serviço",
      split_mode: "shared",
      quantity: 1,
      unit_price_cents: null,
      total_cents: 5340,
    });
    expect(payload.at(-1)).not.toHaveProperty("needsReview");
    expect(payload.at(-1)).not.toHaveProperty("kind");
    expect(payload.at(-1)).not.toHaveProperty("decision");
  });
});
