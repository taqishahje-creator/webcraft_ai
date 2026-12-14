import { ValidationError } from "../domain/errors";
import { ServiceUnavailableError } from "../domain/errors";

export interface ExtractedDocument {
  fileName: string;
  text: string;
  pageCount?: number;
}

/** Safe, bounded text extraction for the approved first-release formats. */
export class DocumentExtractionService {
  constructor(
    private readonly maxFileBytes = 10 * 1024 * 1024,
    private readonly maxPdfPages = 25
  ) {}

  async extract(fileName: string, contentBase64: string): Promise<ExtractedDocument> {
    if (!fileName.trim() || !contentBase64) throw new ValidationError("fileName and contentBase64 are required.");
    let data: Buffer;
    try {
      data = Buffer.from(contentBase64, "base64");
    } catch {
      throw new ValidationError("contentBase64 is not valid base64.");
    }
    if (data.length === 0) throw new ValidationError("The uploaded file is empty.");
    if (data.length > this.maxFileBytes) throw new ValidationError("A file exceeds the 10 MB limit.");

    const lower = fileName.toLowerCase();
    if (lower.endsWith(".txt") || lower.endsWith(".md")) {
      return { fileName, text: data.toString("utf8").replace(/^\uFEFF/, "").trim() };
    }
    if (lower.endsWith(".docx")) {
      try {
        const mammoth = await import("mammoth");
        const result = await mammoth.default.extractRawText({ buffer: data });
        return { fileName, text: result.value.trim() };
      } catch (error) {
        throw new ServiceUnavailableError(`DOCX extraction is unavailable: ${(error as Error).message}`);
      }
    }
    if (lower.endsWith(".pdf")) {
      let parser: {
        getText(): Promise<{ text: string; pages?: unknown[] }>;
        destroy(): Promise<void>;
      } | undefined;
      try {
        const pdfParse = await import("pdf-parse");
        parser = new pdfParse.PDFParse({ data });
        const result = await parser.getText();
        const pageCount = result.pages?.length ?? 0;
        if (pageCount > this.maxPdfPages) throw new ValidationError("A PDF exceeds the 25-page limit.");
        if (!result.text.trim()) throw new ValidationError("The PDF has no searchable text. OCR is not enabled.");
        return { fileName, text: result.text.trim(), pageCount };
      } catch (error) {
        if (error instanceof ValidationError) throw error;
        throw new ServiceUnavailableError(`PDF extraction is unavailable: ${(error as Error).message}`);
      } finally {
        if (parser) await parser.destroy();
      }
    }
    throw new ValidationError("Only PDF, DOCX, TXT and Markdown files are supported.");
  }
}
