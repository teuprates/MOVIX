# Decisões de Projeto e Arquitetura (ADR — `DECISIONS.md`)

Formato: **ID — decisão** · motivo · consequência.

## Decisões da Base Original (D-001 a D-026)
- **D-001 — Next.js 16.4 + React 19 + Tailwind 4 + Supabase.** Stack oficial; em Next 16 o middleware chama-se `proxy` (`src/proxy.ts`).
- **D-002 — Componentes próprios em vez de shadcn/ui.** Controle total dos tokens MOVIX; ícones Lucide, gráficos Recharts, toasts Sonner.
- **D-003 — `cacheComponents` desligado.** Rotas autenticadas dependem de cookies de sessão dinâmicos; landing e demo pública permanecem estáticas.
- **D-004 — Motion (sem GSAP).** Pacote único para animações React e respeito a `useReducedMotion`.
- **D-005 — Testes de banco com PGlite.** Executa as migrations SQL reais e testa RLS, constraints GiST e RPCs sem depender de Docker local.
- **D-006 — "Contrato" = `rentals` + `contract_versions` + `contract_acceptances`.** Versões imutáveis com hash SHA-256 e aceite vinculado à versão exata.
- **D-007 — Bloqueio de sobreposição por `EXCLUDE USING gist`.** Proteção transacional contra reservas concorrentes no nível do Postgres (`23P01`).
- **D-008 — Dados restritos do veículo em `vehicle_private_data`.** Isolamento por linha via RLS; acesso do locatário revogado automaticamente ao término da locação.
- **D-009 — Mutations sensíveis via RPC `SECURITY DEFINER` com checagens explícitas.** Grants de coluna impedem escalada de privilégio.
- **D-010 — Notificações e auditoria por triggers.** Garante rastreabilidade no banco independentemente da camada de interface.
- **D-011 — Rastreamento simulado determinístico sem GPS físico.** Rotulado com `<SimulatedBadge />`.
- **D-012 — Receita realizada = parcelas efetivamente pagas.** Separada de valores previstos/a receber.
- **D-013 — PDF com `pdf-lib` e XLSX com `exceljs` em Route Handlers autenticados.**
- **D-014 — Mapa com Leaflet + tiles CARTO.**
- **D-015 / D-018 — Modo apresentação `/demo` via RPC `demo_populate`.** Atua exclusivamente em organizações com `is_demo = true`.
- **D-016 / D-020 — Assistente Vix com Claude Haiku 5.5 + fallback roteirizado TF-IDF e rate limit no Postgres.**
- **D-017 — Admin da plataforma em `platform_admins` restrito a RPCs agregadas com e-mails mascarados.**
- **D-019 — Minimização LGPD em `can_view_profile`.**
- **D-021 a D-026 — Design System v2, CommandMenu Ctrl+K, filtros no servidor sincronizados com a URL, Service Worker versionado por build e bloqueio explícito de mutations offline.**

---

## Novas Decisões da Evolução Técnica (`DOCUMENTO TÉCNICO MOVIX RENT.pdf` — Seção 9)

- **D-027 (Seção 9.1 — Fluxos reais vs. demonstrativos):**
  - **Reais e persistidos no Postgres/Storage com RLS:** autenticação, multiempresa, unidades, convites, aprovação de vínculos, frota, documentos, calendário transacional (`EXCLUDE USING gist`), emissão/versionamento/aceite eletrônico de contratos com hash SHA-256, livro de lançamentos financeiros, baixa manual auditável, estorno, vistorias com fotos privadas, manutenções, ocorrências, multas, notificações e relatórios PDF/XLSX.
  - **Simulados e obrigatoriamente rotulados com `<SimulatedBadge />`:** checkout de pagamento instantâneo Pix/cartão (`simulate_payment`), telemetria/mapa (`tracking_simulations`), modo roteirizado da Vix quando `ANTHROPIC_API_KEY` não está definida, e locadora marcada com `is_demo = true`.

- **D-028 (Seção 9.2 — Matriz oficial de papéis e permissões):**
  - Formalizados 4 papéis por locadora em `organization_memberships`:
    1. `owner` (Proprietário): acesso total à locadora, gestão societária/configurações, convites de equipe, exclusão/arquivamento e relatórios.
    2. `admin` (Administrador da locadora): gestão operacional e financeira completa (frota, contratos, baixa manual, estorno, vistorias, manutenção, relatórios), exceto transferir propriedade da locadora.
    3. `staff` (Funcionário/Operador): operação diária (consulta de frota e calendário, cadastro/revisão de vistorias, manutenção, ocorrências e emissão de contratos), sem permissão para estornar pagamentos, excluir despesas ou alterar configurações da empresa.
    4. `renter` (Locatário): acesso restrito exclusivamente às suas próprias locações, aceite/recusa de seus contratos, pagamento de suas parcelas, envio/contestação de vistorias e registro de ocorrências de suas locações ativas.
  - Além disso, `platform_admin` (`platform_admins`) opera apenas métricas agregadas e suspensão de contas/organizações na plataforma.

- **D-029 (Seção 9.3 — Política de cancelamento, alteração e conflito de reservas):**
  - Qualquer reserva, locação ativa ou bloqueio de manutenção/indisponibilidade ocupa `vehicle_availability_blocks` com `daterange(start_date, end_date, '[]')` protegido por `EXCLUDE USING gist (vehicle_id with =, period with &&)`.
  - Cancelar uma locação (`cancel_rental`) exige justificativa auditada, cancela parcelas pendentes, descarta versões pendentes do contrato, remove o bloqueio de calendário liberando o intervalo imediatamente e registra evento em `contract_events` e `audit_events`.
  - Encerrar uma locação ativa (`complete_rental`) ajusta o fim do bloqueio para `least(end_date, greatest(start_date, current_date))`, libera o veículo para `'available'` e revoga imediatamente o acesso do locatário a `vehicle_private_data`.

