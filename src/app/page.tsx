import Link from "next/link";
import { Benefits } from "@/components/benefits";
import { BillPreview } from "@/components/bill-preview";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { HowItWorks } from "@/components/how-it-works";
import { FutureVision } from "@/components/future-vision";

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="container hero__grid">
            <div className="hero__content">
              <span className="eyebrow">
                <span aria-hidden="true">●</span> Uma conta mais leve para todo mundo
              </span>
              <h1 id="hero-title">Cada um paga o que consumiu.</h1>
              <p className="hero__lead">
                Fotografe a conta, chame a galera e deixe cada pessoa selecionar
                seus próprios itens. Sem cálculos, sem confusão e sem dividir
                tudo por igual.
              </p>
              <div className="hero__actions">
                <Link className="button button--primary" href="/criar-mesa">
                  Criar uma mesa <span aria-hidden="true">→</span>
                </Link>
                <Link className="button button--secondary" href="/entrar">
                  Entrar com código
                </Link>
                <Link className="button button--secondary" href="/demo">
                  Testar demonstração
                </Link>
                <a className="button button--primary" href="#como-funciona">
                  Como vai funcionar
                </a>
                <a className="button button--secondary" href="#em-breve">
                  Em desenvolvimento
                </a>
              </div>
              <p className="hero__note">
                <span aria-hidden="true">✓</span> Sem cadastro para participar
                <span aria-hidden="true">·</span> Direto pelo celular
              </p>
            </div>
            <BillPreview />
          </div>
        </section>

        <HowItWorks />
        <Benefits />
        <FutureVision />

        <section className="closing" id="em-breve" aria-labelledby="closing-title">
          <div className="container">
            <div className="closing__card">
              <span className="status-badge">
                <span aria-hidden="true">●</span> Em desenvolvimento — 2026
              </span>
              <h2 id="closing-title">O MesaJusta está começando agora.</h2>
              <p>
                O domínio já está registrado e a primeira versão está em
                desenvolvimento. Em breve, grupos reais poderão testar uma forma
                mais justa e simples de dividir contas.
              </p>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
