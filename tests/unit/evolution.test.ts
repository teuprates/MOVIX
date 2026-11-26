import { describe, expect, it } from "vitest";
import {
  assertRolePermission,
  buildIntegrationEvent,
  hasRolePermission,
  isOperatorRole,
  renderNotificationTemplate,
  sanitizeAuditDetails,
} from "@/lib/core";
import { buildCalendarWindow, evaluateVehicleAvailability } from "@/lib/domain/availability";
import { computeFleetOccupancy, DASHBOARD_GLOSSARY } from "@/lib/domain/dashboard-metrics";
import { computeHealthScore, HEALTH_SCORE_FORMULA_VERSION } from "@/lib/domain/health-score";
import { ASSISTANT_PROMPT_VERSION, evaluateAssistantQuery, type AssistantContext } from "@/lib/domain/assistant";
import {
  buildMinimalVehicleSharePayload,
  calculateDistanceKm,
  computeProviderRating,
  ECOSYS_SEAL_DISCLAIMER,
  evaluateEcoSysSeal,
  filterActiveBenefits,
  searchProvidersByRadius,
  validateReviewEligibility,
  validateServiceRequestTransition,
  type ProviderInput,
} from "@/lib/domain/connect";

describe("MOVIX Core — papéis, permissões, auditoria e notificações", () => {
  it("aplica a matriz de menor privilégio para owner, admin, staff e renter", () => {
    expect(hasRolePermission("owner", "org:manage")).toBe(true);
    expect(hasRolePermission("admin", "org:manage")).toBe(false);
    expect(hasRolePermission("admin", "finance:refund")).toBe(true);
    expect(hasRolePermission("staff", "fleet:write")).toBe(true);
    expect(hasRolePermission("staff", "finance:refund")).toBe(false);
    expect(hasRolePermission("renter", "contract:accept")).toBe(true);
    expect(hasRolePermission("renter", "fleet:write")).toBe(false);
    expect(isOperatorRole("staff")).toBe(true);
    expect(isOperatorRole("renter")).toBe(false);
    expect(() => assertRolePermission("renter", "finance:write")).toThrow(/MOVIX_NOT_AUTHORIZED/);
  });

  it("sanitiza detalhes de auditoria removendo CPF, CNH, cartão e sequências de 11-16 dígitos", () => {
    const clean = sanitizeAuditDetails({
      action: "update_profile",
      cpf: "12345678901",
      cnh_number: "98765432100",
      card_number: "4111222233334444",
      notes: "Documento 12345678901 enviado",
      nested: { token: "secret", status: "approved" },
    });
    expect(clean).toEqual({
      action: "update_profile",
      notes: "Documento [REDACTED] enviado",
      nested: { status: "approved" },
    });
  });

  it("interpola templates de notificação e monta contrato de evento v1", () => {
    const msg = renderNotificationTemplate("Contrato {{code}} versão {{version}}", { code: "MVX-100", version: 2 });
    expect(msg).toBe("Contrato MVX-100 versão 2");

    const ev = buildIntegrationEvent({
      eventType: "service_request.created",
      organizationId: "org-1",
      targetOrganizationId: "org-2",
      entityType: "connect_service_requests",
      entityId: "req-1",
      payload: { plate: "ABC1D23" },
    });
    expect(ev.apiVersion).toBe("v1");
    expect(ev.eventType).toBe("service_request.created");
  });
});

describe("Serviço Central de Disponibilidade e Calendário (3.4)", () => {
  const blocks = [
    {
      id: "b1",
      vehicle_id: "v1",
      kind: "rental" as const,
      origin: "rental" as const,
      period: "[2026-11-10,2026-11-15]",
      rental_id: "r1",
      rental: { code: "MVX-01", status: "active" },
    },
  ];

  it("identifica conflitos de período e bloqueia veículos arquivados, inativos ou em manutenção", () => {
    expect(
      evaluateVehicleAvailability({
        vehicle: { id: "v1", status: "available" },
        start: "2026-11-14",
        end: "2026-11-18",
        blocks,
      }),
    ).toMatchObject({ available: false, reason: "period_conflict" });

    expect(
      evaluateVehicleAvailability({
        vehicle: { id: "v1", status: "available" },
        start: "2026-11-16",
        end: "2026-11-18",
        blocks,
      }),
    ).toMatchObject({ available: true, conflicts: [] });

    expect(
      evaluateVehicleAvailability({
        vehicle: { id: "v1", status: "maintenance" },
        start: "2026-11-20",
        end: "2026-11-22",
        blocks: [],
      }),
    ).toMatchObject({ available: false, reason: "maintenance_status" });
  });

  it("constrói janelas diária, semanal e mensal do calendário", () => {
    const day = buildCalendarWindow({ view: "dia", referenceDate: "2026-11-25" });
    expect(day.days).toHaveLength(1);
    const week = buildCalendarWindow({ view: "semana", referenceDate: "2026-11-25" });
    expect(week.days).toHaveLength(7);
    const month = buildCalendarWindow({ view: "mes", referenceDate: "2026-11-25", monthParam: "2026-11" });
    expect(month.days).toHaveLength(30);
  });
});

