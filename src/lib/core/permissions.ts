/**
 * MOVIX Core — Matriz Oficial de Papéis e Permissões (Seção 3.1 e 9.2 do Documento Técnico).
 * Aplicada no servidor (Server Actions, Route Handlers) e espelhada na tabela `public.role_permissions` do Postgres.
 */

export type OrgRole = "owner" | "admin" | "staff" | "renter";

export type OrgPermission =
  | "org:manage"
  | "unit:manage"
  | "invite:manage"
  | "member:review"
  | "fleet:read"
  | "fleet:write"
  | "fleet:archive"
  | "calendar:read"
  | "calendar:write"
  | "rental:read"
  | "rental:write"
  | "contract:write"
  | "contract:accept"
  | "finance:read"
  | "finance:write"
  | "finance:refund"
  | "finance:pay_own"
  | "inspection:read"
  | "inspection:submit"
  | "inspection:review"
  | "maintenance:read"
  | "maintenance:write"
  | "incident:read"
  | "incident:write"
  | "fine:read"
  | "fine:write"
  | "report:export"
  | "audit:read"
  | "connect:write";

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  staff: "Funcionário",
  renter: "Locatário",
};

const OWNER_PERMISSIONS: readonly OrgPermission[] = [
  "org:manage",
  "unit:manage",
  "invite:manage",
  "member:review",
  "fleet:read",
  "fleet:write",
  "fleet:archive",
  "calendar:read",
  "calendar:write",
  "rental:read",
  "rental:write",
  "contract:write",
  "finance:read",
  "finance:write",
  "finance:refund",
  "inspection:read",
  "inspection:submit",
  "inspection:review",
  "maintenance:read",
  "maintenance:write",
  "incident:read",
  "incident:write",
  "fine:read",
  "fine:write",
  "report:export",
  "audit:read",
  "connect:write",
];

const ADMIN_PERMISSIONS: readonly OrgPermission[] = OWNER_PERMISSIONS.filter((p) => p !== "org:manage");

const STAFF_PERMISSIONS: readonly OrgPermission[] = [
  "fleet:read",
  "fleet:write",
  "calendar:read",
  "calendar:write",
  "rental:read",
  "rental:write",
  "contract:write",
  "finance:read",
  "inspection:read",
  "inspection:submit",
  "inspection:review",
  "maintenance:read",
  "maintenance:write",
  "incident:read",
  "incident:write",
  "fine:read",
  "fine:write",
];

const RENTER_PERMISSIONS: readonly OrgPermission[] = [
  "fleet:read",
  "rental:read",
  "contract:accept",
  "finance:pay_own",
  "inspection:read",
  "inspection:submit",
  "incident:read",
  "incident:write",
  "fine:read",
];

export const ROLE_PERMISSION_MATRIX: Record<OrgRole, ReadonlySet<OrgPermission>> = {
  owner: new Set(OWNER_PERMISSIONS),
  admin: new Set(ADMIN_PERMISSIONS),
  staff: new Set(STAFF_PERMISSIONS),
  renter: new Set(RENTER_PERMISSIONS),
};

export function hasRolePermission(role: OrgRole | string | null | undefined, permission: OrgPermission): boolean {
  if (!role || !(role in ROLE_PERMISSION_MATRIX)) return false;
  return ROLE_PERMISSION_MATRIX[role as OrgRole].has(permission);
}

export function assertRolePermission(role: OrgRole | string | null | undefined, permission: OrgPermission): void {
  if (!hasRolePermission(role, permission)) {
    throw new Error("MOVIX_NOT_AUTHORIZED");
  }
}

export function isOperatorRole(role: OrgRole | string | null | undefined): role is "owner" | "admin" | "staff" {
  return role === "owner" || role === "admin" || role === "staff";
}
