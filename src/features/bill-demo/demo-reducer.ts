import { billItems, initialDemoState } from "./demo-data";
import {
  changeUnitAllocation,
  removeParticipantAllocations,
} from "@/lib/billing/allocations";
import type { DemoAction, DemoState, UnitBillItem } from "./types";

export function demoReducer(
  state: DemoState,
  action: DemoAction,
): DemoState {
  switch (action.type) {
    case "select-participant":
      return state.participants.some(
        (participant) => participant.id === action.participantId,
      )
        ? { ...state, activeParticipantId: action.participantId }
        : state;
    case "add-participant":
      return {
        ...state,
        participants: [...state.participants, action.participant],
        activeParticipantId: action.participant.id,
      };
    case "remove-participant": {
      if (state.participants.length <= 1) return state;
      const participants = state.participants.filter(
        (participant) => participant.id !== action.participantId,
      );
      const cleaned = removeParticipantAllocations(state, action.participantId);
      return {
        ...state,
        ...cleaned,
        participants,
        activeParticipantId:
          state.activeParticipantId === action.participantId
            ? participants[0].id
            : state.activeParticipantId,
      };
    }
    case "change-unit": {
      const item = billItems.find(
        (candidate): candidate is UnitBillItem =>
          candidate.id === action.itemId && candidate.mode === "unit",
      );
      if (!item) return state;
      return {
        ...state,
        unitAllocations: changeUnitAllocation(
          state.unitAllocations,
          item,
          action.participantId,
          action.delta,
        ),
      };
    }
    case "toggle-shared": {
      const current = state.sharedAllocations.find(
        (allocation) => allocation.itemId === action.itemId,
      );
      const isSelected = current?.participantIds.includes(action.participantId);
      const participantIds = isSelected
        ? (current?.participantIds ?? []).filter(
            (id) => id !== action.participantId,
          )
        : [...(current?.participantIds ?? []), action.participantId];
      const remaining = state.sharedAllocations.filter(
        (allocation) => allocation.itemId !== action.itemId,
      );
      return {
        ...state,
        sharedAllocations:
          participantIds.length > 0
            ? [...remaining, { itemId: action.itemId, participantIds }]
            : remaining,
      };
    }
    case "restore":
      return action.state;
    case "reset":
      return initialDemoState;
  }
}
