import { describe, expect, it } from "vitest";
import simpleFixture from "./__fixtures__/simple-receipt.json";
import {
  mapReceiptExtractionToDraftItems,
  reconcileReceiptDrafts,
} from "./receipt-draft-mapper";
import { receiptExtractionSchema } from "./receipt-ocr-schema";
import {
  confidenceLabel,
  itemNeedsReview,
  normalizeReceiptText,
  validateAndNormalizeExtraction,
} from "./receipt-ocr-validation";
import type { ReceiptExtraction } from "./receipt-ocr-types";
import { parseOpenAiOcrConfig } from "@/lib/ai/openai-config-values";

function fixture(): ReceiptExtraction {
  return validateAndNormalizeExtraction(simpleFixture);
}

describe("normalização e schema da extração", () => {
  it("normaliza nomes e espaços", () => {
    expect(normalizeReceiptText("  Burger   da casa  ", 80)).toBe(
      "Burger da casa",
    );
  });

  it("valida centavos inteiros e positivos", () => {
    const invalid = {
      ...simpleFixture,
      items: [{ ...simpleFixture.items[0], totalCents: 12.5 }],
    };
    expect(receiptExtractionSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejeita resposta com zero itens na validação adicional", () => {
    expect(() =>
      validateAndNormalizeExtraction({ ...simpleFixture, items: [] }),
    ).toThrow("NO_ITEMS_DETECTED");
  });

  it("rejeita resposta com mais de 50 itens", () => {
    const items = Array.from({ length: 51 }, () => simpleFixture.items[0]);
    expect(receiptExtractionSchema.safeParse({ ...simpleFixture, items }).success)
      .toBe(false);
  });

  it("classifica item unitário inconsistente para revisão", () => {
    const item = {
      ...fixture().items[0],
      unitPriceCents: 3000,
      totalCents: 6800,
      needsReview: false,
    };
    expect(itemNeedsReview(item)).toBe(true);
    expect(confidenceLabel(item.confidence, true)).toBe("Revisar");
  });
});

describe("mapeamento para o editor atual", () => {
  it("converte extração em DraftRoomItem unitário", () => {
    const mapping = mapReceiptExtractionToDraftItems(fixture());
    expect(mapping.items[0]).toMatchObject({
      name: "Burger",
      splitMode: "unit",
      quantity: "2",
      unitPrice: "34,00",
    });
  });

  it("transforma taxa de serviço em item compartilhado", () => {
    const extraction = {
      ...fixture(),
      serviceChargeCents: 680,
    };
    const mapping = mapReceiptExtractionToDraftItems(extraction);
    expect(mapping.items.at(-1)).toMatchObject({
      name: "Taxa de serviço",
      splitMode: "shared",
      totalPrice: "6,80",
      kind: "service_charge",
    });
  });

  it("não transforma desconto em item negativo", () => {
    const extraction = {
      ...fixture(),
      discountCents: 500,
    };
    const mapping = mapReceiptExtractionToDraftItems(extraction);
    expect(mapping.items.every((item) => !item.name.includes("Desconto"))).toBe(
      true,
    );
    expect(mapping.warnings.join(" ")).toContain("possui desconto");
  });

  it("calcula soma e diferença usando centavos inteiros", () => {
    const mapping = mapReceiptExtractionToDraftItems(fixture());
    expect(reconcileReceiptDrafts(mapping.items, 6800)).toMatchObject({
      itemsTotalCents: 6800,
      differenceCents: 0,
      reconciled: true,
    });
    expect(reconcileReceiptDrafts(mapping.items, 7000).differenceCents).toBe(
      200,
    );
  });
});

describe("configuração segura", () => {
  it("fica desabilitada e não quebra sem chave", () => {
    expect(parseOpenAiOcrConfig({})).toEqual({
      enabled: false,
      apiKey: "",
      standardModel: "gpt-4o-mini",
      fallbackModel: "",
      safetySalt: "",
    });
  });

  it("não descarta false nem valores zero do schema", () => {
    const value = {
      ...simpleFixture,
      serviceChargeCents: 0,
      discountCents: 0,
      items: [
        {
          ...simpleFixture.items[0],
          needsReview: false,
          notes: null,
        },
      ],
    };
    const parsed = receiptExtractionSchema.parse(value);
    expect(parsed.serviceChargeCents).toBe(0);
    expect(parsed.items[0].needsReview).toBe(false);
  });
});
