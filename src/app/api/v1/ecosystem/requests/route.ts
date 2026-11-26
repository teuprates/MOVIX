import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ownerActionContext } from "@/lib/auth/context";
import { translateError } from "@/lib/errors";

const createRequestSchema = z.object({
  provider_id: z.uuid(),
  vehicle_id: z.uuid(),
  category_key: z.enum(["mechanic", "wash", "tires", "tow", "parts"]),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(3).max(2000),
  scheduled_for: z.string().datetime().optional(),
});

const updateStatusSchema = z.object({
  request_id: z.uuid(),
  status: z.enum(["accepted", "in_progress", "completed", "cancelled", "rejected"]),
  notes: z.string().trim().max(1000).optional(),
});

/**
 * MOVIX EcoSystem API v1 — Solicitações de serviço entre MOVIX Rent e Prestadores (Seção 3.15).
 * Compartilha apenas dados mínimos do veículo (auditado em `shared_data_grants`), nunca contratos ou dados financeiros.
 */
export async function POST(request: NextRequest) {
  let ctx;
  try {
    ctx = await ownerActionContext("connect:write");
  } catch {
    return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  }
  const parsed = createRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });

  const { data: requestId, error } = await ctx.supabase.rpc("create_ecosystem_service_request", {
    p_provider: parsed.data.provider_id,
    p_vehicle: parsed.data.vehicle_id,
    p_category: parsed.data.category_key,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
    p_scheduled_for: parsed.data.scheduled_for ?? null,
  });
  if (error) return NextResponse.json({ error: translateError(error) }, { status: 400 });

  return NextResponse.json({ apiVersion: "v1", requestId, status: "pending" }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  let ctx;
  try {
    ctx = await ownerActionContext();
  } catch {
    return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  }
  const parsed = updateStatusSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });

  const { error } = await ctx.supabase.rpc("update_ecosystem_service_request_status", {
    p_request: parsed.data.request_id,
    p_status: parsed.data.status,
    p_notes: parsed.data.notes ?? null,
  });
  if (error) return NextResponse.json({ error: translateError(error) }, { status: 400 });

  return NextResponse.json({ apiVersion: "v1", requestId: parsed.data.request_id, status: parsed.data.status });
}