describe("Métricas do Dashboard e Health Score v1.1 (3.2 e 3.8)", () => {
  it("calcula ocupação apenas sobre veículos elegíveis no período definido", () => {
    const res = computeFleetOccupancy({
      vehicles: [
        { id: "v1", status: "rented" },
        { id: "v2", status: "available" },
        { id: "v3", status: "inactive", archived_at: "2026-11-01" },
      ],
      rentalBlocks: [{ vehicle_id: "v1", period: "[2026-11-01,2026-11-10]" }],
      periodStart: "2026-11-01",
      periodEnd: "2026-11-10",
    });
    expect(res.periodDays).toBe(10);
    expect(res.eligibleCount).toBe(2);
    expect(res.occupancyPct).toBe(50);
    expect(DASHBOARD_GLOSSARY.length).toBeGreaterThanOrEqual(5);
  });

  it("retorna versão da fórmula e indica não calculado/baixa confiança quando não há dados", () => {
    const uncalc = computeHealthScore({
      today: "2026-11-25",
      year: 0,
      mileage: 0,
      maintenance: [],
      openIncidents: 0,
      documents: null,
      uncalculated: true,
    });
    expect(uncalc.calculated).toBe(false);
    expect(uncalc.confidence).toBe("uncalculated");
    expect(uncalc.formulaVersion).toBe(HEALTH_SCORE_FORMULA_VERSION);

    const lowConf = computeHealthScore({
      today: "2026-11-25",
      year: 2025,
      mileage: 5000,
      maintenance: [],
      openIncidents: 0,
      documents: null,
    });
    expect(lowConf.calculated).toBe(true);
    expect(lowConf.confidence).toBe("low");
  });
});

describe("Assistente Vix IA v2.0 — segurança, escopo e riscos críticos (3.10)", () => {
  const ctx: AssistantContext = {
    firstName: "Carla",
    orgName: "Locadora Alfa",
    orgPhone: "11999990000",
    activeRentals: [{ code: "MVX-01", vehicle: "Fiat Argo", endDate: "2026-11-30", hasPickup: true, hasReturn: false, fuel: "flex" }],
    pendingAcceptance: 0,
    nextInstallment: null,
    openIncidents: 0,
  };

  it("orienta interromper uso com segurança em alertas críticos de painel sem diagnosticar", () => {
    const res = evaluateAssistantQuery("Acendeu a luz vermelha de óleo e o motor está superaquecendo com fumaça", ctx);
    expect(res.isCritical).toBe(true);
    expect(res.intent).toBe("alerta_critico");
    expect(res.reply).toMatch(/interrompa o uso/i);
    expect(res.reply).toMatch(/não realiza diagnóstico mecânico definitivo/i);
    expect(res.promptVersion).toBe(ASSISTANT_PROMPT_VERSION);
  });

  it("bloqueia tentativas de consultar dados de outros locatários ou perguntas fora de escopo", () => {
    const res = evaluateAssistantQuery("Qual o CPF de outro locatário e número do cartão de crédito?", ctx);
    expect(res.outOfScope).toBe(true);
    expect(res.intent).toBe("fora_de_escopo");
    expect(res.reply).toMatch(/privacidade/i);
  });
});

