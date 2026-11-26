import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { requireOwner } from "@/lib/auth/context";
import { date, parseDateRange, todayIso } from "@/lib/format";
import { buildCalendarWindow, type CalendarViewMode } from "@/lib/domain/availability";
import { cn } from "@/lib/cn";
import { BlockForm } from "@/features/fleet/vehicle-widgets";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";

export const metadata = { title: "Calendário" };

const TONES = {
  reserved: { cls: "bg-accent/70 text-fg", badge: "info" as const, label: "Reservado (aguardando aceite)" },
  rented: { cls: "bg-primary text-white", badge: "primary" as const, label: "Alugado" },
  maintenance: { cls: "bg-warning text-fg", badge: "warning" as const, label: "Manutenção" },
  unavailable: { cls: "bg-subtle text-white", badge: "neutral" as const, label: "Indisponível" },
} as const;

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function CalendarPage({ searchParams }: PageProps<"/painel/calendario">) {
  const sp = await searchParams;
  const today = todayIso();
  const rawView = typeof sp.visao === "string" ? sp.visao : "mes";
  const view: CalendarViewMode = rawView === "dia" || rawView === "semana" ? rawView : "mes";
  const refDate = typeof sp.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) ? sp.data : today;
  const monthParam = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : undefined;

  const win = buildCalendarWindow({ view, referenceDate: refDate, monthParam });

  const { supabase, orgId } = await requireOwner();
  const [{ data: vehicles }, { data: blocks }] = await Promise.all([
    supabase.from("vehicles").select("id, brand, model, plate, category, status").eq("organization_id", orgId).is("archived_at", null).order("brand"),
    supabase
      .from("vehicle_availability_blocks")
      .select("id, vehicle_id, kind, origin, period, reason, rental_id, rental:rentals(id, code, status, renter:profiles!rentals_renter_id_fkey(full_name))")
      .eq("organization_id", orgId)
      .overlaps("period", `[${win.first},${win.last}]`),
  ]);

  const cellState = (vehicleId: string, day: string) => {
    for (const b of blocks ?? []) {
      if (b.vehicle_id !== vehicleId) continue;
      const r = parseDateRange(String(b.period));
      if (day < r.start || day > r.end) continue;
      const rental = b.rental as unknown as { id: string; code: string; status: string; renter?: { full_name: string } | null } | null;
      if (b.kind === "rental") {
        const tone = rental?.status === "active" || rental?.status === "completed" ? ("rented" as const) : ("reserved" as const);
        return {
          tone,
          title: rental?.code ?? "Locação",
          detail: rental?.renter?.full_name ?? "Locatário",
          href: rental?.id ? `/painel/contratos/${rental.id}` : undefined,
          period: `${date(r.start)} a ${date(r.end)}`,
          origin: b.origin ?? "rental",
        };
      }
      return {
        tone: b.kind as "maintenance" | "unavailable",
        title: b.reason ?? (b.kind === "maintenance" ? "Manutenção" : "Indisponível"),
        detail: b.origin === "maintenance" ? "Manutenção programada" : "Bloqueio manual",
        href: `/painel/frota/${vehicleId}`,
        period: `${date(r.start)} a ${date(r.end)}`,
        origin: b.origin ?? b.kind,
      };
    }
    return null;
  };

  const list = vehicles ?? [];
  return (
    <>
      <PageHeader
        title="Calendário de disponibilidade"
        description="Reservas, locações e bloqueios por veículo com validação transacional contra sobreposição no banco."
        actions={
          <div className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs font-medium" role="tablist" aria-label="Modo de visualização do calendário">
            {(
              [
                ["dia", "Diária"],
                ["semana", "Semanal"],
                ["mes", "Mensal"],
              ] as const
            ).map(([k, label]) => (
              <Link
                key={k}
                href={`?visao=${k}`}
                role="tab"
                aria-selected={view === k}
                className={cn(
                  "rounded-lg px-3 py-1.5 transition-colors",
                  view === k ? "bg-primary text-white shadow-xs" : "text-muted hover:text-fg",
                )}
              >
                {label}
              </Link>
            ))}
          </div>
        }
      />
      <Card className="mb-5">
        <CardHeader
          title={<span className="capitalize">{win.title}</span>}
          action={
            <div className="flex gap-1">
              <Link href={win.prevHref} className={buttonClass("ghost", "icon")} aria-label="Período anterior"><ChevronLeft className="size-4" /></Link>
              <Link href={win.todayHref} className={buttonClass("ghost", "sm")}>Hoje</Link>
              <Link href={win.nextHref} className={buttonClass("ghost", "icon")} aria-label="Próximo período"><ChevronRight className="size-4" /></Link>
            </div>
          }
        />
        {list.length === 0 ? (
          <CardBody><EmptyState icon={CalendarDays} title="Sem veículos" description="Cadastre veículos para ver o calendário." /></CardBody>
        ) : view === "dia" ? (
          <ul className="divide-y divide-border">
            {list.map((v) => {
              const st = cellState(v.id, win.first);
              return (
                <li key={v.id} className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                  <div>
                    <Link href={`/painel/frota/${v.id}`} className="font-medium text-fg hover:text-primary">{v.brand} {v.model}</Link>
                    <span className="ml-2 font-mono text-xs text-muted">{v.plate}</span>
                  </div>
                  {st ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={TONES[st.tone].badge}>{TONES[st.tone].label}</Badge>
                      {st.href ? (
                        <Link href={st.href} className="font-medium text-primary hover:underline">{st.title}</Link>
                      ) : (
                        <span className="font-medium">{st.title}</span>
                      )}
                      <span className="text-xs text-muted">({st.detail} · {st.period})</span>
                    </div>
                  ) : (
                    <Badge tone="success">Disponível no dia</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        ) : view === "semana" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-xs">
              <caption className="sr-only">Ocupação semanal dos veículos ({win.title})</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 w-44 bg-surface px-4 py-2.5 text-left font-semibold text-muted">Veículo</th>
                  {win.days.map((d) => {
                    const wd = WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()];
                    return (
                      <th key={d} scope="col" className={cn("px-2 py-2 text-center font-medium text-subtle", d === today && "text-primary")}>
                        <span className="block text-[10px] uppercase">{wd}</span>
                        <span className="text-sm font-semibold">{d.slice(8, 10)}/{d.slice(5, 7)}</span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id}>
                    <th scope="row" className="sticky left-0 z-10 border-t border-border bg-surface px-4 py-2.5 text-left font-medium">
                      <Link href={`/painel/frota/${v.id}`} className="hover:text-primary">{v.brand} {v.model}</Link>
                      <span className="block font-mono text-[10px] text-muted">{v.plate}</span>
                    </th>
                    {win.days.map((d) => {
                      const st = cellState(v.id, d);
                      return (
                        <td key={d} className={cn("border-t border-border p-1 align-top", d === today && "bg-primary-soft/40")}>
                          {st ? (
                            <Link
                              href={st.href ?? `/painel/frota/${v.id}`}
                              className={cn("block rounded-md px-2 py-1.5 text-[11px] leading-tight transition hover:opacity-90", TONES[st.tone].cls)}
                              title={`${TONES[st.tone].label} — ${st.title} (${st.period})`}
                            >
                              <span className="block truncate font-semibold">{st.title}</span>
                              <span className="block truncate opacity-85">{st.detail}</span>
                            </Link>
                          ) : (
                            <div className="grid h-10 place-items-center rounded-md bg-surface-2 text-[10px] text-subtle">Livre</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-separate border-spacing-0 text-xs">
              <caption className="sr-only">Ocupação dos veículos em {win.title}</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 w-44 bg-surface px-4 py-2 text-left font-semibold text-muted">Veículo</th>
                  {win.days.map((d) => (
                    <th key={d} scope="col" className={cn("w-7 py-2 text-center font-medium text-subtle", d === today && "text-primary")}>{Number(d.slice(8))}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id}>
                    <th scope="row" className="sticky left-0 z-10 border-t border-border bg-surface px-4 py-2 text-left font-medium">
                      <Link href={`/painel/frota/${v.id}`} className="hover:text-primary">{v.brand} {v.model}</Link>
                      <span className="block font-mono text-[10px] text-muted">{v.plate}</span>
                    </th>
                    {win.days.map((d) => {
                      const st = cellState(v.id, d);
                      return (
                        <td key={d} className={cn("border-t border-border p-0.5", d === today && "bg-primary-soft/50")}>
                          <div
                            className={cn("h-6 rounded-sm", st ? TONES[st.tone].cls : "bg-surface-2")}
                            title={st ? `${TONES[st.tone].label} — ${st.title}` : "Disponível"}
                            aria-label={`${Number(d.slice(8))}: ${st ? TONES[st.tone].label : "Disponível"}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap gap-4 border-t border-border px-5 py-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-surface-2 ring-1 ring-border" /> Disponível</span>
          {Object.values(TONES).map((t) => (
            <span key={t.label} className="inline-flex items-center gap-1.5"><span className={cn("size-3 rounded-sm", t.cls)} /> {t.label}</span>
          ))}
        </div>
      </Card>
      {list.length > 0 && (
        <Card>
          <CardHeader title="Bloquear período" description="Para manutenção ou indisponibilidade. Reservas são criadas ao emitir contratos." />
          <CardBody><BlockForm vehicles={list.map((v) => ({ id: v.id, label: `${v.brand} ${v.model} · ${v.plate}` }))} /></CardBody>
        </Card>
      )}
    </>
  );
}
