import { describe, expect, it } from "vitest";
import { getDistributedTotal, getParticipantTotal } from "@/lib/billing/allocations";
import { parseBrlToCents } from "@/lib/billing/currency";
import {
  formatRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
} from "@/lib/room-code";
import { toBillingProjection, transformRoomSnapshot } from "./room-selectors";
import {
  MAX_PARTICIPANTS,
  calculateDraftTotal,
  combineSimpleDuplicateDrafts,
  normalizeDisplayName,
  validateDisplayName,
  validateDraftItems,
} from "./room-validation";

describe("código da mesa", () => {
  it("normaliza espaços, hífen e caixa", () => {
    expect(normalizeRoomCode(" abcd-7k9m ")).toBe("ABCD7K9M");
    expect(isValidRoomCode("ABCD7K9M")).toBe(true);
    expect(isValidRoomCode("ABCD1K9M")).toBe(false);
  });

  it("formata o código visualmente com hífen", () => {
    expect(formatRoomCode("abcd7k9m")).toBe("ABCD-7K9M");
  });
});

describe("validação de entrada", () => {
  it("normaliza e valida o nome da participação", () => {
    expect(normalizeDisplayName("  Maria   Clara ")).toBe("Maria Clara");
    expect(validateDisplayName("   ")).toBe("Informe seu nome ou apelido.");
    expect(validateDisplayName("A".repeat(31))).toBe(
      "Use no máximo 30 caracteres.",
    );
    expect(validateDisplayName("Ravi")).toBeNull();
  });

  it("converte entradas brasileiras em centavos sem ponto flutuante", () => {
    expect(parseBrlToCents("12")).toBe(1200);
    expect(parseBrlToCents("12,5")).toBe(1250);
    expect(parseBrlToCents("12,50")).toBe(1250);
    expect(parseBrlToCents("R$ 12,50")).toBe(1250);
    expect(parseBrlToCents("1.234,56")).toBe(123456);
    expect(parseBrlToCents("-1")).toBeNull();
    expect(parseBrlToCents("12,999")).toBeNull();
  });

  it("valida itens unitários e compartilhados e calcula o total", () => {
    const drafts = [
      {
        id: "burger",
        name: "Burger da casa",
        splitMode: "unit" as const,
        quantity: "2",
        unitPrice: "34,00",
        totalPrice: "",
      },
      {
        id: "fries",
        name: "Batata com cheddar",
        splitMode: "shared" as const,
        quantity: "1",
        unitPrice: "",
        totalPrice: "32",
      },
    ];

    const result = validateDraftItems(drafts);
    expect(result.valid).toBe(true);
    expect(result.items).toEqual([
      {
        name: "Burger da casa",
        split_mode: "unit",
        quantity: 2,
        unit_price_cents: 3400,
        total_cents: 6800,
      },
      {
        name: "Batata com cheddar",
        split_mode: "shared",
        quantity: 1,
        unit_price_cents: null,
        total_cents: 3200,
      },
    ]);
    expect(calculateDraftTotal(drafts)).toBe(10000);
  });

  it("expõe o limite de oito participantes", () => {
    expect(MAX_PARTICIPANTS).toBe(8);
  });

  it("combina linhas duplicadas simples sem usar ponto flutuante", () => {
    const result = combineSimpleDuplicateDrafts([
      {
        id: "a",
        name: "Bebida",
        splitMode: "unit",
        quantity: "1",
        unitPrice: "12,00",
        totalPrice: "",
      },
      {
        id: "b",
        name: " bebida ",
        splitMode: "unit",
        quantity: "2",
        unitPrice: "12,00",
        totalPrice: "",
      },
    ]);
    expect(result.combined).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].quantity).toBe("3");
  });
});

describe("snapshot colaborativo", () => {
  it("transforma linhas do Supabase e preserva a ordem financeira estável", () => {
    const snapshot = transformRoomSnapshot(
      {
        id: "room-1",
        code: "ABCD7K9M",
        host_user_id: "user-1",
        establishment_name: "Bar da Praça",
        status: "open",
        total_cents: 10000,
        created_at: "2026-01-01T12:00:00.000Z",
        updated_at: "2026-01-01T12:00:00.000Z",
        expires_at: "2026-01-02T12:00:00.000Z",
      },
      [
        {
          id: "participant-2",
          room_id: "room-1",
          user_id: "user-2",
          display_name: "Bia",
          avatar_key: "blue",
          role: "guest",
          joined_at: "2026-01-01T12:01:00.000Z",
          removed_at: null,
        },
        {
          id: "participant-1",
          room_id: "room-1",
          user_id: "user-1",
          display_name: "Luiza",
          avatar_key: "green",
          role: "host",
          joined_at: "2026-01-01T12:00:00.000Z",
          removed_at: null,
        },
      ],
      [
        {
          id: "item-unit",
          room_id: "room-1",
          name: "Burger",
          split_mode: "unit",
          quantity: 2,
          unit_price_cents: 3400,
          total_cents: 6800,
          position: 0,
          created_at: "2026-01-01T12:00:00.000Z",
        },
        {
          id: "item-shared",
          room_id: "room-1",
          name: "Batata",
          split_mode: "shared",
          quantity: 1,
          unit_price_cents: null,
          total_cents: 3200,
          position: 1,
          created_at: "2026-01-01T12:00:00.000Z",
        },
      ],
      [
        {
          id: "allocation-1",
          room_id: "room-1",
          item_id: "item-unit",
          participant_id: "participant-1",
          quantity: 2,
          created_at: "2026-01-01T12:00:00.000Z",
          updated_at: "2026-01-01T12:00:00.000Z",
        },
        {
          id: "allocation-2",
          room_id: "room-1",
          item_id: "item-shared",
          participant_id: "participant-1",
          quantity: 1,
          created_at: "2026-01-01T12:00:00.000Z",
          updated_at: "2026-01-01T12:00:00.000Z",
        },
        {
          id: "allocation-3",
          room_id: "room-1",
          item_id: "item-shared",
          participant_id: "participant-2",
          quantity: 1,
          created_at: "2026-01-01T12:00:00.000Z",
          updated_at: "2026-01-01T12:00:00.000Z",
        },
      ],
    );

    const projection = toBillingProjection(snapshot);
    expect(projection.state.participants.map(({ name }) => name)).toEqual([
      "Luiza",
      "Bia",
    ]);
    expect(projection.state.sharedAllocations[0].participantIds).toEqual([
      "participant-1",
      "participant-2",
    ]);
    expect(getParticipantTotal(projection.state, projection.items, "participant-1")).toBe(
      8400,
    );
    expect(getDistributedTotal(projection.state, projection.items)).toBe(10000);
  });
});
