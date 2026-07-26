import Link from "next/link";

export function ConfigRequired() {
  return (
    <main className="room-shell room-shell--centered">
      <section className="config-card" aria-labelledby="config-title">
        <span className="local-badge">Configuração necessária</span>
        <h1 id="config-title">Conecte o Supabase para usar salas reais.</h1>
        <p>
          A landing page e a demonstração local continuam disponíveis. Para
          criar ou entrar em mesas colaborativas, configure as duas variáveis
          públicas descritas no guia do projeto.
        </p>
        <div className="room-actions">
          <Link className="button button--primary" href="/demo">
            Usar demonstração local
          </Link>
          <Link className="button button--secondary" href="/">
            Voltar ao início
          </Link>
        </div>
        <code>docs/supabase-setup.md</code>
      </section>
    </main>
  );
}
