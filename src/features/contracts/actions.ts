"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession, ownerActionContext } from "@/lib/auth/context";
import { translateError } from "@/lib/errors";
import { fail, parseForm, success, type FormState } from "@/lib/form-state";
import { amendSchema, manualSettlementSchema, refundSchema, rentalSchema } from "@/lib/validation/schemas";

export async function createRental(_: FormState, formData: FormData): Promise<FormState> {
  const { data, state } = parseForm(rentalSchema, formData);
  if (!data) return state;
  try {
    const ctx = await ownerActionContext("rental:write");
    const { data: id, error } = await ctx.supabase.rpc("create_rental", {
      p_vehicle: data.vehicle_id,
      p_renter: data.renter_id,
      p_start: data.start_date,
      p_end: data.end_date,
      p_modality: data.modality,
      p_unit_price: data.unit_price,
      p_installments: data.installments,
      p_clauses: data.clauses,
    });
    if (error) {
      const msg = translateError(error);
      return fail(msg, error.message.includes("OVERLAP") ? { start_date: [msg] } : undefined);
    }
    revalidatePath("/painel/contratos");
    return success("Contrato emitido e enviado para aceite do locatário.", { redirectTo: `/painel/contratos/${id}` });
  } catch (e) {
    return fail(translateError(e as Error));
  }
}

export async function amendContract(rentalId: string, _: FormState, formData: FormData): Promise<FormState> {
  const { data, state } = parseForm(amendSchema, formData);
  if (!data) return state;
  try {
    const ctx = await ownerActionContext("contract:write");
    const { error } = await ctx.supabase.rpc("amend_contract", { p_rental: rentalId, p_clauses: data.clauses });
    if (error) return fail(translateError(error));
  } catch (e) {
    return fail(translateError(e as Error));
  }
  revalidatePath(`/painel/contratos/${rentalId}`);
  return success("Aditivo emitido. O locatário precisa aceitar a nova versão.");
}

export async function cancelRental(rentalId: string, reason?: string): Promise<FormState> {
  try {
    const ctx = await ownerActionContext("rental:write");
    const { error } = await ctx.supabase.rpc("cancel_rental", { p_rental: rentalId, p_reason: reason ?? null });
    if (error) return fail(translateError(error));
  } catch (e) {
    return fail(translateError(e as Error));
  }
  revalidatePath(`/painel/contratos/${rentalId}`);
  return success("Locação cancelada e período liberado no calendário.");
}

export async function completeRental(rentalId: string): Promise<FormState> {
  try {
    const ctx = await ownerActionContext("rental:write");
    const { error } = await ctx.supabase.rpc("complete_rental", { p_rental: rentalId });
    if (error) return fail(translateError(error));
  } catch (e) {
    return fail(translateError(e as Error));
  }
  revalidatePath(`/painel/contratos/${rentalId}`);
  return success("Locação encerrada. Acesso do locatário aos dados restritos revogado.");
}

/** Registra visualização da versão do contrato pelo locatário (trilha de eventos). */
export async function markContractViewed(versionId: string): Promise<void> {
  const session = await getSession();
  if (!session) return;
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null;
  await session.supabase.rpc("mark_contract_viewed", {
    p_version: versionId,
    p_user_agent: h.get("user-agent")?.slice(0, 400) ?? null,
    p_ip: ip,
  });
}

/** Aceite eletrônico pelo locatário: registra identidade (sessão), data/hora, versão, hash, user-agent e IP. */
export async function acceptContract(versionId: string, rentalId: string): Promise<FormState> {
  const session = await getSession();
  if (!session) return fail("Sua sessão expirou. Entre novamente.");
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null;
  const { error } = await session.supabase.rpc("accept_contract", {
    p_version: versionId,
    p_user_agent: h.get("user-agent")?.slice(0, 400) ?? null,
    p_ip: ip,
  });
  if (error) return fail(translateError(error));
  revalidatePath(`/app/locacoes/${rentalId}`);
  return success("Contrato aceito eletronicamente. Boa viagem!");
}

/** Recusa formal de versão de contrato pelo locatário com justificativa registrada. */
export async function rejectContract(versionId: string, rentalId: string, reason: string): Promise<FormState> {
  const session = await getSession();
  if (!session) return fail("Sua sessão expirou. Entre novamente.");
  if (!reason || reason.trim().length < 3) return fail("Informe o motivo da recusa ou ajuste solicitado.");
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null;
  const { error } = await session.supabase.rpc("reject_contract", {
    p_version: versionId,
    p_reason: reason.trim(),
    p_user_agent: h.get("user-agent")?.slice(0, 400) ?? null,
    p_ip: ip,
  });
  if (error) return fail(translateError(error));
  revalidatePath(`/app/locacoes/${rentalId}`);
  return success("Recusa registrada. A locadora foi notificada para revisar os termos.");
}

/** Pagamento SIMULADO — nenhuma transação bancária e nenhum dado de cartão é coletado. */
export async function simulatePayment(installmentId: string, method: "pix" | "card", path: string): Promise<FormState> {
  const session = await getSession();
  if (!session) return fail("Sua sessão expirou. Entre novamente.");
  if (method !== "pix" && method !== "card") return fail("Método inválido.");
  const { data, error } = await session.supabase.rpc("simulate_payment", { p_installment: installmentId, p_method: method });
  if (error) return fail(translateError(error));
  revalidatePath(path);
  return success(`Pagamento simulado confirmado (${data}).`);
}

/** Baixa manual auditável pela locadora (suporta valor total ou parcial, método e justificativa obrigatória). */
export async function settleInstallmentManually(path: string, _: FormState, formData: FormData): Promise<FormState> {
  const { data, state } = parseForm(manualSettlementSchema, formData);
  if (!data) return state;
  try {
    const ctx = await ownerActionContext("finance:write");
    const { data: ref, error } = await ctx.supabase.rpc("settle_installment_manually", {
      p_installment: data.installment_id,
      p_amount: data.amount,
      p_method: data.method,
      p_justification: data.justification,
    });
    if (error) return fail(translateError(error));
    revalidatePath(path);
    revalidatePath("/painel/financeiro");
    return success(`Baixa manual registrada (${ref}).`);
  } catch (e) {
    return fail(translateError(e as Error));
  }
}

/** Estorno auditável pela locadora: preserva transação original e registra débito no livro financeiro. */
export async function refundInstallment(path: string, _: FormState, formData: FormData): Promise<FormState> {
  const { data, state } = parseForm(refundSchema, formData);
  if (!data) return state;
  try {
    const ctx = await ownerActionContext("finance:refund");
    const { data: ref, error } = await ctx.supabase.rpc("refund_installment_payment", {
      p_installment: data.installment_id,
      p_amount: data.amount,
      p_reason: data.reason,
    });
    if (error) return fail(translateError(error));
    revalidatePath(path);
    revalidatePath("/painel/financeiro");
    return success(`Estorno registrado no livro financeiro (${ref}).`);
  } catch (e) {
    return fail(translateError(e as Error));
  }
}
