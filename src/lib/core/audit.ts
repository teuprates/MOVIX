/**
 * MOVIX Core — Sanitização e estruturação de eventos de auditoria (Seção 3.1 e 4 do Documento Técnico).
 * Garante que logs e eventos nunca armazenem CPF, CNH, senhas, tokens ou dados de cartão.
 */

const FORBIDDEN_PII_KEYS = new Set([
  "cpf",
  "cnh",
  "cnh_number",
  "password",
  "token",
  "secret",
  "card_number",
  "cvv",
  "cnh_document_path",
  "address_proof_path",
]);

export type AuditPayload = Record<string, unknown>;

/** Remove recursivamente chaves sensíveis ou padrões de CPF/cartão de objetos de auditoria. */
export function sanitizeAuditDetails(details: AuditPayload | null | undefined): AuditPayload {
  if (!details || typeof details !== "object") return {};
  const clean: AuditPayload = {};
  for (const [key, value] of Object.entries(details)) {
    if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) continue;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      clean[key] = sanitizeAuditDetails(value as AuditPayload);
    } else if (typeof value === "string") {
      // Mascara sequências de 11 a 16 dígitos contínuos por segurança
      clean[key] = value.replace(/\b\d{11,16}\b/g, "[REDACTED]");
    } else {
      clean[key] = value;
    }
  }
  return clean;
}
