"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  getAssignedUnitCount,
  getDistributedTotal,
  getParticipantLineItems,
  getParticipantTotal,
  getPendingItemLabels,
  getPendingTotal,
  getUnitQuantity,
  splitAmountEvenly,
} from "@/lib/billing/allocations";
import { formatCurrency } from "@/lib/billing/currency";
import { formatRoomCode } from "@/lib/room-code";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { ParticipantAvatar } from "@/features/bill-demo/components/participant-avatar";
import {
  fetchRoomSnapshot,
  getCurrentUser,
  removeRoomParticipant,
  RoomError,
  setMySharedSelection,
  setMyUnitAllocation,
  setRoomStatus,
} from "../room-api";
import { subscribeToRoom } from "../room-realtime";
import { toBillingProjection } from "../room-selectors";
import type {
  ConnectionState,
  RoomBillItem,
  RoomParticipant,
  RoomSnapshot,
  RoomStatus,
} from "../room-types";

const connectionLabels: Record<ConnectionState, string> = {
  connecting: "Conectando…",
  connected: "Conectado em tempo real",
  reconnecting: "Reconectando…",
  degraded: "Conexão degradada",
  error: "Erro de conexão",
};

export function LiveRoom({ code }: { code: string }) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [connection, setConnection] =
    useState<ConnectionState>("connecting");
  const [shareUrl, setShareUrl] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [busyItemId, setBusyItemId] = useState("");
  const [loadedAt] = useState(() => Date.now());
  const refreshTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchRoomSnapshot(code);
      setSnapshot(next);
      setLoadError("");
    } catch (error) {
      setLoadError(
        error instanceof RoomError
          ? error.message
          : "Não foi possível carregar a mesa.",
      );
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const user = await getCurrentUser();
      if (!active) return;
      if (!user) {
        setLoadError(
          "Você ainda não participa desta mesa. Entre usando o código.",
        );
        setLoading(false);
        return;
      }
      setUserId(user.id);
      await refresh();
      if (active) {
        setShareUrl(
          `${window.location.origin}/entrar?codigo=${encodeURIComponent(code)}`,
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [code, refresh]);

  useEffect(() => {
    if (!snapshot?.room.id) return;
    const client = getSupabaseBrowserClient();
    const channel = subscribeToRoom(
      client,
      snapshot.room.id,
      () => {
        if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
        refreshTimer.current = window.setTimeout(() => void refresh(), 100);
      },
      setConnection,
    );
    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      void client.removeChannel(channel);
    };
  }, [snapshot?.room.id, refresh]);

  const projection = useMemo(
    () => (snapshot ? toBillingProjection(snapshot) : null),
    [snapshot],
  );

  if (loading) {
    return <RoomState title="Carregando a mesa…" text="Confirmando sua participação e buscando a conta." />;
  }
  if (!snapshot || !projection) {
    return (
      <RoomState
        title="Não foi possível abrir esta mesa."
        text={loadError || "A mesa pode não existir ou você pode não ter acesso."}
        action={
          <Link className="button button--primary" href={`/entrar?codigo=${code}`}>
            Entrar com este código
          </Link>
        }
      />
    );
  }

  const me = snapshot.participants.find(
    (participant) => participant.userId === userId && !participant.removedAt,
  );
  if (!me) {
    return (
      <RoomState
        title="Você não possui participação ativa."
        text="Entre novamente com seu nome para participar desta mesa."
        action={
          <Link className="button button--primary" href={`/entrar?codigo=${code}`}>
            Ir para entrada
          </Link>
        }
      />
    );
  }

  const { room } = snapshot;
  const { state, items } = projection;
  const distributedCents = getDistributedTotal(state, items);
  const pendingCents = getPendingTotal(state, items, room.totalCents);
  const percentage =
    room.totalCents === 0
      ? 100
      : Math.min(100, Math.round((distributedCents / room.totalCents) * 100));
  const pendingItems = getPendingItemLabels(state, items);
  const isHost = me.role === "host";
  const canEdit =
    room.status === "open" &&
    new Date(room.expiresAt).getTime() > loadedAt;

  async function runItemAction(itemId: string, action: () => Promise<void>) {
    setBusyItemId(itemId);
    setActionError("");
    try {
      await action();
      await refresh();
    } catch (error) {
      setActionError(
        error instanceof RoomError
          ? error.message
          : "Não foi possível atualizar o item.",
      );
      await refresh();
    } finally {
      setBusyItemId("");
    }
  }

  async function copyText(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(success);
    } catch {
      setCopyStatus("Não foi possível copiar automaticamente.");
    }
  }

  async function shareRoom() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Mesa ${formatRoomCode(code)} — MesaJusta`,
          text: "Entre na nossa mesa e selecione o que você consumiu.",
          url: shareUrl,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyText(shareUrl, "Link copiado para compartilhar.");
  }

  async function changeStatus(nextStatus: RoomStatus) {
    if (
      nextStatus === "closed" &&
      !window.confirm(
        "Encerrar esta mesa definitivamente? Depois disso ninguém poderá alterar a divisão.",
      )
    ) {
      return;
    }
    setActionError("");
    try {
      await setRoomStatus(room.id, nextStatus);
      await refresh();
    } catch (error) {
      setActionError(
        error instanceof RoomError
          ? error.message
          : "Não foi possível alterar o status da mesa.",
      );
    }
  }

  async function removeParticipant(participant: RoomParticipant) {
    if (
      !window.confirm(
        `Remover ${participant.displayName}? Os itens dessa pessoa voltarão a ficar pendentes.`,
      )
    ) {
      return;
    }
    try {
      await removeRoomParticipant(participant.id);
      await refresh();
    } catch (error) {
      setActionError(
        error instanceof RoomError
          ? error.message
          : "Não foi possível remover a pessoa.",
      );
    }
  }

  return (
    <main className="container live-room">
      <section className="live-room-heading">
        <div>
          <span className={`connection-pill connection-pill--${connection}`}>
            <span aria-hidden="true">●</span> {connectionLabels[connection]}
          </span>
          <h1>{room.establishmentName || "Mesa compartilhada"}</h1>
          <p>
            Código <strong>{formatRoomCode(room.code)}</strong> · Você entrou como{" "}
            <strong>{me.displayName}</strong>
          </p>
        </div>
        <span className={`room-status room-status--${room.status}`}>
          {room.status === "open"
            ? "Mesa aberta"
            : room.status === "locked"
              ? "Divisão bloqueada"
              : "Mesa encerrada"}
        </span>
      </section>

      {room.status !== "open" ? (
        <div className="room-state-banner" role="status">
          <strong>{room.status === "closed" ? "Mesa encerrada" : "Divisão bloqueada"}</strong>
          <span>
            {room.status === "closed"
              ? "A conta está somente para consulta."
              : "O anfitrião bloqueou alterações enquanto revisa o fechamento."}
          </span>
        </div>
      ) : null}
      {actionError ? (
        <div className="room-error-banner" role="alert">
          {actionError}
          <button type="button" onClick={() => void refresh()}>Recarregar dados</button>
        </div>
      ) : null}

      <div className="live-room-grid">
        <aside className="live-card live-participants">
          <span className="demo-kicker">Pessoas na mesa</span>
          <h2>Participantes</h2>
          <div className="live-participant-list">
            {snapshot.participants.map((participant) => (
              <div className={participant.removedAt ? "live-person live-person--removed" : "live-person"} key={participant.id}>
                <ParticipantAvatar
                  participant={{
                    id: participant.id,
                    name: participant.displayName,
                    color: participant.avatarKey,
                  }}
                />
                <span>
                  <strong>
                    {participant.displayName}
                    {participant.userId === userId ? " · Você" : ""}
                  </strong>
                  <small>
                    {participant.removedAt
                      ? "Removido"
                      : participant.role === "host"
                        ? "Anfitrião"
                        : "Participante"}
                  </small>
                </span>
                {isHost &&
                participant.role !== "host" &&
                !participant.removedAt &&
                room.status !== "closed" ? (
                  <button type="button" onClick={() => void removeParticipant(participant)} aria-label={`Remover ${participant.displayName}`}>×</button>
                ) : null}
              </div>
            ))}
          </div>
          <div className="share-panel">
            <QRCodeSVG
              value={shareUrl || `https://mesajusta.com.br/entrar?codigo=${code}`}
              size={176}
              level="M"
              title={`QR Code para entrar na mesa ${formatRoomCode(code)}`}
            />
            <strong>{formatRoomCode(code)}</strong>
            <p>Escaneie ou digite este código em mesajusta.com.br/entrar.</p>
            <div>
              <button type="button" onClick={() => void copyText(code, "Código copiado.")}>Copiar código</button>
              <button type="button" onClick={() => void shareRoom()}>Compartilhar</button>
            </div>
            <span role="status" aria-live="polite">{copyStatus}</span>
          </div>
        </aside>

        <section className="live-items" aria-labelledby="live-items-title">
          <div className="live-section-heading">
            <div>
              <span className="demo-kicker">Selecione só o seu consumo</span>
              <h2 id="live-items-title">Itens da conta</h2>
            </div>
            <strong>{formatCurrency(room.totalCents)}</strong>
          </div>
          {snapshot.items.map((item) => (
            <LiveItem
              key={item.id}
              item={item}
              snapshot={snapshot}
              me={me}
              canEdit={canEdit}
              busy={busyItemId === item.id}
              onSetUnit={(desired) =>
                void runItemAction(item.id, () =>
                  setMyUnitAllocation(item.id, desired),
                )
              }
              onSetShared={(selected) =>
                void runItemAction(item.id, () =>
                  setMySharedSelection(item.id, selected),
                )
              }
            />
          ))}
        </section>

        <aside className="live-card live-reconciliation">
          <span className="demo-kicker">Fechamento</span>
          <h2>Resumo da conta</h2>
          <div className="live-total">
            <span>Total</span>
            <strong>{formatCurrency(room.totalCents)}</strong>
          </div>
          <dl>
            <div><dt>Distribuído</dt><dd>{formatCurrency(distributedCents)}</dd></div>
            <div><dt>Pendente</dt><dd>{formatCurrency(pendingCents)}</dd></div>
          </dl>
          <div className="reconciliation__progress">
            <div><span>Progresso</span><strong>{percentage}%</strong></div>
            <div className="demo-progress" role="progressbar" aria-label={`${percentage}% distribuído`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
              <span style={{ width: `${percentage}%` }} />
            </div>
          </div>
          {pendingCents === 0 ? (
            <p className="complete-message">✓ Conta totalmente distribuída!</p>
          ) : (
            <div className="pending-list">
              <strong>Itens pendentes</strong>
              <ul>{pendingItems.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          )}
          {isHost ? (
            <div className="host-controls">
              <span>Controles do anfitrião</span>
              {room.status === "open" ? (
                <button type="button" onClick={() => void changeStatus("locked")} disabled={pendingCents !== 0}>
                  Bloquear divisão
                </button>
              ) : room.status === "locked" ? (
                <>
                  <button type="button" onClick={() => void changeStatus("open")}>Reabrir divisão</button>
                  <button className="danger-button" type="button" onClick={() => void changeStatus("closed")}>Encerrar mesa</button>
                </>
              ) : (
                <strong>Mesa encerrada</strong>
              )}
            </div>
          ) : null}
        </aside>
      </div>

      <RoomParticipantSummaries snapshot={snapshot} me={me} />
    </main>
  );
}

