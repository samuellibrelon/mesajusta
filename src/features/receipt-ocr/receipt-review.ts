import type { DraftRoomItem } from "@/features/rooms/room-types";
import { parseBrlToCents } from "@/lib/billing/currency";
import type {
  DraftReviewMeta,
  ReceiptReconciliation,
} from "./receipt-ocr-types";

function currentDraftItemTotalCents(item: DraftRoomItem): number {
  if (item.splitMode === "shared") {
    return parseBrlToCents(item.totalPrice) ?? 0;
  }

  const quantity = Number(item.quantity);
  const unitPriceCents = parseBrlToCents(item.unitPrice);
  if (
    !Number.isInteger(quantity) ||
    quantity < 0 ||
    unitPriceCents === null
  ) {
    return 0;
  }
  const totalCents = quantity * unitPriceCents;
  return Number.isSafeInteger(totalCents) ? totalCents : 0;
}

export function getCurrentServiceChargeCents(
  items: readonly DraftRoomItem[],
): number {
  return items
    .filter(({ kind }) => kind === "service_charge")
    .reduce((total, item) => total + currentDraftItemTotalCents(item), 0);
}

export function getServiceChargeSummary(
  items: readonly DraftRoomItem[],
  detectedCents: number | null,
): {
  currentCents: number;
  detectedCents: number;
  showDetectedReference: boolean;
} {
  const currentCents = getCurrentServiceChargeCents(items);
  const normalizedDetectedCents = detectedCents ?? 0;
  return {
    currentCents,
    detectedCents: normalizedDetectedCents,
    showDetectedReference: currentCents !== normalizedDetectedCents,
  };
}

export function pendingReviewCount(
  review: readonly DraftReviewMeta[],
  items: readonly DraftRoomItem[],
): number {
  const itemIds = new Set(items.map(({ id }) => id));
  return review.filter(
    ({ draftId, needsReview }) => needsReview && itemIds.has(draftId),
  ).length;
}

export function firstPendingReviewId(
  review: readonly DraftReviewMeta[],
  items: readonly DraftRoomItem[],
): string | null {
  const pendingIds = new Set(
    review
      .filter(({ needsReview }) => needsReview)
      .map(({ draftId }) => draftId),
  );
  return items.find(({ id }) => pendingIds.has(id))?.id ?? null;
}

export function confirmDraftReview(
  review: readonly DraftReviewMeta[],
  draftId: string,
): DraftReviewMeta[] {
  return review.map((entry) =>
    entry.draftId === draftId ? { ...entry, needsReview: false } : entry,
  );
}

export function excludeDraftFromReview(
  items: readonly DraftRoomItem[],
  review: readonly DraftReviewMeta[],
  draftId: string,
): { items: DraftRoomItem[]; review: DraftReviewMeta[] } {
  return {
    items: items.filter(({ id }) => id !== draftId),
    review: review.filter((entry) => entry.draftId !== draftId),
  };
}

/** Sem leitura (cadastro manual) ou sem total detectado, não há o que confirmar. */
export function hasUnacceptedDifference(
  reconciliation: ReceiptReconciliation | null,
  differenceAccepted: boolean,
): boolean {
  const differenceCents = reconciliation?.differenceCents ?? null;
  return differenceCents !== null && differenceCents !== 0 && !differenceAccepted;
}

export function canSubmitReviewedDraft(input: {
  fieldsValid: boolean;
  review: readonly DraftReviewMeta[];
  items: readonly DraftRoomItem[];
  reconciliation: ReceiptReconciliation | null;
  differenceAccepted: boolean;
}): boolean {
  if (!input.fieldsValid) return false;
  if (pendingReviewCount(input.review, input.items) > 0) return false;
  return !hasUnacceptedDifference(
    input.reconciliation,
    input.differenceAccepted,
  );
}

interface ReviewFocusTarget {
  scrollIntoView(options?: ScrollIntoViewOptions): void;
  focus(): void;
}

interface ReviewFocusDocument {
  getElementById(id: string): ReviewFocusTarget | null;
}

export function focusPendingReviewElement(
  draftId: string,
  documentLike: ReviewFocusDocument,
  reducedMotion: boolean,
): boolean {
  const target = documentLike.getElementById(`review-item-${draftId}`);
  if (!target) return false;
  target.scrollIntoView({
    behavior: reducedMotion ? "auto" : "smooth",
    block: "center",
  });
  target.focus();
  return true;
}
