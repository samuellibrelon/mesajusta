export type ParticipantColor =
  | "green"
  | "orange"
  | "pink"
  | "blue"
  | "purple"
  | "yellow"
  | "teal"
  | "red";

export interface Participant {
  id: string;
  name: string;
  color: ParticipantColor;
}

interface BillItemBase {
  id: string;
  name: string;
}

export interface UnitBillItem extends BillItemBase {
  mode: "unit";
  quantity: number;
  unitPriceCents: number;
}

export interface SharedBillItem extends BillItemBase {
  mode: "shared";
  totalPriceCents: number;
}

export type BillItem = UnitBillItem | SharedBillItem;

export interface UnitAllocation {
  itemId: string;
  participantId: string;
  quantity: number;
}

export interface SharedAllocation {
  itemId: string;
  participantIds: string[];
}

export interface DemoState {
  participants: Participant[];
  activeParticipantId: string;
  unitAllocations: UnitAllocation[];
  sharedAllocations: SharedAllocation[];
}

export interface ParticipantLineItem {
  itemId: string;
  label: string;
  detail: string;
  subtotalCents: number;
}

export type DemoAction =
  | { type: "select-participant"; participantId: string }
  | { type: "add-participant"; participant: Participant }
  | { type: "remove-participant"; participantId: string }
  | { type: "change-unit"; itemId: string; participantId: string; delta: -1 | 1 }
  | { type: "toggle-shared"; itemId: string; participantId: string }
  | { type: "restore"; state: DemoState }
  | { type: "reset" };