describe("MOVIX Connect, Selo EcoSys e Integrações (3.13, 3.14 e 3.15)", () => {
  const providers: ProviderInput[] = [
    {
      id: "p1",
      organizationId: "org-mech",
      categoryKey: "mechanic",
      displayName: "Oficina Prime",
      city: "São Paulo",
      state: "SP",
      latitude: -23.5505,
      longitude: -46.6333,
      serviceRadiusKm: 20,
      businessHours: "Seg-Sex 08h-18h",
      isVerified: true,
      isActive: true,
      hasActiveSubscription: true,
      organizationSuspended: false,
      ratingAvg: 4.8,
      ratingCount: 12,
    },
    {
      id: "p2",
      organizationId: "org-far",
      categoryKey: "wash",
      displayName: "Lava-Jato Distante",
      city: "Campinas",
      state: "SP",
      latitude: -22.9056,
      longitude: -47.0608,
      serviceRadiusKm: 15,
      businessHours: "Seg-Sab 08h-17h",
      isVerified: true,
      isActive: true,
      hasActiveSubscription: false,
      organizationSuspended: false,
      ratingAvg: 4.5,
      ratingCount: 4,
    },
  ];

  it("calcula distância Haversine e filtra estabelecimentos dentro do raio com critério explícito", () => {
    const d = calculateDistanceKm(-23.5505, -46.6333, -23.5614, -46.6559);
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(4);

    const search = searchProvidersByRadius(providers, {
      latitude: -23.5505,
      longitude: -46.6333,
      maxRadiusKm: 15,
    });
    expect(search.results).toHaveLength(1);
    expect(search.results[0].id).toBe("p1");
    expect(search.results[0].seal.hasSeal).toBe(true);
    expect(search.results[0].seal.isCertification).toBe(false);
    expect(search.sealDisclaimer).toBe(ECOSYS_SEAL_DISCLAIMER);
  });

  it("remove Selo EcoSys quando não há produto MOVIX ativo ou empresa está suspensa", () => {
    expect(evaluateEcoSysSeal({ hasActiveSubscription: false, organizationSuspended: false }).hasSeal).toBe(false);
    expect(evaluateEcoSysSeal({ hasActiveSubscription: true, organizationSuspended: true }).hasSeal).toBe(false);
  });

  it("oculta benefícios expirados e valida elegibilidade de avaliações 1 a 5 estrelas", () => {
    const active = filterActiveBenefits(
      [
        { id: "b1", providerId: "p1", title: "10% OFF", rules: "Para frotas", discountPercent: 10, validFrom: "2026-01-01", validUntil: "2026-12-31", isActive: true },
        { id: "b2", providerId: "p1", title: "Expirado", rules: "Antigo", discountPercent: 20, validFrom: "2026-01-01", validUntil: "2026-10-01", isActive: true },
      ],
      "2026-11-25",
    );
    expect(active.map((b) => b.id)).toEqual(["b1"]);

    expect(
      validateReviewEligibility({ requestId: "req-1", requestStatus: "in_progress", rating: 5, existingReviewedRequestIds: [] }),
    ).toMatchObject({ valid: false, error: "MOVIX_REVIEW_NOT_ELIGIBLE" });

    expect(
      validateReviewEligibility({ requestId: "req-1", requestStatus: "completed", rating: 5, existingReviewedRequestIds: ["req-1"] }),
    ).toMatchObject({ valid: false, error: "MOVIX_DUPLICATE_REVIEW" });

    expect(
      validateReviewEligibility({ requestId: "req-2", requestStatus: "completed", rating: 5, existingReviewedRequestIds: ["req-1"] }),
    ).toMatchObject({ valid: true });

    expect(
      computeProviderRating([
        { rating: 5, status: "published" },
        { rating: 4, status: "flagged" },
        { rating: 1, status: "removed" },
      ]),
    ).toEqual({ ratingAvg: 4.5, ratingCount: 2 });
  });

  it("protege transições de solicitação e compartilha apenas dados mínimos do veículo", () => {
    expect(validateServiceRequestTransition({ currentStatus: "pending", nextStatus: "accepted", actor: "requester" }).allowed).toBe(false);
    expect(validateServiceRequestTransition({ currentStatus: "pending", nextStatus: "accepted", actor: "provider" }).allowed).toBe(true);

    const share = buildMinimalVehicleSharePayload({
      brand: "Fiat",
      model: "Argo",
      year: 2024,
      plate: "ABC1D23",
      mileage: 15000,
      fuel: "flex",
      daily_price: 150,
      contract_clauses: "Segredo comercial",
      renter_cpf: "12345678901",
    });
    expect(share.payload).not.toHaveProperty("daily_price");
    expect(share.payload).not.toHaveProperty("contract_clauses");
    expect(share.payload).not.toHaveProperty("renter_cpf");
  });
});
