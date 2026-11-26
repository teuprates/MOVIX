import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, expectDbError, type TestDb } from "./harness";

/**
 * Testes integrados de banco, segurança, RLS e ciclo completo do Documento Técnico de Evolução (P0 a P3).
 * Executam as migrations reais (0001 a 0009) em PGlite com isolamento por JWT (authenticated/anon).
 */
let db: TestDb;
const u = {} as Record<"ownerA" | "ownerB" | "staffA" | "renter" | "wrongEmailUser", string>;
let orgA = "";
let orgB = "";
let unitA = "";
let vehA = "";
let rentalA = "";

const CLAUSES = "Cláusula 1ª — O locatário declara receber o veículo em perfeitas condições de uso e segurança.";

const today = new Date();
const iso = (offsetDays: number) => {
  const d = new Date(today);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  db = await createTestDb();
  u.ownerA = await db.createUser("owner.a@movix.test", "Amanda Proprietária");
  u.ownerB = await db.createUser("owner.b@movix.test", "Beto Prestador");
  u.staffA = await db.createUser("equipe.a@movix.test", "Carlos Funcionário");
  u.renter = await db.createUser("cliente@movix.test", "Daniela Locatária", "renter");
  u.wrongEmailUser = await db.createUser("outro@movix.test", "Intruso", "renter");

  const [rowA] = await db.as<{ id: string }>(
    u.ownerA,
    `select public.create_organization($1, $2, 'cnpj', '11999990001', null, null, null, null, null, null, 'São Paulo', 'SP') as id`,
    ["Locadora Evolução A", "11222333000181"],
  );
  orgA = rowA.id;

  const [rowB] = await db.as<{ id: string }>(
    u.ownerB,
    `select public.create_organization($1, $2, 'cnpj', '11999990002', null, null, null, null, null, null, 'São Paulo', 'SP') as id`,
    ["Oficina Connect B", "44555666000172"],
  );
  orgB = rowB.id;
});

describe("P0.1 — Unidades, convites individuais, papéis e permissões", () => {
  it("cria unidade isolada por locadora e impede leitura/escrita por outra locadora", async () => {
    const [unit] = await db.as<{ id: string }>(
      u.ownerA,
      `insert into public.organization_units (organization_id, name, code, city, state)
       values ($1, 'Unidade Aeroporto', 'GRU-01', 'Guarulhos', 'SP') returning id`,
      [orgA],
    );
    unitA = unit.id;
    expect(await db.as(u.ownerB, "select id from public.organization_units where organization_id = $1", [orgA])).toHaveLength(0);
    await expectDbError(
      db.as(u.ownerB, "insert into public.organization_units (organization_id, name) values ($1, 'Invasão')", [orgA]),
      /row-level security/,
    );
  });

  it("valida convite individual vinculado a e-mail e papel (staff e renter)", async () => {
    const [{ code: staffCode }] = await db.as<{ code: string }>(
      u.ownerA,
      `insert into public.invitations (organization_id, label, target_email, target_role, max_uses)
       values ($1, 'Convite Carlos', 'equipe.a@movix.test', 'staff', 1) returning code`,
      [orgA],
    );

    // Usuário com outro e-mail é recusado
    await expectDbError(db.as(u.wrongEmailUser, "select public.join_with_invitation($1)", [staffCode]), /MOVIX_INVITE_EMAIL_MISMATCH/);

    // Usuário correto solicita vínculo como staff e proprietário aprova
    await db.as(u.staffA, "select public.join_with_invitation($1)", [staffCode]);
    const [mStaff] = await db.as<{ id: string; role: string }>(
      u.ownerA,
      "select id, role from public.organization_memberships where organization_id = $1 and user_id = $2",
      [orgA, u.staffA],
    );
    expect(mStaff.role).toBe("staff");
    await db.as(u.ownerA, "select public.review_membership($1, 'approved')", [mStaff.id]);

    // Verifica permissões granulares de staff no banco
    const [canFleet] = await db.as<{ ok: boolean }>(u.staffA, "select public.has_org_permission($1, 'fleet:write') as ok", [orgA]);
    const [canRefund] = await db.as<{ ok: boolean }>(u.staffA, "select public.has_org_permission($1, 'finance:refund') as ok", [orgA]);
    expect(canFleet.ok).toBe(true);
    expect(canRefund.ok).toBe(false);

    // Convite individual para locatária
    const [{ code: renterCode }] = await db.as<{ code: string }>(
      u.ownerA,
      `insert into public.invitations (organization_id, label, target_email, target_role, max_uses)
       values ($1, 'Convite Daniela', 'cliente@movix.test', 'renter', 1) returning code`,
      [orgA],
    );
    await db.as(u.renter, "select public.join_with_invitation($1)", [renterCode]);
    const [mRenter] = await db.as<{ id: string }>(
      u.ownerA,
      "select id from public.organization_memberships where organization_id = $1 and user_id = $2",
      [orgA, u.renter],
    );
    await db.as(u.ownerA, "select public.review_membership($1, 'approved')", [mRenter.id]);
  });
});

