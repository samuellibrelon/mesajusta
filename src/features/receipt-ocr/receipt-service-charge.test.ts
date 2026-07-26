import { describe, expect, it } from "vitest";
import type { DraftRoomItem } from "@/features/rooms/room-types";
import {
  calculateDraftTotal,
  duplicateDraftItem,
  validateDraftItems,
} from "@/features/rooms/room-validation";
import {
  mapReceiptExtractionToDraftItems,
  reconcileReceiptDrafts,
} from "./receipt-draft-mapper";
import {
  confirmDraftReview,
  excludeDraftFromReview,
  getCurrentServiceChargeCents,
  getServiceChargeSummary,
} from "./receipt-review";
import type { ReceiptExtraction } from "./receipt-ocr-types";

const DETECTED_TOTAL_CENTS = 75_868;
const DETECTED_SERVICE_CENTS = 8_787;

function extraction(): ReceiptExtraction {
  return {
    establishmentName: "MesaJusta",
    documentType: "receipt",
    currency: "BRL",
    receiptTotalCents: DETECTED_TOTAL_CENTS,
    subtotalCents: 67_081,
    serviceChargeCents: DETECTED_SERVICE_CENTS,
    discountCents: null,
    overallConfidence: 0.95,
    items: [
      {
        sourceText: "CONSUMO 670,81",
        name: "Consumo",
        quantity: 1,
        unitPriceCents: null,
        totalCents: 67_081,
        suggestedSplitMode: "shared",
        confidence: 0.95,
        needsReview: false,
        notes: null,
      },
    ],
    warnings: [],
  };
}

function state() {
  const detected = extraction();
  const mapping = mapReceiptExtractionToDraftItems(detected);
  const service = mapping.items.find(
    ({ kind }) => kind === "service_charge",
  );
  if (!service) throw new Error("SERVICE_FIXTURE_INVALID");
  return { detected, ...mapping, service };
}

