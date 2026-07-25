import type {
  BillItem,
  DemoState,
  ParticipantLineItem,
  SharedBillItem,
  UnitAllocation,
  UnitBillItem,
} from "@/features/bill-demo/types";

export function splitAmountEvenly(
  totalCents: number,
  participantIds: readonly string[],
): Record<string, number> {
  if (participantIds.length === 0) return {};

  const baseShare = Math.floor(totalCents / participantIds.length);
  const remainder = totalCents % participantIds.length;

  return Object.fromEntries(
    participantIds.map((participantId, index) => [
      participantId,
      baseShare + (index < remainder ? 1 : 0),
    ]),
  );
}

export function getUnitQuantity(
  allocations: readonly UnitAllocation[],
  itemId: string,
  participantId: string,
): number {
  return (
    allocations.find(
      (allocation) =>
        allocation.itemId === itemId &&
        allocation.participantId === participantId,
    )?.quantity ?? 0
  );
}

export function getAssignedUnitCount(
  allocations: readonly UnitAllocation[],
  itemId: string,
): number {
  return allocations
    .filter((allocation) => allocation.itemId === itemId)
    .reduce((total, allocation) => total + allocation.quantity, 0);
}

export function changeUnitAllocation(
  allocations: readonly UnitAllocation[],
  item: UnitBillItem,
  participantId: string,
  delta: -1 | 1,
): UnitAllocation[] {
  const current = getUnitQuantity(allocations, item.id, participantId);
  const assigned = getAssignedUnitCount(allocations, item.id);
  const next = current + delta;

  if (next < 0 || (delta > 0 && assigned >= item.quantity)) {
    return [...allocations];
  }

  const otherAllocations = allocations.filter(
    (allocation) =>
      !(
        allocation.itemId === item.id &&
        allocation.participantId === participantId
      ),
  );

  return next === 0
    ? otherAllocations
    : [
        ...otherAllocations,
        { itemId: item.id, participantId, quantity: next },
      ];
}

export function getParticipantLineItems(
  state: DemoState,
  items: readonly BillItem[],
  participantId: string,
): ParticipantLineItem[] {
  return items.flatMap((item) => {
    if (item.mode === "unit") {
      const quantity = getUnitQuantity(
        state.unitAllocations,
        item.id,
        participantId,
      );
      return quantity > 0
        ? [
            {
              itemId: item.id,
              label: item.name,
              detail: `${quantity} ${quantity === 1 ? "unidade" : "unidades"}`,
              subtotalCents: quantity * item.unitPriceCents,
            },
          ]
        : [];
    }

    const selectedIds =
      state.sharedAllocations.find((allocation) => allocation.itemId === item.id)
        ?.participantIds ?? [];
    const shares = splitAmountEvenly(item.totalPriceCents, selectedIds);
    const subtotalCents = shares[participantId];

    return subtotalCents === undefined
      ? []
      : [
          {
            itemId: item.id,
            label: item.name,
            detail: `1/${selectedIds.length} compartilhado`,
            subtotalCents,
          },
        ];
  });
}

export function getParticipantTotal(
  state: DemoState,
  items: readonly BillItem[],
  participantId: string,
): number {
  return getParticipantLineItems(state, items, participantId).reduce(
    (total, line) => total + line.subtotalCents,
    0,
  );
}

function getDistributedForItem(state: DemoState, item: BillItem): number {
  if (item.mode === "unit") {
    return (
      getAssignedUnitCount(state.unitAllocations, item.id) * item.unitPriceCents
    );
  }

  const selectedIds =
    state.sharedAllocations.find((allocation) => allocation.itemId === item.id)
      ?.participantIds ?? [];
  return selectedIds.length > 0 ? item.totalPriceCents : 0;
}

export function getDistributedTotal(
  state: DemoState,
  items: readonly BillItem[],
): number {
  return items.reduce(
    (total, item) => total + getDistributedForItem(state, item),
    0,
  );
}

export function getPendingTotal(
  state: DemoState,
  items: readonly BillItem[],
  billTotalCents: number,
): number {
  return Math.max(0, billTotalCents - getDistributedTotal(state, items));
}

export function getPendingItemLabels(
  state: DemoState,
  items: readonly BillItem[],
): string[] {
  return items.flatMap((item) => {
    if (item.mode === "unit") {
      const remaining =
        item.quantity - getAssignedUnitCount(state.unitAllocations, item.id);
      return remaining > 0
        ? [`${item.name}: ${remaining} ${remaining === 1 ? "unidade" : "unidades"}`]
        : [];
    }

    const hasAllocation = state.sharedAllocations.some(
      (allocation) =>
        allocation.itemId === item.id && allocation.participantIds.length > 0,
    );
    return hasAllocation ? [] : [item.name];
  });
}

export function removeParticipantAllocations(
  state: DemoState,
  participantId: string,
): Pick<DemoState, "unitAllocations" | "sharedAllocations"> {
  return {
    unitAllocations: state.unitAllocations.filter(
      (allocation) => allocation.participantId !== participantId,
    ),
    sharedAllocations: state.sharedAllocations
      .map((allocation) => ({
        ...allocation,
        participantIds: allocation.participantIds.filter(
          (id) => id !== participantId,
        ),
      }))
      .filter((allocation) => allocation.participantIds.length > 0),
  };
}

export function getItemTotal(item: BillItem): number {
  return item.mode === "unit"
    ? item.quantity * item.unitPriceCents
    : item.totalPriceCents;
}

export function isSharedItem(item: BillItem): item is SharedBillItem {
  return item.mode === "shared";
}
