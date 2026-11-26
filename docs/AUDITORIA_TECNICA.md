# Auditoria Técnica — MOVIX Rent & MOVIX EcoSystem

**Data da auditoria:** 25/11/2026  
**Referência oficial:** `DOCUMENTO TÉCNICO MOVIX RENT.pdf` (24/11/2026)  
**Repositório:** `https://github.com/teuprates/MOVIX` (branch `main`, commit base `ed00202`)  
**Ambiente publicado:** `https://movix-three-inky.vercel.app/`

---

## 1. Visão Geral da Arquitetura Atual

O MOVIX Rent está construído sobre **Next.js 16.4.6** (App Router, React 19.3, TypeScript 5, Tailwind CSS 4.3) integrado ao **Supabase** (`@supabase/ssr` + Postgres + GoTrue Auth + Storage privado).

### 1.1 Topologia do Sistema
- **Proxy de borda (`src/proxy.ts`):** Renova cookies de sessão do Supabase, injeta cabeçalho `Content-Security-Policy` com `nonce` criptográfico por requisição e realiza redirecionamento otimista para rotas protegidas (`/painel`, `/app`, `/admin`, `/demo`, `/onboarding`, `/inicio`).
- **Isolamento e Contexto no Servidor (`src/lib/auth/context.ts`):**
  - Nunca confia em `organization_id` enviado pelo navegador.
  - O contexto da locadora ativa é lido do cookie HTTP-only `movix_org` e validado a cada requisição contra a tabela `organization_memberships` filtrada pelo `sub` do JWT autenticado (`supabase.auth.getClaims()`).
  - Helpers dedicados para Server Components (`requireSession`, `requireOwner`, `requireRenter`, `requireAdmin`) e para Server Actions / Route Handlers (`ownerActionContext`, `renterActionContext`).
- **Camada de Banco de Dados (`supabase/migrations/20261113000001` a `20261115000008`):**
  - 23 tabelas no schema `public`, todas com **Row-Level Security (RLS)** habilitado e `REVOKE ALL` para `anon`.
  - Grants granulares por coluna (ex.: usuário autenticado não possui permissão de escrita em `suspended_at`, `is_demo`, `owner_id`).
  - Operações transacionais críticas encapsuladas em funções RPC `SECURITY DEFINER` com `search_path = ''` e verificação interna de autorização.

---

## 2. Inventário da Suíte de 119 Testes Automatizados (Linha de Base)

A execução de `npm test` (Vitest + PGlite executando as migrations SQL reais) confirmou **119 testes aprovados em 8 arquivos**:

| Arquivo | Qtd. Testes | Escopo Protegido |
|---|---:|---|
| `tests/db/security.test.ts` | 31 | RLS multi-tenant, isolamento entre Locadora A e B, convites, aprovação/recusa de vínculo, LGPD (`can_view_profile`), dados restritos do veículo (`vehicle_private_data`), reserva concorrente/sobreposta (`EXCLUDE USING gist`), imutabilidade de contratos/aceites, pagamento simulado, vistorias, storage policies, notificações, suspensão e auditoria. |
| `tests/unit/assistant.test.ts` | 27 | Assistente Vix (modo roteirizado TF-IDF): intenções de pagamento, contrato, vistoria, ocorrência, devolução, documentos, multas e contato. |
| `tests/db/rate-limit.test.ts` | 19 | Rate limit persistente no Postgres (`consume_rate_limit`) com advisory lock transacional, isolamento por usuário e bucket, validação de parâmetros e limpeza de janela. |
| `tests/unit/domain.test.ts` | 14 | Cálculo de diárias/semanas/meses (`rentalUnits`), parcelamento sem perda de centavos (`splitInstallments`), `computeHealthScore`, regras de `buildInsights`, rastreamento determinístico e validações brasileiras (CPF, CNPJ, CNH, Placa Mercosul/antiga). |
| `tests/unit/csp.test.ts` | 13 | Geração de `Content-Security-Policy` com nonce por requisição, bloqueio de `unsafe-inline` em scripts e whitelist de origens Supabase/CARTO. |
| `tests/unit/safe-redirect.test.ts` | 10 | Prevenção de Open Redirect no parâmetro `next` (bloqueio de URLs externas, `//`, `\\`, esquemas `javascript:`). |
| `tests/db/demo.test.ts` | 3 | Idempotência e isolamento da função `demo_populate` restrita a locadoras marcadas com `is_demo = true`. |
| `tests/unit/pdf.test.ts` | 2 | Geração de documentos PDF (`PdfBuilder` com `pdf-lib`) com cabeçalho institucional, tabelas e assinatura `%PDF-`. |
| **Total** | **119** | **100% aprovados na linha de base** |

