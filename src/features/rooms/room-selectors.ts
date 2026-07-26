import type {
  BillItem,
  DemoState,
  Participant,
  ParticipantColor,
} from "@/features/bill-demo/types";
import type { RoomSnapshot } from "./room-types";

const allowedColors: ParticipantColor[] = [
  "green",
  "orange",
  "pink",
  "blue",
  "purple",
  "yellow",
  "teal",
  "red",
];

function asParticipantColor(value: string): ParticipantColor {
  return allowedColors.includes(value as ParticipantColor)
    ? (value as ParticipantColor)
    : "green";
}

export function sortParticipants(
  participants: RoomSnapshot["participants"],
): RoomSnapshot["participants"] {
  return [...participants].sort(
    (left, right) =>
      left.joinedAt.localeCompare(right.joinedAt) ||
      left.id.localeCompare(right.id),
  );
}

export function toBillingProjection(snapshot: RoomSnapshot): {
  state: DemoState;
  items: BillItem[];
} {
  const orderedParticipants = sortParticipants(snapshot.participants).filter(
    (participant) => !participant.removedAt,
  );
  const participants: Participant[] = orderedParticipants.map((participant) => ({
    id: participant.id,
    name: participant.displayName,
    color: asParticipantColor(participant.avatarKey),
  }));

  const items: BillItem[] = [...snapshot.items]
    .sort((left, right) => left.position - right.position)
    .map((item) =>
      item.splitMode === "unit"
        ? {
            id: item.id,
            name: item.name,
            mode: "unit" as const,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents ?? 0,
          }
        : {
            id: item.id,
            name: item.name,
            mode: "shared" as const,
            totalPriceCents: item.totalCents,
          },
    );

  return {
    items,
    state: {
      participants,
      activeParticipantId: participants[0]?.id ?? "",
      unitAllocations: snapshot.allocations
        .filter(
          (allocation) =>
            allocation.quantity > 0 &&
            snapshot.items.some(
              (item) =>
                item.id === allocation.itemId && item.splitMode === "unit",
            ),
        )
        .map((allocation) => ({
          itemId: allocation.itemId,
          participantId: allocation.participantId,
          quantity: allocation.quantity,
        })),
      sharedAllocations: snapshot.items
        .filter((item) => item.splitMode === "shared")
        .flatMap((item) => {
          const participantIds = orderedParticipants
            .filter((participant) =>
              snapshot.allocations.some(
                (allocation) =>
                  allocation.itemId === item.id &&
                  allocation.participantId === participant.id &&
                  allocation.quantity === 1,
              ),
            )
            .map((participant) => participant.id);
          return participantIds.length
            ? [{ itemId: item.id, participantIds }]
            : [];
        }),
    },
  };
}

export function transformRoomSnapshot(
  roomRow: Record<string, unknown>,
  participantRows: Record<string, unknown>[],
  itemRows: Record<string, unknown>[],
  allocationRows: Record<string, unknown>[],
): RoomSnapshot {
  return {
    room: {
      id: String(roomRow.id),
      code: String(roomRow.code),
      hostUserId: String(roomRow.host_user_id),
      establishmentName:
        typeof roomRow.establishment_name === "string"
          ? roomRow.establishment_name
          : null,
      status: roomRow.status as RoomSnapshot["room"]["status"],
      totalCents: Number(roomRow.total_cents),
      createdAt: String(roomRow.created_at),
      updatedAt: String(roomRow.updated_at),
      expiresAt: String(roomRow.expires_at),
    },
    participants: participantRows.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      userId: String(row.user_id),
      displayName: String(row.display_name),
      avatarKey: asParticipantColor(String(row.avatar_key)),
      role: row.role as "host" | "guest",
      joinedAt: String(row.joined_at),
      removedAt: typeof row.removed_at === "string" ? row.removed_at : null,
    })),
    items: itemRows.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      name: String(row.name),
      splitMode: row.split_mode as "unit" | "shared",
      quantity: Number(row.quantity),
      unitPriceCents:
        typeof row.unit_price_cents === "number"
          ? row.unit_price_cents
          : null,
      totalCents: Number(row.total_cents),
      position: Number(row.position),
      createdAt: String(row.created_at),
    })),
    allocations: allocationRows.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      itemId: String(row.item_id),
      participantId: String(row.participant_id),
      quantity: Number(row.quantity),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    })),
  };
}