function LiveItem({
  item,
  snapshot,
  me,
  canEdit,
  busy,
  onSetUnit,
  onSetShared,
}: {
  item: RoomBillItem;
  snapshot: RoomSnapshot;
  me: RoomParticipant;
  canEdit: boolean;
  busy: boolean;
  onSetUnit: (desired: number) => void;
  onSetShared: (selected: boolean) => void;
}) {
  const projection = toBillingProjection(snapshot);
  const projectedItem = projection.items.find((candidate) => candidate.id === item.id);
  if (!projectedItem) return null;
  const allocations = projection.state;

  if (item.splitMode === "unit") {
    const assigned = getAssignedUnitCount(allocations.unitAllocations, item.id);
    const mine = getUnitQuantity(allocations.unitAllocations, item.id, me.id);
    const available = item.quantity - assigned;
    return (
      <article className="live-item-card">
        <div className="demo-item__top">
          <div><span className="item-mode">Por unidade</span><h3>{item.name}</h3><p>{item.quantity} unidades · {formatCurrency(item.unitPriceCents ?? 0)} cada</p></div>
          <strong>{formatCurrency(item.totalCents)}</strong>
        </div>
        <div className="unit-status"><span><strong>{assigned}</strong> atribuídas</span><span><strong>{available}</strong> disponíveis</span></div>
        <div className="unit-owners">
          {snapshot.participants.filter((participant) => !participant.removedAt).map((participant) => {
            const quantity = getUnitQuantity(allocations.unitAllocations, item.id, participant.id);
            return quantity > 0 ? <span className="owner-chip" key={participant.id}>{participant.displayName}: {quantity}</span> : null;
          })}
        </div>
        <div className="quantity-control">
          <span>Sua quantidade</span>
          <div>
            <button type="button" disabled={!canEdit || busy || mine === 0} onClick={() => onSetUnit(mine - 1)} aria-label={`Remover uma unidade de ${item.name}`}>−</button>
            <output aria-live="polite">{mine}</output>
            <button type="button" disabled={!canEdit || busy || available === 0} onClick={() => onSetUnit(mine + 1)} aria-label={`Adicionar uma unidade de ${item.name}`}>+</button>
          </div>
        </div>
      </article>
    );
  }

  const selectedIds =
    allocations.sharedAllocations.find((allocation) => allocation.itemId === item.id)?.participantIds ?? [];
  const selected = selectedIds.includes(me.id);
  const shares = splitAmountEvenly(item.totalCents, selectedIds);
  return (
    <article className="live-item-card">
      <div className="demo-item__top">
        <div><span className="item-mode">Compartilhado</span><h3>{item.name}</h3><p>{selectedIds.length ? `Dividido entre ${selectedIds.length} pessoa${selectedIds.length > 1 ? "s" : ""}` : "Ninguém selecionou ainda"}</p></div>
        <strong>{formatCurrency(item.totalCents)}</strong>
      </div>
      <div className="shared-live-list">
        {snapshot.participants.filter((participant) => selectedIds.includes(participant.id)).map((participant) => (
          <span key={participant.id}>{participant.displayName} <strong>{formatCurrency(shares[participant.id])}</strong></span>
        ))}
      </div>
      <button className={selected ? "shared-action shared-action--remove" : "shared-action"} type="button" disabled={!canEdit || busy} onClick={() => onSetShared(!selected)}>
        {selected ? "Remover minha participação" : "Eu participei"}
      </button>
    </article>
  );
}

