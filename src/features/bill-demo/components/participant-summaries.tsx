import {
  getParticipantLineItems,
  getParticipantTotal,
} from "@/lib/billing/allocations";
import { formatCurrency } from "@/lib/billing/currency";
import { billItems } from "../demo-data";
import type { DemoState } from "../types";
import { ParticipantAvatar } from "./participant-avatar";

export function ParticipantSummaries({ state }: { state: DemoState }) {
  return (
    <section className="participant-summaries" aria-labelledby="individual-title">
      <div className="demo-section-title">
        <div>
          <span className="demo-kicker">Quanto ficou para cada um</span>
          <h2 id="individual-title">Resumos individuais</h2>
        </div>
        <p>Os valores mudam imediatamente a cada escolha.</p>
      </div>
      <div className="summary-grid">
        {state.participants.map((participant) => {
          const lines = getParticipantLineItems(state, billItems, participant.id);
          const total = getParticipantTotal(state, billItems, participant.id);
          const isActive = participant.id === state.activeParticipantId;
          return (
            <article className={`person-summary ${isActive ? "person-summary--active" : ""}`} key={participant.id}>
              <div className="person-summary__heading">
                <ParticipantAvatar participant={participant} />
                <div>
                  <h3>{participant.name}</h3>
                  <span>{isActive ? "Participante ativo" : "Participante"}</span>
                </div>
              </div>
              <div className="person-summary__lines">
                {lines.length ? lines.map((line) => (
                  <div key={line.itemId}>
                    <span>
                      <strong>{line.label}</strong>
                      <small>{line.detail}</small>
                    </span>
                    <span className="summary-dots" aria-hidden="true" />
                    <strong>{formatCurrency(line.subtotalCents)}</strong>
                  </div>
                )) : (
                  <p>Nenhum item atribuído.</p>
                )}
              </div>
              <div className="person-summary__total">
                <span>Total</span>
                <strong>{formatCurrency(total)}</strong>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
