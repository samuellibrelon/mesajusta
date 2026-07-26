import { createReceiptOcrPostHandler } from "@/features/receipt-ocr/receipt-ocr-route";
import { receiptOcrRouteDependencies } from "@/features/receipt-ocr/receipt-ocr-route-dependencies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 50;

export const POST = createReceiptOcrPostHandler(receiptOcrRouteDependencies);