function RoomParticipantSummaries({
  snapshot,
  me,
}: {
  snapshot: RoomSnapshot;
  me: RoomParticipant;
}) {
  const { state, items } = toBillingProjection(snapshot);
  return (
    <section className="participant-summaries" aria-labelledby="room-summaries">
      <div className="demo-section-title">
        <div><span className="demo-kicker">Totais individuais</span><h2 id="room-summaries">Quanto ficou para cada um</h2></div>
      </div>
      <div className="summary-grid">
        {state.participants.map((participant) => {
          const lines = getParticipantLineItems(state, items, participant.id);
          const total = getParticipantTotal(state, items, participant.id);
          const source = snapshot.participants.find((candidate) => candidate.id === participant.id);
          return (
            <article className={participant.id === me.id ? "person-summary person-summary--active" : "person-summary"} key={participant.id}>
              <div className="person-summary__heading">
                <ParticipantAvatar participant={participant} />
                <div><h3>{participant.name}</h3><span>{participant.id === me.id ? "Você" : source?.role === "host" ? "Anfitrião" : "Participante"}</span></div>
              </div>
              <div className="person-summary__lines">
                {lines.length ? lines.map((line) => (
                  <div key={line.itemId}><span><strong>{line.label}</strong><small>{line.detail}</small></span><span className="summary-dots" aria-hidden="true" /><strong>{formatCurrency(line.subtotalCents)}</strong></div>
                )) : <p>Nenhum item atribuído.</p>}
              </div>
              <div className="person-summary__total"><span>Total</span><strong>{formatCurrency(total)}</strong></div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function RoomState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <main className="room-shell room-shell--centered">
      <section className="config-card">
        <span className="local-badge">Mesa colaborativa</span>
        <h1>{title}</h1>
        <p>{text}</p>
        {action}
      </section>
    </main>
  );
}
