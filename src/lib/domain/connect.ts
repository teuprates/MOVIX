/**
 * MOVIX Connect & EcoSystem — Regras de Domínio (Seções 3.13, 3.14 e 3.15 do Documento Técnico).
 * - Busca geográfica por proximidade (fórmula de Haversine em km).
 * - Elegibilidade e disclaimer obrigatório do Selo MOVIX EcoSys (participação, nunca certificação técnica).
 * - Validade de benefícios, avaliações de 1 a 5 estrelas vinculadas a atendimentos concluídos e moderação.
 * - Máquina de estados e compartilhamento mínimo autorizado entre MOVIX Rent e prestadores.
 */

export const ECOSYS_SEAL_DISCLAIMER =
  "O Selo MOVIX EcoSys indica exclusivamente participação ativa de um estabelecimento que utiliza um produto SaaS do MOVIX EcoSystem. Não constitui certificação técnica, endosso ou garantia de qualidade.";

export type ConnectCategoryKey = "mechanic" | "wash" | "tires" | "tow" | "parts";

export type ProviderInput = {
  id: string;
  organizationId: string;
  categoryKey: ConnectCategoryKey;
  displayName: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  serviceRadiusKm: number;
  businessHours: string;
  isVerified: boolean;
  isActive: boolean;
  hasActiveSubscription: boolean;
  organizationSuspended: boolean;
  ratingAvg: number;
  ratingCount: number;
};

export type BenefitInput = {
  id: string;
  providerId: string;
  title: string;
  rules: string;
  discountPercent: number | null;
  validFrom: string; // YYYY-MM-DD
  validUntil: string | null; // YYYY-MM-DD
  isActive: boolean;
};

export type ServiceRequestStatus = "pending" | "accepted" | "in_progress" | "completed" | "cancelled" | "rejected";

/** Calcula a distância em quilômetros entre duas coordenadas geográficas usando a fórmula de Haversine. */
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Raio médio da Terra em km
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/** Avalia se o estabelecimento mantém o Selo MOVIX EcoSys (exige assinatura ativa e organização não suspensa). */
export function evaluateEcoSysSeal(params: {
  hasActiveSubscription: boolean;
  organizationSuspended: boolean;
  isActive?: boolean;
}) {
  const eligible = Boolean(params.hasActiveSubscription && !params.organizationSuspended && (params.isActive ?? true));
  return {
    hasSeal: eligible,
    label: eligible ? "Participante MOVIX EcoSys" : null,
    isCertification: false as const,
    disclaimer: ECOSYS_SEAL_DISCLAIMER,
  };
}

/** Filtra estabelecimentos por categoria e raio geográfico, informando explicitamente o critério de ordenação. */
export function searchProvidersByRadius(
  providers: ProviderInput[],
  query: {
    latitude: number;
    longitude: number;
    maxRadiusKm?: number;
    categoryKey?: ConnectCategoryKey;
    sortBy?: "distance" | "rating";
  },
) {
  const maxRadius = query.maxRadiusKm ?? 25;
  const sortBy = query.sortBy ?? "distance";

  const results = providers
    .filter((p) => p.isActive && !p.organizationSuspended && (!query.categoryKey || p.categoryKey === query.categoryKey))
    .map((p) => {
      const distanceKm = calculateDistanceKm(query.latitude, query.longitude, p.latitude, p.longitude);
      const seal = evaluateEcoSysSeal({
        hasActiveSubscription: p.hasActiveSubscription,
        organizationSuspended: p.organizationSuspended,
        isActive: p.isActive,
      });
      return {
        ...p,
        distanceKm,
        withinProviderRadius: distanceKm <= p.serviceRadiusKm,
        seal,
      };
    })
    .filter((p) => p.distanceKm <= maxRadius && p.withinProviderRadius)
    .sort((a, b) => {
      if (sortBy === "rating") {
        if (b.ratingAvg !== a.ratingAvg) return b.ratingAvg - a.ratingAvg;
        return a.distanceKm - b.distanceKm;
      }
      return a.distanceKm - b.distanceKm;
    });

  return {
    orderingCriteria: sortBy === "rating" ? "Ordenado por maior média de avaliações verificadas e menor distância" : "Ordenado por proximidade geográfica (km)",
    sealDisclaimer: ECOSYS_SEAL_DISCLAIMER,
    results,
  };
}

