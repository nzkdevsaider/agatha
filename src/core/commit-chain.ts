import { createHash } from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

export function commitHash(parentHash: string, content: unknown): string {
  return createHash("sha256")
    .update(`${parentHash}\n${JSON.stringify(content)}`)
    .digest("hex");
}
