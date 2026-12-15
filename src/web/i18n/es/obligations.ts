import type { obligations as source } from "../en/obligations";

export const obligations: Record<keyof typeof source, string> = {
  "obligations.title": "Obligaciones del Ciclo — {cycleId}",
  "obligations.subtitle":
    "Marque facturas como pagadas con ajuste opcional del monto real y comprobante adjunto (JPEG, PNG, WebP, PDF).",
  "obligations.totalCommitted": "Total comprometido: {amount}",
  "obligations.col.obligation": "Obligación",
  "obligations.col.due": "Vence",
  "obligations.col.type": "Tipo",
  "obligations.col.baseline": "Base",
  "obligations.col.actual": "Real ($)",
  "obligations.col.status": "Estado",
  "obligations.col.action": "Acción",
  "obligations.actualAria": "Monto real para {name}",
  "obligations.viewReceipt": "Ver Comprobante",
  "obligations.noProof": "Sin comprobante",
  "obligations.payProof": "Pagar + Comprobante",
  "obligations.markPaid": "Marcar Pagado",
  "obligations.payFailed": "No se pudo registrar el pago",
  "obligations.priorTitle": "Obligaciones Pendientes de Ciclos Anteriores ({count})",
  "obligations.priorSubtitle":
    "Obligaciones sin pagar de ciclos previos (incluye movimientos tentativos rechazados). Se descuentan del Efectivo Libre hasta pagarse.",
  "obligations.priorEmpty": "No hay obligaciones pendientes de ciclos anteriores.",
  "obligations.manageTitle": "Crear y Administrar Obligaciones",
  "obligations.manageSubtitle":
    "Cree nuevas obligaciones (Servicios, Suscripciones, Tarjetas o tipos personalizados) y edite ciclo, vencimiento, días de gracia o monto esperado.",
  "obligations.createBtn": "Crear Obligación",
  "obligations.typeLabel": "Tipo de Obligación",
  "obligations.newTypePlaceholder": "Nuevo tipo (ej., Educación)",
  "obligations.addTypeBtn": "Nuevo Tipo",
  "obligations.graceDaysLabel": "Días máximos de gracia (0-30)",
  "obligations.graceDaysShort": "+{days}d gracia",
  "obligations.cardLinkModeNew": "Crear nueva cuenta de Tarjeta de Crédito",
  "obligations.cardLinkModeExisting": "Vincular cuenta/tarjeta existente",
  "obligations.typeSystem.services": "Servicios",
  "obligations.typeSystem.subscriptions": "Suscripciones",
  "obligations.typeSystem.cards": "Tarjetas",
};
