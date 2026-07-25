import type { BillItem, DemoState, ParticipantColor } from "./types";

export const MAX_PARTICIPANTS = 8;
export const STORAGE_KEY = "mesajusta:demo:v1";
export const BILL_TOTAL_CENTS = 14800;

export const participantColors: ParticipantColor[] = [
  "green",
  "orange",
  "pink",
  "blue",
  "purple",
  "yellow",
  "teal",
  "red",
];

export const billItems: BillItem[] = [
  {
    id: "burger",
    name: "Burger da casa",
    mode: "unit",
    quantity: 2,
    unitPriceCents: 3400,
  },
  {
    id: "fries",
    name: "Batata com cheddar",
    mode: "shared",
    totalPriceCents: 3200,
  },
  {
    id: "drink",
    name: "Bebida",
    mode: "unit",
    quantity: 4,
    unitPriceCents: 1200,
  },
];

export const initialDemoState: DemoState = {
  participants: [
    { id: "luiza", name: "Luiza", color: "green" },
    { id: "caio", name: "Caio", color: "orange" },
    { id: "bia", name: "Bia", color: "pink" },
    { id: "ravi", name: "Ravi", color: "blue" },
  ],
  activeParticipantId: "luiza",
  unitAllocations: [
    { itemId: "burger", participantId: "luiza", quantity: 1 },
    { itemId: "burger", participantId: "caio", quantity: 1 },
    { itemId: "drink", participantId: "luiza", quantity: 1 },
    { itemId: "drink", participantId: "caio", quantity: 1 },
    { itemId: "drink", participantId: "bia", quantity: 1 },
    { itemId: "drink", participantId: "ravi", quantity: 1 },
  ],
  sharedAllocations: [],
};
