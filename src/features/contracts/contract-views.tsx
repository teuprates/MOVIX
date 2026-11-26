import { CheckCircle2, Clock, Eye, FileLock2, ShieldCheck, XCircle } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Table, Td, Th } from "@/components/ui/primitives";
import { InstallmentStatusBadge, installmentDisplayStatus } from "@/components/status-badges";
import { brl, date, dateTime } from "@/lib/format";
import { PAYMENT_METHOD } from "@/lib/labels";
import { ManualSettlementButton, PayInstallmentButton, RefundInstallmentButton } from "./payment-widgets";

export type ContractVersion = {
  id: string;
  version: number;
  status: "draft" | "sent" | "pending" | "viewed" | "accepted" | "rejected" | "expired" | "superseded" | "discarded" | "closed";
  clauses: string;
  content_hash: string;
  created_at: string;
  viewed_at?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
};
export type Acceptance = {
  contract_version_id: string;
  accepted_at: string;
  acceptance_statement: string;
  content_hash: string;
  user_agent: string | null;
  ip_address: string | null;
};
export type ContractEventRow = {
  id: string;
  contract_version_id: string | null;
  event_type: string;
  content_hash: string | null;
  ip_address: string | null;
  created_at: string;
  details: Record<string, unknown>;
};
export type Installment = {
  id: string;
  number: number;
  due_date: string;
  amount: number;
  paid_amount?: number;
  refunded_amount?: number;
  status: string;
  paid_at: string | null;
  payment_method: string | null;
  settlement_notes?: string | null;
};

const EVENT_LABELS: Record<string, string> = {
  created: "Versão inicial gerada e disponibilizada",
  sent: "Contrato enviado ao locatário",
  viewed: "Contrato visualizado pelo locatário",
  accepted: "Aceite eletrônico confirmado com validação SHA-256",
  rejected: "Versão recusada / revisão solicitada pelo locatário",
  amended: "Aditivo contratual emitido (nova versão)",
  expired: "Versão expirada",
  cancelled: "Locação cancelada",
  completed: "Locação encerrada",
};

