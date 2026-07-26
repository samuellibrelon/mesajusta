import "server-only";
import { zodTextFormat } from "openai/helpers/zod";
import type OpenAI from "openai";
import { receiptExtractionSchema } from "@/features/receipt-ocr/receipt-ocr-schema";
import { RECEIPT_EXTRACTION_INSTRUCTIONS } from "@/features/receipt-ocr/receipt-extraction-prompt";
import { validateAndNormalizeExtraction } from "@/features/receipt-ocr/receipt-ocr-validation";
import type {
  ReceiptExtraction,
  ReceiptExtractionProvider,
  ReceiptExtractionRequest,
} from "@/features/receipt-ocr/receipt-ocr-types";

export type { ReceiptExtractionProvider };

export class OpenAIReceiptExtractionProvider
  implements ReceiptExtractionProvider
{
  readonly name = "openai";

  constructor(private readonly client: OpenAI) {}

  async extract(request: ReceiptExtractionRequest): Promise<ReceiptExtraction> {
    const imageUrl = `data:${request.mimeType};base64,${Buffer.from(
      request.imageBytes,
    ).toString("base64")}`;

    const response = await this.client.responses.parse(
      {
        model: request.model,
        instructions: RECEIPT_EXTRACTION_INSTRUCTIONS,
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Extraia os dados comerciais desta comanda. Retorne somente a saída estruturada solicitada.",
              },
              {
                type: "input_image",
                image_url: imageUrl,
                detail: "high",
              },
            ],
          },
        ],
        text: {
          format: zodTextFormat(receiptExtractionSchema, "receipt_extraction"),
        },
        store: false,
        stream: false,
        max_output_tokens: 6_000,
        ...(request.safetyIdentifier
          ? { safety_identifier: request.safetyIdentifier }
          : {}),
      },
      { signal: request.signal },
    );

    if (!response.output_parsed) {
      throw new Error("INVALID_PROVIDER_RESPONSE");
    }
    return validateAndNormalizeExtraction(response.output_parsed);
  }
}
