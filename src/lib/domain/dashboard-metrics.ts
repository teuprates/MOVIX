/**
 * MOVIX Rent — Métricas Padronizadas e Glossário do Painel Administrativo (Seção 3.2 do Documento Técnico).
 * Garante que todas as regras financeiras e operacionais sejam determinísticas, auditáveis e reproduzíveis.
 */
import { parseDateRange } from "@/lib/format";

export type DashboardGlossaryItem = {
  key: string;
  title: string;
  formula: string;
  rule: string;
  drilldownHref: string;
};

export const DASHBOARD_GLOSSARY: DashboardGlossaryItem[] = [
  {
    key: "ocupacao",
    title: "Taxa de Ocupação da Frota",
    formula: "(Soma de dias reservados/alugados no período ÷ (Veículos elegíveis × Dias do período)) × 100",
    rule: "Considera apenas veículos ativos elegíveis (exclui veículos arquivados ou inativos). Veículos bloqueados em manutenção são contabilizados separadamente no indicador 'Em manutenção'.",
    drilldownHref: "/painel/calendario",
  },
  {
    key: "receita_realizada",
    title: "Receita Realizada",
    formula: "Soma de valores efetivamente pagos (status 'paid' ou 'partially_paid') − Estornos ('refunded_amount')",
    rule: "Nunca soma parcelas apenas previstas ou pendentes. Diferencia baixas manuais auditadas de pagamentos simulados.",
    drilldownHref: "/painel/financeiro?tipo=receita",
  },
  {
    key: "a_receber",
    title: "Valores a Receber",
    formula: "Soma do saldo em aberto (amount − paid_amount) de parcelas pendentes de contratos ativos ou encerrados",
    rule: "Não inclui pagamentos já confirmados nem parcelas de contratos cancelados ou ainda não aceitos.",
    drilldownHref: "/painel/financeiro?tipo=a_receber",
  },
  {
    key: "inadimplencia",
    title: "Parcelas em Atraso (Inadimplência)",
    formula: "Soma do saldo em aberto de parcelas pendentes/parciais com vencimento anterior à data atual",
    rule: "Classificadas automaticamente a partir da meia-noite (fuso America/Sao_Paulo) após a data de vencimento.",
    drilldownHref: "/painel/financeiro?tipo=vencida",
  },
  {
    key: "lucro_operacional",
    title: "Lucro Operacional Estimado",
    formula: "Receita Realizada Líquida no período − Despesas Registradas no período",
    rule: "Inclui despesas diretas de manutenção concluída, multas pagas pela locadora, seguro, IPVA, combustível e limpeza.",
    drilldownHref: "/painel/financeiro",
  },
];

/** Calcula a ocupação de cada veículo e a taxa média da frota elegível em um intervalo `[periodStart, periodEnd]`. */
export function computeFleetOccupancy(params: {
  vehicles: { id: string; status: string; archived_at?: string | null }[];
  rentalBlocks: { vehicle_id: string; period: string }[];
  periodStart: string;
  periodEnd: string;
}): {
  periodDays: number;
  eligibleCount: number;
  occupancyPct: number;
  daysByVehicle: Record<string, number>;
} {
  const { vehicles, rentalBlocks, periodStart, periodEnd } = params;
  const periodDays = Math.max(1, Math.round((Date.parse(periodEnd) - Date.parse(periodStart)) / 86_400_000) + 1);
  const eligible = vehicles.filter((v) => !v.archived_at && v.status !== "inactive");
  const daysByVehicle: Record<string, number> = {};

  for (const v of vehicles) {
    let days = 0;
    for (const b of rentalBlocks) {
      if (b.vehicle_id !== v.id) continue;
      const r = parseDateRange(String(b.period));
      const s = r.start < periodStart ? periodStart : r.start;
      const e = r.end > periodEnd ? periodEnd : r.end;
      if (e >= s) {
        days += Math.round((Date.parse(e) - Date.parse(s)) / 86_400_000) + 1;
      }
    }
    daysByVehicle[v.id] = Math.min(periodDays, days);
  }

  if (eligible.length === 0) {
    return { periodDays, eligibleCount: 0, occupancyPct: 0, daysByVehicle };
  }

  const totalUsedDays = eligible.reduce((sum, v) => sum + (daysByVehicle[v.id] ?? 0), 0);
  const occupancyPct = Math.min(100, Math.round((totalUsedDays / (eligible.length * periodDays)) * 100));

  return {
    periodDays,
    eligibleCount: eligible.length,
    occupancyPct,
    daysByVehicle,
  };
}