/** Filtra apenas benefícios vigentes e ativos (benefícios expirados nunca são anunciados). */
export function filterActiveBenefits(benefits: BenefitInput[], today: string): BenefitInput[] {
  return benefits.filter(
    (b) => b.isActive && b.validFrom <= today && (b.validUntil === null || b.validUntil >= today),
  );
}

/** Valida se um atendimento habilita avaliação de 1 a 5 estrelas (exige serviço concluído e sem avaliação prévia). */
export function validateReviewEligibility(params: {
  requestId: string;
  requestStatus: ServiceRequestStatus;
  rating: number;
  existingReviewedRequestIds: ReadonlySet<string> | string[];
}): { valid: boolean; error?: string } {
  const existing =
    params.existingReviewedRequestIds instanceof Set
      ? params.existingReviewedRequestIds
      : new Set(params.existingReviewedRequestIds);

  if (!Number.isInteger(params.rating) || params.rating < 1 || params.rating > 5) {
    return { valid: false, error: "MOVIX_INVALID_RATING" };
  }
  if (params.requestStatus !== "completed") {
    return { valid: false, error: "MOVIX_REVIEW_NOT_ELIGIBLE" };
  }
  if (existing.has(params.requestId)) {
    return { valid: false, error: "MOVIX_DUPLICATE_REVIEW" };
  }
  return { valid: true };
}

/** Calcula média e quantidade de avaliações publicadas (exclui avaliações removidas por moderação). */
export function computeProviderRating(reviews: { rating: number; status: "published" | "flagged" | "removed" }[]) {
  const valid = reviews.filter((r) => r.status !== "removed" && r.rating >= 1 && r.rating <= 5);
  if (valid.length === 0) return { ratingAvg: 0, ratingCount: 0 };
  const sum = valid.reduce((acc, r) => acc + r.rating, 0);
  return {
    ratingAvg: Math.round((sum / valid.length) * 100) / 100,
    ratingCount: valid.length,
  };
}

/** Valida transições da solicitação de serviço entre locadora (Rent) e prestador especializado. */
export function validateServiceRequestTransition(params: {
  currentStatus: ServiceRequestStatus;
  nextStatus: ServiceRequestStatus;
  actor: "requester" | "provider";
}): { allowed: boolean; error?: string } {
  const { currentStatus, nextStatus, actor } = params;
  if (currentStatus === "completed" || currentStatus === "cancelled" || currentStatus === "rejected") {
    return { allowed: false, error: "MOVIX_FINAL_STATE" };
  }
  if (nextStatus === "cancelled") {
    return { allowed: true };
  }
  if (actor !== "provider") {
    return { allowed: false, error: "MOVIX_PROVIDER_CONFIRMATION_REQUIRED" };
  }
  const validFrom: Record<ServiceRequestStatus, ServiceRequestStatus[]> = {
    pending: ["accepted", "rejected"],
    accepted: ["in_progress", "completed", "cancelled"],
    in_progress: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
    rejected: [],
  };
  if (!validFrom[currentStatus].includes(nextStatus)) {
    return { allowed: false, error: "MOVIX_INVALID_TRANSITION" };
  }
  return { allowed: true };
}

/** Constrói o pacote mínimo de dados do veículo compartilhado com o prestador (NUNCA inclui contratos ou financeiro). */
export function buildMinimalVehicleSharePayload(vehicle: {
  brand: string;
  model: string;
  year: number;
  plate: string;
  mileage: number;
  fuel: string;
  daily_price?: unknown;
  contract_clauses?: unknown;
  renter_cpf?: unknown;
}) {
  return {
    sharedFields: ["brand", "model", "year", "plate", "mileage", "fuel"] as const,
    payload: {
      brand: vehicle.brand,
      model: vehicle.model,
      year: vehicle.year,
      plate: vehicle.plate,
      mileage: vehicle.mileage,
      fuel: vehicle.fuel,
    },
  };
}
