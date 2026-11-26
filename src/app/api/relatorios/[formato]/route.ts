import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { ownerActionContext } from "@/lib/auth/context";
import { loadFinance, parsePeriod } from "@/features/finance/queries";
import { computeFleetOccupancy } from "@/lib/domain/dashboard-metrics";
import { PdfBuilder } from "@/lib/reports/pdf";
import { publicUrl } from "@/lib/storage";
import { brl, date, dateTime, num, todayIso } from "@/lib/format";
import {
  EXPENSE_CATEGORY,
  INSPECTION_KIND,
  INSPECTION_STATUS,
  INSTALLMENT_STATUS,
  MAINTENANCE_KIND,
  MAINTENANCE_STATUS,
  PAYMENT_METHOD,
  RENTAL_STATUS,
  VEHICLE_CATEGORY,
  VEHICLE_STATUS,
} from "@/lib/labels";
import { maskDocument } from "@/lib/validation/br";

const REPORT_TYPES = ["financeiro", "frota", "contratos", "ocupacao", "parcelas", "manutencao", "vistorias"] as const;
type ReportType = (typeof REPORT_TYPES)[number];

const REPORT_TITLES: Record<ReportType, string> = {
  financeiro: "Relatório Financeiro (Receitas e Despesas)",
  frota: "Relatório Operacional de Frota",
  contratos: "Relatório de Contratos e Locações",
  ocupacao: "Relatório de Ocupação da Frota",
  parcelas: "Relatório de Parcelas e Inadimplência",
  manutencao: "Relatório de Manutenção Preventiva e Corretiva",
  vistorias: "Relatório de Vistorias de Retirada e Devolução",
};