- **D-030 (Seção 9.4 — Modelo de cobrança, baixa manual e estorno até integração com gateway):**
  - Enquanto não houver provedor bancário ativo em produção, o sistema opera com dois fluxos distintos e auditáveis:
    1. **Baixa Manual Auditável (`settle_installment_manually`):** uso comercial real pela locadora para registrar recebimentos realizados fora da plataforma (Pix bancário direto, TED, dinheiro, maquininha presencial). Exige usuário com permissão `finance:write`, valor (suporta baixa parcial `partially_paid` ou total `paid`), método, data e justificativa obrigatória, gerando lançamento em `financial_entries` (`is_simulated = false`).
    2. **Checkout Demonstrativo (`simulate_payment`):** fluxo de demonstração para testes/banca, rotulado com `<SimulatedBadge />` e registrado com `is_simulated = true`.
  - **Estorno (`refund_installment_payment`):** nunca apaga o pagamento original; exige justificativa, cria lançamento de débito (`entry_type = 'refund'`) em `financial_entries` e marca a parcela como `refunded`.
  - **Idempotência de Gateway (`webhook_receipts` + `process_payment_webhook`):** pronta para receber eventos de provedores reais (Asaas, Stripe, Pagar.me) garantindo que reenvios do mesmo `(provider, event_id)` jamais dupliquem baixas ou lançamentos.

- **D-031 (Seção 9.5 — Evidência e validade jurídica do aceite eletrônico):**
  - O aceite eletrônico no MOVIX fundamenta-se no art. 10, § 2º da MP 2.200-2/2001 e na Lei 14.063/2020 (assinatura eletrônica simples/avançada por evidência técnica): exige sessão autenticada do locatário titular, vincula-se ao hash criptográfico SHA-256 calculado no servidor sobre `(clauses || terms::text)`, armazena timestamp UTC/Brasília, endereço IP, User-Agent e declaração expressa de vontade em registro imutável (`contract_acceptances` + `contract_events`).
  - É expressamente proibido apresentar este fluxo como "assinatura digital certificada ICP-Brasil".

- **D-032 (Seção 9.6 — Fórmula, pesos e nível de confiança do Health Score v1.1.0):**
  - Base = 100 pontos, limitada ao intervalo `[0, 100]`.
  - Penalidades determinísticas:
    - Idade > 3 anos: `-2` pts por ano adicional (máx. `-15`).
    - Quilometragem > 60.000 km: `-3` pts a cada 20.000 km adicionais (máx. `-15`).
    - Manutenção programada vencida (por data ou km): `-15` pts por item (máx. `-30`).
    - Manutenção próxima (≤ 7 dias ou ≤ 500 km): `-5` pts.
    - Sem manutenção concluída registrada (`-10` pts) ou última manutenção há > 365 dias (`-10` pts) ou > 10.000 km (`-10` pts).
    - Ocorrências em aberto/em análise: `-10` pts por ocorrência (máx. `-20`).
    - Documentos vencidos (Licenciamento, Seguro, IPVA): `-8` pts por documento vencido (máx. `-24`).
  - **Regra contra pontuação artificial sem dados:** Se o veículo não possuir dados básicos válidos (`year <= 0`) ou se for avaliado em modo de verificação estrita sem nenhum histórico de manutenção e sem nenhuma data de documento cadastrada, o sistema sinaliza `confidence: "low"` ou `"uncalculated"`, exibindo claramente ao usuário o nível de confiança e a versão da fórmula (`v1.1.0`).

- **D-033 (Seção 9.7 a 9.9 — Escopo do MOVIX Connect, Selo MOVIX EcoSys e Avaliações):**
  - **Escopo inicial técnico do Connect:** Catálogo regional com busca por proximidade (fórmula de Haversine em km) + fluxo de solicitação de serviço/orçamento (`connect_service_requests`) com estados auditados (`pending`, `accepted`, `in_progress`, `completed`, `cancelled`, `rejected`). Agendamento nunca é prometido como confirmado sem aceite explícito do prestador (`accepted`).
  - **Selo MOVIX EcoSys:** Concedido/mantido automaticamente apenas enquanto o estabelecimento possuir assinatura ativa (`subscriptions.status in ('active','trialing')` e `current_period_end >= now()`). Suspensão ou cancelamento da assinatura remove o selo imediatamente. Toda exibição do selo acompanha o aviso obrigatório: *"Selo de participação no ecossistema MOVIX — não constitui certificação técnica ou garantia de qualidade"*.
  - **Avaliações (1 a 5 estrelas):** Exigem vínculo obrigatório com um `service_request_id` cujo status seja `'completed'` (um único review por atendimento concluído via constraint `unique (service_request_id)`), impedindo avaliações falsas sem atendimento real. Suporta resposta do estabelecimento e sinalização de denúncia/moderação (`status: 'published' | 'flagged' | 'removed'`).

- **D-034 (Seção 9.10 — Priorização de produtos futuros do EcoSystem):**
  - Conforme diretriz da Seção 1 e Seção 11 do Documento Técnico, a decisão comercial entre priorizar **MOVIX Wash** ou **MOVIX Mechanic** depende de pesquisa e validação com locadoras piloto (Fase 4). A camada de integração (`connect_service_requests`, `shared_data_grants`, `integration_events`) foi construída de forma agnóstica à categoria (`mechanic`, `wash`, `tow`, `parts`, `inspection`), pronta para conectar qualquer um dos dois produtos assim que a Fase 4 for concluída.
