import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/context";
import {
  ECOSYS_SEAL_DISCLAIMER,
  filterActiveBenefits,
  searchProvidersByRadius,
  type BenefitInput,
  type ConnectCategoryKey,
  type ProviderInput,
} from "@/lib/domain/connect";
import { todayIso } from "@/lib/format";

/**
 * MOVIX Connect API v1 — Descoberta de estabelecimentos por categoria e proximidade geográfica (Seções 3.13 e 3.14).
 * Retorna distância em km (Haversine), elegibilidade do Selo MOVIX EcoSys (participação, não certificação) e benefícios vigentes.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const lat = Number(sp.get("lat") ?? "-23.5505");
  const lng = Number(sp.get("lng") ?? "-46.6333");
  const radiusKm = Number(sp.get("raio") ?? "25");
  const category = (sp.get("categoria") || undefined) as ConnectCategoryKey | undefined;
  const sortBy = sp.get("ordem") === "rating" ? "rating" : "distance";

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json({ error: "Coordenadas inválidas" }, { status: 400 });
  }

  const [{ data: rows }, { data: benefits }, { data: subs }] = await Promise.all([
    session.supabase
      .from("connect_providers")
      .select("*, organization:organizations(id, suspended_at)")
      .eq("is_active", true),
    session.supabase.from("connect_benefits").select("*").eq("is_active", true),
    session.supabase.from("subscriptions").select("organization_id, status, current_period_end").in("status", ["active", "trialing"]),
  ]);

  const nowIso = new Date().toISOString();
  const activeSubOrgs = new Set(
    (subs ?? []).filter((s) => s.current_period_end >= nowIso).map((s) => s.organization_id),
  );

  const providers: ProviderInput[] = (rows ?? []).map((r) => {
    const org = r.organization as unknown as { id: string; suspended_at: string | null } | null;
    return {
      id: r.id,
      organizationId: r.organization_id,
      categoryKey: r.category_key as ConnectCategoryKey,
      displayName: r.display_name,
      city: r.city,
      state: r.state,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      serviceRadiusKm: Number(r.service_radius_km),
      businessHours: r.business_hours,
      isVerified: Boolean(r.is_verified),
      isActive: Boolean(r.is_active),
      hasActiveSubscription: activeSubOrgs.has(r.organization_id),
      organizationSuspended: Boolean(org?.suspended_at),
      ratingAvg: Number(r.rating_avg),
      ratingCount: Number(r.rating_count),
    };
  });

  const today = todayIso();
  const activeBenefits = filterActiveBenefits(
    (benefits ?? []).map((b) => ({
      id: b.id,
      providerId: b.provider_id,
      title: b.title,
      rules: b.rules,
      discountPercent: b.discount_percent !== null ? Number(b.discount_percent) : null,
      validFrom: b.valid_from,
      validUntil: b.valid_until,
      isActive: Boolean(b.is_active),
    })) as BenefitInput[],
    today,
  );

  const search = searchProvidersByRadius(providers, {
    latitude: lat,
    longitude: lng,
    maxRadiusKm: Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 25,
    categoryKey: category,
    sortBy,
  });

  return NextResponse.json({
    apiVersion: "v1",
    orderingCriteria: search.orderingCriteria,
    sealDisclaimer: ECOSYS_SEAL_DISCLAIMER,
    providers: search.results.map((p) => ({
      ...p,
      benefits: activeBenefits.filter((b) => b.providerId === p.id),
    })),
  });
}
