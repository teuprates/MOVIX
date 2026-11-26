import Link from "next/link";
import { FileSpreadsheet, FileText, ShieldCheck } from "lucide-react";
import { requireOwner } from "@/lib/auth/context";
import { brl, date } from "@/lib/format";
import { cn } from "@/lib/cn";
import { loadFinance, parsePeriod } from "@/features/finance/queries";
import { PeriodFilter } from "@/components/period-filter";
import { Callout, Card, CardBody, CardHeader, PageHeader, buttonClass } from "@/components/ui/primitives";

export const metadata = { title: "Relatórios" };

const REPORT_TYPES = [
  { key: "financeiro", label: "Financeiro (Receitas e Despesas)", desc: "Resumo conciliado, evolução mensal, despesas por categoria e lucro por veículo." },
  { key: "frota", label: "Frota e Veículos", desc: "Cadastro ativo, categorias, quilometragem, tarifas e status operacional." },
  { key: "contratos", label: "Contratos e Locações", desc: "Locações emitidas no período, vigência, locatário e valor total contratado." },
  { key: "ocupacao", label: "Ocupação da Frota", desc: "Dias utilizados por veículo elegível e taxa percentual de ocupação no período." },
  { key: "parcelas", label: "Parcelas e Inadimplência", desc: "Cronograma de recebíveis, baixas confirmadas, parciais e parcelas vencidas." },
  { key: "manutencao", label: "Manutenção", desc: "Histórico de serviços preventivos e corretivos, fornecedores e custos." },
  { key: "vistorias", label: "Vistorias", desc: "Registros de retirada e devolução, combustível, quilometragem e parecer." },
] as const;

export default async function ReportsPage({ searchParams }: PageProps<"/painel/relatorios">) {
  const sp = await searchParams;
  const f = parsePeriod(sp);
  const selectedType = typeof sp.tipo === "string" && REPORT_TYPES.some((t) => t.key === sp.tipo) ? sp.tipo : "financeiro";
  const { supabase, orgId, org } = await requireOwner();
  const fin = await loadFinance(supabase, orgId, f);
  const qs = new URLSearchParams({
    tipo: selectedType,
    de: f.from,
    ate: f.to,
    ...(f.vehicleId ? { veiculo: f.vehicleId } : {}),
  }).toString();

  return (
    <>
      <PageHeader title="Relatórios e exportações" description="Exporte relatórios financeiros e operacionais em PDF e Excel com a identidade visual da sua locadora." />
      <PeriodFilter from={f.from} to={f.to} vehicleId={f.vehicleId} vehicles={fin.vehicles} />
      <Callout tone="info" icon={ShieldCheck} className="mb-5">
        Os arquivos são gerados no servidor com a sua sessão: contêm somente dados de <strong>{org.name}</strong> autorizados pela RLS, com cabeçalho identificando período ({date(f.from)} a {date(f.to)}) e data/hora de geração.
      </Callout>

      <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_TYPES.map((rt) => {
          const active = selectedType === rt.key;
          const linkQs = new URLSearchParams({
            tipo: rt.key,
            de: f.from,
            ate: f.to,
            ...(f.vehicleId ? { veiculo: f.vehicleId } : {}),
          }).toString();
          return (
            <Link
              key={rt.key}
              href={`/painel/relatorios?${linkQs}`}
              className={cn(
                "rounded-xl border p-3.5 transition-colors",
                active ? "border-primary bg-primary-soft/50" : "border-border bg-surface hover:border-primary/40",
              )}
            >
              <p className="text-sm font-semibold text-fg">{rt.label}</p>
              <p className="mt-1 text-xs text-muted">{rt.desc}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title="Prévia do período (Financeiro conciliado)" />
          <CardBody>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Receitas realizadas</dt><dd className="text-lg font-semibold">{brl(fin.revenue)}</dd></div>
              <div><dt className="text-muted">Despesas</dt><dd className="text-lg font-semibold">{brl(fin.expenseTotal)}</dd></div>
              <div><dt className="text-muted">Lucro estimado</dt><dd className="text-lg font-semibold">{brl(fin.profit)}</dd></div>
              <div><dt className="text-muted">A receber / Em atraso</dt><dd className="text-lg font-semibold">{brl(fin.receivable)} <span className="text-xs text-danger">({brl(fin.overdueTotal)} venc.)</span></dd></div>
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={`Exportar: ${REPORT_TYPES.find((t) => t.key === selectedType)?.label}`} />
          <CardBody className="flex flex-col gap-3">
            <a href={`/api/relatorios/pdf?${qs}`} target="_blank" rel="noopener" className={buttonClass("primary", "lg")}><FileText className="size-5" /> Baixar PDF</a>
            <a href={`/api/relatorios/xlsx?${qs}`} className={buttonClass("secondary", "lg")}><FileSpreadsheet className="size-5" /> Baixar Excel (.xlsx)</a>
            <p className="text-xs text-muted">Ambos os arquivos incluem parâmetros aplicados, período considerado, empresa e timestamp de geração.</p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