describe("P0.2 e P0.3 — Frota, histórico de eventos, proteção de km/manutenção e disponibilidade", () => {
  it("cadastra veículo com categoria/unidade, registra histórico de eventos e bloqueia regressão de km", async () => {
    const [v] = await db.as<{ id: string }>(
      u.ownerA,
      `insert into public.vehicles (organization_id, unit_id, brand, model, year, plate, category, mileage, daily_price, weekly_price, monthly_price)
       values ($1, $2, 'Toyota', 'Corolla', 2024, 'EVO1A23', 'sedan', 10000, 220, 1300, 4500) returning id`,
      [orgA, unitA],
    );
    vehA = v.id;

    // Atualiza quilometragem e tarifa → gera eventos em vehicle_status_events
    await db.as(u.ownerA, "update public.vehicles set mileage = 10500 where id = $1", [vehA]);
    await db.as(u.ownerA, "update public.vehicles set daily_price = 240 where id = $1", [vehA]);

    // Regressão de quilometragem é bloqueada
    await expectDbError(db.as(u.ownerA, "update public.vehicles set mileage = 9000 where id = $1", [vehA]), /MOVIX_MILEAGE_REGRESSION/);

    const events = await db.as<{ event_type: string }>(
      u.ownerA,
      "select event_type from public.vehicle_status_events where vehicle_id = $1 order by created_at",
      [vehA],
    );
    expect(events.map((e) => e.event_type)).toEqual(expect.arrayContaining(["created", "mileage_updated", "pricing_updated"]));
  });

  it("impede locação de veículo em manutenção e consulta serviço central de disponibilidade", async () => {
    await db.as(u.ownerA, "update public.vehicles set status = 'maintenance' where id = $1", [vehA]);
    const [availMaint] = await db.as<{ res: { available: boolean; vehicle_status: string } }>(
      u.ownerA,
      "select public.check_vehicle_availability($1, $2::date, $3::date) as res",
      [vehA, iso(1), iso(5)],
    );
    expect(availMaint.res.available).toBe(false);
    await expectDbError(
      db.as(u.ownerA, "select public.create_rental($1, $2, $3::date, $4::date, 'daily', 240, 2, $5)", [vehA, u.renter, iso(1), iso(5), CLAUSES]),
      /MOVIX_VEHICLE_UNAVAILABLE/,
    );

    // Libera veículo para disponível
    await db.as(u.ownerA, "update public.vehicles set status = 'available' where id = $1", [vehA]);
    const [availOk] = await db.as<{ res: { available: boolean } }>(
      u.ownerA,
      "select public.check_vehicle_availability($1, $2::date, $3::date) as res",
      [vehA, iso(0), iso(4)],
    );
    expect(availOk.res.available).toBe(true);
  });
});

