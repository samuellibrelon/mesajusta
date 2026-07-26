export const MAX_ORIGINAL_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_PROCESSED_IMAGE_BYTES = Math.floor(3.5 * 1024 * 1024);
export const MIN_IMAGE_SIDE = 320;
export const MAX_IMAGE_WIDTH = 4000;
export const MAX_IMAGE_HEIGHT = 5000;

export type SupportedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ValidatedImage {
  mimeType: SupportedImageMime;
  dimensions: ImageDimensions;
}

export class ImageValidationError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "ImageValidationError";
  }
}

export function detectImageMime(
  bytes: Uint8Array,
): SupportedImageMime | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function validateOriginalImageSignature(
  bytes: Uint8Array,
  declaredType: string,
): void {
  const allowedDeclared = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
  ]);
  if (!allowedDeclared.has(declaredType)) {
    throw new ImageValidationError("INVALID_IMAGE_TYPE");
  }

  const detected = detectImageMime(bytes);
  if (detected && detected !== declaredType) {
    throw new ImageValidationError("INVALID_IMAGE_TYPE");
  }
  if (detected) return;

  const header = new TextDecoder("ascii").decode(bytes.slice(0, 32));
  const looksLikeHeif =
    (declaredType === "image/heic" || declaredType === "image/heif") &&
    header.slice(4, 12).includes("ftyp");
  if (!looksLikeHeif) {
    throw new ImageValidationError("UNSUPPORTED_IMAGE");
  }
}

function readJpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + length + 2 > bytes.length) return null;
    const isStartOfFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isStartOfFrame) {
      return {
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
      };
    }
    offset += length + 2;
  }
  return null;
}

function readPngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16),
    height: view.getUint32(20),
  };
}

function readWebpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30) return null;
  const chunk = String.fromCharCode(...bytes.slice(12, 16));
  if (chunk === "VP8X") {
    return {
      width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
      height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16),
    };
  }
  if (chunk === "VP8 " && bytes.length >= 30) {
    return {
      width: (bytes[26] | (bytes[27] << 8)) & 0x3fff,
      height: (bytes[28] | (bytes[29] << 8)) & 0x3fff,
    };
  }
  if (chunk === "VP8L" && bytes.length >= 25) {
    const bits =
      bytes[21] |
      (bytes[22] << 8) |
      (bytes[23] << 16) |
      (bytes[24] << 24);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

export function readImageDimensions(
  bytes: Uint8Array,
  mimeType: SupportedImageMime,
): ImageDimensions | null {
  if (mimeType === "image/jpeg") return readJpegDimensions(bytes);
  if (mimeType === "image/png") return readPngDimensions(bytes);
  return readWebpDimensions(bytes);
}

export function validateImageBytes(
  bytes: Uint8Array,
  declaredType: string,
): ValidatedImage {
  if (bytes.length === 0) throw new ImageValidationError("EMPTY_FILE");
  if (bytes.length > MAX_PROCESSED_IMAGE_BYTES) {
    throw new ImageValidationError("IMAGE_TOO_LARGE");
  }
  const mimeType = detectImageMime(bytes);
  if (!mimeType || mimeType !== declaredType) {
    throw new ImageValidationError("INVALID_IMAGE_TYPE");
  }
  const dimensions = readImageDimensions(bytes, mimeType);
  if (!dimensions) throw new ImageValidationError("UNSUPPORTED_IMAGE");
  if (
    dimensions.width < MIN_IMAGE_SIDE ||
    dimensions.height < MIN_IMAGE_SIDE
  ) {
    throw new ImageValidationError("IMAGE_TOO_SMALL");
  }
  if (
    dimensions.width > MAX_IMAGE_WIDTH ||
    dimensions.height > MAX_IMAGE_HEIGHT
  ) {
    throw new ImageValidationError("IMAGE_DIMENSIONS_TOO_LARGE");
  }
  return { mimeType, dimensions };
}
