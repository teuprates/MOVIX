# Matriz de Rastreabilidade de Requisitos — MOVIX Rent & EcoSystem

**Fonte oficial:** `DOCUMENTO TÉCNICO MOVIX RENT.pdf` (Seções 3.1 a 3.15, Seção 4, Seção 5, Seção 6 e Seção 9).

Legenda de Classificação Inicial (Auditoria Fase 0):
- **Implementado:** Funcionalidade existe no frontend, backend e banco com RLS e testes.
- **Parcialmente implementado:** Base funcional existe, mas faltam regras, estados, validações ou campos exigidos pelo PDF.
- **Não implementado:** Requisito novo do roteiro de evolução.
- **Dependente de validação externa:** Depende de credenciais de terceiros (gateway bancário real, provedor SMTP/WhatsApp pago) ou piloto comercial com locadoras reais.

---

## 1. Requisitos Funcionais por Módulo (Seção 3)

| ID | Módulo / Requisito do PDF | Prioridade | Estado na Auditoria (Antes) | Estado Atual (Pós-Evolução) | Implementação / Evidência Técnica |
|---|---|---|---|---|---|
| **REQ-3.1.1** | Autenticação única e seleção segura de locadora (`movix_org` validado no servidor) | P0 | Implementado | **Implementado** | `src/lib/auth/context.ts`, `switchOrganization`, `tests/db/security.test.ts` |
| **REQ-3.1.2** | Isolamento multi-tenant completo entre locadoras (RLS em todas as tabelas e Storage) | P0 | Implementado | **Implementado** | `20261113000002_security.sql`, `20261125000009_evolution.sql`, `tests/db/security.test.ts` |
| **REQ-3.1.3** | Estrutura de Unidades (`organization_units`), Papéis (`owner`, `admin`, `staff`, `renter`) e Permissões explícitas no backend | P0 | Parcialmente implementado | **Implementado** | `organization_units`, `role_permissions`, `has_org_permission()`, `src/lib/core/permissions.ts` |
| **REQ-3.1.4** | Convites individuais, expiráveis, revogáveis e vinculados a empresa, e-mail opcional e papel | P0 | Parcialmente implementado | **Implementado** | Colunas `target_email` e `target_role` em `invitations`, validação em `join_with_invitation` |
| **REQ-3.1.5** | Trilha de auditoria para todas as operações críticas sem expor dados sensíveis | P0 | Parcialmente implementado | **Implementado** | `audit_events`, triggers e logs em RPCs financeiras, contratuais, frota e vistorias |
| **REQ-3.2.1** | Dashboard do proprietário conectado a dados reais (ocupação, receita realizada, a receber, alertas) | P1 | Implementado | **Implementado** | `src/app/(owner)/painel/page.tsx`, `src/lib/domain/dashboard-metrics.ts` |
| **REQ-3.2.2** | Filtros de período, unidade e categoria no dashboard + horário da última atualização + glossário de métricas | P1 | Parcialmente implementado | **Implementado** | `src/app/(owner)/painel/page.tsx`, `DASHBOARD_GLOSSARY`, drill-down para registros de origem |
| **REQ-3.3.1** | Cadastro, edição e arquivamento lógico de veículos com unicidade de placa por locadora | P0 | Implementado | **Implementado** | `vehicles`, `archiveVehicle`, constraint `unique (organization_id, plate)` |
| **REQ-3.3.2** | Categoria do veículo, documentos anexos (`vehicle_documents`) e histórico de alterações (`vehicle_status_events`) | P0 | Parcialmente implementado | **Implementado** | `vehicles.category`, `vehicle_documents`, trigger `vehicle_status_events` com autor e data |
| **REQ-3.3.3** | Impedir locação de veículo indisponível, bloqueado ou em manutenção e validar consistência de km | P0 | Parcialmente implementado | **Implementado** | `create_rental` valida `status not in ('inactive','maintenance')`; trigger bloqueia regressão de km |
| **REQ-3.4.1** | Prevenção transacional de reservas e bloqueios sobrepostos (inclusive concorrentes) | P0 | Implementado | **Implementado** | `EXCLUDE USING gist (vehicle_id with =, period with &&)` em `vehicle_availability_blocks` |
| **REQ-3.4.2** | Serviço central de disponibilidade, origem da reserva/bloqueio e histórico de alterações | P0 | Parcialmente implementado | **Implementado** | `check_vehicle_availability` RPC, `src/lib/domain/availability.ts`, coluna `origin` |
| **REQ-3.4.3** | Visualizações diária, semanal e mensal no calendário de disponibilidade | P0 | Parcialmente implementado | **Implementado** | `src/app/(owner)/painel/calendario/page.tsx` (`?visao=dia\|semana\|mes`) |
| **REQ-3.5.1** | Versionamento de contratos com hash SHA-256 no servidor e imutabilidade da versão aceita | P0 | Implementado | **Implementado** | `contract_versions`, `contract_acceptances`, `guard_contract_version` |
| **REQ-3.5.2** | Ciclo de vida formal (`draft`, `sent`, `pending`, `viewed`, `accepted`, `rejected`, `expired`, `superseded`, `closed`) e trilha `contract_events` | P0 | Parcialmente implementado | **Implementado** | `contract_events`, `mark_contract_viewed`, `reject_contract`, `verify_contract_hash` |
| **REQ-3.5.3** | Comprovante de aceite e exportação do histórico de eventos em PDF (sem chamar de assinatura ICP-Brasil) | P0 | Parcialmente implementado | **Implementado** | `src/app/api/contratos/[id]/pdf/route.ts` |
| **REQ-3.6.1** | Diferenciação de valores previstos, pendentes, parcialmente pagos, confirmados, vencidos e estornados | P0 | Parcialmente implementado | **Implementado** | `installments` (`paid_amount`, `refunded_amount`, novos status) + `financial_entries` |
| **REQ-3.6.2** | Baixa manual auditável (usuário autorizado, data, valor total/parcial, método e justificativa) e estorno sem apagar transação original | P0 | Não implementado | **Implementado** | RPCs `settle_installment_manually` e `refund_installment_payment` + UI em Financeiro/Contratos |
| **REQ-3.6.3** | Arquitetura idempotente para webhook de gateway de pagamento e identificação visual de simulações | P0 | Parcialmente implementado | **Implementado** | `webhook_receipts`, `process_payment_webhook` RPC, `<SimulatedBadge />` |
| **REQ-3.7.1** | Persistência privada de fotos de vistoria (retirada/devolução) com autor e timestamp | P0 | Implementado | **Implementado** | `inspections`, `inspection_media`, bucket privado `inspection-media` |
| **REQ-3.7.2** | Estados `draft`, `submitted`, `approved`, `correction_requested`, `contested` e bloqueio de regressão de km na devolução sem justificativa | P0 | Parcialmente implementado | **Implementado** | Trigger `validate_inspection_rules`, RPC `contest_inspection`, comparação completa de checklist |
| **REQ-3.8.1** | Registros de manutenção preventiva e corretiva com fornecedor, custo, km, próxima revisão e bloqueio no calendário | P1 | Parcialmente implementado | **Implementado** | `maintenance_records` (`next_due_date`, `next_due_km`, `block_calendar`, `in_progress`) |
| **REQ-3.8.2** | Fórmula do Health Score versionada, explicável e com indicação de confiança / dados insuficientes | P1 | Parcialmente implementado | **Implementado** | `src/lib/domain/health-score.ts` (`formulaVersion: "1.1.0"`, `confidence`, `calculated`) |
| **REQ-3.9.1** | Portal do locatário PWA com safe areas iOS, proteção contra cache de dados sensíveis e limpeza no logout | P1 | Parcialmente implementado | **Implementado** | `src/app/sw.js/route.ts`, seletor de locadora no portal do locatário, limpeza no logout |
| **REQ-3.10.1** | Vix IA: contexto mínimo autorizado, detecção de risco crítico com orientação de segurança, limites de escopo e registro de feedback/versão | P2 | Parcialmente implementado | **Implementado** | `src/lib/domain/assistant.ts`, `assistant_feedback`, `src/app/api/assistente/route.ts` |
| **REQ-3.11.1** | Serviço de notificações com deduplicação, preferências, templates e fila de entregas com retentativa sem duplicar | P1 | Parcialmente implementado | **Implementado** | `notification_preferences`, `notification_templates`, `notification_deliveries`, `retry_notification_delivery` |
| **REQ-3.12.1** | Relatórios padronizados (financeiro, frota, contratos, ocupação, parcelas, manutenção, vistorias) em PDF e Excel (.xlsx) | P2 | Parcialmente implementado | **Implementado** | `src/app/api/relatorios/[formato]/route.ts`, `src/app/(owner)/painel/relatorios/page.tsx` |
| **REQ-3.13.1** | Fundação técnica MOVIX Connect: estabelecimentos, categorias, serviços, busca por raio/distância (Haversine) e solicitações | P3 | Não implementado | **Implementado (Fundação + Core/API)** | Tabelas `connect_*`, `src/lib/domain/connect.ts`, API `/api/v1/connect/providers` |
| **REQ-3.14.1** | Selo MOVIX EcoSys (vinculado a assinatura ativa, não exibido como certificação), benefícios com validade e avaliações 1–5 ligadas a serviço concluído | P3 | Não implementado | **Implementado (Fundação + Regras/Banco)** | `subscriptions`, `connect_benefits`, `connect_reviews`, RPCs e validação de elegibilidade |
| **REQ-3.15.1** | Integração entre Rent e prestadores: solicitações com estados, compartilhamento mínimo auditado (`shared_data_grants`) e reconciliação de eventos | P3 | Não implementado | **Implementado (Fundação + Contratos API v1)** | `connect_service_requests`, `shared_data_grants`, `integration_events`, `/api/v1/ecosystem/requests` |

