const items = [
  { name: "2 Burgers da casa", value: "R$ 68,00", people: ["L", "C"] },
  { name: "Batata com cheddar", value: "R$ 32,00", people: ["L", "B", "R"] },
  { name: "4 Bebidas", value: "R$ 48,00", people: ["L", "C", "B", "R"] },
];

const totals = [
  { initials: "L", name: "Luiza", value: "R$ 41,33", tone: "green" },
  { initials: "C", name: "Caio", value: "R$ 46,00", tone: "orange" },
  { initials: "B", name: "Bia", value: "R$ 28,67", tone: "pink" },
  { initials: "R", name: "Ravi", value: "R$ 32,00", tone: "blue" },
];

export function BillPreview() {
  return (
    <div className="bill-stage" aria-label="Demonstração visual de uma conta distribuída">
      <div className="floating-chip floating-chip--top" aria-hidden="true">
        <span>✓</span> Item selecionado
      </div>
      <div className="bill-card">
        <div className="bill-card__top">
          <div>
            <span className="bill-card__label">Conta da mesa 12</span>
            <strong>Bar do Bairro</strong>
          </div>
          <span className="bill-card__total">R$ 148,00</span>
        </div>
        <div className="bill-card__progress">
          <div>
            <span>Conta distribuída</span>
            <strong>100%</strong>
          </div>
          <span className="progress-track"><span /></span>
        </div>
        <div className="bill-items">
          {items.map((item) => (
            <div className="bill-item" key={item.name}>
              <div>
                <strong>{item.name}</strong>
                <span>{item.value}</span>
              </div>
              <div className="avatar-stack" aria-label={`Participantes: ${item.people.join(", ")}`}>
                {item.people.map((person) => (
                  <span key={person}>{person}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="people-grid">
          {totals.map((person) => (
            <div className="person-total" key={person.name}>
              <span className={`avatar avatar--${person.tone}`}>{person.initials}</span>
              <span>
                <small>{person.name}</small>
                <strong>{person.value}</strong>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="floating-chip floating-chip--bottom" aria-hidden="true">
        <span>4</span> pessoas na mesa
      </div>
    </div>
  );
}
