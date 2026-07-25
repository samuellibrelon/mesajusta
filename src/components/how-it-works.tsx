const steps = [
  {
    number: "01",
    icon: "▣",
    title: "Fotografe a comanda",
    text: "Uma foto da conta será o ponto de partida para organizar os itens da mesa.",
  },
  {
    number: "02",
    icon: "✓",
    title: "Confira os itens",
    text: "Revise o que foi identificado e deixe a conta pronta para compartilhar.",
  },
  {
    number: "03",
    icon: "⌗",
    title: "Compartilhe o QR Code",
    text: "A galera entra na sala pelo próprio celular, sem baixar aplicativo.",
  },
  {
    number: "04",
    icon: "☝",
    title: "Cada um escolhe o seu",
    text: "Cada pessoa seleciona o que consumiu e acompanha o próprio total.",
  },
];

export function HowItWorks() {
  return (
    <section className="section section--warm" id="como-funciona" aria-labelledby="how-title">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">Simples do começo ao fim</span>
          <h2 id="how-title">Como vai funcionar</h2>
          <p>Quatro passos para transformar o fim da conta em uma parte boa do encontro.</p>
        </div>
        <div className="steps-grid">
          {steps.map((step) => (
            <article className="step-card" key={step.number}>
              <span className="step-card__number">{step.number}</span>
              <span className="step-card__icon" aria-hidden="true">{step.icon}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
