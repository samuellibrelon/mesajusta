"use client";

import {
  MAX_ORIGINAL_IMAGE_BYTES,
  MAX_PROCESSED_IMAGE_BYTES,
  validateOriginalImageSignature,
} from "./image-validation";

const MAX_WIDTH = 2000;
const MAX_HEIGHT = 3600;
const MAX_ATTEMPTS = 8;

export interface PreparedReceiptImage {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  originalBytes: number;
}

export class ImagePreparationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ImagePreparationError";
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new ImagePreparationError("PREPARATION_FAILED", "Falha ao converter a imagem.")),
      "image/jpeg",
      quality,
    );
  });
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  try {
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
        element.src = objectUrl;
      });
      return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        close: () => undefined,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    throw new ImagePreparationError(
      "UNSUPPORTED_FORMAT",
      "Não foi possível abrir este formato. Tire uma nova foto ou envie uma imagem JPEG, PNG ou WebP.",
    );
  }
}

export async function prepareReceiptImage(
  file: File,
): Promise<PreparedReceiptImage> {
  if (!file.size) {
    throw new ImagePreparationError("EMPTY_FILE", "O arquivo está vazio.");
  }
  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    throw new ImagePreparationError(
      "IMAGE_TOO_LARGE",
      "A imagem original é grande demais. Escolha uma foto com até 12 MB.",
    );
  }

  try {
    const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    validateOriginalImageSignature(header, file.type.toLowerCase());
  } catch {
    throw new ImagePreparationError(
      "UNSUPPORTED_FORMAT",
      "Não foi possível abrir este formato. Tire uma nova foto ou envie uma imagem JPEG, PNG ou WebP.",
    );
  }

  const bitmap = await decodeImage(file);
  try {
    if (bitmap.width < 320 || bitmap.height < 320) {
      throw new ImagePreparationError(
        "IMAGE_TOO_SMALL",
        "A imagem é pequena demais para uma leitura confiável.",
      );
    }

    let scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
    let quality = 0.88;
    let blob: Blob | null = null;
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      width = Math.max(1, Math.round(bitmap.width * scale));
      height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) {
        throw new ImagePreparationError(
          "PREPARATION_FAILED",
          "O navegador não conseguiu preparar a imagem.",
        );
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap.source, 0, 0, width, height);
      blob = await canvasToBlob(canvas, quality);
      if (blob.size <= MAX_PROCESSED_IMAGE_BYTES) break;
      if (quality > 0.64) quality -= 0.08;
      else scale *= 0.82;
    }

    if (!blob || blob.size > MAX_PROCESSED_IMAGE_BYTES) {
      throw new ImagePreparationError(
        "IMAGE_TOO_LARGE",
        "Não foi possível reduzir a imagem ao limite de 3,5 MB.",
      );
    }

    const processed = new File([blob], "comanda-processada.jpg", {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
    return {
      file: processed,
      previewUrl: URL.createObjectURL(blob),
      width,
      height,
      originalBytes: file.size,
    };
  } finally {
    bitmap.close();
  }
}
