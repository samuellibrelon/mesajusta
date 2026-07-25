const futureBenefits = [
  "Fechar mesas mais rapidamente",
  "Reduzir erros no atendimento",
  "Compreender padrões anônimos de consumo",
  "Melhorar o planejamento de estoque",
  "Planejar a operação da cozinha",
  "Dimensionar melhor as equipes",
];

export function FutureVision() {
  return (
    <section className="section future" aria-labelledby="future-title">
      <div className="container future__grid">
        <div>
          <span className="eyebrow eyebrow--light">Uma visão para o futuro</span>
          <h2 id="future-title">Uma mesa mais simples também para quem recebe.</h2>
          <p>
            No futuro, o MesaJusta poderá apoiar bares e restaurantes com
            informações úteis para uma operação mais ágil, organizada e humana.
          </p>
          <span className="development-label">Funcionalidades em desenvolvimento</span>
        </div>
        <ul>
          {futureBenefits.map((benefit) => (
            <li key={benefit}>
              <span aria-hidden="true">✓</span> {benefit}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
