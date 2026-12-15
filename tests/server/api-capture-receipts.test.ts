import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { createAgathaApp } from "../../src/server/routes";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

const TEST_TOKEN = "agatha-super-secret-token-1234";

describe("HTTP API: AuthGuard, mobile capture, and receipt storage", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  function makeApp() {
    return createAgathaApp({
      handle: env.handle,
      ledgerService: env.ledgerService,
      queryService: env.queryService,
      proposalService: env.proposalService,
      receiptStore: env.receiptStore,
      dataDir: env.dataDir,
      backupDir: env.backupDir,
      captureToken: TEST_TOKEN,
      redactAiPii: true,
    });
  }

  test("blocks unauthenticated /api/capture and proxied requests via AuthGuard", async () => {
    const app = makeApp();

    // Unauthenticated /api/capture -> 401 even on localhost
    const res1 = await app.request("http://127.0.0.1:3001/api/capture", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountCents: 500, description: "Coffee" }),
    });
    expect(res1.status).toBe(401);

    // Proxied request with CF-Connecting-IP -> 403 without token
    const res2 = await app.request("http://127.0.0.1:3001/api/dashboard", {
      headers: { "CF-Connecting-IP": "198.51.100.10" },
    });
    expect(res2.status).toBe(403);

    // Valid Bearer token on /api/capture -> 201 staged proposal
    const res3 = await app.request("http://127.0.0.1:3001/api/capture", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TEST_TOKEN}`,
      },
      body: JSON.stringify({
        idempotencyKey: "ios-cap-001",
        amountCents: 650,
        category: "Food",
        description: "Empanadas",
        occurredOn: "2026-12-15",
      }),
    });
    expect(res3.status).toBe(201);
    const json = (await res3.json()) as { proposal: { status: string } };
    expect(json.proposal.status).toBe("pending");
  });

  test("uploads PDF receipt with magic-byte check, rejects unsupported MIME, and detects missing disk files", async () => {
    const app = makeApp();

    // Reject fake file claiming image/jpeg without JPEG magic bytes
    const badForm = new FormData();
    badForm.append(
      "file",
      new File([new Uint8Array([1, 2, 3, 4, 5])], "fake.jpg", { type: "image/jpeg" }),
    );
    const badRes = await app.request("http://127.0.0.1:3001/api/receipts", {
      method: "POST",
      body: badForm,
    });
    expect(badRes.status).toBe(415);

    // Accept valid PDF header
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%Agatha test receipt\n");
    const goodForm = new FormData();
    goodForm.append("file", new File([pdfBytes], "luz-dic.pdf", { type: "application/pdf" }));
    const goodRes = await app.request("http://127.0.0.1:3001/api/receipts", {
      method: "POST",
      body: goodForm,
    });
    expect(goodRes.status).toBe(201);
    const receipt = (await goodRes.json()) as { id: string; relativePath: string };
    expect(receipt.relativePath).toMatch(/^receipts\/[a-f0-9]{64}\.pdf$/);

    // Health check passes
    const health1 = (await (await app.request("http://127.0.0.1:3001/api/health")).json()) as {
      ok: boolean;
      missingReceiptIds: string[];
    };
    expect(health1.ok).toBe(true);

    // Deleting file on disk is surfaced by /api/health
    fs.unlinkSync(path.join(env.dataDir, receipt.relativePath));
    const health2 = (await (await app.request("http://127.0.0.1:3001/api/health")).json()) as {
      ok: boolean;
      missingReceiptIds: string[];
    };
    expect(health2.ok).toBe(false);
    expect(health2.missingReceiptIds).toEqual([receipt.id]);
  });
});
