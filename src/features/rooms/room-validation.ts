import { MAX_MONEY_CENTS, parseBrlToCents } from "@/lib/billing/currency";
import type {
  DraftRoomItem,
  RoomItemInput,
  ValidationResult,
} from "./room-types";

export const MAX_PARTICIPANTS = 8;
export const MAX_ITEMS = 50;

export function normalizeDisplayName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function validateDisplayName(value: string): string | null {
  const normalized = normalizeDisplayName(value);
  if (!normalized) return "Informe seu nome ou apelido.";
  if (normalized.length > 30) return "Use no máximo 30 caracteres.";
  return null;
}

export function createDraftItem(index = 0): DraftRoomItem {
  return {
    id: `item-${Date.now()}-${index}`,
    name: "",
    splitMode: "unit",
    quantity: "1",
    unitPrice: "",
    totalPrice: "",
  };
}

export function validateDraftItems(
  drafts: readonly DraftRoomItem[],
): ValidationResult {
  const errors: Record<string, string> = {};
  const items: RoomItemInput[] = [];

  if (drafts.length < 1) errors.items = "Adicione pelo menos um item.";
  if (drafts.length > MAX_ITEMS) errors.items = "A conta aceita até 50 itens.";

  drafts.forEach((draft, index) => {
    const prefix = `item-${index}`;
    const name = draft.name.trim().replace(/\s+/g, " ");
    if (!name) errors[`${prefix}-name`] = "Informe o nome do item.";
    if (name.length > 80) {
      errors[`${prefix}-name`] = "Use no máximo 80 caracteres.";
    }

    if (draft.splitMode === "unit") {
      const quantity = Number(draft.quantity);
      const unitPriceCents = parseBrlToCents(draft.unitPrice);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        errors[`${prefix}-quantity`] = "Use uma quantidade entre 1 e 99.";
      }
      if (unitPriceCents === null || unitPriceCents <= 0) {
        errors[`${prefix}-price`] = "Informe um preço unitário válido.";
      }
      if (
        Number.isInteger(quantity) &&
        unitPriceCents !== null &&
        quantity * unitPriceCents > MAX_MONEY_CENTS
      ) {
        errors[`${prefix}-price`] = "O total do item excede o limite permitido.";
      }
      if (
        name &&
        Number.isInteger(quantity) &&
        unitPriceCents !== null &&
        !errors[`${prefix}-quantity`] &&
        !errors[`${prefix}-price`]
      ) {
        items.push({
          name,
          split_mode: "unit",
          quantity,
          unit_price_cents: unitPriceCents,
          total_cents: quantity * unitPriceCents,
        });
      }
    } else {
      const totalCents = parseBrlToCents(draft.totalPrice);
      if (totalCents === null || totalCents <= 0) {
        errors[`${prefix}-price`] = "Informe um valor total válido.";
      }
      if (name && totalCents !== null && !errors[`${prefix}-price`]) {
        items.push({
          name,
          split_mode: "shared",
          quantity: 1,
          unit_price_cents: null,
          total_cents: totalCents,
        });
      }
    }
  });

  const total = items.reduce((sum, item) => sum + item.total_cents, 0);
  if (total > MAX_MONEY_CENTS) {
    errors.total = "O total da conta excede R$ 100.000,00.";
  }

  return {
    valid: Object.keys(errors).length === 0 && items.length === drafts.length,
    errors,
    items,
  };
}

export function calculateDraftTotal(drafts: readonly DraftRoomItem[]): number {
  return validateDraftItems(drafts).items.reduce(
    (total, item) => total + item.total_cents,
    0,
  );
}