export function VersionsCard({
  versions,
  acceptances,
  events = [],
  currentId,
}: {
  versions: ContractVersion[];
  acceptances: Acceptance[];
  events?: ContractEventRow[];
  currentId: string | null;
}) {
  return (
    <Card>
      <CardHeader
        title="Versões, aceites e trilha de integridade"
        description="Cada versão é imutável e identificada por hash criptográfico SHA-256 calculado no servidor. Aceite eletrônico — não é assinatura digital certificada."
      />
      <ol className="divide-y divide-border">
        {versions.map((v) => {
          const acc = acceptances.find((a) => a.contract_version_id === v.id);
          return (
            <li key={v.id} className="px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <FileLock2 className="size-4 text-muted" aria-hidden />
                <span className="font-medium">Versão {v.version}</span>
                {v.id === currentId && <Badge tone="primary">Atual</Badge>}
                {v.status === "accepted" && <Badge tone="success"><CheckCircle2 className="size-3" /> Aceita</Badge>}
                {(v.status === "pending" || v.status === "sent" || v.status === "viewed") && (
                  <Badge tone="warning"><Clock className="size-3" /> Aguardando aceite</Badge>
                )}
                {v.status === "rejected" && <Badge tone="danger"><XCircle className="size-3" /> Recusada pelo locatário</Badge>}
                {(v.status === "discarded" || v.status === "superseded") && <Badge><XCircle className="size-3" /> Substituída</Badge>}
                {v.viewed_at && v.status !== "accepted" && (
                  <Badge tone="info"><Eye className="size-3" /> Visualizada em {dateTime(v.viewed_at)}</Badge>
                )}
                <span className="ml-auto text-xs text-muted">Emitida em {dateTime(v.created_at)}</span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 break-all font-mono text-[11px] text-subtle">
                <ShieldCheck className="size-3.5 shrink-0 text-success" aria-hidden /> SHA-256 {v.content_hash}
              </p>
              {v.status === "rejected" && v.rejection_reason && (
                <div className="mt-2 rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs">
                  <p className="font-medium text-fg">Motivo da recusa / solicitação de revisão:</p>
                  <p className="mt-0.5 text-muted">{v.rejection_reason} {v.rejected_at ? `(${dateTime(v.rejected_at)})` : ""}</p>
                </div>
              )}
              {acc && (
                <div className="mt-2 rounded-lg border border-success/25 bg-success-soft p-3 text-xs">
                  <p className="font-medium text-fg">{acc.acceptance_statement}</p>
                  <p className="mt-1 text-muted">
                    Aceito em {dateTime(acc.accepted_at)} · IP {acc.ip_address ?? "não informado"} · {acc.user_agent?.slice(0, 80) ?? "navegador não informado"}
                  </p>
                </div>
              )}
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-primary">Ver cláusulas da versão {v.version}</summary>
                <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-sans text-xs leading-relaxed text-muted">{v.clauses}</pre>
              </details>
            </li>
          );
        })}
      </ol>
      {events.length > 0 && (
        <div className="border-t border-border px-5 py-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Histórico de eventos do contrato</h3>
          <ol className="mt-2.5 space-y-2 text-xs text-muted">
            {events.map((ev) => (
              <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="font-medium text-fg">{EVENT_LABELS[ev.event_type] ?? ev.event_type}</strong>
                  {ev.ip_address && <span className="ml-1.5 text-subtle">· IP {ev.ip_address}</span>}
                </span>
                <span className="tabular-nums">{dateTime(ev.created_at)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Card>
  );
}

export function InstallmentsCard({
  installments,
  today,
  canPay,
  path,
  isOwner = false,
}: {
  installments: Installment[];
  today: string;
  canPay: boolean;
  path: string;
  isOwner?: boolean;
}) {
  const paid = installments
    .filter((i) => i.status === "paid" || i.status === "partially_paid" || i.status === "refunded")
    .reduce((s, i) => s + Math.max(0, Number(i.paid_amount ?? (i.status === "paid" ? i.amount : 0)) - Number(i.refunded_amount ?? 0)), 0);
  const total = installments.filter((i) => i.status !== "cancelled").reduce((s, i) => s + Number(i.amount), 0);
  return (
    <Card>
      <CardHeader title="Parcelas" description={`${brl(paid)} líquidos confirmados de ${brl(total)}`} />
      <CardBody className="pb-2 pt-3">
        <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={total ? Math.round((paid / total) * 100) : 0} aria-valuemin={0} aria-valuemax={100} aria-label="Percentual pago">
          <div className="h-full rounded-full bg-success" style={{ width: `${total ? Math.min(100, (paid / total) * 100) : 0}%` }} />
        </div>
      </CardBody>
      <Table className="min-w-[580px]">
        <thead><tr><Th>#</Th><Th>Vencimento</Th><Th className="text-right">Valor</Th><Th>Status</Th><Th className="text-right">Ação</Th></tr></thead>
        <tbody>
          {installments.map((i) => {
            const canSettle = canPay && (i.status === "pending" || i.status === "partially_paid" || i.status === "overdue" || i.status === "predicted");
            const canRefund = isOwner && (i.status === "paid" || i.status === "partially_paid");
            return (
              <tr key={i.id}>
                <Td>{i.number}</Td>
                <Td>{date(i.due_date)}</Td>
                <Td className="text-right tabular-nums">
                  {brl(i.amount)}
                  {i.status === "partially_paid" && i.paid_amount ? (
                    <span className="block text-[11px] text-success">Pago: {brl(i.paid_amount)}</span>
                  ) : null}
                  {Number(i.refunded_amount ?? 0) > 0 ? (
                    <span className="block text-[11px] text-danger">Estornado: {brl(Number(i.refunded_amount))}</span>
                  ) : null}
                </Td>
                <Td>
                  <InstallmentStatusBadge status={installmentDisplayStatus(i, today)} />
                  {i.paid_at && (
                    <span className="ml-2 text-xs text-muted">
                      {dateTime(i.paid_at)} · {PAYMENT_METHOD[i.payment_method as keyof typeof PAYMENT_METHOD] ?? i.payment_method}
                    </span>
                  )}
                  {i.settlement_notes && <span className="block text-[11px] text-muted">{i.settlement_notes}</span>}
                </Td>
                <Td className="text-right">
                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                    {canSettle && <PayInstallmentButton installment={{ ...i, amount: Number(i.amount), paid_amount: Number(i.paid_amount ?? 0) }} path={path} />}
                    {isOwner && canSettle && <ManualSettlementButton installment={{ ...i, amount: Number(i.amount), paid_amount: Number(i.paid_amount ?? 0) }} path={path} />}
                    {canRefund && <RefundInstallmentButton installment={{ ...i, amount: Number(i.amount), paid_amount: Number(i.paid_amount ?? 0), refunded_amount: Number(i.refunded_amount ?? 0) }} path={path} />}
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}
