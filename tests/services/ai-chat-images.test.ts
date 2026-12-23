import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import sharp from "sharp";
import { DUPLICATES_NOTE } from "../../src/core/duplicates";
import { AiChatService } from "../../src/services/ai-chat-service";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

const coffee = {
  accountId: "acc-checking",
  type: "RealExpense",
  amountCents: 650,
  category: "Food",
  description: "Coffee",
  occurredOn: "2026-12-20",
};
const taxi = { ...coffee, amountCents: 1200, category: "Transport", description: "Taxi" };

describe("chat with an image of the movement history", () => {
  let env: TestEnv;
  let image: string;

  beforeEach(async () => {
    env = createTestEnv();
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "white" },
    })
      .png()
      .toBuffer();
    image = `data:image/png;base64,${png.toString("base64")}`;
    env.ledgerService.commitTransaction(coffee as never);
  });

  afterEach(() => {
    env.cleanup();
  });

  function service(
    rows: object[],
    requests: unknown[],
    extra: object = {},
    capabilities?: string[],
  ) {
    let step = 0;
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (url.endsWith("/api/show")) {
        return new Response(JSON.stringify({ capabilities: capabilities ?? ["vision", "tools"] }));
      }
      requests.push(body);
      const message =
        step++ === 0
          ? {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call-1",
                  type: "function",
                  function: {
                    name: "propose_mutation",
                    arguments: JSON.stringify({
                      summary: "History",
                      payload: { action: "create_transactions", data: { transactions: rows } },
                      ...extra,
                    }),
                  },
                },
              ],
            }
          : { role: "assistant", content: "Listo." };
      return new Response(JSON.stringify({ choices: [{ message }] }));
    }) as typeof fetch;
    return new AiChatService(env, undefined, fetchImpl);
  }

  const upload = () => [{ role: "user" as const, content: "Registra esto", images: [image] }];
  const pending = () => env.proposalService.listProposals("pending");

  test("sends the image to the provider as a JPEG part", async () => {
    const requests: unknown[] = [];
    await service([taxi], requests).chat({ messages: upload(), locale: "es" });
    const sent = (requests[0] as { messages: Array<{ content: unknown }> }).messages.at(-1);
    expect(sent?.content).toEqual([
      { type: "text", text: "Registra esto" },
      { type: "image_url", image_url: { url: expect.stringMatching(/^data:image\/jpeg;base64,/) } },
    ]);
  });

  test("leaves already registered movements out of the proposal and reports them", async () => {
    const res = await service([coffee, taxi], []).chat({ messages: upload(), locale: "es" });
    expect(res.skippedDuplicates).toEqual([
      expect.objectContaining({
        description: "Coffee",
        amountCents: -650,
        match: { description: "Coffee", occurredOn: "2026-12-20", pending: false },
      }),
    ]);
    expect(pending().map((p) => p.payload)).toEqual([
      expect.objectContaining({ data: { transactions: [expect.objectContaining(taxi)] } }),
    ]);
  });

  test("the same screenshot sent twice stages nothing the second time", async () => {
    await service([taxi], []).chat({ messages: upload(), locale: "es" });
    const res = await service([taxi], []).chat({ messages: upload(), locale: "es" });
    expect(res.stagedProposals).toEqual([]);
    expect(res.skippedDuplicates[0]?.match.pending).toBe(true);
    expect(pending()).toHaveLength(1);
  });

  test("a new upload cannot force duplicates, a follow up can", async () => {
    const forced = { allowDuplicates: true };
    const first = await service([coffee], [], forced).chat({ messages: upload(), locale: "es" });
    expect(first.stagedProposals).toEqual([]);

    const second = await service([coffee], [], forced).chat({
      messages: [
        ...upload(),
        { role: "assistant", content: `Ya estaba registrado.\n\n${DUPLICATES_NOTE} Coffee` },
        { role: "user", content: "Agregalo igual" },
      ],
      locale: "es",
    });
    expect(second.stagedProposals).toHaveLength(1);
  });

  test("refuses an Ollama model without vision before calling it", async () => {
    const requests: unknown[] = [];
    const ai = service([taxi], requests, {}, ["completion", "tools"]);
    await expect(ai.chat({ messages: upload(), locale: "es" })).rejects.toThrow("images");
    expect(requests).toEqual([]);
  });

  const registeredNote = { role: "assistant" as const, content: `${DUPLICATES_NOTE} Coffee` };

  test("an older list does not let a newer upload force duplicates", async () => {
    const res = await service([coffee], [], { allowDuplicates: true }).chat({
      messages: [
        registeredNote,
        ...upload(),
        { role: "assistant", content: "¿De qué cuenta?" },
        { role: "user", content: "Checking" },
      ],
      locale: "es",
    });
    expect(res.stagedProposals).toEqual([]);
  });

  test("keeps checking after the images are no longer resent", async () => {
    await service([taxi], []).chat({ messages: upload(), locale: "es" });
    const res = await service([taxi], []).chat({
      messages: [
        { role: "user", content: "Registra esto", hadImages: true },
        { role: "assistant", content: "Listo." },
        { role: "user", content: "Registra los movimientos" },
      ],
      locale: "es",
    });
    expect(res.stagedProposals).toEqual([]);
  });

  test("counts a pending obligation payment as registered", async () => {
    env.proposalService.createProposal({
      idempotencyKey: "pending-payment",
      source: "ai",
      summary: "Internet",
      payload: {
        action: "pay_obligation",
        obligationId: "obligation-1",
        data: { actualCents: 1200, paidOn: "2026-12-20", accountId: "acc-checking" },
      },
    } as never);
    const res = await service([taxi], []).chat({ messages: upload(), locale: "es" });
    expect(res.stagedProposals).toEqual([]);
  });

  test("reads a card payment listed on the card side as money leaving checking", async () => {
    env.ledgerService.commitTransaction({
      ...coffee,
      type: "Transfer",
      counterpartyAccountId: "acc-credit",
      amountCents: 10000,
      description: "Card payment",
    } as never);
    const row = { ...coffee, accountId: "acc-credit", type: "Transfer", amountCents: 10000 };
    const res = await service(
      [{ ...row, category: "General", description: "Pago recibido" }],
      [],
    ).chat({ messages: upload(), locale: "es" });
    expect(res.stagedProposals).toEqual([]);
  });

  test("a reversed payment of an earlier cycle does not hide the current movement", async () => {
    const old = env.ledgerService.commitTransaction({
      ...coffee,
      occurredOn: "2026-12-01",
    } as never);
    env.handle.sqlite.transaction(() =>
      env.ledgerService.reverseTransactionInTx(old.transactionId, {
        occurredOn: "2026-12-21" as never,
        descriptionPrefix: "Payment reversal",
        actor: "user",
        payCycleId: "2026-11-Q30" as never,
      }),
    )();
    const res = await service([coffee], []).chat({ messages: upload(), locale: "es" });
    expect(res.stagedProposals).toEqual([]);
  });
});
