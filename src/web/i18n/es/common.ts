import type { common as source } from "../en/common";

export const common: Record<keyof typeof source, string> = {
  "app.documentTitle": "Agatha",
  "header.title": "Agatha",
  "header.loading": "Cargando…",
  "nav.ariaLabel": "Secciones principales",
  "nav.mission": "Dashboard",
  "nav.obligations": "Obligaciones",
  "nav.ledger": "Libro",
  "nav.skipToContent": "Saltar al contenido",
  "nav.rules": "Reglas",
  "actions.languageAria": "Idioma",
  "cycle.daysLeft.one": "Queda {count} día",
  "cycle.daysLeft.other": "Quedan {count} días",
  "errors.loadDashboard": "No se pudo cargar el dashboard.",
  "txType.Income": "Ingreso",
  "txType.RealExpense": "Gasto",
  "txType.Transfer": "Transferencia",
  "txType.ReconciliationAdjustment": "Ajuste de conciliación",
  "manage.cancelBtn": "Cancelar",
  "manage.savedNotice": "Cambios guardados.",
  "common.close": "Cerrar",
};
