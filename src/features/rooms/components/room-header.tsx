import Link from "next/link";

export function RoomHeader() {
  return (
    <header className="demo-header">
      <div className="container demo-header__inner">
        <Link className="brand" href="/" aria-label="MesaJusta — início">
          <span className="brand__mark" aria-hidden="true">M</span>
          <span>MesaJusta</span>
        </Link>
        <Link className="back-link" href="/">
          <span aria-hidden="true">←</span> Voltar para o site
        </Link>
      </div>
    </header>
  );
}
