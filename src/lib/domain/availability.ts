/**
 * MOVIX Rent — Serviço Central de Disponibilidade e Calendário (Seção 3.4 do Documento Técnico).
 * Unifica cálculo de conflitos de períodos inclusivos, estados de bloqueio/locação e janelas diária, semanal e mensal.
 */
import { addDays, parseDateRange } from "@/lib/format";

export type AvailabilityBlockInput = {
  id: string;
  vehicle_id: string;
  kind: "rental" | "maintenance" | "unavailable";
  origin?: "rental" | "maintenance" | "manual" | "reservation" | "connect";
  period: string; // Postgres daterange, ex.: [2026-11-10,2026-11-15] ou [2026-11-10,2026-11-16)
  reason?: string | null;
  rental_id?: string | null;
  rental?: { code: string; status: string } | null;
};

export type CalendarViewMode = "dia" | "semana" | "mes";

export type AvailabilityCheckResult = {
  available: boolean;
  reason?: "archived" | "inactive" | "maintenance_status" | "period_conflict";
  conflicts: {
    blockId: string;
    kind: "rental" | "maintenance" | "unavailable";
    origin: string;
    start: string;
    end: string;
    label: string;
  }[];
};

/** Verifica se dois intervalos de data `YYYY-MM-DD` (inclusivos) possuem sobreposição. */
export function rangesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  return startA <= endB && endA >= startB;
}

/** Avalia disponibilidade de um veículo em um período `[start, end]` considerando status, arquivamento e bloqueios. */
export function evaluateVehicleAvailability(params: {
  vehicle: { id: string; status: string; archived_at?: string | null };
  start: string;
  end: string;
  blocks: AvailabilityBlockInput[];
  excludeRentalId?: string | null;
}): AvailabilityCheckResult {
  const { vehicle, start, end, blocks, excludeRentalId } = params;
  if (vehicle.archived_at) {
    return { available: false, reason: "archived", conflicts: [] };
  }
  if (vehicle.status === "inactive") {
    return { available: false, reason: "inactive", conflicts: [] };
  }
  if (vehicle.status === "maintenance") {
    return { available: false, reason: "maintenance_status", conflicts: [] };
  }

  const conflicts: AvailabilityCheckResult["conflicts"] = [];
  for (const b of blocks) {
    if (b.vehicle_id !== vehicle.id) continue;
    if (excludeRentalId && b.rental_id === excludeRentalId) continue;
    const range = parseDateRange(String(b.period));
    if (rangesOverlap(start, end, range.start, range.end)) {
      conflicts.push({
        blockId: b.id,
        kind: b.kind,
        origin: b.origin ?? b.kind,
        start: range.start,
        end: range.end,
        label: b.kind === "rental" ? (b.rental?.code ?? "Locação") : (b.reason ?? (b.kind === "maintenance" ? "Manutenção" : "Indisponível")),
      });
    }
  }

  if (conflicts.length > 0) {
    return { available: false, reason: "period_conflict", conflicts };
  }
  return { available: true, conflicts: [] };
}

/** Calcula a janela de datas para as visões diária (1 dia), semanal (7 dias) ou mensal (28–31 dias). */
export function buildCalendarWindow(params: {
  view: CalendarViewMode;
  referenceDate: string; // YYYY-MM-DD
  monthParam?: string; // YYYY-MM
}): {
  view: CalendarViewMode;
  first: string;
  last: string;
  days: string[];
  prevHref: string;
  nextHref: string;
  todayHref: string;
  title: string;
} {
  const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const { view, referenceDate, monthParam } = params;

  if (view === "dia") {
    const day = referenceDate;
    const prev = addDays(day, -1);
    const next = addDays(day, 1);
    const [y, m, d] = day.split("-").map(Number);
    return {
      view,
      first: day,
      last: day,
      days: [day],
      prevHref: `?visao=dia&data=${prev}`,
      nextHref: `?visao=dia&data=${next}`,
      todayHref: `?visao=dia`,
      title: `${String(d).padStart(2, "0")} de ${MONTHS[m - 1]} de ${y}`,
    };
  }

  if (view === "semana") {
    const first = referenceDate;
    const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
    const last = days[6];
    const prev = addDays(first, -7);
    const next = addDays(first, 7);
    const [y1, m1, d1] = first.split("-").map(Number);
    const [y2, m2, d2] = last.split("-").map(Number);
    const title =
      m1 === m2
        ? `${d1} a ${d2} de ${MONTHS[m1 - 1]} de ${y1}`
        : `${d1}/${String(m1).padStart(2, "0")} a ${d2}/${String(m2).padStart(2, "0")} de ${y2}`;
    return {
      view,
      first,
      last,
      days,
      prevHref: `?visao=semana&data=${prev}`,
      nextHref: `?visao=semana&data=${next}`,
      todayHref: `?visao=semana`,
      title,
    };
  }

  const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : referenceDate.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const days = Array.from({ length: daysInMonth }, (_, i) => addDays(first, i));

  return {
    view: "mes",
    first,
    last,
    days,
    prevHref: `?visao=mes&mes=${prev}`,
    nextHref: `?visao=mes&mes=${next}`,
    todayHref: `?visao=mes`,
    title: `${MONTHS[m - 1]} de ${y}`,
  };
}