Além dos 119 testes Vitest, o repositório contém 3 suítes Playwright (`tests/e2e/public.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/e2e/authenticated.spec.ts`).

---

## 3. Diagnóstico Detalhado por Módulo (Real vs. Simulado vs. Lacunas)

### 3.1 Autenticação, Usuários e Multiempresa (P0)
- **Funcionamento real confirmado:**
  - Autenticação via Supabase Auth (e-mail/senha, recuperação de senha, confirmação de e-mail).
  - Isolamento entre locadoras via RLS (`is_org_owner`, `is_org_member`, `has_org_role`).
  - Troca de locadora (`switchOrganization`) validada contra vínculos aprovados.
- **Lacunas identificadas frente ao Documento Técnico:**
  1. **Ausência de Unidades (`organization_units`):** Não há suporte a filiais/unidades por locadora.
  2. **Papéis e Permissões Granulares:** `organization_memberships.role` aceita apenas `'owner'` e `'renter'`. Não há papéis intermediários (`'admin'`, `'staff'`) nem matriz formal de permissões verificada por função no banco (`has_org_permission`) e no backend.
  3. **Convites Individuais com Papel e E-mail:** A tabela `invitations` gera códigos genéricos para `'renter'`, sem possibilidade de vincular um convite individual a um e-mail específico (`target_email`) ou papel (`target_role`).
  4. **Trilha de Auditoria Incompleta:** A trigger `audit_row()` ignora atualizações que não mudam a coluna `status` ou `suspended_at` (ex.: edição de quilometragem, alteração de tarifas, baixa manual, revogação de convite).

### 3.2 Painel Administrativo e Indicadores (P1)
- **Funcionamento real confirmado:**
  - Conectado a consultas reais do Supabase (`vehicles`, `rentals`, `installments`, `expenses`, `maintenance_records`, `incidents`).
- **Lacunas identificadas:**
  1. **Período Fixo no Painel Principal:** `/painel` usa janela fixa de 30 dias para ocupação e 6 meses para gráfico, sem filtro interativo de período (`7d`, `30d`, `mes`, `90d`), unidade ou categoria de frota.
  2. **Rastreabilidade e Glossário:** Falta glossário explícito das fórmulas no painel, timestamp visível da última atualização e cálculo isolado em módulo de domínio testável (`dashboard-metrics.ts`) que trate veículos elegíveis e pagamentos parciais/estornados.

### 3.3 Gestão de Veículos e Frota (P0)
- **Funcionamento real confirmado:**
  - Cadastro, edição, fotos privadas com signed URLs, dados restritos (`vehicle_private_data`) e arquivamento lógico (`archived_at`) impedindo exclusão física com locações abertas.
- **Lacunas identificadas:**
  1. **Campos de Categoria e Unidade:** Tabela `vehicles` não possui coluna `category` (`hatch`, `sedan`, `suv`, `pickup`, `van`, `utility`, `luxury`, `electric`) nem vínculo opcional com unidade (`unit_id`).
  2. **Histórico de Eventos do Veículo (`vehicle_status_events`) e Documentos (`vehicle_documents`):** Não há tabela dedicada registrando cada mudança de status, quilometragem e tarifa com autor e timestamp, nem tabela de anexos documentais do veículo.
  3. **Proteção de Status em Locação e Regressão de Km:** `create_rental` bloqueava veículos `inactive` ou `archived_at`, mas não bloqueava explicitamente veículos com `status = 'maintenance'`. Também faltava validação contra redução silenciosa de quilometragem.

### 3.4 Calendário, Reservas e Disponibilidade (P0)
- **Funcionamento real confirmado:**
  - Constraint `EXCLUDE USING gist (vehicle_id with =, period with &&)` em `vehicle_availability_blocks` impede reservas sobrepostas mesmo em transações concorrentes.
