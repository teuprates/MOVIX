import Link from "next/link";
import { Building2, Plus, ShieldCheck } from "lucide-react";
import { requireOwner } from "@/lib/auth/context";
import { ROLE_LABELS } from "@/lib/core/permissions";
import { OrganizationForm } from "@/features/organization/organization-form";
import { UnitForm } from "@/features/organization/unit-form";
import { toggleUnitActive, updateOrganization } from "@/features/organization/actions";
import { ConfirmAction } from "@/components/ui/dialog";
import { Badge, Card, CardBody, CardHeader, PageHeader } from "@/components/ui/primitives";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const { supabase, orgId, role, memberships } = await requireOwner();
  const [{ data: org }, { data: units }, { data: sub }] = await Promise.all([
    supabase.from("organizations").select("*").eq("id", orgId).single(),
    supabase.from("organization_units").select("*").eq("organization_id", orgId).order("created_at"),
    supabase.from("subscriptions").select("*").eq("organization_id", orgId).eq("product_key", "rent").maybeSingle(),
  ]);
  return (
    <>
      <PageHeader title="Configurações da locadora" description="Dados cadastrais, unidades operacionais, assinatura MOVIX Core e identidade visual aplicada ao painel, PWA e PDFs." />
      <Card className="mb-5">
        <CardBody><OrganizationForm action={updateOrganization} defaults={org ?? {}} hasLogo={Boolean(org?.logo_path)} submitLabel="Salvar alterações" /></CardBody>
      </Card>

      <Card className="mb-5">
        <CardHeader
          title={<span className="inline-flex items-center gap-2"><Building2 className="size-4 text-primary" /> Unidades e filiais</span>}
          description="Organize sua frota por pátio, ponto de retirada ou filial."
        />
        <CardBody className="space-y-4">
          <UnitForm />
          <ul className="divide-y divide-border text-sm">
            {(units ?? []).map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <span className="font-medium text-fg">{u.name}</span>
                  {u.code && <code className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-xs">{u.code}</code>}
                  {(u.city || u.state) && <span className="ml-2 text-xs text-muted">{[u.city, u.state].filter(Boolean).join("/")}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={u.is_active ? "success" : "neutral"}>{u.is_active ? "Ativa" : "Inativa"}</Badge>
                  <ConfirmAction
                    action={toggleUnitActive.bind(null, u.id, !u.is_active)}
                    label={u.is_active ? "Desativar" : "Ativar"}
                    size="sm"
                    variant="ghost"
                    title={u.is_active ? "Desativar unidade?" : "Ativar unidade?"}
                    confirmLabel={u.is_active ? "Desativar" : "Ativar"}
                  />
                </div>
              </li>
            ))}
            {(units ?? []).length === 0 && <li className="py-2 text-muted">Nenhuma unidade adicional cadastrada (operação centralizada na matriz).</li>}
          </ul>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-2"><ShieldCheck className="size-4 text-success" /> MOVIX Core & Papel</span>} description="Seu vínculo e plano ativo no ecossistema." />
          <CardBody className="space-y-2 text-sm">
            <p>Papel ativo nesta locadora: <Badge tone="primary">{ROLE_LABELS[role] ?? role}</Badge></p>
            <p>Produto: <strong>MOVIX Rent</strong> · Plano <Badge tone="success">{sub?.plan_key?.toUpperCase() ?? "PRO"} ({sub?.status ?? "active"})</Badge></p>
            <p className="text-xs text-muted">Participante elegível ao Selo MOVIX EcoSys (identifica participação ativa no ecossistema, não constitui certificação técnica).</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Outras locadoras" description={`Você administra ${memberships.length} locadora(s). Limite: 3 por conta.`} />
          <CardBody>
            {memberships.length < 3 && (
              <Link href="/onboarding" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><Plus className="size-4" /> Criar outra locadora</Link>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
