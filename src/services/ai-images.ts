import sharp from "sharp";
import { invalid } from "../core/errors";
import { MAX_RECEIPT_BYTES, detectMimeByMagicBytes } from "../storage/receipts";

export async function toProviderImage(dataUrl: string): Promise<string> {
  const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  const mime = detectMimeByMagicBytes(buffer);
  if (!mime || mime === "application/pdf" || buffer.byteLength > MAX_RECEIPT_BYTES) {
    throw invalid("INVALID_IMAGE", "Attach JPEG, PNG or WebP images of up to 10 MB");
  }
  const jpeg = await sharp(buffer)
    .rotate()
    .resize({ width: 1600, height: 4096, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}
