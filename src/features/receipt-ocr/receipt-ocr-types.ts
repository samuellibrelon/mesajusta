import type { DraftRoomItem } from "@/features/rooms/room-types";

export type OcrMode = "standard" | "advanced";
export type ReceiptDocumentType = "receipt" | "order" | "unknown";
export type ReceiptCurrency = "BRL" | "unknown";
export type ReceiptConfidenceLabel =
  | "Boa leitura"
  | "Revisar"
  | "Leitura incerta";

export interface ReceiptExtractionItem {
  sourceText: string;
  name: string;
  quantity: number;
  unitPriceCents: number | null;
  totalCents: number;
  suggestedSplitMode: "unit" | "shared";
  confidence: number;
  needsReview: boolean;
  notes: string | null;
}

export interface ReceiptExtraction {
  establishmentName: string | null;
  documentType: ReceiptDocumentType;
  currency: ReceiptCurrency;
  receiptTotalCents: number | null;
  subtotalCents: number | null;
  serviceChargeCents: number | null;
  discountCents: number | null;
  overallConfidence: number;
  items: ReceiptExtractionItem[];
  warnings: string[];
}

export interface DraftReviewMeta {
  draftId: string;
  sourceItem: ReceiptExtractionItem | null;
  needsReview: boolean;
  reasons: string[];
  originalDraft: DraftRoomItem;
}

export interface ReceiptDraftMapping {
  items: DraftRoomItem[];
  review: DraftReviewMeta[];
  warnings: string[];
}

export interface ReceiptReconciliation {
  itemsTotalCents: number;
  detectedTotalCents: number | null;
  differenceCents: number | null;
  reconciled: boolean | null;
}

export interface ReceiptQualityMetrics {
  detectedItems: number;
  reviewItems: number;
  detectedTotalCents: number | null;
  initialDifferenceCents: number | null;
  finalDifferenceCents: number | null;
  edits: number;
  addedItems: number;
  removedItems: number;
}

export interface ReceiptOcrSuccess {
  ok: true;
  requestId: string;
  attemptId: string;
  mode: OcrMode;
  model: string;
  extraction: ReceiptExtraction;
  remainingHour: number;
  remainingDay: number;
}

export interface ReceiptOcrFailure {
  ok: false;
  code: ReceiptOcrErrorCode;
  message: string;
  canTryAdvanced?: boolean;
}

export type ReceiptOcrResponse = ReceiptOcrSuccess | ReceiptOcrFailure;

export type ReceiptOcrErrorCode =
  | "OCR_DISABLED"
  | "OPENAI_NOT_CONFIGURED"
  | "ADVANCED_NOT_CONFIGURED"
  | "AUTH_SESSION_MISSING"
  | "AUTH_SESSION_REFRESH_FAILED"
  | "AUTH_TOKEN_INVALID"
  | "AUTH_RETRY_FAILED"
  | "AUTH_ANONYMOUS_SIGNIN_FAILED"
  | "AUTH_CAPTCHA_REQUIRED"
  | "AUTH_CAPTCHA_FAILED"
  | "AUTH_HEADER_MALFORMED"
  | "AUTH_TOKEN_PROJECT_MISMATCH"
  | "IMAGE_REQUIRED"
  | "MULTIPLE_IMAGES"
  | "EMPTY_FILE"
  | "INVALID_IMAGE_TYPE"
  | "UNSUPPORTED_IMAGE"
  | "IMAGE_TOO_LARGE"
  | "IMAGE_TOO_SMALL"
  | "IMAGE_DIMENSIONS_TOO_LARGE"
  | "INVALID_REQUEST_ID"
  | "INVALID_MODE"
  | "RATE_LIMITED"
  | "GLOBAL_LIMIT_REACHED"
  | "REQUEST_IN_PROGRESS"
  | "OCR_TIMEOUT"
  | "PROVIDER_UNAVAILABLE"
  | "INVALID_PROVIDER_RESPONSE"
  | "NO_ITEMS_DETECTED"
  | "NETWORK_ERROR"
  | "CANCELLED"
  | "UNKNOWN_ERROR";

export interface OcrAvailability {
  enabled: boolean;
  configured: boolean;
  advancedAvailable: boolean;
}

export interface ReceiptExtractionRequest {
  imageBytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  model: string;
  safetyIdentifier?: string;
  signal: AbortSignal;
}

export interface ReceiptExtractionProvider {
  readonly name: string;
  extract(request: ReceiptExtractionRequest): Promise<ReceiptExtraction>;
}
