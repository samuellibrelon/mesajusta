import {
  BILL_TOTAL_CENTS,
  MAX_PARTICIPANTS,
  billItems,
} from "./demo-data";
import { getDistributedTotal, getItemTotal } from "@/lib/billing/allocations";
import type {
  DemoState,
  Participant,
  ParticipantColor,
  SharedAllocation,
  UnitAllocation,
} from "./types";

const colors: ParticipantColor[] = [
  "green", "orange", "pink", "blue", "purple", "yellow", "teal", "red",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isValidDemoState(value: unknown): value is DemoState {
  if (!isRecord(value) || !Array.isArray(value.participants)) return false;
  if (
    value.participants.length < 1 ||
    value.participants.length > MAX_PARTICIPANTS ||
    typeof value.activeParticipantId !== "string" ||
    !Array.isArray(value.unitAllocations) ||
    !Array.isArray(value.sharedAllocations)
  ) {
    return false;
  }

  const participantsValid = value.participants.every(
    (participant) =>
      isRecord(participant) &&
      typeof participant.id === "string" &&
      typeof participant.name === "string" &&
      participant.name.trim().length > 0 &&
      colors.includes(participant.color as ParticipantColor),
  );
  if (!participantsValid) return false;
  const participants = value.participants as Participant[];

  const participantIds = new Set(
    participants.map((participant) => participant.id),
  );
  const names = participants.map((participant) =>
    participant.name.trim().toLocaleLowerCase("pt-BR"),
  );
  if (
    participantIds.size !== participants.length ||
    new Set(names).size !== names.length ||
    !participantIds.has(value.activeParticipantId)
  ) {
    return false;
  }

  const unitItems = new Map(
    billItems
      .filter((item) => item.mode === "unit")
      .map((item) => [item.id, item]),
  );
  const unitAllocationsValid = value.unitAllocations.every(
    (allocation) =>
      isRecord(allocation) &&
      typeof allocation.itemId === "string" &&
      typeof allocation.participantId === "string" &&
      participantIds.has(allocation.participantId) &&
      Number.isInteger(allocation.quantity) &&
      Number(allocation.quantity) > 0 &&
      unitItems.has(allocation.itemId),
  );
  if (!unitAllocationsValid) return false;
  const unitAllocations = value.unitAllocations as UnitAllocation[];

  const unitCountsValid = [...unitItems.values()].every((item) => {
    const assigned = unitAllocations
      .filter((allocation) => allocation.itemId === item.id)
      .reduce((total, allocation) => total + Number(allocation.quantity), 0);
    return assigned <= item.quantity;
  });
  if (!unitCountsValid) return false;

  const sharedItemIds = new Set(
    billItems.filter((item) => item.mode === "shared").map((item) => item.id),
  );
  const sharedValid = value.sharedAllocations.every(
    (allocation) =>
      isRecord(allocation) &&
      typeof allocation.itemId === "string" &&
      sharedItemIds.has(allocation.itemId) &&
      Array.isArray(allocation.participantIds) &&
      allocation.participantIds.length > 0 &&
      new Set(allocation.participantIds).size ===
        allocation.participantIds.length &&
      allocation.participantIds.every(
        (participantId) =>
          typeof participantId === "string" &&
          participantIds.has(participantId),
      ),
  );

  if (!sharedValid) return false;
  const sharedAllocations = value.sharedAllocations as SharedAllocation[];
  if (
    new Set(sharedAllocations.map((allocation) => allocation.itemId)).size !==
    sharedAllocations.length
  ) {
    return false;
  }
  const validatedState: DemoState = {
    participants,
    activeParticipantId: value.activeParticipantId,
    unitAllocations,
    sharedAllocations,
  };
  if (getDistributedTotal(validatedState, billItems) > BILL_TOTAL_CENTS) {
    return false;
  }
  return billItems.reduce((total, item) => total + getItemTotal(item), 0) === BILL_TOTAL_CENTS;
}

export function parseStoredDemoState(raw: string | null): DemoState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidDemoState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
