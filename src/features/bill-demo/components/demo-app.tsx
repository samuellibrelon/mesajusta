"use client";

import Link from "next/link";
import { useEffect, useReducer, useState, type FormEvent } from "react";
import {
  BILL_TOTAL_CENTS,
  MAX_PARTICIPANTS,
  STORAGE_KEY,
  billItems,
  initialDemoState,
  participantColors,
} from "../demo-data";
import { demoReducer } from "../demo-reducer";
import { parseStoredDemoState } from "../storage";
import {
  getDistributedTotal,
  getPendingItemLabels,
  getPendingTotal,
  getParticipantTotal,
} from "@/lib/billing/allocations";
import { formatCurrency } from "@/lib/billing/currency";
import { ItemCard } from "./item-card";
import { ParticipantAvatar } from "./participant-avatar";
import { ParticipantSummaries } from "./participant-summaries";
import { ParticipantsPanel } from "./participants-panel";
import { ReconciliationPanel } from "./reconciliation-panel";

function participantHasAllocations(
  participantId: string,
  state: typeof initialDemoState,
): boolean {
  return (
    state.unitAllocations.some(
      (allocation) => allocation.participantId === participantId,
    ) ||
    state.sharedAllocations.some((allocation) =>
      allocation.participantIds.includes(participantId),
    )
  );
}

export function DemoApp() {
  const [state, dispatch] = useReducer(demoReducer, initialDemoState);
  const [newName, setNewName] = useState("");
  const [formError, setFormError] = useState("");
  const [storageStatus, setStorageStatus] = useState("Preparando demonstração local…");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const restored = parseStoredDemoState(
        window.localStorage.getItem(STORAGE_KEY),
      );
      if (restored) {
        dispatch({ type: "restore", state: restored });
        setStorageStatus("Demonstração restaurada neste dispositivo.");
      } else {
        setStorageStatus(
          "Demonstração pronta. Suas alterações ficam neste dispositivo.",
        );
      }
      setHydrated(true);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [hydrated, state]);

  const activeParticipant =
    state.participants.find(
      (participant) => participant.id === state.activeParticipantId,
    ) ?? state.participants[0];
  const distributedCents = getDistributedTotal(state, billItems);
  const pendingCents = getPendingTotal(state, billItems, BILL_TOTAL_CENTS);
  const pendingItems = getPendingItemLabels(state, billItems);
  const activeTotal = getParticipantTotal(
    state,
    billItems,
    activeParticipant.id,
  );

  function handleAddParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedName = newName.trim().replace(/\s+/g, " ");

    if (!normalizedName) {
      setFormError("Digite um nome para adicionar a pessoa.");
      return;
    }
    if (state.participants.length >= MAX_PARTICIPANTS) {
      setFormError("A mesa pode ter no máximo 8 pessoas.");
      return;
    }
    if (
      state.participants.some(
        (participant) =>
          participant.name.toLocaleLowerCase("pt-BR") ===
          normalizedName.toLocaleLowerCase("pt-BR"),
      )
    ) {
      setFormError("Esse nome já está sendo usado na mesa.");
      return;
    }

    dispatch({
      type: "add-participant",
      participant: {
        id: `${normalizedName
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLocaleLowerCase("pt-BR")
          .replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`,
        name: normalizedName,
        color: participantColors[state.participants.length],
      },
    });
    setNewName("");
    setFormError("");
  }

  function handleRemoveParticipant(participantId: string) {
    const participant = state.participants.find(
      (candidate) => candidate.id === participantId,
    );
    if (!participant || state.participants.length === 1) return;

    if (
      participantHasAllocations(participantId, state) &&
      !window.confirm(
        `Remover ${participant.name}? Os itens atribuídos a essa pessoa voltarão a ficar disponíveis.`,
      )
    ) {
      return;
    }
    dispatch({ type: "remove-participant", participantId });
  }

  function handleReset() {
    if (
      !window.confirm(
        "Reiniciar a demonstração? Todas as alterações salvas neste dispositivo serão apagadas.",
      )
    ) {
      return;
    }
    window.localStorage.removeItem(STORAGE_KEY);
    dispatch({ type: "reset" });
    setFormError("");
    setNewName("");
    setStorageStatus("Demonstração reiniciada com os dados iniciais.");
  }

  return (
    <div className="demo-page">
      <header className="demo-header">
        <div className="container demo-header__inner">
          <Link className="brand" href="/" aria-label="Voltar para a página inicial do MesaJusta">
            <span className="brand__mark" aria-hidden="true">M</span>
            <span>MesaJusta</span>
          </Link>
          <Link className="back-link" href="/">
            <span aria-hidden="true">←</span> Voltar para o site
          </Link>
        </div>
      </header>

      <main className="container demo-main">
        <section className="demo-intro" aria-labelledby="demo-title">
          <div>
            <span className="local-badge"><span aria-hidden="true">●</span> Demonstração local</span>
            <h1 id="demo-title">Divida a conta com a mesa.</h1>
            <p>
              Esta versão simula a divisão em um único dispositivo. Para dividir
              em tempo real, com convite por QR Code,{" "}
              <Link className="demo-intro-link" href="/criar-mesa">
                crie uma mesa
              </Link>
              .
            </p>
          </div>
          <div className="storage-status" role="status" aria-live="polite">
            <span aria-hidden="true">✓</span> {storageStatus}
          </div>
        </section>

        <div className="active-person-banner">
          <div>
            <ParticipantAvatar participant={activeParticipant} />
            <span>
              Atribuindo para
              <strong>{activeParticipant.name}</strong>
            </span>
          </div>
          <strong>{formatCurrency(activeTotal)}</strong>
        </div>

        <div className="demo-layout">
          <ParticipantsPanel
            participants={state.participants}
            activeParticipantId={state.activeParticipantId}
            newName={newName}
            error={formError}
            onNameChange={(value) => {
              setNewName(value);
              if (formError) setFormError("");
            }}
            onAdd={handleAddParticipant}
            onSelect={(participantId) =>
              dispatch({ type: "select-participant", participantId })
            }
            onRemove={handleRemoveParticipant}
          />

          <section className="items-column" aria-labelledby="items-title">
            <div className="demo-panel__heading">
              <div>
                <span className="demo-kicker">Comanda de exemplo</span>
                <h2 id="items-title">Itens da conta</h2>
              </div>
              <span className="demo-count">{billItems.length} itens</span>
            </div>
            <div className="demo-items">
              {billItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  state={state}
                  activeParticipant={activeParticipant}
                  onChangeUnit={(itemId, delta) =>
                    dispatch({
                      type: "change-unit",
                      itemId,
                      participantId: activeParticipant.id,
                      delta,
                    })
                  }
                  onToggleShared={(itemId, participantId) =>
                    dispatch({ type: "toggle-shared", itemId, participantId })
                  }
                />
              ))}
            </div>
          </section>

          <ReconciliationPanel
            totalCents={BILL_TOTAL_CENTS}
            distributedCents={distributedCents}
            pendingCents={pendingCents}
            pendingItems={pendingItems}
            onReset={handleReset}
          />
        </div>

        <ParticipantSummaries state={state} />
      </main>

      <div className="mobile-active-total" aria-live="polite">
        <span>{activeParticipant.name}</span>
        <strong>{formatCurrency(activeTotal)}</strong>
      </div>
    </div>
  );
}
