# MOVIX — Plano de Implementação do Documento Técnico de Evolução (`PLAN.md`)

**Atualizado em:** 25/11/2026  
**Especificação de referência:** `DOCUMENTO TÉCNICO MOVIX RENT.pdf` (24/11/2026)

---

## 1. Estrutura de Prioridades e Dependências

```
[Fase 0: Auditoria Técnica] (Concluída — 119 testes base validados)
       │
       ▼
[Fase 1 & 2 — Prioridade P0: Segurança, Multiempresa e Ciclo Principal do MOVIX Rent]
  ├── P0.1 Autenticação, Unidades, Papéis (owner/admin/staff/renter), Permissões, Convites Individuais e Auditoria
  ├── P0.2 Gestão de Frota: Categorias, Documentos (vehicle_documents), Histórico (vehicle_status_events) e Proteção de Km/Status
  ├── P0.3 Calendário e Reservas: Serviço de Disponibilidade, Origem de Bloqueios e Visões Diária/Semanal/Mensal
  ├── P0.4 Contratos e Aceite: Ciclo de Vida Completo, contract_events, Verificação SHA-256 no Servidor e Comprovante PDF
  ├── P0.5 Financeiro: Livro de Lançamentos (financial_entries), Baixa Manual Auditável, Pagamento Parcial, Estorno e Webhook Idempotente
  └── P0.6 Vistorias: Estados (draft/submitted/approved/correction_requested/contested), Validação de Km na Devolução e Comparação Completa
       │
       ▼
[Fase 3 — Prioridade P1: Operação Comercial e Experiência Completa]
  ├── P1.1 Dashboard do Proprietário: Filtros (período/unidade/categoria), Glossário de Métricas, Timestamp e Drill-down
  ├── P1.2 Manutenção e Health Score v1.1: Nível de Confiança ("não calculado"/baixa confiança sem dados), Próxima Revisão e Bloqueio no Calendário
  ├── P1.3 Portal do Locatário e PWA: Troca Explícita de Locadora, Proteção de Cache no Logout e Safe Areas
  └── P1.4 Alertas e Notificações: Preferências, Templates e Fila de Entregas (notification_deliveries) com Retentativa Idempotente
       │
       ▼
[Fase 5 — Prioridade P2: Automação, Inteligência e MOVIX Core]
  ├── P2.1 Assistente Vix IA v2.0: Tratamento de Alertas Críticos de Risco, Escopo/Privacidade, Versão do Modelo/Prompt e Registro de Feedback
  ├── P2.2 Relatórios e Exportações: Frota, Contratos, Ocupação, Financeiro, Parcelas, Manutenção e Vistorias em PDF e Excel (.xlsx)
  └── P2.3 MOVIX Core: Serviços Compartilhados (Permissões, Planos/Assinaturas, Notificações, Auditoria e Eventos) em Monólito Modular
       │
       ▼
[Fases 6 e 7 — Prioridade P3: Fundação Técnica do MOVIX Connect e EcoSystem]
  ├── P3.1 Modelo e Domínio Connect: Estabelecimentos, Categorias, Serviços, Busca Geográfica por Raio (Haversine) e Perfis Verificáveis
  ├── P3.2 Selo MOVIX EcoSys, Benefícios e Avaliações: Elegibilidade por Assinatura Ativa (não-certificação), Validade de Benefícios e Reviews 1–5
  └── P3.3 Integração Rent ↔ Prestadores: Solicitações de Serviço, Consentimento Auditado (shared_data_grants) e Contratos de API v1
```

---

## 2. Etapas de Execução e Critérios de Aceitação

