export const mission = {
  "mission.collisionTitle": "Credit Card Last Day to Pay ({dueDate})",
  "mission.collisionDesc":
    "The last day to pay this credit card cycle is {dueDate} until 11:59 PM ({days} days remaining) — overlapping with Q15 payday. You may pay earlier in the cycle to avoid ACH delays before the {closeDate} closing date.",
  "mission.quarantineTitle": "Carryover Quarantine Active ({cycleId})",
  "mission.quarantineLocked": "{amount} locked until {releaseDate}",
  "mission.decimoSurplus": "True Decimo Surplus",
  "mission.suggestedPrincipal": "Suggested Extra CC Principal",
  "mission.freeCashLabel": "Safe-to-Spend Free Cash",
  "mission.dailyRunway": "{amount} / day across {days} remaining days",
  "mission.checkingLabel": "Physical Checking / Debit",
  "mission.unpaidBills": "Unpaid cycle bills: {amount}",
  "mission.savingsLabel": "Emergency Savings",
  "mission.quarantinedReserve": "Quarantined reserve: {amount}",
  "mission.creditCardLabel": "Credit Card Debt (2%/mo)",
  "mission.estInterest": "Est. interest: {amount} | Close {closeDate}",
  "mission.infoAria": "How {title} is calculated",
  "mission.infoFreeCash":
    "Physical Checking ({checking}) minus Quarantined Reserve ({quarantine}) minus Unpaid Cycle Bills ({unpaid}) minus Prior-Cycle Unpaid ({prior}).",
  "mission.infoChecking":
    "Opening balance plus all posted Income, Expenses, Transfers, and Adjustments on Checking ({balance}). Pending cycle bills: {unpaid}.",
  "mission.infoSavings":
    "Opening balance plus all Transfers into Emergency Savings ({balance}). Virtual carryover quarantine ({quarantine}) is tracked separately inside Checking.",
  "mission.infoCreditCard":
    "Opening card balance plus charges minus payments and statement reconciliations ({debt}). Estimated monthly interest: {interest}.",
  "mission.leaksTitle": "Leak Detection Signals ({count})",
  "mission.noLeaks": "No active cash-flow leaks or missing receipts in {cycleId}.",
  "mission.forecastTitle": "Rolling 6-Cycle Forecast",
  "mission.col.cycle": "Cycle",
  "mission.col.expectedNet": "Expected Net",
  "mission.col.committed": "Committed",
  "mission.col.projectedFree": "Projected Free",
  "leakTitle.FREE_CASH_OVERSPENT": "Free Cash Exceeded",
  "leakTitle.STATEMENT_VARIANCE": "Statement Variance",
  "leakTitle.BILL_CREEP": "Bill Above Baseline",
  "leakTitle.MISSING_RECEIPT": "Missing Receipt",
  "leak.FREE_CASH_OVERSPENT": "Discretionary spending exceeded remaining cycle Free Cash.",
  "leak.STATEMENT_VARIANCE":
    "Bank statement debt exceeded projected balance (interest, ITBMS, or bank fees).",
  "leak.BILL_CREEP": "Actual bill amount exceeded the baseline template.",
  "leak.MISSING_RECEIPT": "Obligation is marked paid without an attached receipt.",
} as const;
