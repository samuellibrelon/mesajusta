import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OcrConsent } from "./ocr-consent";

function renderConsent() {
  return renderToStaticMarkup(
    createElement(OcrConsent, {
      checked: false,
      onChange: vi.fn(),
    }),
  );
}

describe("consentimento do OCR", () => {
  it("associa o checkbox ao label", () => {
    const markup = renderConsent();

    expect(markup).toContain('id="receipt-ocr-consent"');
    expect(markup).toContain('for="receipt-ocr-consent"');
  });

  it("associa o texto auxiliar com aria-describedby", () => {
    const markup = renderConsent();

    expect(markup).toContain(
      'aria-describedby="receipt-ocr-consent-helper"',
    );
    expect(markup).toContain('id="receipt-ocr-consent-helper"');
  });

  it("mantém o consentimento obrigatório", () => {
    expect(renderConsent()).toContain('required=""');
  });
});
