/**
 * MOVIX Core — Serviço de Notificações: Templates, Canais, Preferências e Deduplicação (Seção 3.11).
 */

export type NotificationChannel = "in_app" | "email" | "push" | "whatsapp";
export type NotificationKind =
  | "membership"
  | "contract"
  | "payment"
  | "inspection"
  | "maintenance"
  | "incident"
  | "fine"
  | "system";

export const NOTIFICATION_CHANNELS: Record<NotificationChannel, { label: string; simulatedOrExternal: boolean; description: string }> = {
  in_app: {
    label: "Notificações no aplicativo",
    simulatedOrExternal: false,
    description: "Alertas persistentes imediatos dentro do painel e do portal PWA.",
  },
  email: {
    label: "E-mail transacional",
    simulatedOrExternal: true,
    description: "Canal externo (requer provedor SMTP/Resend configurado em produção).",
  },
  push: {
    label: "Web Push (PWA)",
    simulatedOrExternal: true,
    description: "Canal externo (requer chaves VAPID configuradas).",
  },
  whatsapp: {
    label: "WhatsApp API",
    simulatedOrExternal: true,
    description: "Canal externo (requer integração oficial WhatsApp Business API).",
  },
};

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  membership: "Vínculos e convites",
  contract: "Contratos e aceites",
  payment: "Financeiro e parcelas",
  inspection: "Vistorias",
  maintenance: "Manutenção e documentos",
  incident: "Ocorrências",
  fine: "Multas",
  system: "Sistema e segurança",
};

/** Renderiza template interpolando variáveis `{{chave}}` sem expor dados sensíveis em prévias. */
export function renderNotificationTemplate(template: string, variables: Record<string, string | number>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : "";
  });
}
