import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CivilDate } from "../src/core/calendar";
import { openAgathaDb } from "../src/db/client";
import { DEFAULT_SEED_CONFIG, type SeedConfig, seedAgathaDb } from "../src/db/seed";
import { CatalogService } from "../src/services/catalog-service";
import { LedgerService } from "../src/services/ledger-service";
import { ProposalService } from "../src/services/proposal-service";

const dataDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), "agatha-worst-case"));
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });

const longCardName = "Tarjeta de Crédito Visa Signature Banco General Internacional de Panamá";

const config: SeedConfig = {
  ...DEFAULT_SEED_CONFIG,
  employer: "Corporación Internacional de Servicios Financieros y Tecnológicos del Istmo, S.A.",
  expectedBiweeklyNetCents: 123_456_789,
  accounts: [
    {
      ...DEFAULT_SEED_CONFIG.accounts[0],
      id: "acc-checking",
      name: "Cuenta Corriente Nómina Principal de Aleksandra Wiśniewska-Kowalczyk",
      type: "Checking",
      openingBalanceCents: 123_456_789,
    },
    { id: "acc-savings", name: "A", type: "Savings", openingBalanceCents: 0 },
    {
      id: "acc-credit",
      name: longCardName,
      type: "CreditCard",
      openingBalanceCents: -98_765_432,
      provider: "VISA",
      bank: "Banco General",
      last4: "4321",
      dueDay: 30,
      closingDay: 2,
      monthlyInterestBps: 250,
    },
    ...Array.from({ length: 4 }, (_, index) => ({
      id: `acc-card-${index + 2}`,
      name: `${["Mastercard Black", "Amex Platinum", "Visa Clásica", "Tarjeta Departamental"][index]} ${index + 2}`,
      type: "CreditCard" as const,
      openingBalanceCents: -(index + 1) * 1_234_567,
      provider: "VISA",
      bank: "Banistmo",
      last4: String(1000 + index),
      dueDay: 15,
      closingDay: 17,
      monthlyInterestBps: 200,
    })),
  ],
};

fs.writeFileSync(path.join(dataDir, "seed.config.json"), JSON.stringify(config, null, 2));
const handle = openAgathaDb({ dbPath: path.join(dataDir, "agatha.db") });
seedAgathaDb(handle, config);

const ledger = new LedgerService(handle);
const catalog = new CatalogService(handle, ledger);
const proposals = new ProposalService(handle, ledger);

const descriptions = [
  "Supermercado Riba Smith Costa del Este compra quincenal de víveres y limpieza",
  "x",
  "bartholomew.fitzgerald@northwind-industries-holdings.example.com reembolso",
  "Pago de luz ENSA",
  "🍕 Cena de cumpleaños con la familia Wiśniewska-Kowalczyk en Casco Viejo",
];
const start = new Date("2026-10-01T12:00:00Z");
for (let index = 0; index < 1000; index++) {
  const day = new Date(start.getTime() + (index % 75) * 86_400_000);
  ledger.commitTransaction({
    accountId: index % 3 === 0 ? "acc-credit" : "acc-checking",
    type: index % 10 === 0 ? "Income" : "RealExpense",
    amountCents: index === 0 ? 123_456_789 : 100 + ((index * 7919) % 250_000),
    category: index % 2 === 0 ? "Groceries" : "Restaurantes y entretenimiento familiar",
    description: descriptions[index % descriptions.length] ?? "x",
    occurredOn: day.toISOString().slice(0, 10) as CivilDate,
  });
}

catalog.createTemplate({
  name: "Mensualidad del colegio bilingüe internacional de los niños (matrícula y transporte)",
  type: "RealExpense",
  category: "Educación",
  expectedCents: 1_234_567,
  assignedCycle: "Q15",
  dueDay: 20,
  cadence: "monthly",
  accountId: "acc-checking",
  maxGraceDays: 5,
  isActive: true,
});

for (let index = 0; index < 12; index++) {
  proposals.createProposal({
    idempotencyKey: `worst-${index}`,
    source: index % 2 === 0 ? "ai" : "mobile_capture",
    summary: `${descriptions[index % descriptions.length]} (${index + 1})`,
    payload: {
      action: "create_transaction",
      data: {
        accountId: "acc-checking",
        type: "RealExpense",
        amountCents: 99_999_999 - index,
        category: "Restaurantes y entretenimiento familiar",
        description: descriptions[index % descriptions.length] ?? "x",
        occurredOn: "2026-12-16" as CivilDate,
      },
    },
  });
}

handle.close();
console.log(dataDir);