---

## 2. Requisitos Transversais (Seção 4) e Decisões Formalizadas (Seção 9)

| Item | Descrição | Status | Observação / Referência |
|---|---|---|---|
| **RT-01** | Isolamento multi-tenant no servidor e no banco (RLS) | **Implementado** | Testado em `tests/db/security.test.ts` e `tests/db/evolution.test.ts` |
| **RT-02** | Autorização por papel e permissão no backend | **Implementado** | `has_org_permission` no Postgres + `src/lib/core/permissions.ts` |
| **RT-03** | Auditoria de alterações críticas sem PII | **Implementado** | `audit_events` + triggers automáticas + logs nas RPCs |
| **RT-04** | Armazenamento privado com signed URLs temporárias | **Implementado** | Buckets privados (`documents`, `vehicle-media`, `inspection-media`, `incident-media`) com URLs de 600s |
| **RT-05** | Rate limiting persistente e validação Zod no servidor | **Implementado** | `consume_rate_limit` no Postgres + schemas Zod em `src/lib/validation/schemas.ts` |
| **RT-06** | Conformidade LGPD (minimização, consentimento, retenção) | **Implementado** | `can_view_profile`, revogação automática de acesso a `vehicle_private_data` ao encerrar locação |
| **DEC-9.1 a 9.6** | Decisões técnicas e de negócio do MOVIX Rent (papéis, cancelamento, baixa manual, aceite, Health Score) | **Formalizado e Implementado** | Documentadas em `DECISIONS.md` (D-027 a D-035) e codificadas no banco/domínio |
| **DEC-9.7 a 9.10** | Validação comercial com locadoras piloto e priorização de parceiros Wash vs. Mechanic | **Dependente de validação comercial externa** | Fundação técnica pronta; lançamento comercial aguarda Fase 4 (piloto com locadoras reais) |
