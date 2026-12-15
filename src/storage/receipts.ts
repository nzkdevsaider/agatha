import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { DomainError, invalid } from "../core/errors";
import type { AgathaDbHandle } from "../db/client";
import { receiptAssets } from "../db/schema";

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

export type AllowedMimeType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export function detectMimeByMagicBytes(buf: Uint8Array): AllowedMimeType | null {
  if (buf.length < 4) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  // PDF: %PDF
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return "application/pdf";
  }
  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export interface StoredReceiptRecord {
  id: string;
  sha256: string;
  mimeType: string;
  byteSize: number;
  relativePath: string;
  originalName: string;
  createdAt: string;
}

export class ReceiptStore {
  constructor(
    private readonly handle: AgathaDbHandle,
    private readonly dataDir: string,
  ) {}

  get receiptsDir(): string {
    return path.join(this.dataDir, "receipts");
  }

  async saveReceipt(input: {
    buffer: Uint8Array;
    originalName: string;
  }): Promise<StoredReceiptRecord> {
    if (input.buffer.byteLength === 0) {
      throw invalid("EMPTY_RECEIPT", "Receipt file is empty");
    }
    if (input.buffer.byteLength > MAX_RECEIPT_BYTES) {
      throw new DomainError(
        "PAYLOAD_TOO_LARGE",
        "PAYLOAD_TOO_LARGE",
        "Receipt exceeds 10 MB limit",
      );
    }

    const detected = detectMimeByMagicBytes(input.buffer);
    if (!detected) {
      throw new DomainError(
        "UNSUPPORTED_MEDIA_TYPE",
        "UNSUPPORTED_MEDIA_TYPE",
        "Accepted receipt formats: JPEG, PNG, WebP, or PDF",
      );
    }

    let finalBuffer: Buffer;
    let finalMime: AllowedMimeType = detected;
    let ext = "pdf";

    if (detected === "application/pdf") {
      finalBuffer = Buffer.from(input.buffer);
      ext = "pdf";
    } else {
      finalBuffer = await sharp(input.buffer)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      finalMime = "image/webp";
      ext = "webp";
    }

    const sha256 = crypto.createHash("sha256").update(finalBuffer).digest("hex");
    const existing = this.handle.db
      .select()
      .from(receiptAssets)
      .all()
      .find((r) => r.sha256 === sha256);

    const relativePath = `receipts/${sha256}.${ext}`;
    const absolutePath = path.join(this.dataDir, relativePath);
    fs.mkdirSync(this.receiptsDir, { recursive: true });
    if (!fs.existsSync(absolutePath)) {
      const tmpPath = `${absolutePath}.tmp-${crypto.randomUUID()}`;
      fs.writeFileSync(tmpPath, finalBuffer);
      fs.renameSync(tmpPath, absolutePath);
    }

    if (existing) {
      return existing;
    }

    const record: StoredReceiptRecord = {
      id: `rcpt-${crypto.randomUUID()}`,
      sha256,
      mimeType: finalMime,
      byteSize: finalBuffer.byteLength,
      relativePath,
      originalName: path.basename(input.originalName).slice(0, 120) || `receipt.${ext}`,
      createdAt: new Date().toISOString(),
    };

    this.handle.db.insert(receiptAssets).values(record).run();
    return record;
  }

  getReceiptFile(receiptId: string): { record: StoredReceiptRecord; buffer: Buffer } | null {
    const record = this.handle.db
      .select()
      .from(receiptAssets)
      .all()
      .find((r) => r.id === receiptId);
    if (!record) return null;
    const absPath = path.join(this.dataDir, record.relativePath);
    if (!fs.existsSync(absPath)) return null;
    return { record, buffer: fs.readFileSync(absPath) };
  }

  verifyReceiptsOnDisk(): { total: number; missingIds: string[] } {
    const rows = this.handle.db.select().from(receiptAssets).all();
    const missingIds: string[] = [];
    for (const row of rows) {
      const absPath = path.join(this.dataDir, row.relativePath);
      if (!fs.existsSync(absPath)) {
        missingIds.push(row.id);
      }
    }
    return { total: rows.length, missingIds };
  }
}
