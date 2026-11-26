import { Badge, type Tone } from "@/components/ui/primitives";
import {
  FINE_STATUS, INCIDENT_STATUS, INSPECTION_STATUS, INSTALLMENT_STATUS, MAINTENANCE_STATUS, MEMBERSHIP_STATUS, RENTAL_STATUS, VEHICLE_STATUS,
} from "@/lib/labels";
import { cn } from "@/lib/cn";

const make = <T extends Record<string, string>>(labels: T, tones: Record<keyof T, Tone>) =>
  function StatusBadge({ status, className }: { status: string; className?: string }) {
    return (
      <Badge tone={tones[status as keyof T] ?? "neutral"} className={className}>
        {labels[status as keyof T] ?? status}
      </Badge>
    );
  };

export const VehicleStatusBadge = make(VEHICLE_STATUS, { available: "success", reserved: "info", rented: "primary", maintenance: "warning", inactive: "neutral" });
export const RentalStatusBadge = make(RENTAL_STATUS, { pending_acceptance: "warning", active: "success", completed: "neutral", cancelled: "danger" });
export const InstallmentStatusBadge = make(INSTALLMENT_STATUS, {
  predicted: "neutral",
  pending: "warning",
  partially_paid: "info",
  paid: "success",
  cancelled: "neutral",
  overdue: "danger",
  refunded: "neutral",
});
export const MembershipStatusBadge = make(MEMBERSHIP_STATUS, { pending: "warning", approved: "success", rejected: "danger", revoked: "neutral" });
export const InspectionStatusBadge = make(INSPECTION_STATUS, {
  draft: "neutral",
  submitted: "info",
  approved: "success",
  correction_requested: "warning",
  contested: "danger",
});
export const MaintenanceStatusBadge = make(MAINTENANCE_STATUS, {
  scheduled: "warning",
  in_progress: "info",
  completed: "success",
  cancelled: "neutral",
});
export const IncidentStatusBadge = make(INCIDENT_STATUS, { open: "danger", in_review: "warning", resolved: "success", cancelled: "neutral" });
export const FineStatusBadge = make(FINE_STATUS, { pending: "warning", paid: "success", contested: "info", transferred: "primary" });

export function HealthBadge({ score, confidence, className }: { score: number | null; confidence?: string; className?: string }) {
  if (score === null || confidence === "uncalculated") {
    return (
      <Badge tone="neutral" className={cn("tabular-nums", className)} title="Sem dados suficientes para cálculo confiável">
        Não calculado
      </Badge>
    );
  }
  const tone: Tone = score >= 80 ? "success" : score >= 55 ? "warning" : "danger";
  return (
    <Badge tone={tone} className={cn("tabular-nums", className)} title="Health Score v1.1 estimado por regras — não é diagnóstico mecânico">
      <span aria-hidden>♥</span> {score}{confidence === "low" ? " (baixa conf.)" : ""}
    </Badge>
  );
}

/** Parcela pendente com vencimento passado é exibida como "Vencida". */
export const installmentDisplayStatus = (i: { status: string; due_date: string }, today: string) =>
  i.status === "pending" && i.due_date < today ? "overdue" : i.status;