describe("P0.4, P0.5 e P0.6 — Ciclo completo: Contrato → Visualização → Recusa → Aditivo → Aceite → Baixa Manual/Estorno/Webhook → Vistoria → Devolução", () => {
  it("executa visualização, recusa motivada, aditivo, validação SHA-256 e aceite eletrônico imutável", async () => {
    const [r] = await db.as<{ id: string }>(
      u.ownerA,
      "select public.create_rental($1, $2, $3::date, $4::date, 'daily', 200, 2, $5) as id",
      [vehA, u.renter, iso(0), iso(4), CLAUSES],
    );
    rentalA = r.id;

    const [v1] = await db.as<{ current_version_id: string }>(u.renter, "select current_version_id from public.rentals where id = $1", [rentalA]);

    // Locatária visualiza e recusa a versão 1 solicitando ajuste
    await db.as(u.renter, "select public.mark_contract_viewed($1, 'Playwright/Vitest', '127.0.0.1')", [v1.current_version_id]);
    await db.as(u.renter, "select public.reject_contract($1, 'Solicito incluir franquia de km livre no texto.', 'Vitest', '127.0.0.1')", [v1.current_version_id]);

    // Proprietária emite versão 2 (aditivo) e locatária aceita
    const [v2] = await db.as<{ id: string }>(
      u.ownerA,
      "select public.amend_contract($1, $2) as id",
      [rentalA, CLAUSES + " Cláusula 2ª — Inclui quilometragem livre."],
    );
    await db.as(u.renter, "select public.accept_contract($1, 'Vitest', '127.0.0.1')", [v2.id]);

    // Verificação criptográfica do hash SHA-256 no servidor
    const [verify] = await db.as<{ res: { version_integrity_valid: boolean; acceptance_integrity_valid: boolean } }>(
      u.ownerA,
      "select public.verify_contract_hash($1) as res",
      [v2.id],
    );
    expect(verify.res.version_integrity_valid).toBe(true);
    expect(verify.res.acceptance_integrity_valid).toBe(true);

    // Eventos do contrato são registrados e imutáveis
    const events = await db.as<{ event_type: string }>(
      u.ownerA,
      "select event_type from public.contract_events where rental_id = $1 order by created_at",
      [rentalA],
    );
    expect(events.map((e) => e.event_type)).toEqual(["created", "viewed", "rejected", "amended", "accepted"]);
    await expectDbError(db.admin("delete from public.contract_events where rental_id = $1", [rentalA]), /MOVIX_IMMUTABLE_RECORD/);
  });

  it("realiza baixa manual parcial, quitação total, estorno auditável e webhook idempotente", async () => {
    const installments = await db.as<{ id: string; number: number; amount: string }>(
      u.ownerA,
      "select id, number, amount from public.installments where rental_id = $1 order by number",
      [rentalA],
    );
    expect(installments).toHaveLength(2);
    const [inst1, inst2] = installments;

    // 1) Baixa manual parcial na parcela 1 (R$ 200 de R$ 500)
    await db.as(
      u.ownerA,
      "select public.settle_installment_manually($1, 200, 'transfer', 'Comprovante Pix parcial #001')",
      [inst1.id],
    );
    let [s1] = await db.as<{ status: string; paid_amount: string }>(
      u.ownerA,
      "select status, paid_amount from public.installments where id = $1",
      [inst1.id],
    );
    expect(s1.status).toBe("partially_paid");
    expect(Number(s1.paid_amount)).toBe(200);

    // 2) Baixa manual do saldo restante (R$ 300) → passa para 'paid'
    await db.as(
      u.ownerA,
      "select public.settle_installment_manually($1, 300, 'cash', 'Quitação em espécie no balcão')",
      [inst1.id],
    );
    [s1] = await db.as<{ status: string; paid_amount: string }>(
      u.ownerA,
      "select status, paid_amount from public.installments where id = $1",
      [inst1.id],
    );
    expect(s1.status).toBe("paid");
    expect(Number(s1.paid_amount)).toBe(500);

    // 3) Funcionário (staff) não tem permissão para estornar; proprietária estorna R$ 100
    await expectDbError(
      db.as(u.staffA, "select public.refund_installment_payment($1, 100, 'Tentativa sem permissão')", [inst1.id]),
      /MOVIX_NOT_AUTHORIZED/,
    );
    await db.as(u.ownerA, "select public.refund_installment_payment($1, 100, 'Desconto comercial pós-pagamento')", [inst1.id]);

    // Verifica livro de lançamentos (financial_entries): transações originais preservadas + lançamento de estorno
    const entries = await db.as<{ entry_type: string; direction: string; amount: string }>(
      u.ownerA,
      "select entry_type, direction, amount from public.financial_entries where installment_id = $1 order by created_at",
      [inst1.id],
    );
    expect(entries.map((e) => e.entry_type)).toEqual(["partial_payment", "manual_settlement", "refund"]);

    // 4) Webhook idempotente na parcela 2: reenvio do mesmo event_id não duplica pagamento
    const [wh1] = await db.as<{ res: { status: string } }>(
      u.ownerA,
      "select public.process_payment_webhook('asaas_sim', 'evt_999', 'payment.confirmed', $1, 500, 'pix', true) as res",
      [inst2.id],
    );
    const [wh2] = await db.as<{ res: { status: string } }>(
      u.ownerA,
      "select public.process_payment_webhook('asaas_sim', 'evt_999', 'payment.confirmed', $1, 500, 'pix', true) as res",
      [inst2.id],
    );
    expect(wh1.res.status).toBe("processed");
    expect(wh2.res.status).toBe("duplicate_ignored");

    const inst2Entries = await db.as(
      u.ownerA,
      "select id from public.financial_entries where installment_id = $1",
      [inst2.id],
    );
    expect(inst2Entries).toHaveLength(1);
  });

  it("valida quilometragem de devolução contra retirada, impede edição silenciosa e suporta contestação", async () => {
    // Vistoria de retirada com 10.500 km aprovada
    const [pickup] = await db.as<{ id: string }>(
      u.renter,
      `insert into public.inspections (organization_id, rental_id, vehicle_id, kind, fuel_level, mileage, checklist)
       values ($1, $2, $3, 'pickup', 100, 10500, '{"pneus": true, "limpeza": true}') returning id`,
      [orgA, rentalA, vehA],
    );
    await db.as(u.ownerA, "select public.review_inspection($1, 'approved', 'Retirada OK')", [pickup.id]);

    // Vistoria aprovada não pode ter km ou combustível alterados silenciosamente
    await expectDbError(
      db.admin("update public.inspections set mileage = 9000 where id = $1", [pickup.id]),
      /MOVIX_INSPECTION_IMMUTABLE/,
    );

    // Vistoria de devolução com km menor (10.200 < 10.500) sem justificativa é recusada
    await expectDbError(
      db.as(
        u.renter,
        `insert into public.inspections (organization_id, rental_id, vehicle_id, kind, fuel_level, mileage)
         values ($1, $2, $3, 'return', 80, 10200)`,
        [orgA, rentalA, vehA],
      ),
      /MOVIX_MILEAGE_REGRESSION/,
    );

    // Vistoria de devolução com 11.200 km é aceita, aprovada e contestada com trilha de auditoria
    const [ret] = await db.as<{ id: string }>(
      u.renter,
      `insert into public.inspections (organization_id, rental_id, vehicle_id, kind, fuel_level, mileage, checklist)
       values ($1, $2, $3, 'return', 90, 11200, '{"pneus": true, "limpeza": false}') returning id`,
      [orgA, rentalA, vehA],
    );
    await db.as(u.ownerA, "select public.review_inspection($1, 'approved', 'Devolução conferida')", [ret.id]);
    await db.as(u.renter, "select public.contest_inspection($1, 'O veículo foi entregue limpo após lavagem.')", [ret.id]);

    const [retState] = await db.as<{ status: string; contestation_notes: string }>(
      u.ownerA,
      "select status, contestation_notes from public.inspections where id = $1",
      [ret.id],
    );
    expect(retState.status).toBe("contested");
    expect(retState.contestation_notes).toContain("lavagem");
  });
});

