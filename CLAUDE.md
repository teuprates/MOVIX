# MOVIX — Contexto e Regras Permanentes do Projeto (`CLAUDE.md` / `AGENTS.md`)

SaaS multi-tenant de gestão de pequenas frotas de locação (**MOVIX Rent**) e base arquitetural do **MOVIX EcoSystem** (**MOVIX Core** e **MOVIX Connect**).
- Especificação oficial de evolução: `DOCUMENTO TÉCNICO MOVIX RENT.pdf`
- Diagnóstico e rastreabilidade: `docs/AUDITORIA_TECNICA.md` e `docs/MATRIZ_DE_REQUISITOS.md`
- Especificação original: `docs/especificacao/` (`PROMPT_MESTRE.md`, `REQUISITOS.md`, `ARQUITETURA.md`, `DESIGN.md`, `PLANO.md`, `CRITERIOS_ACEITACAO.md`, `TCC.md`)
- Planejamento vivo: `PLAN.md`, `PROGRESS.md`, `DECISIONS.md` (espelhados em `docs/planejamento/`)

## Diretrizes Arquiteturais e de Segurança
1. **Monólito Modular:** O sistema separa claramente os domínios (`src/lib/core`, `src/lib/domain`, `src/features/*`, `src/app/api/v1/*`) sem complexidade prematura de microserviços.
2. **Idioma e Padrões Brasileiros:** Toda a interface em **português brasileiro** (`pt-BR`); moeda BRL (`R$`), fuso `America/Sao_Paulo`, datas `dd/mm/aaaa`, máscaras e validação com dígito verificador para CPF/CNPJ, telefone, CEP, CNH e placa (padrão antigo e Mercosul).
3. **Next.js 16.4 (App Router):** `src/proxy.ts` atua como proxy de borda (renovação de sessão e CSP com nonce). `cacheComponents` permanece desligado (D-003).
4. **Isolamento Multi-Tenant e Autorização no Servidor:**
   - Nunca confiar em `organization_id` enviado pelo cliente. O contexto ativo vem do cookie HTTP-only `movix_org`, validado contra `organization_memberships` a cada requisição (`src/lib/auth/context.ts`).
   - Triggers do Postgres (`set_org_from_vehicle`, `set_scope_from_rental`, `set_org_from_inspection`, `set_org_from_incident`) derivam `organization_id` no banco.
   - Autorização por papel (`owner`, `admin`, `staff`, `renter`) e permissão explícita (`has_org_permission` no Postgres e `src/lib/core/permissions.ts` no backend). Ocultar botões na interface nunca substitui validação no backend.
5. **Integridade Documental e Financeira:**
   - Versões de contrato aceitas (`contract_versions`) e registros de aceite (`contract_acceptances`) são imutáveis por trigger e auditados com hash SHA-256 calculado no servidor.
   - O aceite eletrônico simples registra autoria autenticada, timestamp, IP, User-Agent e hash SHA-256, mas **nunca** deve ser apresentado como assinatura digital certificada ICP-Brasil.
   - Pagamentos demonstrativos, telemetria sem GPS físico e fallback de IA devem estar visivelmente identificados com `<SimulatedBadge />`. Nunca coletar dados de cartão.
   - Baixas manuais e estornos exigem usuário autorizado, justificativa obrigatória, registro no livro razão (`financial_entries`) e trilha em `audit_events` (estorno nunca apaga a transação original).
6. **Selo MOVIX EcoSys:** Representa exclusivamente participação ativa no ecossistema (`subscriptions`), **nunca** certificação técnica ou garantia de qualidade.

## Comandos Principais
- `npm run dev` — servidor de desenvolvimento
- `npm run lint` — verificação estática ESLint
- `npm run typecheck` — `next typegen && tsc --noEmit`
- `npm test` — suíte Vitest (testes unitários de domínio + testes de integração/segurança executando as migrations reais em PGlite)
- `npm run build` — build de produção Next.js 16
- `npm run check` — `npm run lint && npm run typecheck && npm test && npm run build`
