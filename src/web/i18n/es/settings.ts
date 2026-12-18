import type { settings as source } from "../en/settings";

export const settings: Record<keyof typeof source, string> = {
  "settings.title": "Configuración",
  "settings.description": "Preferencias de cada módulo y configuración general del sistema.",
  "settings.save": "Guardar",
  "settings.placeholder": "Ej.: {example}…",
  "settings.saved": "Configuración guardada.",
  "settings.loading": "Cargando configuración…",
  "settings.module.settings": "General",
  "settings.module.obligations": "Obligaciones",
  "settings.item.general.locale": "Idioma",
  "settings.item.general.privateMode": "Modo privado (oculta montos y nombres)",
  "settings.item.obligations.prepareLeadDays": "Días de aviso para preparar un pago",
  "settings.item.obligations.expiringLeadDays": "Días de aviso antes de que venza la gracia",
  "settings.option.general.locale.es": "Español",
  "settings.option.general.locale.en": "English",
};
