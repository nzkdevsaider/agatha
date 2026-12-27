import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type TestEnv, createTestEnv } from "../helpers/test-env";

describe("account and bank changes staged as proposals", () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  test("approving an update_accounts proposal creates and updates accounts and banks", () => {
    const bank = env.bankService.create("Exmple Bank", "test");
    const accountCount = env.catalogService.listAccounts().length;

    const { proposal } = env.proposalService.createProposal({
      idempotencyKey: "acc-proposal-1",
      source: "ai",
      summary: "Crear cuenta de ahorros",
      payload: {
        action: "update_accounts",
        data: {
          createBanks: ["Northwind"],
          bankRenames: [{ bankId: bank.id, name: "Example Bank" }],
          createAccounts: [
            {
              name: "Ahorro viaje",
              type: "Savings",
              openingBalanceCents: 10000,
              bank: "Northwind",
            },
          ],
          accountUpdates: [
            { accountId: "acc-checking", name: "Cuenta principal", accountNumber: "1234" },
          ],
        },
      },
    });

    expect(env.catalogService.listAccounts()).toHaveLength(accountCount);
    expect(env.bankService.list().map((b) => b.name)).not.toContain("Northwind");
    expect(env.proposalService.describeChanges(proposal.id).map((c) => c.kind)).toEqual([
      "createBank",
      "updateBank",
      "createAccount",
      "updateAccount",
    ]);

    env.proposalService.approveProposal(proposal.id);

    const accountsAfter = env.catalogService.listAccounts();
    const savings = accountsAfter.find((a) => a.name === "Ahorro viaje");
    expect(savings).toMatchObject({ type: "Savings", bank: "Northwind", balanceCents: 10000 });
    expect(accountsAfter.find((a) => a.id === "acc-checking")).toMatchObject({
      name: "Cuenta principal",
      accountNumber: "1234",
    });
    expect(env.bankService.get(bank.id).name).toBe("Example Bank");
  });

  test("an update_accounts proposal for an unknown account is rejected when staged", () => {
    expect(() =>
      env.proposalService.createProposal({
        idempotencyKey: "acc-proposal-2",
        source: "ai",
        summary: "Renombrar",
        payload: {
          action: "update_accounts",
          data: {
            createBanks: [],
            bankRenames: [],
            createAccounts: [],
            accountUpdates: [{ accountId: "acc-missing", name: "X" }],
          },
        },
      }),
    ).toThrow();
  });
});
