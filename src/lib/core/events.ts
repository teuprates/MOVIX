/**
 * MOVIX Core — Contratos de Eventos de Integração entre domínios do Monólito Modular (Seção 1, 5 e 3.15).
 */

export type DomainEventType =
  | "rental.created"
  | "contract.viewed"
  | "contract.accepted"
  | "contract.rejected"
  | "contract.amended"
  | "payment.confirmed"
  | "payment.manual_settlement"
  | "payment.refunded"
  | "inspection.submitted"
  | "inspection.approved"
  | "inspection.contested"
  | "maintenance.scheduled"
  | "maintenance.completed"
  | "service_request.created"
  | "service_request.accepted"
  | "service_request.in_progress"
  | "service_request.completed"
  | "service_request.cancelled";

export type IntegrationEventContract<TPayload = Record<string, unknown>> = {
  apiVersion: "v1";
  eventType: DomainEventType;
  organizationId: string;
  targetOrganizationId?: string | null;
  entityType: string;
  entityId: string;
  occurredAt: string;
  payload: TPayload;
};

export function buildIntegrationEvent<TPayload extends Record<string, unknown>>(params: {
  eventType: DomainEventType;
  organizationId: string;
  targetOrganizationId?: string | null;
  entityType: string;
  entityId: string;
  payload: TPayload;
  occurredAt?: string;
}): IntegrationEventContract<TPayload> {
  return {
    apiVersion: "v1",
    eventType: params.eventType,
    organizationId: params.organizationId,
    targetOrganizationId: params.targetOrganizationId ?? null,
    entityType: params.entityType,
    entityId: params.entityId,
    occurredAt: params.occurredAt ?? new Date().toISOString(),
    payload: params.payload,
  };
}