/**
 * Relatórios padronizados da locadora ATIVA (Seção 3.12 do Documento Técnico).
 * Formatos: /api/relatorios/pdf e /api/relatorios/xlsx
 * Parâmetros: ?tipo=financeiro|frota|contratos|ocupacao|parcelas|manutencao|vistorias&de=&ate=&veiculo=
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/relatorios/[formato]">) {
  const { formato } = await ctx.params;
  if (formato !== "pdf" && formato !== "xlsx") return NextResponse.json({ error: "Formato inválido" }, { status: 400 });
  let owner;
  try {
    owner = await ownerActionContext("report:export");
  } catch {
    return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  }

  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const rawType = typeof sp.tipo === "string" ? sp.tipo : "financeiro";
  const reportType: ReportType = (REPORT_TYPES as readonly string[]).includes(rawType) ? (rawType as ReportType) : "financeiro";
  const filter = parsePeriod(sp);

  const { data: org } = await owner.supabase
    .from("organizations")
    .select("name, document, phone, primary_color, logo_path")
    .eq("id", owner.orgId)
    .single();
  if (!org) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });

  const generatedAt = dateTime(new Date());
  const fileBase = `relatorio-${reportType}-${filter.from}-a-${filter.to}`;
  const argb = `FF${org.primary_color.replace("#", "").toUpperCase()}`;
  const moneyFmt = '"R$" #,##0.00';

  const styleExcelHeader = (ws: ExcelJS.Worksheet) => {
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  // ---------------------------------------------------------------------------
  // 1) RELATÓRIO FINANCEIRO (Padrão)
  // ---------------------------------------------------------------------------
  if (reportType === "financeiro") {
    const fin = await loadFinance(owner.supabase, owner.orgId, filter);
    const vehicle = fin.vehicles.find((v) => v.id === filter.vehicleId);
    const scope = `${date(filter.from)} a ${date(filter.to)}${vehicle ? ` · ${vehicle.brand} ${vehicle.model} (${vehicle.plate})` : " · toda a frota"}`;

    if (formato === "xlsx") {
      const wb = new ExcelJS.Workbook();
      wb.creator = "MOVIX";
      wb.created = new Date();

      const resumo = wb.addWorksheet("Resumo");
      resumo.columns = [{ header: org.name, key: "k", width: 36 }, { header: "", key: "v", width: 30 }];
      styleExcelHeader(resumo);
      resumo.addRows([
        { k: "Relatório", v: REPORT_TITLES.financeiro },
        { k: "Documento", v: maskDocument(org.document) },
        { k: "Período e filtros", v: scope },
        { k: "Receitas líquidas confirmadas", v: fin.revenue },
        { k: "Despesas", v: fin.expenseTotal },
        { k: "Lucro operacional estimado", v: fin.profit },
        { k: "A receber", v: fin.receivable },
        { k: "Em atraso (inadimplência)", v: fin.overdueTotal },
        { k: "Estornos no período", v: fin.refundedTotal ?? 0 },
        { k: "Gerado em", v: generatedAt },
      ]);
      for (let r = 5; r <= 10; r++) resumo.getCell(`B${r}`).numFmt = moneyFmt;

      const rec = wb.addWorksheet("Receitas");
      rec.columns = [
        { header: "Contrato", key: "code", width: 16 },
        { header: "Parcela", key: "n", width: 9 },
        { header: "Locatário", key: "renter", width: 28 },
        { header: "Veículo", key: "vehicle", width: 26 },
        { header: "Pago em", key: "paid", width: 18 },
        { header: "Método", key: "method", width: 22 },
        { header: "Valor Pago", key: "amount", width: 14, style: { numFmt: moneyFmt } },
      ];
      styleExcelHeader(rec);
      fin.payments.forEach((p) =>
        rec.addRow({
          code: p.rental.code,
          n: p.number,
          renter: p.rental.renter?.full_name,
          vehicle: `${p.rental.vehicle.brand} ${p.rental.vehicle.model} ${p.rental.vehicle.plate}`,
          paid: dateTime(p.paid_at),
          method: PAYMENT_METHOD[p.payment_method as keyof typeof PAYMENT_METHOD] ?? p.payment_method,
          amount: Number(p.paid_amount ?? p.amount) - Number(p.refunded_amount ?? 0),
        }),
      );

      const des = wb.addWorksheet("Despesas");
      des.columns = [
        { header: "Data", key: "date", width: 12 },
        { header: "Categoria", key: "cat", width: 16 },
        { header: "Descrição", key: "desc", width: 40 },
        { header: "Veículo", key: "vehicle", width: 26 },
        { header: "Valor", key: "amount", width: 14, style: { numFmt: moneyFmt } },
      ];
      styleExcelHeader(des);
      fin.expenses.forEach((e) =>
        des.addRow({
          date: date(e.spent_at),
          cat: EXPENSE_CATEGORY[e.category],
          desc: e.description ?? "",
          vehicle: e.vehicle ? `${e.vehicle.brand} ${e.vehicle.model} ${e.vehicle.plate}` : "Geral",
          amount: Number(e.amount),
        }),
      );

      const veh = wb.addWorksheet("Por veículo");
      veh.columns = [
        { header: "Veículo", key: "label", width: 28 },
        { header: "Placa", key: "plate", width: 10 },
        { header: "Receitas", key: "revenue", width: 14, style: { numFmt: moneyFmt } },
        { header: "Despesas", key: "expenses", width: 14, style: { numFmt: moneyFmt } },
        { header: "Lucro", key: "profit", width: 14, style: { numFmt: moneyFmt } },
      ];
      styleExcelHeader(veh);
      fin.byVehicle.forEach((v) => veh.addRow(v));

      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(Buffer.from(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const pdf = await PdfBuilder.create(
      { name: org.name, document: maskDocument(org.document), phone: org.phone, color: org.primary_color, logoUrl: publicUrl(owner.supabase, org.logo_path) },
      "Relatório financeiro",
    );
    pdf.heading("Relatório financeiro");
    pdf.paragraph(`Período e parâmetros: ${scope} · Gerado em ${generatedAt}`, 9, { muted: true });
    pdf.box("Receitas incluem baixas manuais auditadas e pagamentos SIMULADOS registrados no MOVIX (líquidos de estornos).", "warning");
    pdf.subheading("Resumo conciliado");
    pdf.keyValues([
      ["Receitas realizadas", brl(fin.revenue)],
      ["Despesas", brl(fin.expenseTotal)],
      ["Lucro estimado", brl(fin.profit)],
      ["A receber", brl(fin.receivable)],
      ["Em atraso", brl(fin.overdueTotal)],
      ["Lançamentos", `${fin.payments.length} receitas · ${fin.expenses.length} despesas`],
    ]);
    pdf.subheading("Por mês");
    pdf.table(["Mês", "Receitas", "Despesas", "Saldo"], fin.months.map((m) => [m.month, brl(m.receitas), brl(m.despesas), brl(m.receitas - m.despesas)]), [2, 2, 2, 2], ["left", "right", "right", "right"]);
    pdf.subheading("Lucro estimado por veículo");
    pdf.table(["Veículo", "Receitas", "Despesas", "Lucro"], fin.byVehicle.map((v) => [`${v.label} ${v.plate}`, brl(v.revenue), brl(v.expenses), brl(v.profit)]), [4, 2, 2, 2], ["left", "right", "right", "right"]);
    pdf.subheading("Despesas por categoria");
    pdf.table(["Categoria", "Valor"], fin.byCategory.map((c) => [c.label, brl(c.value)]), [3, 2], ["left", "right"]);
    pdf.subheading("Recebimentos");
    pdf.table(["Contrato", "Parc.", "Locatário", "Pago em", "Valor"], fin.payments.map((p) => [p.rental.code, String(p.number), p.rental.renter?.full_name ?? "", dateTime(p.paid_at), brl(Number(p.paid_amount ?? p.amount) - Number(p.refunded_amount ?? 0))]), [2, 1, 3, 2.4, 1.6], ["left", "left", "left", "left", "right"]);
    pdf.subheading("Despesas");
    pdf.table(["Data", "Categoria", "Descrição", "Valor"], fin.expenses.map((e) => [date(e.spent_at), EXPENSE_CATEGORY[e.category], e.description ?? "", brl(e.amount)]), [1.4, 1.6, 4, 1.6], ["left", "left", "left", "right"]);
    const bytes = await pdf.finish(`${org.name} · Gerado pelo MOVIX em ${generatedAt}`);
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fileBase}.pdf"`, "Cache-Control": "private, no-store" },
    });
  }

  // ---------------------------------------------------------------------------
  // 2) DEMAIS RELATÓRIOS OPERACIONAIS PADRONIZADOS (Frota, Contratos, Ocupação, Parcelas, Manutenção, Vistorias)
  // ---------------------------------------------------------------------------
  const title = REPORT_TITLES[reportType];
  const scope = `${date(filter.from)} a ${date(filter.to)}`;
  let columns: string[] = [];
  let rows: string[][] = [];
  const summaryPairs: [string, string][] = [
    ["Locadora", org.name],
    ["Documento", maskDocument(org.document)],
    ["Período de referência", scope],
    ["Gerado em", generatedAt],
  ];

  if (reportType === "frota") {
    const { data: vehicles } = await owner.supabase.from("vehicles").select("*").eq("organization_id", owner.orgId).is("archived_at", null).order("brand");
    const list = vehicles ?? [];
    columns = ["Veículo", "Placa", "Categoria", "Ano", "Km", "Diária", "Status"];
    rows = list.map((v) => [
      `${v.brand} ${v.model}`,
      v.plate,
      VEHICLE_CATEGORY[(v.category ?? "hatch") as keyof typeof VEHICLE_CATEGORY] ?? "Hatch",
      String(v.year),
      `${num(v.mileage)} km`,
      brl(v.daily_price),
      VEHICLE_STATUS[v.status as keyof typeof VEHICLE_STATUS] ?? v.status,
    ]);
    summaryPairs.push(["Total de veículos ativos", String(list.length)]);
  } else if (reportType === "contratos") {
    let q = owner.supabase
      .from("rentals")
      .select("code, start_date, end_date, modality, total_amount, status, vehicle:vehicles(brand, model, plate), renter:profiles!rentals_renter_id_fkey(full_name)")
      .eq("organization_id", owner.orgId)
      .gte("start_date", filter.from)
      .lte("start_date", filter.to)
      .order("start_date", { ascending: false });
    if (filter.vehicleId) q = q.eq("vehicle_id", filter.vehicleId);
    const { data: rentals } = await q;
    const list = (rentals ?? []) as unknown as {
      code: string;
      start_date: string;
      end_date: string;
      total_amount: number;
      status: string;
      vehicle: { brand: string; model: string; plate: string };
      renter: { full_name: string } | null;
    }[];
    const totalContracted = list.filter((r) => r.status !== "cancelled").reduce((s, r) => s + Number(r.total_amount), 0);
    columns = ["Código", "Veículo", "Locatário", "Período", "Valor Total", "Status"];
    rows = list.map((r) => [
      r.code,
      `${r.vehicle.brand} ${r.vehicle.model} (${r.vehicle.plate})`,
      r.renter?.full_name ?? "—",
      `${date(r.start_date)} a ${date(r.end_date)}`,
      brl(r.total_amount),
      RENTAL_STATUS[r.status as keyof typeof RENTAL_STATUS] ?? r.status,
    ]);
    summaryPairs.push(["Contratos no período", String(list.length)], ["Volume contratado (exceto cancelados)", brl(totalContracted)]);
  } else if (reportType === "ocupacao") {
    const [{ data: vehicles }, { data: blocks }] = await Promise.all([
      owner.supabase.from("vehicles").select("id, brand, model, plate, status, archived_at").eq("organization_id", owner.orgId).is("archived_at", null).order("brand"),
      owner.supabase
        .from("vehicle_availability_blocks")
        .select("vehicle_id, period")
        .eq("organization_id", owner.orgId)
        .eq("kind", "rental")
        .overlaps("period", `[${filter.from},${filter.to}]`),
    ]);
    const list = vehicles ?? [];
    const occ = computeFleetOccupancy({
      vehicles: list,
      rentalBlocks: (blocks ?? []).map((b) => ({ vehicle_id: b.vehicle_id, period: String(b.period) })),
      periodStart: filter.from,
      periodEnd: filter.to,
    });
    columns = ["Veículo", "Placa", "Status Atual", "Dias Alugados", "Dias do Período", "Taxa de Ocupação"];
    rows = list.map((v) => {
      const used = occ.daysByVehicle[v.id] ?? 0;
      const pct = Math.round((used / occ.periodDays) * 100);
      return [
        `${v.brand} ${v.model}`,
        v.plate,
        VEHICLE_STATUS[v.status as keyof typeof VEHICLE_STATUS] ?? v.status,
        String(used),
        String(occ.periodDays),
        `${pct}%`,
      ];
    });
    summaryPairs.push(["Veículos elegíveis", String(occ.eligibleCount)], ["Ocupação média no período", `${occ.occupancyPct}%`]);
  } else if (reportType === "parcelas") {
    const today = todayIso();
    let q = owner.supabase
      .from("installments")
      .select("number, due_date, amount, paid_amount, refunded_amount, status, payment_method, rental:rentals!inner(code, vehicle_id, renter:profiles!rentals_renter_id_fkey(full_name))")
      .eq("organization_id", owner.orgId)
      .gte("due_date", filter.from)
      .lte("due_date", filter.to)
      .order("due_date");
    if (filter.vehicleId) q = q.eq("rental.vehicle_id", filter.vehicleId);
    const { data: inst } = await q;
    const list = (inst ?? []) as unknown as {
      number: number;
      due_date: string;
      amount: number;
      paid_amount?: number;
      refunded_amount?: number;
      status: string;
      rental: { code: string; renter: { full_name: string } | null };
    }[];
    columns = ["Contrato", "Parcela", "Locatário", "Vencimento", "Valor", "Pago", "Status"];
    rows = list.map((i) => {
      const displaySt = i.status === "pending" && i.due_date < today ? "overdue" : i.status;
      return [
        i.rental.code,
        `${i.number}ª`,
        i.rental.renter?.full_name ?? "—",
        date(i.due_date),
        brl(i.amount),
        brl(Number(i.paid_amount ?? (i.status === "paid" ? i.amount : 0))),
        INSTALLMENT_STATUS[displaySt as keyof typeof INSTALLMENT_STATUS] ?? displaySt,
      ];
    });
    summaryPairs.push(["Total de parcelas no período", String(list.length)]);
  } else if (reportType === "manutencao") {
    let q = owner.supabase
      .from("maintenance_records")
      .select("kind, description, status, scheduled_for, performed_at, cost, provider, vehicle:vehicles(brand, model, plate)")
      .eq("organization_id", owner.orgId)
      .order("created_at", { ascending: false });
    if (filter.vehicleId) q = q.eq("vehicle_id", filter.vehicleId);
    const { data: maint } = await q;
    const list = (maint ?? []) as unknown as {
      kind: string;
      description: string;
      status: string;
      scheduled_for: string | null;
      performed_at: string | null;
      cost: number | null;
      provider: string | null;
      vehicle: { brand: string; model: string; plate: string };
    }[];
    const totalCost = list.reduce((s, m) => s + Number(m.cost ?? 0), 0);
    columns = ["Veículo", "Tipo", "Descrição", "Fornecedor", "Data", "Custo", "Status"];
    rows = list.map((m) => [
      `${m.vehicle.brand} ${m.vehicle.model} (${m.vehicle.plate})`,
      MAINTENANCE_KIND[m.kind as keyof typeof MAINTENANCE_KIND] ?? m.kind,
      m.description,
      m.provider ?? "—",
      date(m.performed_at ?? m.scheduled_for),
      m.cost ? brl(m.cost) : "—",
      MAINTENANCE_STATUS[m.status as keyof typeof MAINTENANCE_STATUS] ?? m.status,
    ]);
    summaryPairs.push(["Registros de manutenção", String(list.length)], ["Custo total registrado", brl(totalCost)]);
  } else if (reportType === "vistorias") {
    let q = owner.supabase
      .from("inspections")
      .select("kind, status, fuel_level, mileage, submitted_at, rental:rentals(code), vehicle:vehicles(brand, model, plate)")
      .eq("organization_id", owner.orgId)
      .order("submitted_at", { ascending: false });
    if (filter.vehicleId) q = q.eq("vehicle_id", filter.vehicleId);
    const { data: insp } = await q;
    const list = (insp ?? []) as unknown as {
      kind: string;
      status: string;
      fuel_level: number;
      mileage: number;
      submitted_at: string;
      rental: { code: string } | null;
      vehicle: { brand: string; model: string; plate: string } | null;
    }[];
    columns = ["Contrato", "Veículo", "Momento", "Combustível", "Quilometragem", "Enviada em", "Status"];
    rows = list.map((i) => [
      i.rental?.code ?? "—",
      i.vehicle ? `${i.vehicle.brand} ${i.vehicle.model} (${i.vehicle.plate})` : "—",
      INSPECTION_KIND[i.kind as keyof typeof INSPECTION_KIND] ?? i.kind,
      `${i.fuel_level}%`,
      `${num(i.mileage)} km`,
      dateTime(i.submitted_at),
      INSPECTION_STATUS[i.status as keyof typeof INSPECTION_STATUS] ?? i.status,
    ]);
    summaryPairs.push(["Total de vistorias", String(list.length)]);
  }

  if (formato === "xlsx") {
    const wb = new ExcelJS.Workbook();
    wb.creator = "MOVIX";
    wb.created = new Date();

    const resumo = wb.addWorksheet("Cabeçalho e Resumo");
    resumo.columns = [{ header: title, key: "k", width: 36 }, { header: "", key: "v", width: 42 }];
    styleExcelHeader(resumo);
    summaryPairs.forEach(([k, v]) => resumo.addRow({ k, v }));

    const dados = wb.addWorksheet("Dados");
    dados.columns = columns.map((header) => ({ header, width: 22 }));
    styleExcelHeader(dados);
    rows.forEach((r) => dados.addRow(r));

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const pdf = await PdfBuilder.create(
    { name: org.name, document: maskDocument(org.document), phone: org.phone, color: org.primary_color, logoUrl: publicUrl(owner.supabase, org.logo_path) },
    title,
  );
  pdf.heading(title);
  pdf.paragraph(`Locadora: ${org.name} · Período: ${scope} · Gerado em ${generatedAt}`, 9, { muted: true });
  pdf.subheading("Parâmetros e resumo");
  pdf.keyValues(summaryPairs);
  pdf.subheading("Registros");
  if (rows.length === 0) {
    pdf.paragraph("Nenhum registro encontrado para os filtros selecionados.", 9, { muted: true });
  } else {
    pdf.table(
      columns,
      rows,
      columns.map(() => 1),
      columns.map(() => "left"),
    );
  }
  const bytes = await pdf.finish(`${org.name} · Gerado pelo MOVIX em ${generatedAt}`);
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fileBase}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
