import { formatCurrency } from "@/lib/billing/currency";

interface ReconciliationPanelProps {
  totalCents: number;
  distributedCents: number;
  pendingCents: number;
  pendingItems: string[];
  onReset: () => void;
}

export function ReconciliationPanel({
  totalCents,
  distributedCents,
  pendingCents,
  pendingItems,
  onReset,
}: ReconciliationPanelProps) {
  const completed = distributedCents === totalCents;
  const percentage = Math.min(
    100,
    Math.round((distributedCents / totalCents) * 100),
  );

  return (
    <aside className={`demo-panel reconciliation ${completed ? "reconciliation--complete" : ""}`} aria-labelledby="reconciliation-title">
      <span className="demo-kicker">Fechamento da mesa</span>
      <h2 id="reconciliation-title">Resumo da conta</h2>

      <div className="reconciliation__total">
        <span>Total da conta</span>
        <strong>{formatCurrency(totalCents)}</strong>
      </div>
      <dl className="reconciliation__numbers">
        <div>
          <dt>Distribuído</dt>
          <dd>{formatCurrency(distributedCents)}</dd>
        </div>
        <div>
          <dt>Falta distribuir</dt>
          <dd>{formatCurrency(pendingCents)}</dd>
        </div>
      </dl>
      <div className="reconciliation__progress">
        <div>
          <span>Progresso</span>
          <strong>{percentage}%</strong>
        </div>
        <div
          className="demo-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
          aria-label={`${percentage}% da conta distribuída`}
        >
          <span style={{ width: `${percentage}%` }} />
        </div>
      </div>

      <div className="reconciliation__status" aria-live="polite">
        {completed ? (
          <>
            <span aria-hidden="true">✓</span>
            <div>
              <strong>Conta totalmente distribuída!</strong>
              <p>Todos os itens já têm responsáveis.</p>
            </div>
          </>
        ) : (
          <div>
            <strong>Itens pendentes</strong>
            <ul>
              {pendingItems.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        )}
      </div>

      <button className="reset-button" type="button" onClick={onReset}>
        Reiniciar demonstração
      </button>
    </aside>
  );
}
