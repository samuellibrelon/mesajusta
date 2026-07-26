import type { DraftRoomItem } from "@/features/rooms/room-types";
import { calculateDraftTotal } from "@/features/rooms/room-validation";
import { itemNeedsReview } from "./receipt-ocr-validation";
import type {
  DraftReviewMeta,
  ReceiptDraftMapping,
  ReceiptExtraction,
  ReceiptExtractionItem,
  ReceiptReconciliation,
} from "./receipt-ocr-types";

function centsToInput(cents: number): string {
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, "0");
  return `${whole},${fraction}`;
}

function createDraftId(index: number): string {
  return `ocr-${index}-${crypto.randomUUID()}`;
}

function mapItem(
  item: ReceiptExtractionItem,
  index: number,
): { draft: DraftRoomItem; meta: DraftReviewMeta } {
  const forceShared = /\bcouvert\b/i.test(item.name);
  const splitMode =
    forceShared || item.suggestedSplitMode === "shared" ? "shared" : "unit";
  const draft: DraftRoomItem = {
    id: createDraftId(index),
    name: item.name,
    splitMode,
    quantity: splitMode === "unit" ? String(item.quantity) : "1",
    unitPrice:
      splitMode === "unit" && item.unitPriceCents !== null
        ? centsToInput(item.unitPriceCents)
        : "",
    totalPrice: splitMode === "shared" ? centsToInput(item.totalCents) : "",
  };
  const reasons: string[] = [];
  if (item.confidence < 0.8) reasons.push("Leitura com baixa confiança.");
  if (
    splitMode === "unit" &&
    item.unitPriceCents !== null &&
    item.quantity * item.unitPriceCents !== item.totalCents
  ) {
    reasons.push("Quantidade e preço unitário não conferem com o total da linha.");
  }
  if (item.notes) reasons.push(item.notes);

  return {
    draft,
    meta: {
      draftId: draft.id,
      sourceItem: item,
      needsReview: itemNeedsReview(item),
      reasons,
      originalDraft: { ...draft },
    },
  };
}

export function mapReceiptExtractionToDraftItems(
  extraction: ReceiptExtraction,
): ReceiptDraftMapping {
  const mapped = extraction.items.map(mapItem);
  const items = mapped.map(({ draft }) => draft);
  const review = mapped.map(({ meta }) => meta);
  const warnings = [...extraction.warnings];

  if ((extraction.serviceChargeCents ?? 0) > 0) {
    const serviceDraft: DraftRoomItem = {
      id: createDraftId(items.length),
      name: "Taxa de serviço",
      splitMode: "shared",
      quantity: "1",
      unitPrice: "",
      totalPrice: centsToInput(extraction.serviceChargeCents ?? 0),
      kind: "service_charge",
    };
    items.push(serviceDraft);
    review.push({
      draftId: serviceDraft.id,
      sourceItem: null,
      needsReview: true,
      reasons: ["Confirme se a taxa de serviço deve entrar na divisão."],
      originalDraft: { ...serviceDraft },
    });
  }

  if ((extraction.discountCents ?? 0) > 0) {
    warnings.push(
      "A comanda possui desconto. Revise os preços para que a soma final corresponda ao total.",
    );
  }

  return { items, review, warnings };
}

export function reconcileReceiptDrafts(
  items: readonly DraftRoomItem[],
  detectedTotalCents: number | null,
): ReceiptReconciliation {
  const itemsTotalCents = calculateDraftTotal(items);
  const differenceCents =
    detectedTotalCents === null ? null : detectedTotalCents - itemsTotalCents;
  return {
    itemsTotalCents,
    detectedTotalCents,
    differenceCents,
    reconciled: differenceCents === null ? null : differenceCents === 0,
  };
}