function replaceItem(
  items: readonly DraftRoomItem[],
  id: string,
  patch: Partial<DraftRoomItem>,
): DraftRoomItem[] {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

describe("sincronização da taxa de serviço OCR", () => {
  it("1. taxa atual começa igual à detectada", () => {
    const current = state();
    expect(getCurrentServiceChargeCents(current.items)).toBe(
      DETECTED_SERVICE_CENTS,
    );
  });

  it("2. editar a taxa atualiza o resumo derivado", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      totalPrice: "87,28",
    });
    expect(getServiceChargeSummary(items, DETECTED_SERVICE_CENTS).currentCents)
      .toBe(8_728);
  });

  it("3. o valor original detectado permanece preservado", () => {
    const current = state();
    replaceItem(current.items, current.service.id, { totalPrice: "87,28" });
    expect(current.detected.serviceChargeCents).toBe(DETECTED_SERVICE_CENTS);
  });

  it("4. o resumo sinaliza a referência original quando os valores diferem", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      totalPrice: "87,28",
    });
    expect(getServiceChargeSummary(items, DETECTED_SERVICE_CENTS)).toEqual({
      currentCents: 8_728,
      detectedCents: DETECTED_SERVICE_CENTS,
      showDetectedReference: true,
    });
  });

  it("5. a referência auxiliar some quando o valor volta ao original", () => {
    const current = state();
    const summary = getServiceChargeSummary(
      replaceItem(current.items, current.service.id, {
        totalPrice: "87,87",
      }),
      DETECTED_SERVICE_CENTS,
    );
    expect(summary.showDetectedReference).toBe(false);
  });

  it("6. excluir a taxa resulta em valor atual zero", () => {
    const current = state();
    const next = excludeDraftFromReview(
      current.items,
      current.review,
      current.service.id,
    );
    expect(getCurrentServiceChargeCents(next.items)).toBe(0);
  });

  it("7. excluir a taxa recalcula a soma atual", () => {
    const current = state();
    const next = excludeDraftFromReview(
      current.items,
      current.review,
      current.service.id,
    );
    expect(calculateDraftTotal(next.items)).toBe(67_081);
  });

  it("8. excluir a taxa recalcula a diferença atual", () => {
    const current = state();
    const next = excludeDraftFromReview(
      current.items,
      current.review,
      current.service.id,
    );
    expect(
      reconcileReceiptDrafts(next.items, DETECTED_TOTAL_CENTS).differenceCents,
    ).toBe(DETECTED_SERVICE_CENTS);
  });

  it("9. incluir usa o valor atual mantido no item", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      totalPrice: "87,28",
    });
    confirmDraftReview(current.review, current.service.id);
    expect(getCurrentServiceChargeCents(items)).toBe(8_728);
  });

  it("10. restaurar o valor original atualiza o resumo", () => {
    const current = state();
    const edited = replaceItem(current.items, current.service.id, {
      totalPrice: "87,28",
    });
    const restored = replaceItem(
      edited,
      current.service.id,
      current.review.find(({ draftId }) => draftId === current.service.id)
        ?.originalDraft ?? current.service,
    );
    expect(getCurrentServiceChargeCents(restored)).toBe(
      DETECTED_SERVICE_CENTS,
    );
  });

  it("11. renomear a taxa não perde o metadado semântico", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      name: "Serviço opcional",
    });
    expect(items.find(({ id }) => id === current.service.id)?.kind).toBe(
      "service_charge",
    );
    expect(getCurrentServiceChargeCents(items)).toBe(DETECTED_SERVICE_CENTS);
  });

  it("12. item comum com o mesmo nome não vira taxa semanticamente", () => {
    const ordinary: DraftRoomItem = {
      id: "ordinary",
      name: "Taxa de serviço",
      splitMode: "shared",
      quantity: "1",
      unitPrice: "",
      totalPrice: "10,00",
    };
    expect(getCurrentServiceChargeCents([ordinary])).toBe(0);
  });

  it("13. duplicar transforma a cópia da taxa em item compartilhado comum", () => {
    const current = state();
    const duplicate = duplicateDraftItem(current.service, "copy");
    expect(duplicate.splitMode).toBe("shared");
    expect(duplicate.kind).toBeUndefined();
    expect(
      getCurrentServiceChargeCents([current.service, duplicate]),
    ).toBe(DETECTED_SERVICE_CENTS);
  });

  it("14. múltiplos itens marcados são somados deterministicamente", () => {
    const current = state();
    const second: DraftRoomItem = {
      ...current.service,
      id: "second-service",
      totalPrice: "0,13",
    };
    expect(
      getCurrentServiceChargeCents([second, current.service]),
    ).toBe(8_800);
  });

  it("15. a taxa não é somada duas vezes na reconciliação", () => {
    const current = state();
    expect(calculateDraftTotal(current.items)).toBe(DETECTED_TOTAL_CENTS);
    expect(
      reconcileReceiptDrafts(current.items, DETECTED_TOTAL_CENTS),
    ).toMatchObject({
      itemsTotalCents: DETECTED_TOTAL_CENTS,
      differenceCents: 0,
      reconciled: true,
    });
  });

  it("16. o metadado não é enviado no payload da RPC", () => {
    const current = state();
    const payload = validateDraftItems(current.items).items;
    expect(payload.at(-1)).not.toHaveProperty("kind");
    expect(payload.at(-1)).not.toHaveProperty("needsReview");
    expect(payload.at(-1)).not.toHaveProperty("originalExtraction");
  });

  it("17. os valores derivados permanecem centavos inteiros", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      splitMode: "unit",
      quantity: "3",
      unitPrice: "29,29",
    });
    const cents = getCurrentServiceChargeCents(items);
    expect(cents).toBe(8_787);
    expect(Number.isInteger(cents)).toBe(true);
  });

  it("18. zero é preservado corretamente", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      totalPrice: "0",
    });
    expect(getServiceChargeSummary(items, 0)).toEqual({
      currentCents: 0,
      detectedCents: 0,
      showDetectedReference: false,
    });
  });

  it("19. editar após revisar atualiza sem nova confirmação", () => {
    const current = state();
    const review = confirmDraftReview(current.review, current.service.id);
    const items = replaceItem(current.items, current.service.id, {
      totalPrice: "87,28",
    });
    expect(
      review.find(({ draftId }) => draftId === current.service.id)?.needsReview,
    ).toBe(false);
    expect(getCurrentServiceChargeCents(items)).toBe(8_728);
  });

  it("20. o total detectado permanece imutável após edição", () => {
    const current = state();
    const items = replaceItem(current.items, current.service.id, {
      totalPrice: "87,28",
    });
    expect(
      reconcileReceiptDrafts(items, current.detected.receiptTotalCents)
        .detectedTotalCents,
    ).toBe(DETECTED_TOTAL_CENTS);
    expect(current.detected.receiptTotalCents).toBe(DETECTED_TOTAL_CENTS);
  });
});