### Etapa 1 — P0: Banco de Dados e Segurança Multi-Tenant (`20261125000009_evolution.sql`)
- **Entregas:**
  - Tabelas `organization_units`, `role_permissions`, `vehicle_documents`, `vehicle_status_events`, `contract_events`, `financial_entries`, `webhook_receipts`, `notification_preferences`, `notification_templates`, `notification_deliveries`, `assistant_feedback`, `subscriptions`, e tabelas do domínio Connect/Integração (`connect_categories`, `connect_providers`, `connect_services`, `connect_benefits`, `connect_service_requests`, `connect_appointments`, `connect_reviews`, `shared_data_grants`, `integration_events`).
  - Evolução não-destrutiva de `invitations`, `organization_memberships`, `vehicles`, `vehicle_availability_blocks`, `contract_versions`, `installments`, `inspections`, `maintenance_records`.
  - Funções RPC de segurança e negócio: `has_org_permission`, `check_vehicle_availability`, `mark_contract_viewed`, `reject_contract`, `verify_contract_hash`, `settle_installment_manually`, `refund_installment_payment`, `process_payment_webhook`, `contest_inspection`, `retry_notification_delivery`, `create_ecosystem_service_request`, `update_ecosystem_service_request_status`, `submit_connect_review`.
- **Critério de aceitação:** Todas as migrations aplicam sem erro no PGlite, preservam os 119 testes existentes e aprovam os novos testes de segurança, concorrência e regras de negócio.

### Etapa 2 — P0: Módulos Operacionais Core (Auth, Frota, Calendário, Contratos, Financeiro, Vistorias)
- **Entregas:**
  - Matriz de permissões aplicada no backend (`src/lib/core/permissions.ts`), suporte a unidades e convites individuais com e-mail/papel.
  - Frota com categoria, histórico de eventos na página de detalhes do veículo e filtro por categoria.
  - Calendário com alternância de visão **Diária, Semanal e Mensal** e serviço de disponibilidade (`src/lib/domain/availability.ts`).
  - Contratos com registro de visualização, recusa motivada, validação criptográfica SHA-256, trilha de eventos e comprovante em PDF.
  - Financeiro com livro de lançamentos, modal de **Baixa Manual Auditável** (total ou parcial com justificativa), **Estorno** e separação clara de status.
  - Vistorias com validação de quilometragem na devolução, contestação e comparação lado a lado de checklist + fotos.

### Etapa 3 — P1: Dashboard, Manutenção/Health Score, Portal PWA e Notificações
- **Entregas:**
  - Dashboard com filtros de período (`7d`, `30d`, `mes`, `90d`), categoria e unidade, horário da última atualização, drill-down e glossário de métricas (`src/lib/domain/dashboard-metrics.ts`).
  - Health Score v1.1 (`src/lib/domain/health-score.ts`) com cálculo de confiança (`high`, `medium`, `low`, `uncalculated`), próxima revisão em manutenção e bloqueio no calendário.
  - Portal do locatário com seletor explícito de locadora no cabeçalho/perfil e limpeza de estado de sessão no logout.
  - Notificações com painel de preferências e histórico de entregas/retentativas.

### Etapa 4 — P2 e P3: Vix IA, Relatórios Multitipo, MOVIX Core e Fundação Connect
- **Entregas:**
  - Vix IA v2.0 com detecção de risco crítico mecânico/painel, proteção de escopo/privacidade, metadados de versão e botões de feedback.
  - Exportação de 7 tipos de relatórios (`financeiro`, `frota`, `contratos`, `ocupacao`, `parcelas`, `manutencao`, `vistorias`) em PDF e Excel (`.xlsx`).
  - Serviços do `src/lib/core/` e módulo `src/lib/domain/connect.ts` + rotas versionadas `/api/v1/connect/providers` e `/api/v1/ecosystem/requests`.

### Etapa 5 — Qualidade, Testes de Regressão e Commits Organizados
- **Entregas:**
  - Ampliação da suíte de 119 testes com novos testes unitários, de banco/RLS, concorrência e integração cobrindo todos os requisitos P0–P3.
  - Execução completa de `npm run lint`, `npm run typecheck`, `npm test` e `npm run build`.
