import type { mission as source } from "../en/mission";

export const mission: Record<keyof typeof source, string> = {
  "mission.collisionTitle": "Último Día de Pago de Tarjeta ({dueDate})",
  "mission.collisionDesc":
    "El último día para pagar este ciclo de la tarjeta es el {dueDate} hasta las 11:59 PM (faltan {days} días), coincidiendo con la quincena del 15. Puede pagar con anticipación dentro del ciclo para evitar demoras ACH antes del corte el {closeDate}.",
  "mission.quarantineTitle": "Cuarentena de Adelanto Activa ({cycleId})",
  "mission.quarantineLocked": "{amount} reservados hasta el {releaseDate}",
  "mission.decimoSurplus": "Excedente Real del Décimo",
  "mission.suggestedPrincipal": "Abono Extra Sugerido a Tarjeta",
  "mission.freeCashLabel": "Efectivo Libre Disponible",
  "mission.dailyRunway": "{amount} / día en {days} días restantes",
  "mission.checkingLabel": "Cuenta Corriente / Débito",
  "mission.unpaidBills": "Obligaciones pendientes del ciclo: {amount}",
  "mission.savingsLabel": "Ahorro de Emergencia",
  "mission.quarantinedReserve": "Reserva en cuarentena: {amount}",
  "mission.creditCardLabel": "Deuda Tarjeta de Crédito (2%/mes)",
  "mission.estInterest": "Interés est.: {amount} | Corte {closeDate}",
  "mission.infoAria": "Cómo se calcula {title}",
  "mission.infoFreeCash":
    "Cuenta Corriente física ({checking}) menos Reserva en Cuarentena ({quarantine}) menos Obligaciones Impagas del Ciclo ({unpaid}) menos Pendientes de Ciclos Previos ({prior}).",
  "mission.infoChecking":
    "Saldo inicial más la suma de todos los Ingresos, Gastos, Transferencias y Ajustes registrados en Cuenta Corriente ({balance}). Obligaciones aún impagas: {unpaid}.",
  "mission.infoSavings":
    "Saldo inicial más todas las Transferencias hacia Ahorro de Emergencia ({balance}). La cuarentena de adelanto ({quarantine}) es una reserva virtual dentro de Cuenta Corriente.",
  "mission.infoCreditCard":
    "Saldo inicial de deuda más consumos menos abonos y conciliaciones de estado de cuenta ({debt}). Interés mensual estimado: {interest}.",
  "mission.leaksTitle": "Señales de Fuga ({count})",
  "mission.noLeaks": "Sin fugas activas ni comprobantes faltantes en {cycleId}.",
  "mission.forecastTitle": "Proyección de Próximas 6 Quincenas",
  "mission.col.cycle": "Ciclo",
  "mission.col.expectedNet": "Neto Esperado",
  "mission.col.committed": "Comprometido",
  "mission.col.projectedFree": "Libre Proyectado",
  "leakTitle.FREE_CASH_OVERSPENT": "Efectivo Libre Excedido",
  "leakTitle.STATEMENT_VARIANCE": "Diferencia en Estado de Cuenta",
  "leakTitle.BILL_CREEP": "Factura Sobre Presupuesto",
  "leakTitle.MISSING_RECEIPT": "Comprobante Faltante",
  "leak.FREE_CASH_OVERSPENT": "El gasto discrecional superó el efectivo libre restante del ciclo.",
  "leak.STATEMENT_VARIANCE":
    "El saldo del estado de cuenta superó lo proyectado (intereses, ITBMS o cargos bancarios).",
  "leak.BILL_CREEP": "El monto pagado superó el presupuesto base de la plantilla.",
  "leak.MISSING_RECEIPT": "La obligación está marcada como pagada sin comprobante adjunto.",
};