describe("P1.4 e P3 — Fila de notificações, Selo MOVIX EcoSys e integração Rent ↔ Connect", () => {
  it("registra entregas de notificação e respeita preferências em retentativas sem duplicar", async () => {
    const deliveries = await db.as<{ id: string; status: string }>(
      u.renter,
      "select id, status from public.notification_deliveries limit 1",
    );
    expect(deliveries.length).toBeGreaterThan(0);
    const [retryRes] = await db.as<{ res: { status: string } }>(
      u.renter,
      "select public.retry_notification_delivery($1) as res",
      [deliveries[0].id],
    );
    expect(retryRes.res.status).toBe("already_delivered");
  });

  it("verifica Selo MOVIX EcoSys, cria solicitação de serviço com compartilhamento mínimo auditado e registra avaliação 1-5", async () => {
    // Ambas as organizações recebem assinatura ativa e possuem Selo EcoSys
    const [sealA] = await db.as<{ ok: boolean }>(u.ownerA, "select public.has_ecosys_seal($1) as ok", [orgA]);
    expect(sealA.ok).toBe(true);

    // Org B cadastra perfil de prestador no Connect
    const [prov] = await db.as<{ id: string }>(
      u.ownerB,
      `insert into public.connect_providers (organization_id, category_key, display_name, city, state, latitude, longitude, service_radius_km)
       values ($1, 'mechanic', 'Oficina Connect B', 'São Paulo', 'SP', -23.5505, -46.6333, 30) returning id`,
      [orgB],
    );

    // Locadora A cria solicitação de serviço para o veículo vehA
    const [req] = await db.as<{ id: string }>(
      u.ownerA,
      "select public.create_ecosystem_service_request($1, $2, 'mechanic', 'Revisão de freios', 'Verificar pastilhas dianteiras') as id",
      [prov.id, vehA],
    );

    // Verifica que o compartilhamento (shared_data_grants) contém APENAS dados do veículo, nunca contratos ou financeiro
    const [grant] = await db.as<{ shared_fields: string[]; shared_payload: Record<string, unknown> }>(
      u.ownerB,
      "select shared_fields, shared_payload from public.shared_data_grants where service_request_id = $1",
      [req.id],
    );
    expect(grant.shared_fields).toEqual(["brand", "model", "year", "plate", "mileage", "fuel"]);
    expect(grant.shared_payload).not.toHaveProperty("daily_price");

    // Avaliação antes da conclusão é recusada
    await expectDbError(
      db.as(u.ownerA, "select public.submit_connect_review($1, 5, 'Ótimo')", [req.id]),
      /MOVIX_REVIEW_NOT_ELIGIBLE/,
    );

    // Solicitante não pode marcar como concluído no lugar do prestador
    await expectDbError(
      db.as(u.ownerA, "select public.update_ecosystem_service_request_status($1, 'completed', 'Forçado')", [req.id]),
      /MOVIX_NOT_AUTHORIZED/,
    );

    // Prestador B aceita e conclui o serviço
    await db.as(u.ownerB, "select public.update_ecosystem_service_request_status($1, 'accepted', 'Agendado para hoje')", [req.id]);
    await db.as(u.ownerB, "select public.update_ecosystem_service_request_status($1, 'completed', 'Pastilhas substituídas com sucesso')", [req.id]);

    // Agora a Locadora A pode avaliar de 1 a 5 estrelas (e duplicidade é bloqueada)
    const [rev] = await db.as<{ id: string }>(
      u.ownerA,
      "select public.submit_connect_review($1, 5, 'Atendimento rápido e transparente') as id",
      [req.id],
    );
    expect(rev.id).toBeTruthy();
    await expectDbError(
      db.as(u.ownerA, "select public.submit_connect_review($1, 4, 'Segunda avaliação')", [req.id]),
      /duplicate key/,
    );

    const [provAfter] = await db.as<{ rating_avg: string; rating_count: number }>(
      u.ownerA,
      "select rating_avg, rating_count from public.connect_providers where id = $1",
      [prov.id],
    );
    expect(Number(provAfter.rating_avg)).toBe(5);
    expect(provAfter.rating_count).toBe(1);
  });
});
