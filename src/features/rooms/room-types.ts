import type { ParticipantColor } from "@/features/bill-demo/types";

export type RoomStatus = "open" | "locked" | "closed";
export type RoomRole = "host" | "guest";
export type SplitMode = "unit" | "shared";
export type ConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "degraded"
  | "error";

export interface Room {
  id: string;
  code: string;
  hostUserId: string;
  establishmentName: string | null;
  status: RoomStatus;
  totalCents: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface RoomParticipant {
  id: string;
  roomId: string;
  userId: string;
  displayName: string;
  avatarKey: ParticipantColor;
  role: RoomRole;
  joinedAt: string;
  removedAt: string | null;
}

export interface RoomBillItem {
  id: string;
  roomId: string;
  name: string;
  splitMode: SplitMode;
  quantity: number;
  unitPriceCents: number | null;
  totalCents: number;
  position: number;
  createdAt: string;
}

export interface RoomAllocation {
  id: string;
  roomId: string;
  itemId: string;
  participantId: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoomSnapshot {
  room: Room;
  participants: RoomParticipant[];
  items: RoomBillItem[];
  allocations: RoomAllocation[];
}

export interface RoomItemInput {
  name: string;
  split_mode: SplitMode;
  quantity: number;
  unit_price_cents: number | null;
  total_cents: number;
}

export interface DraftRoomItem {
  id: string;
  name: string;
  splitMode: SplitMode;
  quantity: string;
  unitPrice: string;
  totalPrice: string;
  /**
   * Metadado exclusivo do editor. A validação converte o rascunho para
   * RoomItemInput e não inclui esta propriedade no payload da RPC.
   */
  kind?: "service_charge";
}

export interface RoomCreationResult {
  room_id: string;
  code: string;
  participant_id: string;
}

export interface JoinRoomResult {
  room_id: string;
  code: string;
  participant_id: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  items: RoomItemInput[];
}
