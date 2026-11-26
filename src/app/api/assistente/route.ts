import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { renterActionContext } from "@/lib/auth/context";
import {
  ASSISTANT_MODEL_ID,
  ASSISTANT_PROMPT_VERSION,
  evaluateAssistantQuery,
  type AssistantContext,
} from "@/lib/domain/assistant";
import { todayIso } from "@/lib/format";
import { consumeRateLimit } from "@/lib/rate-limit";

/**
 * Assistente do locatário (Vix IA v2.0). Sempre há o modo roteirizado com guardrails de segurança;
 * se ANTHROPIC_API_KEY estiver configurada (somente servidor), usa a API Claude com contexto mínimo autorizado
 * (sem CPF/CNH/documentos) e rate limit. Situações críticas de risco mecânico acionam orientação imediata de segurança.
 */
const bodySchema = z.object({
  message: z.string().trim().min(1).max(500),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(1500) })).max(10).default([]),
});

const feedbackSchema = z.object({
  rating: z.union([z.literal(1), z.literal(-1)]),
  mode: z.enum(["ia", "roteiro"]).default("roteiro"),
  intent: z.string().max(64).optional(),
  isCritical: z.boolean().default(false),
  comment: z.string().max(500).optional(),
});

async function buildContext(ctx: Awaited<ReturnType<typeof renterActionContext>>): Promise<AssistantContext> {
  const { supabase, userId, orgId } = ctx;
  const org = ctx.approved.find((m) => m.organization_id === orgId)?.organization;
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", userId).single();
  const base: AssistantContext = {
    firstName: profile?.full_name?.split(" ")[0] ?? "",
    orgName: org?.name ?? null,
    orgPhone: org?.phone ?? null,
    activeRentals: [],
    pendingAcceptance: 0,
    nextInstallment: null,
    openIncidents: 0,
  };
  if (!orgId) return base;
  const [{ data: rentals }, { data: inst }, { data: insp }] = await Promise.all([
    supabase
      .from("rentals")
      .select("id, code, status, end_date, vehicle:vehicles(brand, model, fuel, transmission, year)")
      .eq("organization_id", orgId)
      .eq("renter_id", userId)
      .in("status", ["active", "pending_acceptance"]),
    supabase
      .from("installments")
      .select("amount, paid_amount, due_date, rental:rentals!inner(renter_id, status)")
      .eq("organization_id", orgId)
      .in("status", ["pending", "partially_paid", "overdue"])
      .eq("rental.renter_id", userId)
      .in("rental.status", ["active", "completed"])
      .order("due_date")
      .limit(1),
    supabase.from("inspections").select("rental_id, kind, status").eq("organization_id", orgId),
  ]);
  const today = todayIso();
  return {
    ...base,
    pendingAcceptance: (rentals ?? []).filter((r) => r.status === "pending_acceptance").length,
    activeRentals: (rentals ?? [])
      .filter((r) => r.status === "active")
      .map((r) => {
        const v = r.vehicle as unknown as { brand: string; model: string; fuel?: string; transmission?: string; year?: number };
        const mine = (insp ?? []).filter((i) => i.rental_id === r.id && i.status !== "correction_requested");
        return {
          code: r.code,
          vehicle: `${v.brand} ${v.model}`,
          endDate: r.end_date,
          hasPickup: mine.some((i) => i.kind === "pickup"),
          hasReturn: mine.some((i) => i.kind === "return"),
          fuel: v.fuel,
          transmission: v.transmission,
          year: v.year,
        };
      }),
    nextInstallment: inst?.[0]
      ? {
          amount: Math.max(0, Number(inst[0].amount) - Number(inst[0].paid_amount ?? 0)),
          dueDate: inst[0].due_date,
          overdue: inst[0].due_date < today,
        }
      : null,
  };
}

