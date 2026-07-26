import { receiptExtractionSchema } from "./receipt-ocr-schema";
import type {
  ReceiptConfidenceLabel,
  ReceiptExtraction,
  ReceiptExtractionItem,
} from "./receipt-ocr-types";

export function normalizeReceiptText(value: string, maxLength: number): string {
  return value.trim().replace(/\s+/g, " ").slice(0, maxLength);
}

export function itemNeedsReview(
  item: ReceiptExtractionItem,
  currency: ReceiptExtraction["currency"] = "BRL",
): boolean {
  const inconsistentUnit =
    item.suggestedSplitMode === "unit" &&
    item.unitPriceCents !== null &&
    item.quantity * item.unitPriceCents !== item.totalCents;

  return (
    item.needsReview ||
    item.confidence < 0.8 ||
    !normalizeReceiptText(item.name, 80) ||
    inconsistentUnit ||
    Boolean(item.notes) ||
    currency !== "BRL"
  );
}

export function confidenceLabel(
  confidence: number,
  needsReview = false,
): ReceiptConfidenceLabel {
  if (confidence < 0.55) return "Leitura incerta";
  if (confidence < 0.8 || needsReview) return "Revisar";
  return "Boa leitura";
}

export function validateAndNormalizeExtraction(
  input: unknown,
): ReceiptExtraction {
  const parsed = receiptExtractionSchema.parse(input);
  const items = parsed.items
    .map((item) => {
      const normalized: ReceiptExtractionItem = {
        ...item,
        sourceText: normalizeReceiptText(item.sourceText, 160),
        name: normalizeReceiptText(item.name, 80),
        notes: item.notes ? normalizeReceiptText(item.notes, 240) : null,
      };
      return {
        ...normalized,
        needsReview: itemNeedsReview(normalized, parsed.currency),
      };
    })
    .filter(
      (item) =>
        item.name.length > 0 &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1 &&
        item.quantity <= 99 &&
        Number.isInteger(item.totalCents) &&
        item.totalCents > 0,
    );

  if (items.length === 0) {
    throw new Error("NO_ITEMS_DETECTED");
  }

  return {
    ...parsed,
    establishmentName: parsed.establishmentName
      ? normalizeReceiptText(parsed.establishmentName, 80)
      : null,
    items,
    warnings: parsed.warnings.map((warning) =>
      normalizeReceiptText(warning, 240),
    ),
  };
}