- **Lacunas identificadas:**
  1. **Visões Diária e Semanal:** `/painel/calendario` implementa apenas a grade mensal (`?mes=YYYY-MM`), faltando as visões diária e semanal exigidas no item 3.4.
  2. **Origem, Estados do Bloqueio e Serviço Central de Disponibilidade:** `vehicle_availability_blocks` não registra `origin` (`rental`, `maintenance`, `manual`, `reservation`) nem histórico de cancelamento quando liberado, e falta função RPC/serviço central de consulta de disponibilidade com detalhamento de conflitos.

### 3.5 Contratos, Versões e Aceite Eletrônico (P0)
- **Funcionamento real confirmado:**
  - Versionamento com hash SHA-256 calculado no servidor (`create_rental`, `amend_contract`), imutabilidade garantida por triggers (`guard_contract_version`, `guard_immutable`), registro de IP/User-Agent no aceite e geração de PDF com aviso explícito de que não constitui assinatura digital certificada ICP-Brasil.
- **Lacunas identificadas:**
  1. **Ciclo de Vida Estendido e Trilha de Eventos (`contract_events`):** `contract_versions.status` suportava apenas `pending`, `accepted`, `discarded`. O item 3.5 exige estados formais (`draft`, `sent`, `pending`, `viewed`, `accepted`, `rejected`, `expired`, `superseded`, `discarded`, `closed`), registro de visualização (`mark_contract_viewed`), possibilidade de recusa formal pelo locatário (`reject_contract`), verificação de integridade SHA-256 no servidor (`verify_contract_hash`) e tabela de trilha de eventos do contrato (`contract_events`) exportável no PDF.

### 3.6 Financeiro, Parcelas e Pagamentos (P0)
- **Funcionamento real vs. simulado:**
  - Parcelas (`installments`) e despesas (`expenses`) são reais no banco; pagamentos via Pix/cartão (`simulate_payment`) são **simulados** e rotulados com `<SimulatedBadge />`.
- **Lacunas identificadas:**
  1. **Livro de Lançamentos (`financial_entries`), Baixa Manual Auditável, Pagamento Parcial e Estorno:**
     - `installments.status` só tinha `pending`, `paid`, `cancelled`. Faltam `predicted`, `partially_paid`, `overdue`, `refunded`, além de controle de `paid_amount` e `refunded_amount`.
     - Não existia RPC de **baixa manual auditável** (`settle_installment_manually`) exigindo usuário autorizado, data, valor (total ou parcial), método e justificativa obrigatória.
     - Não existia RPC de **estorno** (`refund_installment_payment`) que preserve a transação original e lance movimento inverso no livro financeiro.
     - Não existia estrutura de idempotência de webhook (`webhook_receipts` + `process_payment_webhook`) para futura integração com gateway.

### 3.7 Vistorias de Retirada e Devolução (P0)
- **Funcionamento real confirmado:**
  - Upload de 5 fotos obrigatórias + extras em bucket privado (`inspection-media`), checklist de 8 itens, combustível, km, aprovação/solicitação de correção e comparação de fotos.
- **Lacunas identificadas:**
  1. **Validação de Quilometragem na Devolução:** O banco permitia inserir vistoria de devolução com quilometragem inferior à da retirada sem justificativa.
  2. **Estados de Rascunho e Contestação (`draft`, `contested`) e Imutabilidade:** Faltavam estados `draft` e `contested` (`contest_inspection`), bloqueio por trigger contra edição silenciosa de vistoria aprovada e comparação lado a lado dos itens do checklist com destaque de divergências.

### 3.8 Manutenção, Documentação e Health Score (P1)
- **Funcionamento real confirmado:**
  - Registro de manutenções agendadas/concluídas, geração automática de despesa ao concluir manutenção com custo e cálculo determinístico de Health Score.
- **Lacunas identificadas:**
  1. **Confiança / Dados Insuficientes no Health Score:** `computeHealthScore` atribuía nota 90 a veículos recém-cadastrados sem nenhum documento e sem histórico de manutenção. O item 3.8 exige indicar versão da fórmula, nível de confiança (`high`, `medium`, `low`, `uncalculated`) e evitar pontuação artificial sem dados.
  2. **Próxima Revisão e Bloqueio Automático no Calendário:** Faltavam campos de próxima revisão (`next_due_date`, `next_due_km`), estado `in_progress` e integração automática com bloqueio no calendário (`vehicle_availability_blocks`).

