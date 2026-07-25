export function Header() {
  return (
    <header className="site-header">
      <div className="container header__inner">
        <a className="brand" href="#inicio" aria-label="MesaJusta — início">
          <span className="brand__mark" aria-hidden="true">
            M
          </span>
          <span>MesaJusta</span>
        </a>
        <nav aria-label="Navegação principal">
          <a href="#como-funciona">Como funciona</a>
          <a href="#beneficios">Benefícios</a>
          <a href="#em-breve">Em breve</a>
        </nav>
        <a className="button button--small button--primary" href="#como-funciona">
          Conheça a ideia
        </a>
      </div>
    </header>
  );
}
