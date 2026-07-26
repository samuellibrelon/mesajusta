import { describe, expect, it } from "vitest";
import {
  MAX_PROCESSED_IMAGE_BYTES,
  detectImageMime,
  readImageDimensions,
  validateOriginalImageSignature,
  validateImageBytes,
} from "./image-validation";

function jpeg(width = 1200, height = 800): Uint8Array {
  const bytes = new Uint8Array(21);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08]);
  bytes[7] = (height >> 8) & 0xff;
  bytes[8] = height & 0xff;
  bytes[9] = (width >> 8) & 0xff;
  bytes[10] = width & 0xff;
  return bytes;
}

function png(width = 1200, height = 800): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function webp(width = 1200, height = 800): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBPVP8X"), 8);
  const encodedWidth = width - 1;
  const encodedHeight = height - 1;
  bytes.set([
    encodedWidth & 0xff,
    (encodedWidth >> 8) & 0xff,
    (encodedWidth >> 16) & 0xff,
    encodedHeight & 0xff,
    (encodedHeight >> 8) & 0xff,
    (encodedHeight >> 16) & 0xff,
  ], 24);
  return bytes;
}

describe("validação binária de imagens", () => {
  it("detecta assinatura JPEG sem confiar na extensão", () => {
    expect(detectImageMime(jpeg())).toBe("image/jpeg");
    expect(readImageDimensions(jpeg(), "image/jpeg")).toEqual({
      width: 1200,
      height: 800,
    });
  });

  it("detecta assinatura PNG", () => {
    expect(detectImageMime(png())).toBe("image/png");
  });

  it("detecta assinatura WebP", () => {
    expect(detectImageMime(webp())).toBe("image/webp");
  });

  it("rejeita SVG mesmo quando declarado como imagem", () => {
    const svg = new TextEncoder().encode("<svg><script /></svg>");
    expect(() => validateImageBytes(svg, "image/svg+xml")).toThrow(
      "INVALID_IMAGE_TYPE",
    );
  });

  it("rejeita arquivo vazio", () => {
    expect(() =>
      validateImageBytes(new Uint8Array(), "image/jpeg"),
    ).toThrow("EMPTY_FILE");
  });

  it("rejeita arquivo acima do limite processado", () => {
    const oversized = new Uint8Array(MAX_PROCESSED_IMAGE_BYTES + 1);
    expect(() => validateImageBytes(oversized, "image/jpeg")).toThrow(
      "IMAGE_TOO_LARGE",
    );
  });

  it("rejeita MIME declarado divergente dos bytes", () => {
    expect(() => validateImageBytes(jpeg(), "image/png")).toThrow(
      "INVALID_IMAGE_TYPE",
    );
  });

  it("rejeita GIF antes do processamento no navegador", () => {
    const gif = new TextEncoder().encode("GIF89a");
    expect(() => validateOriginalImageSignature(gif, "image/gif")).toThrow(
      "INVALID_IMAGE_TYPE",
    );
  });
});
