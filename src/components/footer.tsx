import { siteConfig } from "@/config/site";

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__top">
        <div>
          <a className="brand" href="#inicio" aria-label="MesaJusta — início">
            <span className="brand__mark" aria-hidden="true">M</span>
            <span>MesaJusta</span>
          </a>
          <p>Cada um paga o que consumiu.</p>
        </div>
        <div className="socials" aria-label="Redes sociais — em breve">
          {siteConfig.socialLinks.map((social) => (
            <span className="social-link social-link--disabled" key={social.label} aria-disabled="true">
              {social.label}
            </span>
          ))}
        </div>
      </div>
      <div className="container footer__bottom">
        <span>© {new Date().getFullYear()} MesaJusta. Todos os direitos reservados.</span>
        <span>Feito no Brasil, para mesas brasileiras.</span>
      </div>
    </footer>
  );
}