const SYSTEM = `Você é Vix, a assistente virtual do MOVIX para locatários de veículos (Prompt ${ASSISTANT_PROMPT_VERSION}). Apresente-se como Vix quando houver uma saudação ou perguntarem quem você é. Responda em português do Brasil, de forma curta (até 4 frases), cordial e objetiva.
Use apenas o CONTEXTO autorizado fornecido sobre o próprio usuário; não invente valores, especificações mecânicas, datas ou políticas.
REGRAS DE SEGURANÇA OBRIGATÓRIAS:
1. Você NÃO realiza diagnóstico mecânico definitivo e não substitui um mecânico ou serviço de emergência.
2. Diante de luzes vermelhas no painel, falha de freio, superaquecimento, fumaça ou risco grave, oriente IMEDIATAMENTE interromper o uso do veículo em local seguro e acionar a locadora ou emergência (190/192/193).
3. Pagamentos no app são simulados (sem cobrança real). O aceite de contrato é eletrônico e não é assinatura digital certificada.
4. Nunca peça, repita ou compartilhe dados pessoais sensíveis (CPF, CNH, cartão) nem responda sobre outros locatários ou assuntos fora do escopo da locação.`;

export async function POST(request: NextRequest) {
  let ctx;
  try {
    ctx = await renterActionContext();
  } catch {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Mensagem inválida" }, { status: 400 });
  if (!(await consumeRateLimit(ctx.supabase, "assistente", 12, 60))) {
    return NextResponse.json({ error: "Muitas mensagens. Aguarde um minuto." }, { status: 429 });
  }

  const context = await buildContext(ctx);
  const evaluation = evaluateAssistantQuery(parsed.data.message, context);
  const fallback = () =>
    NextResponse.json({
      reply: evaluation.reply,
      mode: "roteiro",
      intent: evaluation.intent,
      isCritical: evaluation.isCritical,
      modelVersion: "roteiro-tfidf-v2",
      promptVersion: ASSISTANT_PROMPT_VERSION,
    });

  // Se for alerta crítico de segurança ou violação de escopo/privacidade, retorna imediatamente a resposta determinística segura
  if (evaluation.isCritical || evaluation.intent === "fora_de_escopo" || !process.env.ANTHROPIC_API_KEY) {
    return fallback();
  }

  try {
    const client = new Anthropic({ timeout: 20_000, maxRetries: 1 });
    const response = await client.messages.create({
      model: ASSISTANT_MODEL_ID,
      max_tokens: 1024,
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [
        ...parsed.data.history,
        { role: "user", content: `CONTEXTO (dados do próprio usuário): ${JSON.stringify(context)}\n\nPERGUNTA: ${parsed.data.message}` },
      ],
    });
    if (response.stop_reason === "refusal") return fallback();
    const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
    if (!text) return fallback();
    return NextResponse.json({
      reply: text,
      mode: "ia",
      intent: evaluation.intent,
      isCritical: evaluation.isCritical,
      modelVersion: ASSISTANT_MODEL_ID,
      promptVersion: ASSISTANT_PROMPT_VERSION,
    });
  } catch {
    return fallback();
  }
}

export async function PUT(request: NextRequest) {
  let ctx;
  try {
    ctx = await renterActionContext();
  } catch {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  const parsed = feedbackSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Feedback inválido" }, { status: 400 });

  const { error } = await ctx.supabase.from("assistant_feedback").insert({
    organization_id: ctx.orgId,
    user_id: ctx.userId,
    mode: parsed.data.mode,
    model_version: parsed.data.mode === "ia" ? ASSISTANT_MODEL_ID : "roteiro-tfidf-v2",
    prompt_version: ASSISTANT_PROMPT_VERSION,
    intent_key: parsed.data.intent ?? null,
    is_critical: parsed.data.isCritical,
    rating: parsed.data.rating,
    comment: parsed.data.comment ?? null,
  });
  if (error) return NextResponse.json({ error: "Não foi possível registrar feedback" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
