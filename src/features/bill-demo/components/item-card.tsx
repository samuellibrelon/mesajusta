import {
  getAssignedUnitCount,
  getItemTotal,
  getUnitQuantity,
  splitAmountEvenly,
} from "@/lib/billing/allocations";
import { formatCurrency } from "@/lib/billing/currency";
import type {
  BillItem,
  DemoState,
  Participant,
} from "../types";
import { ParticipantAvatar } from "./participant-avatar";

interface ItemCardProps {
  item: BillItem;
  state: DemoState;
  activeParticipant: Participant;
  onChangeUnit: (itemId: string, delta: -1 | 1) => void;
  onToggleShared: (itemId: string, participantId: string) => void;
}

export function ItemCard({
  item,
  state,
  activeParticipant,
  onChangeUnit,
  onToggleShared,
}: ItemCardProps) {
  if (item.mode === "unit") {
    const assigned = getAssignedUnitCount(state.unitAllocations, item.id);
    const available = item.quantity - assigned;
    const activeQuantity = getUnitQuantity(
      state.unitAllocations,
      item.id,
      activeParticipant.id,
    );
    const status =
      assigned === 0 ? "pending" : available === 0 ? "complete" : "partial";

    return (
      <article className={`demo-item demo-item--${status}`}>
        <div className="demo-item__top">
          <div>
            <span className="item-mode">Por unidade</span>
            <h3>{item.name}</h3>
            <p>
              {item.quantity} {item.quantity === 1 ? "unidade" : "unidades"} ·{" "}
              {formatCurrency(item.unitPriceCents)} cada
            </p>
          </div>
          <strong>{formatCurrency(getItemTotal(item))}</strong>
        </div>

        <div className="unit-status" aria-label={`${assigned} de ${item.quantity} unidades atribuídas`}>
          <span><strong>{assigned}</strong> atribuídas</span>
          <span><strong>{available}</strong> disponíveis</span>
        </div>

        <div className="unit-owners">
          {state.participants.map((participant) => {
            const quantity = getUnitQuantity(
              state.unitAllocations,
              item.id,
              participant.id,
            );
            return quantity > 0 ? (
              <span className="owner-chip" key={participant.id}>
                <ParticipantAvatar participant={participant} size="small" />
                {participant.name}: {quantity}
              </span>
            ) : null;
          })}
          {assigned === 0 ? <span className="empty-allocation">Ninguém selecionou ainda</span> : null}
        </div>

        <div className="quantity-control">
          <span>
            Para <strong>{activeParticipant.name}</strong>
          </span>
          <div>
            <button
              type="button"
              onClick={() => onChangeUnit(item.id, -1)}
              disabled={activeQuantity === 0}
              aria-label={`Devolver uma unidade de ${item.name} de ${activeParticipant.name}`}
            >
              −
            </button>
            <output aria-live="polite">{activeQuantity}</output>
            <button
              type="button"
              onClick={() => onChangeUnit(item.id, 1)}
              disabled={available === 0}
              aria-label={`Atribuir uma unidade de ${item.name} a ${activeParticipant.name}`}
            >
              +
            </button>
          </div>
        </div>
      </article>
    );
  }

  const selectedIds =
    state.sharedAllocations.find((allocation) => allocation.itemId === item.id)
      ?.participantIds ?? [];
  const shares = splitAmountEvenly(item.totalPriceCents, selectedIds);

  return (
    <article className={`demo-item ${selectedIds.length ? "demo-item--complete" : "demo-item--pending"}`}>
      <div className="demo-item__top">
        <div>
          <span className="item-mode">Compartilhado</span>
          <h3>{item.name}</h3>
          <p>Dividido igualmente entre quem selecionar</p>
        </div>
        <strong>{formatCurrency(item.totalPriceCents)}</strong>
      </div>

      <fieldset className="shared-options">
        <legend>Quem compartilhou?</legend>
        <div>
          {state.participants.map((participant) => {
            const selected = selectedIds.includes(participant.id);
            return (
              <label className={selected ? "shared-person shared-person--selected" : "shared-person"} key={participant.id}>
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => onToggleShared(item.id, participant.id)}
                />
                <ParticipantAvatar participant={participant} size="small" />
                <span>{participant.name}</span>
                {selected ? <strong>{formatCurrency(shares[participant.id])}</strong> : null}
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="shared-note">
        {selectedIds.length === 0
          ? "Selecione uma ou mais pessoas para distribuir este item."
          : `${formatCurrency(item.totalPriceCents)} dividido entre ${selectedIds.length} ${selectedIds.length === 1 ? "pessoa" : "pessoas"}.`}
      </p>
    </article>
  );
}
