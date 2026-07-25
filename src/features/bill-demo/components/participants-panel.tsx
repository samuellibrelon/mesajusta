import type { FormEvent } from "react";
import { MAX_PARTICIPANTS } from "../demo-data";
import type { Participant } from "../types";
import { ParticipantAvatar } from "./participant-avatar";

interface ParticipantsPanelProps {
  participants: Participant[];
  activeParticipantId: string;
  newName: string;
  error: string;
  onNameChange: (value: string) => void;
  onAdd: (event: FormEvent<HTMLFormElement>) => void;
  onSelect: (participantId: string) => void;
  onRemove: (participantId: string) => void;
}

export function ParticipantsPanel({
  participants,
  activeParticipantId,
  newName,
  error,
  onNameChange,
  onAdd,
  onSelect,
  onRemove,
}: ParticipantsPanelProps) {
  return (
    <aside className="demo-panel participants-panel" aria-labelledby="participants-title">
      <div className="demo-panel__heading">
        <div>
          <span className="demo-kicker">Quem está na mesa</span>
          <h2 id="participants-title">Participantes</h2>
        </div>
        <span className="demo-count">{participants.length}/{MAX_PARTICIPANTS}</span>
      </div>

      <p className="demo-helper">Escolha uma pessoa para atribuir unidades.</p>
      <div className="participant-list">
        {participants.map((participant) => {
          const isActive = participant.id === activeParticipantId;
          return (
            <div className={`participant-row ${isActive ? "participant-row--active" : ""}`} key={participant.id}>
              <button
                className="participant-select"
                type="button"
                onClick={() => onSelect(participant.id)}
                aria-pressed={isActive}
              >
                <ParticipantAvatar participant={participant} />
                <span>
                  <strong>{participant.name}</strong>
                  <small>{isActive ? "Selecionado agora" : "Selecionar"}</small>
                </span>
              </button>
              <button
                className="icon-button icon-button--quiet"
                type="button"
                onClick={() => onRemove(participant.id)}
                aria-label={`Remover ${participant.name}`}
                disabled={participants.length === 1}
                title={participants.length === 1 ? "A mesa precisa ter pelo menos uma pessoa" : undefined}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      <form className="participant-form" onSubmit={onAdd} noValidate>
        <label htmlFor="participant-name">Adicionar participante</label>
        <div>
          <input
            id="participant-name"
            name="participant-name"
            value={newName}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder="Nome da pessoa"
            maxLength={36}
            autoComplete="off"
            aria-describedby={error ? "participant-error" : undefined}
            aria-invalid={Boolean(error)}
            disabled={participants.length >= MAX_PARTICIPANTS}
          />
          <button
            className="icon-button icon-button--add"
            type="submit"
            aria-label="Adicionar participante"
            disabled={participants.length >= MAX_PARTICIPANTS}
          >
            +
          </button>
        </div>
        {error ? (
          <p className="form-error" id="participant-error" role="alert">{error}</p>
        ) : participants.length >= MAX_PARTICIPANTS ? (
          <p className="form-limit">A mesa atingiu o limite de 8 pessoas.</p>
        ) : null}
      </form>
    </aside>
  );
}