### 3.9 Portal do Locatário e PWA (P1)
- **Funcionamento real confirmado:**
  - Manifest, Service Worker versionado (`/sw.js`) que não faz cache de rotas autenticadas nem de `/api/`, página `/offline`, bottom navigation com safe areas para iOS.
- **Lacunas identificadas:**
  1. **Seletor Explícito de Locadora no Topo/Perfil:** Quando o locatário possui vínculo com múltiplas locadoras, a troca estava acoplada apenas aos cartões de locação ativa (`RentalSwitcher`), dificultando trocar para uma locadora onde o contrato ainda está aguardando emissão ou encerrado.
  2. **Limpeza de Estado de Sessão no Logout:** Ao sair, limpar `sessionStorage` de filtros e sinalizar ao Service Worker para purgar caches efêmeros em dispositivos compartilhados.

### 3.10 Assistente Vix IA (P2)
- **Funcionamento real vs. fallback:**
  - Usa Claude Haiku 5.5 quando `ANTHROPIC_API_KEY` está configurada, com fallback imediato para motor roteirizado TF-IDF (`src/lib/domain/assistant.ts`) e rate limit no Postgres (12 req/min).
- **Lacunas identificadas:**
  1. **Tratamento de Perguntas Críticas (Luzes/Alertas/Panes Mecânicas) e Fora de Escopo:** O motor roteirizado não possuía intenções específicas para alertas críticos de painel (luz de óleo, superaquecimento, falha de freio, fumaça) orientando interromper o uso com segurança, nem bloqueio explícito de perguntas fora de escopo / tentativa de acesso a dados de terceiros.
  2. **Registro de Feedback e Versão do Modelo/Prompt:** Faltava tabela e ação para o locatário avaliar respostas da Vix (útil / não útil) registrando `model_version` e `prompt_version`.

### 3.11 Alertas, Notificações e Comunicação (P1)
- **Funcionamento real confirmado:**
  - Notificações internas persistentes geradas por triggers e por `refresh_alerts` com `dedupe_key`.
- **Lacunas identificadas:**
  1. **Preferências, Templates e Fila de Entrega com Retentativa:** Faltavam tabelas `notification_preferences`, `notification_templates` e `notification_deliveries` (com controle de status `queued`, `delivered`, `failed`, `skipped`, contagem de tentativas e RPC `retry_notification_delivery` sem duplicar notificação).

### 3.12 Relatórios e Exportações (P2)
- **Funcionamento real confirmado:**
  - Exportação financeira em PDF e XLSX (`/api/relatorios/[formato]`) com isolamento multi-tenant.
- **Lacunas identificadas:**
  1. **Relatórios Operacionais Padronizados:** A rota exportava apenas o relatório financeiro. O item 3.12 exige relatórios padronizados de **frota, contratos, ocupação, receitas/despesas, parcelas, manutenção e vistorias** em PDF e Excel, com parâmetros e período no cabeçalho.

### 3.13, 3.14 e 3.15 MOVIX Connect, Selo EcoSys e Integrações (P3)
- **Estado atual:** Não implementado (planejado como P3 para evolução após consolidação do Rent e Core).
- **O que deve ser preparado agora (sem antecipar lançamento indevido no produto comercial):**
  - Modelagem de dados (`connect_categories`, `connect_providers`, `connect_services`, `connect_benefits`, `connect_service_requests`, `connect_appointments`, `connect_reviews`, `shared_data_grants`, `integration_events`).
  - Regras de domínio e RPCs: busca por raio geográfico (Haversine), elegibilidade automática do **Selo MOVIX EcoSys** vinculada à assinatura ativa (`subscriptions`) com aviso explícito de que representa participação no ecossistema (e não certificação técnica), avaliação de 1 a 5 estrelas restrita a atendimentos concluídos com prevenção de duplicidade e moderação/denúncia, e máquina de estados de solicitações de serviço entre Rent e prestadores com consentimento/auditoria (`shared_data_grants`).
