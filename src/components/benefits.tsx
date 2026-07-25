const benefits = [
  ["✓", "A parte certa", "Cada pessoa paga exatamente a sua parte."],
  ["⌁", "Uma comanda só", "Nada de pedir comandas individuais para a mesa."],
  ["＝", "Menos discussão", "Chega de cálculos improvisados no fim da noite."],
  ["▯", "No próprio celular", "Todo mundo participa de onde estiver sentado."],
  ["↓", "Sem instalar nada", "A experiência acontece direto pelo navegador."],
  ["100", "Tudo distribuído", "A conta só termina quando todo o valor estiver atribuído."],
];

export function Benefits() {
  return (
    <section className="section" id="beneficios" aria-labelledby="benefits-title">
      <div className="container">
        <div className="section-heading section-heading--left">
          <span className="eyebrow">Bom para a mesa inteira</span>
          <h2 id="benefits-title">Mais conversa. Menos conta.</h2>
          <p>O MesaJusta nasce para tirar o peso dos cálculos e deixar o encontro mais leve.</p>
        </div>
        <div className="benefits-grid">
          {benefits.map(([icon, title, text]) => (
            <article className="benefit-card" key={title}>
              <span className="benefit-card__icon" aria-hidden="true">{icon}</span>
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
