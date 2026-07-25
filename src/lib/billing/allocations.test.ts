import { describe, expect, it } from "vitest";
import {
  BILL_TOTAL_CENTS,
  billItems,
  initialDemoState,
} from "@/features/bill-demo/demo-data";
import type { DemoState, UnitBillItem } from "@/features/bill-demo/types";
import {
  changeUnitAllocation,
  getDistributedTotal,
  getParticipantTotal,
  getPendingTotal,
  getUnitQuantity,
  removeParticipantAllocations,
  splitAmountEvenly,
} from "./allocations";
import { formatCurrency } from "./currency";

const emptyState: DemoState = {
  ...initialDemoState,
  unitAllocations: [],
  sharedAllocations: [],
};

const burger = billItems.find(
  (item): item is UnitBillItem => item.id === "burger" && item.mode === "unit",
);

if (!burger) {
  throw new Error("Item de teste Burger da casa não encontrado.");
}

describe("formatação monetária", () => {
  it("formata centavos como BRL em pt-BR", () => {
    expect(formatCurrency(3400)).toBe("R$ 34,00");
    expect(formatCurrency(14800)).toBe("R$ 148,00");
  });
});

describe("alocações por unidade", () => {
  const stateWithUnits: DemoState = {
    ...emptyState,
    unitAllocations: [
      { itemId: "burger", participantId: "luiza", quantity: 1 },
      { itemId: "drink", participantId: "luiza", quantity: 2 },
    ],
  };

  it("soma as alocações por unidade", () => {
    expect(getUnitQuantity(stateWithUnits.unitAllocations, "drink", "luiza")).toBe(
      2,
    );
  });

  it("calcula o total individual", () => {
    expect(getParticipantTotal(stateWithUnits, billItems, "luiza")).toBe(5800);
  });

  it("não permite ultrapassar a quantidade da comanda", () => {
    const allocations = [
      { itemId: "burger", participantId: "luiza", quantity: 2 },
    ];
    const result = changeUnitAllocation(allocations, burger, "caio", 1);

    expect(result).toEqual(allocations);
    expect(getUnitQuantity(result, "burger", "caio")).toBe(0);
  });
});

describe("divisão de item compartilhado", () => {
  it("divide R$ 32,00 igualmente entre duas pessoas", () => {
    expect(splitAmountEvenly(3200, ["luiza", "caio"])).toEqual({
      luiza: 1600,
      caio: 1600,
    });
  });

  it("divide R$ 32,00 entre três pessoas sem perder centavos", () => {
    const shares = splitAmountEvenly(3200, ["luiza", "caio", "bia"]);

    expect(shares).toEqual({ luiza: 1067, caio: 1067, bia: 1066 });
    expect(Object.values(shares).reduce((sum, value) => sum + value, 0)).toBe(
      3200,
    );
  });

  it("distribui os centavos restantes na ordem selecionada", () => {
    expect(splitAmountEvenly(3200, ["bia", "luiza", "caio"])).toEqual({
      bia: 1067,
      luiza: 1067,
      caio: 1066,
    });
  });
});

describe("reconciliação", () => {
  it("calcula o total distribuído", () => {
    expect(getDistributedTotal(initialDemoState, billItems)).toBe(11600);
  });

  it("calcula o valor pendente", () => {
    expect(
      getPendingTotal(initialDemoState, billItems, BILL_TOTAL_CENTS),
    ).toBe(3200);
  });

  it("remove todas as alocações de um participante", () => {
    const withShared: DemoState = {
      ...initialDemoState,
      sharedAllocations: [
        { itemId: "fries", participantIds: ["luiza", "caio", "bia"] },
      ],
    };
    const result = removeParticipantAllocations(withShared, "luiza");

    expect(
      result.unitAllocations.some(
        (allocation) => allocation.participantId === "luiza",
      ),
    ).toBe(false);
    expect(result.sharedAllocations[0].participantIds).toEqual(["caio", "bia"]);
  });

  it("reconcilia exatamente a conta em 14800 centavos", () => {
    const completeState: DemoState = {
      ...initialDemoState,
      sharedAllocations: [
        {
          itemId: "fries",
          participantIds: ["luiza", "caio", "bia"],
        },
      ],
    };

    const distributed = getDistributedTotal(completeState, billItems);
    const individualSum = completeState.participants.reduce(
      (total, participant) =>
        total + getParticipantTotal(completeState, billItems, participant.id),
      0,
    );

    expect(distributed).toBe(BILL_TOTAL_CENTS);
    expect(individualSum).toBe(BILL_TOTAL_CENTS);
    expect(getPendingTotal(completeState, billItems, BILL_TOTAL_CENTS)).toBe(0);
  });
});
