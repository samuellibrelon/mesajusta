interface OcrConsentProps {
  checked: boolean;
  disabled?: boolean;
  onChange(checked: boolean): void;
}

const checkboxId = "receipt-ocr-consent";
const helperId = "receipt-ocr-consent-helper";

export function OcrConsent({
  checked,
  disabled = false,
  onChange,
}: OcrConsentProps) {
  return (
    <div className="ocr-consent">
      <p className="ocr-consent-transparency">
        O MesaJusta enviará esta imagem a um serviço de inteligência artificial
        para identificar os itens. O resultado pode conter erros e precisa ser
        revisado.
      </p>

      <div className="ocr-consent-row">
        <input
          className="ocr-consent-checkbox"
          id={checkboxId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          required
          aria-describedby={helperId}
          onChange={(event) => onChange(event.target.checked)}
        />
        <label className="ocr-consent-label" htmlFor={checkboxId}>
          Entendi e concordo com o processamento da imagem para esta leitura.
        </label>
      </div>

      <span className="ocr-consent-helper" id={helperId}>
        A imagem é enviada ao provedor de IA para leitura, mas não é armazenada
        no banco do MesaJusta.
      </span>
    </div>
  );
}
