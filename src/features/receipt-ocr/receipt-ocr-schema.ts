import { z } from "zod";

const nullableMoney = z.number().int().min(0).max(10_000_000).nullable();

export const receiptExtractionItemSchema = z
  .object({
    sourceText: z.string().max(160),
    name: z.string().min(1).max(80),
    quantity: z.number().int().min(1).max(99),
    unitPriceCents: z.number().int().min(1).max(10_000_000).nullable(),
    totalCents: z.number().int().min(1).max(10_000_000),
    suggestedSplitMode: z.enum(["unit", "shared"]),
    confidence: z.number().min(0).max(1),
    needsReview: z.boolean(),
    notes: z.string().max(240).nullable(),
  })
  .strict();

export const receiptExtractionSchema = z
  .object({
    establishmentName: z.string().max(80).nullable(),
    documentType: z.enum(["receipt", "order", "unknown"]),
    currency: z.enum(["BRL", "unknown"]),
    receiptTotalCents: nullableMoney,
    subtotalCents: nullableMoney,
    serviceChargeCents: nullableMoney,
    discountCents: nullableMoney,
    overallConfidence: z.number().min(0).max(1),
    items: z.array(receiptExtractionItemSchema).max(50),
    warnings: z.array(z.string().max(240)).max(20),
  })
  .strict();
