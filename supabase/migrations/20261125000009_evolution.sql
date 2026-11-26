-- MOVIX · 0009 · Evolução Técnica (P0 a P3): Multiempresa, Unidades, Permissões, Frota, Calendário,
-- Contratos, Livro Financeiro, Baixa Manual/Estorno, Vistorias, Notificações, Core e Fundação Connect.
-- 100% compatível e não-destrutiva sobre as migrations 0001..0008.

-- ===========================================================================
-- 1. IDENTIDADE, UNIDADES, PAPÉIS, PERMISSÕES E CONVITES INDIVIDUAIS (3.1 / P0)
-- ===========================================================================

create table if not exists public.organization_units (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  code text check (code is null or char_length(code) <= 24),
  city text check (city is null or char_length(city) <= 80),
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists organization_units_org_idx on public.organization_units (organization_id);
create trigger organization_units_updated_at before update on public.organization_units
  for each row execute function public.set_updated_at();

-- Expansão de papéis: owner, admin, staff, renter
alter table public.organization_memberships
  drop constraint if exists organization_memberships_role_check;
alter table public.organization_memberships
  add constraint organization_memberships_role_check
  check (role in ('owner','admin','staff','renter'));

create table if not exists public.role_permissions (
  role text not null check (role in ('owner','admin','staff','renter')),
  permission text not null check (char_length(permission) between 3 and 64),
  description text,
  primary key (role, permission)
);

insert into public.role_permissions (role, permission, description) values
  -- owner: acesso total à locadora
  ('owner', 'org:manage', 'Editar dados e configurações da locadora'),
  ('owner', 'unit:manage', 'Gerenciar unidades/filiais da locadora'),
  ('owner', 'invite:manage', 'Criar e revogar convites'),
  ('owner', 'member:review', 'Aprovar, recusar e encerrar vínculos'),
  ('owner', 'fleet:read', 'Consultar frota e documentos'),
  ('owner', 'fleet:write', 'Cadastrar e editar veículos'),
  ('owner', 'fleet:archive', 'Arquivar veículos'),
  ('owner', 'calendar:read', 'Consultar calendário e disponibilidade'),
  ('owner', 'calendar:write', 'Bloquear e liberar períodos no calendário'),
  ('owner', 'rental:read', 'Consultar locações e contratos'),
  ('owner', 'rental:write', 'Emitir, encerrar e cancelar locações'),
  ('owner', 'contract:write', 'Emitir versões e aditivos contratuais'),
  ('owner', 'finance:read', 'Consultar receitas, despesas e parcelas'),
  ('owner', 'finance:write', 'Registrar despesas e realizar baixa manual'),
  ('owner', 'finance:refund', 'Estornar pagamentos'),
  ('owner', 'inspection:read', 'Consultar vistorias'),
  ('owner', 'inspection:submit', 'Registrar vistorias'),
  ('owner', 'inspection:review', 'Aprovar, contestar ou solicitar correção de vistoria'),
  ('owner', 'maintenance:read', 'Consultar manutenções e Health Score'),
  ('owner', 'maintenance:write', 'Registrar e concluir manutenções'),
  ('owner', 'incident:read', 'Consultar ocorrências'),
  ('owner', 'incident:write', 'Registrar e atualizar ocorrências'),
  ('owner', 'fine:read', 'Consultar multas'),
  ('owner', 'fine:write', 'Registrar e atualizar multas'),
  ('owner', 'report:export', 'Exportar relatórios PDF e Excel'),
  ('owner', 'audit:read', 'Consultar trilha de auditoria'),
  ('owner', 'connect:write', 'Solicitar serviços a prestadores do ecossistema'),
  -- admin: gestão operacional e financeira
  ('admin', 'unit:manage', 'Gerenciar unidades/filiais da locadora'),
  ('admin', 'invite:manage', 'Criar e revogar convites'),
  ('admin', 'member:review', 'Aprovar, recusar e encerrar vínculos'),
  ('admin', 'fleet:read', 'Consultar frota e documentos'),
  ('admin', 'fleet:write', 'Cadastrar e editar veículos'),
  ('admin', 'fleet:archive', 'Arquivar veículos'),
  ('admin', 'calendar:read', 'Consultar calendário e disponibilidade'),
  ('admin', 'calendar:write', 'Bloquear e liberar períodos no calendário'),
  ('admin', 'rental:read', 'Consultar locações e contratos'),
  ('admin', 'rental:write', 'Emitir, encerrar e cancelar locações'),
  ('admin', 'contract:write', 'Emitir versões e aditivos contratuais'),
  ('admin', 'finance:read', 'Consultar receitas, despesas e parcelas'),
  ('admin', 'finance:write', 'Registrar despesas e realizar baixa manual'),
  ('admin', 'finance:refund', 'Estornar pagamentos'),
  ('admin', 'inspection:read', 'Consultar vistorias'),
  ('admin', 'inspection:submit', 'Registrar vistorias'),
  ('admin', 'inspection:review', 'Aprovar, contestar ou solicitar correção de vistoria'),
  ('admin', 'maintenance:read', 'Consultar manutenções e Health Score'),
  ('admin', 'maintenance:write', 'Registrar e concluir manutenções'),
  ('admin', 'incident:read', 'Consultar ocorrências'),
  ('admin', 'incident:write', 'Registrar e atualizar ocorrências'),
  ('admin', 'fine:read', 'Consultar multas'),
  ('admin', 'fine:write', 'Registrar e atualizar multas'),
  ('admin', 'report:export', 'Exportar relatórios PDF e Excel'),
  ('admin', 'audit:read', 'Consultar trilha de auditoria'),
  ('admin', 'connect:write', 'Solicitar serviços a prestadores do ecossistema'),
  -- staff: operação diária sem estorno/exclusão financeira nem gestão societária
  ('staff', 'fleet:read', 'Consultar frota e documentos'),
  ('staff', 'fleet:write', 'Cadastrar e editar veículos'),
  ('staff', 'calendar:read', 'Consultar calendário e disponibilidade'),
  ('staff', 'calendar:write', 'Bloquear e liberar períodos no calendário'),
  ('staff', 'rental:read', 'Consultar locações e contratos'),
  ('staff', 'rental:write', 'Emitir e encerrar locações'),
  ('staff', 'contract:write', 'Emitir versões e aditivos contratuais'),
  ('staff', 'finance:read', 'Consultar receitas e parcelas'),
  ('staff', 'inspection:read', 'Consultar vistorias'),
  ('staff', 'inspection:submit', 'Registrar vistorias'),
  ('staff', 'inspection:review', 'Aprovar ou solicitar correção de vistoria'),
  ('staff', 'maintenance:read', 'Consultar manutenções e Health Score'),
  ('staff', 'maintenance:write', 'Registrar e concluir manutenções'),
  ('staff', 'incident:read', 'Consultar ocorrências'),
  ('staff', 'incident:write', 'Registrar e atualizar ocorrências'),
  ('staff', 'fine:read', 'Consultar multas'),
  ('staff', 'fine:write', 'Registrar e atualizar multas'),
  -- renter: escopo próprio do locatário
  ('renter', 'fleet:read', 'Consultar veículos da locadora vinculada'),
  ('renter', 'rental:read', 'Consultar suas próprias locações'),
  ('renter', 'contract:accept', 'Visualizar, aceitar ou recusar contratos próprios'),
  ('renter', 'finance:pay_own', 'Pagar parcelas das suas próprias locações'),
  ('renter', 'inspection:read', 'Consultar vistorias das suas locações'),
  ('renter', 'inspection:submit', 'Enviar e contestar vistorias das suas locações'),
  ('renter', 'incident:read', 'Consultar ocorrências das suas locações'),
  ('renter', 'incident:write', 'Registrar ocorrências nas suas locações ativas'),
  ('renter', 'fine:read', 'Consultar multas das suas locações')
on conflict (role, permission) do nothing;

create or replace function public.has_org_permission(p_org uuid, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id
    join public.profiles p on p.id = m.user_id
    join public.role_permissions rp on rp.role = m.role
    where m.organization_id = p_org
      and m.user_id = auth.uid()
      and m.status = 'approved'
      and o.suspended_at is null
      and p.suspended_at is null
      and rp.permission = p_permission
  );
$$;

-- Convites individuais: vínculo opcional a e-mail específico e papel definido
alter table public.invitations
  add column if not exists target_email text check (target_email is null or char_length(target_email) <= 200),
  add column if not exists target_role text not null default 'renter' check (target_role in ('renter','staff','admin'));

grant insert (organization_id, label, expires_at, max_uses, target_email, target_role) on public.invitations to authenticated;

create or replace function public.join_with_invitation(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_inv record;
  v_existing record;
  v_user_email text;
begin
  if auth.uid() is null or not public.current_user_active() then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select i.*, o.suspended_at as org_suspended into v_inv
  from public.invitations i join public.organizations o on o.id = i.organization_id
  where i.code = upper(trim(p_code)) for update of i;
  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.expires_at <= now()
     or (v_inv.max_uses is not null and v_inv.use_count >= v_inv.max_uses) or v_inv.org_suspended is not null then
    raise exception 'MOVIX_INVITE_INVALID' using errcode = 'P0001';
  end if;
  if v_inv.target_email is not null and trim(v_inv.target_email) <> '' then
    select coalesce(p.email, u.email) into v_user_email
    from public.profiles p left join auth.users u on u.id = p.id
    where p.id = auth.uid();
    if v_user_email is null or lower(trim(v_user_email)) <> lower(trim(v_inv.target_email)) then
      raise exception 'MOVIX_INVITE_EMAIL_MISMATCH' using errcode = '42501';
    end if;
  end if;
  select * into v_existing from public.organization_memberships
  where organization_id = v_inv.organization_id and user_id = auth.uid();
  if v_existing.id is not null then
    if v_existing.role = 'owner' then
      raise exception 'MOVIX_INVITE_OWN_ORG' using errcode = 'P0001';
    end if;
    if v_existing.status in ('rejected','revoked') then
      update public.organization_memberships
      set status = 'pending', role = v_inv.target_role, requested_at = now(), decided_at = null, decided_by = null, invitation_id = v_inv.id
      where id = v_existing.id;
      update public.invitations set use_count = use_count + 1 where id = v_inv.id;
    end if;
    return v_inv.organization_id;
  end if;
  insert into public.organization_memberships (organization_id, user_id, role, status, invitation_id)
  values (v_inv.organization_id, auth.uid(), v_inv.target_role, 'pending', v_inv.id);
  update public.invitations set use_count = use_count + 1 where id = v_inv.id;
  if v_inv.target_role = 'renter' then
    update public.profiles set intended_role = 'renter' where id = auth.uid() and intended_role <> 'renter'
      and not exists (select 1 from public.organizations where owner_id = auth.uid());
  end if;
  perform public.log_audit(v_inv.organization_id, 'invite_used', 'invitations', v_inv.id,
    jsonb_build_object('role', v_inv.target_role));
  return v_inv.organization_id;
end $$;

-- Permite aprovar/recusar/revogar tanto 'renter' quanto 'staff'/'admin' (exceto 'owner')
create or replace function public.review_membership(p_membership uuid, p_decision text, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_m record;
begin
  if p_decision not in ('approved','rejected','revoked') then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  select * into v_m from public.organization_memberships where id = p_membership for update;
  if v_m.id is null or not public.has_org_permission(v_m.organization_id, 'member:review') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_m.role = 'owner' then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  if p_decision in ('approved','rejected') and v_m.status <> 'pending' then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_decision = 'revoked' and v_m.status <> 'approved' then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_decision = 'revoked' and exists (
    select 1 from public.rentals where organization_id = v_m.organization_id and renter_id = v_m.user_id
      and status in ('pending_acceptance','active')) then
    raise exception 'MOVIX_HAS_OPEN_RENTALS' using errcode = 'P0001';
  end if;
  update public.organization_memberships
  set status = p_decision, decided_at = now(), decided_by = auth.uid(), decision_notes = left(p_notes, 500)
  where id = p_membership;
end $$;

-- ===========================================================================
-- 2. GESTÃO DE VEÍCULOS E FROTA (3.3 / P0)
-- ===========================================================================

alter table public.vehicles
  add column if not exists category text not null default 'hatch'
    check (category in ('hatch','sedan','suv','pickup','van','utility','luxury','electric')),
  add column if not exists unit_id uuid references public.organization_units (id) on delete set null;

grant update (
  brand, model, version, year, plate, color, fuel, transmission, mileage, seats, daily_price, weekly_price,
  monthly_price, status, notes, archived_at, category, unit_id
) on public.vehicles to authenticated;

create table if not exists public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('crlv','insurance','ipva','inspection_cert','other')),
  title text not null check (char_length(title) between 2 and 120),
  expires_at date,
  storage_path text,
  uploaded_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists vehicle_documents_vehicle_idx on public.vehicle_documents (vehicle_id);
create trigger vehicle_documents_org before insert or update on public.vehicle_documents
  for each row execute function public.set_org_from_vehicle();

create table if not exists public.vehicle_status_events (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  event_type text not null check (event_type in ('created','status_changed','mileage_updated','pricing_updated','archived','restored','edited')),
  from_status text,
  to_status text,
  mileage int,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vehicle_status_events_vehicle_idx on public.vehicle_status_events (vehicle_id, created_at desc);

create or replace function public.guard_vehicle_mileage()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.mileage < old.mileage and coalesce(current_setting('movix.allow_mileage_decrease', true), '') <> 'on' then
    raise exception 'MOVIX_MILEAGE_REGRESSION' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger vehicles_mileage_guard before update on public.vehicles
  for each row execute function public.guard_vehicle_mileage();

create or replace function public.track_vehicle_events()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_type text := 'edited';
  v_details jsonb := '{}'::jsonb;
begin
  if TG_OP = 'INSERT' then
    insert into public.vehicle_status_events (vehicle_id, organization_id, actor_id, event_type, to_status, mileage, details)
    values (new.id, new.organization_id, auth.uid(), 'created', new.status, new.mileage,
      jsonb_build_object('plate', new.plate, 'category', new.category, 'daily_price', new.daily_price));
    return new;
  end if;

  if old.archived_at is null and new.archived_at is not null then
    v_type := 'archived';
  elsif old.archived_at is not null and new.archived_at is null then
    v_type := 'restored';
  elsif old.status is distinct from new.status then
    v_type := 'status_changed';
  elsif old.mileage is distinct from new.mileage then
    v_type := 'mileage_updated';
    v_details := jsonb_build_object('mileage_from', old.mileage, 'mileage_to', new.mileage);
  elsif old.daily_price is distinct from new.daily_price
     or old.weekly_price is distinct from new.weekly_price
     or old.monthly_price is distinct from new.monthly_price then
    v_type := 'pricing_updated';
    v_details := jsonb_build_object('daily_from', old.daily_price, 'daily_to', new.daily_price);
  elsif old.plate is distinct from new.plate or old.category is distinct from new.category then
    v_type := 'edited';
    v_details := jsonb_build_object('plate', new.plate, 'category', new.category);
  else
    return new;
  end if;

  insert into public.vehicle_status_events (vehicle_id, organization_id, actor_id, event_type, from_status, to_status, mileage, details)
  values (new.id, new.organization_id, auth.uid(), v_type, old.status, new.status, new.mileage, v_details);

  if v_type in ('archived','restored','mileage_updated','pricing_updated','edited') then
    perform public.log_audit(new.organization_id, v_type, 'vehicles', new.id, v_details);
  end if;
  return new;
end $$;
create trigger vehicles_track_events after insert or update on public.vehicles
  for each row execute function public.track_vehicle_events();

-- ===========================================================================
-- 3. CALENDÁRIO, RESERVAS E DISPONIBILIDADE (3.4 / P0)
-- ===========================================================================

alter table public.vehicle_availability_blocks
  add column if not exists origin text not null default 'manual'
    check (origin in ('rental','maintenance','manual','reservation','connect')),
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.check_vehicle_availability(
  p_vehicle uuid, p_start date, p_end date, p_exclude_rental uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_veh record;
  v_conflicts jsonb;
begin
  select id, organization_id, status, archived_at into v_veh from public.vehicles where id = p_vehicle;
  if v_veh.id is null or not public.is_org_member(v_veh.organization_id) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if p_end < p_start then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id,
    'kind', b.kind,
    'origin', b.origin,
    'period', b.period::text,
    'reason', b.reason,
    'rental_id', b.rental_id
  )), '[]'::jsonb)
  into v_conflicts
  from public.vehicle_availability_blocks b
  where b.vehicle_id = p_vehicle
    and b.period && daterange(p_start, p_end, '[]')
    and (p_exclude_rental is null or b.rental_id is distinct from p_exclude_rental);

  return jsonb_build_object(
    'available', (v_veh.archived_at is null and v_veh.status not in ('inactive','maintenance') and jsonb_array_length(v_conflicts) = 0),
    'vehicle_status', v_veh.status,
    'archived', (v_veh.archived_at is not null),
    'conflicts', v_conflicts
  );
end $$;

-- ===========================================================================
-- 4. CONTRATOS, VERSÕES, EVENTOS E ACEITE ELETRÔNICO (3.5 / P0)
-- ===========================================================================

alter table public.contract_versions
  drop constraint if exists contract_versions_status_check;
alter table public.contract_versions
  add constraint contract_versions_status_check
  check (status in ('draft','sent','pending','viewed','accepted','rejected','expired','superseded','discarded','closed'));

alter table public.contract_versions
  add column if not exists viewed_at timestamptz,
  add column if not exists rejected_at timestamptz,
  add column if not exists rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 1000),
  add column if not exists expires_at timestamptz;

create table if not exists public.contract_events (
  id uuid primary key default gen_random_uuid(),
  rental_id uuid not null references public.rentals (id) on delete cascade,
  contract_version_id uuid references public.contract_versions (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  event_type text not null check (event_type in ('created','sent','viewed','accepted','rejected','amended','expired','cancelled','completed')),
  content_hash text,
  ip_address text check (ip_address is null or char_length(ip_address) <= 64),
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists contract_events_rental_idx on public.contract_events (rental_id, created_at desc);
create trigger contract_events_scope before insert on public.contract_events
  for each row execute function public.set_scope_from_rental();
create trigger contract_events_guard before update or delete on public.contract_events
  for each row execute function public.guard_immutable();

-- Guarda de imutabilidade atualizada: preserva 100% da proteção de versões aceitas,
-- permitindo registrar visualização (viewed_at) e transições de ciclo de vida a partir de estados não-finais.
create or replace function public.guard_contract_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'DELETE' then
    if old.status = 'accepted' and not (current_setting('movix.demo_reset', true) = 'on'
       and exists (select 1 from public.organizations o where o.id = old.organization_id and o.is_demo)) then
      raise exception 'MOVIX_CONTRACT_IMMUTABLE' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.status not in ('draft','sent','pending','viewed')
     or new.clauses is distinct from old.clauses
     or new.terms is distinct from old.terms
     or new.content_hash is distinct from old.content_hash
     or new.version is distinct from old.version
     or new.rental_id is distinct from old.rental_id
     or new.status not in ('sent','pending','viewed','accepted','rejected','expired','superseded','discarded','closed') then
    raise exception 'MOVIX_CONTRACT_IMMUTABLE' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.mark_contract_viewed(
  p_version uuid, p_user_agent text default null, p_ip text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_v record; v_r record;
begin
  select * into v_v from public.contract_versions where id = p_version for update;
  if v_v.id is null then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_r from public.rentals where id = v_v.rental_id;
  if v_r.renter_id <> auth.uid() or not public.has_org_role(v_r.organization_id, 'renter') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_v.viewed_at is null and v_v.status in ('pending','sent') then
    update public.contract_versions set viewed_at = now() where id = v_v.id;
    insert into public.contract_events (rental_id, contract_version_id, organization_id, actor_id, event_type, content_hash, ip_address, user_agent)
    values (v_r.id, v_v.id, v_r.organization_id, auth.uid(), 'viewed', v_v.content_hash, left(p_ip, 64), left(p_user_agent, 400));
  end if;
end $$;

create or replace function public.reject_contract(
  p_version uuid, p_reason text, p_user_agent text default null, p_ip text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_v record; v_r record;
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'MOVIX_NOTES_REQUIRED' using errcode = '22023';
  end if;
  select * into v_v from public.contract_versions where id = p_version for update;
  if v_v.id is null then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_r from public.rentals where id = v_v.rental_id for update;
  if v_r.renter_id <> auth.uid() or not public.has_org_role(v_r.organization_id, 'renter') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_v.status not in ('pending','sent','viewed') or v_r.current_version_id <> v_v.id then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.contract_versions
  set status = 'rejected', rejected_at = now(), rejection_reason = left(trim(p_reason), 1000)
  where id = v_v.id;
  insert into public.contract_events (rental_id, contract_version_id, organization_id, actor_id, event_type, content_hash, ip_address, user_agent, details)
  values (v_r.id, v_v.id, v_r.organization_id, auth.uid(), 'rejected', v_v.content_hash, left(p_ip, 64), left(p_user_agent, 400),
    jsonb_build_object('reason', left(trim(p_reason), 500)));
  perform public.notify_org_owners(v_r.organization_id, 'contract', 'Contrato recusado pelo locatário',
    'Versão ' || v_v.version || ' do contrato ' || v_r.code || ' foi recusada: ' || left(trim(p_reason), 140),
    '/painel/contratos/' || v_r.id);
end $$;

create or replace function public.verify_contract_hash(p_version uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_v record;
  v_acc record;
  v_recalculated text;
begin
  select * into v_v from public.contract_versions where id = p_version;
  if v_v.id is null or not (public.is_org_owner(v_v.organization_id) or public.is_rental_renter(v_v.rental_id)) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  v_recalculated := encode(sha256(convert_to(v_v.clauses || v_v.terms::text, 'UTF8')), 'hex');
  select * into v_acc from public.contract_acceptances where contract_version_id = p_version;
  return jsonb_build_object(
    'version_id', v_v.id,
    'version', v_v.version,
    'status', v_v.status,
    'stored_hash', v_v.content_hash,
    'recalculated_hash', v_recalculated,
    'version_integrity_valid', (v_v.content_hash = v_recalculated),
    'acceptance_recorded', (v_acc.id is not null),
    'acceptance_hash', v_acc.content_hash,
    'acceptance_integrity_valid', (v_acc.id is null or (v_acc.content_hash = v_v.content_hash and v_acc.content_hash = v_recalculated))
  );
end $$;

-- ===========================================================================
-- 5. FINANCEIRO, PARCELAS, BAIXA MANUAL, ESTORNO E WEBHOOK IDEMPOTENTE (3.6 / P0)
-- ===========================================================================

alter table public.installments
  drop constraint if exists installments_status_check,
  drop constraint if exists installments_payment_method_check;

alter table public.installments
  add column if not exists paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  add column if not exists refunded_amount numeric(12,2) not null default 0 check (refunded_amount >= 0),
  add column if not exists settled_by uuid references public.profiles (id),
  add column if not exists settlement_notes text check (settlement_notes is null or char_length(settlement_notes) <= 500);

alter table public.installments
  add constraint installments_status_check
    check (status in ('predicted','pending','partially_paid','paid','overdue','refunded','cancelled')),
  add constraint installments_payment_method_check
    check (payment_method is null or payment_method in ('pix','card','cash','transfer','boleto','manual'));

update public.installments set paid_amount = amount where status = 'paid' and paid_amount = 0;

create table if not exists public.financial_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  rental_id uuid references public.rentals (id) on delete set null,
  installment_id uuid references public.installments (id) on delete set null,
  expense_id uuid references public.expenses (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  entry_type text not null check (entry_type in ('charge_created','payment_confirmed','partial_payment','manual_settlement','refund','expense_recorded')),
  direction text not null check (direction in ('credit','debit')),
  amount numeric(12,2) not null check (amount > 0),
  is_simulated boolean not null default false,
  payment_method text,
  reference text,
  justification text,
  idempotency_key text,
  actor_id uuid references public.profiles (id),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists financial_entries_org_idx on public.financial_entries (organization_id, occurred_at desc);
create index if not exists financial_entries_installment_idx on public.financial_entries (installment_id);
create unique index if not exists financial_entries_idempotency_idx
  on public.financial_entries (organization_id, idempotency_key) where idempotency_key is not null;

create table if not exists public.webhook_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  provider text not null check (char_length(provider) between 2 and 40),
  event_id text not null check (char_length(event_id) between 2 and 160),
  event_type text not null check (char_length(event_type) between 2 and 80),
  installment_id uuid references public.installments (id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'processed' check (status in ('processed','ignored','failed')),
  processed_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- Atualiza create_rental, amend_contract, accept_contract e simulate_payment para integrarem
-- bloqueio de veículos em manutenção, contract_events e livro financeiro (financial_entries).
create or replace function public.create_rental(
  p_vehicle uuid, p_renter uuid, p_start date, p_end date, p_modality text,
  p_unit_price numeric, p_installments int, p_clauses text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_vehicle record; v_rental uuid; v_units int; v_total numeric(12,2); v_part numeric(12,2);
  v_terms jsonb; v_version uuid; v_hash text; i int;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle;
  if v_vehicle.id is null or not public.has_org_permission(v_vehicle.organization_id, 'rental:write') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_vehicle.archived_at is not null or v_vehicle.status in ('inactive','maintenance') then
    raise exception 'MOVIX_VEHICLE_UNAVAILABLE' using errcode = 'P0001';
  end if;
  if p_modality not in ('daily','weekly','monthly') or p_end < p_start or p_unit_price is null or p_unit_price < 0
     or p_installments not between 1 and 24 or p_end - p_start > 730 then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organization_memberships m join public.profiles p on p.id = m.user_id
    where m.organization_id = v_vehicle.organization_id and m.user_id = p_renter and m.role = 'renter'
      and m.status = 'approved' and p.suspended_at is null) then
    raise exception 'MOVIX_RENTER_NOT_APPROVED' using errcode = 'P0001';
  end if;

  v_units := public.rental_units(p_start, p_end, p_modality);
  v_total := round(p_unit_price * v_units, 2);

  insert into public.rentals (organization_id, vehicle_id, renter_id, start_date, end_date, modality, unit_price,
    units, total_amount, installments_count, created_by)
  values (v_vehicle.organization_id, p_vehicle, p_renter, p_start, p_end, p_modality, p_unit_price, v_units,
    v_total, p_installments, auth.uid())
  returning id into v_rental;

  begin
    insert into public.vehicle_availability_blocks (organization_id, vehicle_id, kind, origin, period, rental_id, created_by)
    values (v_vehicle.organization_id, p_vehicle, 'rental', 'rental', daterange(p_start, p_end, '[]'), v_rental, auth.uid());
  exception when exclusion_violation then
    raise exception 'MOVIX_PERIOD_OVERLAP' using errcode = '23P01';
  end;

  v_part := trunc(v_total / p_installments, 2);
  for i in 1..p_installments loop
    insert into public.installments (rental_id, organization_id, number, due_date, amount)
    values (v_rental, v_vehicle.organization_id, i, (p_start + make_interval(months => i - 1))::date,
      case when i = p_installments then v_total - v_part * (p_installments - 1) else v_part end);
  end loop;

  v_terms := public.build_contract_terms(v_rental);
  v_hash := encode(sha256(convert_to(p_clauses || v_terms::text, 'UTF8')), 'hex');
  insert into public.contract_versions (rental_id, organization_id, version, clauses, terms, content_hash, created_by)
  values (v_rental, v_vehicle.organization_id, 1, p_clauses, v_terms, v_hash, auth.uid())
  returning id into v_version;
  update public.rentals set current_version_id = v_version where id = v_rental;

  insert into public.contract_events (rental_id, contract_version_id, organization_id, actor_id, event_type, content_hash, details)
  values (v_rental, v_version, v_vehicle.organization_id, auth.uid(), 'created', v_hash, jsonb_build_object('version', 1));

  if v_vehicle.status = 'available' then
    update public.vehicles set status = 'reserved' where id = p_vehicle;
  end if;

  perform public.notify_user(p_renter, v_vehicle.organization_id, 'contract', 'Novo contrato para aceite',
    v_vehicle.brand || ' ' || v_vehicle.model || ' · ' || to_char(p_start, 'DD/MM') || ' a ' || to_char(p_end, 'DD/MM/YYYY'),
    '/app/locacoes/' || v_rental);
  return v_rental;
end $$;

create or replace function public.amend_contract(p_rental uuid, p_clauses text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_r record; v_next int; v_terms jsonb; v_version uuid; v_hash text;
begin
  select * into v_r from public.rentals where id = p_rental for update;
  if v_r.id is null or not public.has_org_permission(v_r.organization_id, 'contract:write') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_r.status not in ('pending_acceptance','active') then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.contract_versions set status = 'discarded' where rental_id = p_rental and status in ('pending','sent','viewed');
  select coalesce(max(version), 0) + 1 into v_next from public.contract_versions where rental_id = p_rental;
  v_terms := public.build_contract_terms(p_rental);
  v_hash := encode(sha256(convert_to(p_clauses || v_terms::text, 'UTF8')), 'hex');
  insert into public.contract_versions (rental_id, organization_id, version, clauses, terms, content_hash, created_by)
  values (p_rental, v_r.organization_id, v_next, p_clauses, v_terms, v_hash, auth.uid())
  returning id into v_version;
  update public.rentals set current_version_id = v_version where id = p_rental;
  insert into public.contract_events (rental_id, contract_version_id, organization_id, actor_id, event_type, content_hash, details)
  values (p_rental, v_version, v_r.organization_id, auth.uid(), 'amended', v_hash, jsonb_build_object('version', v_next));
  perform public.notify_user(v_r.renter_id, v_r.organization_id, 'contract', 'Aditivo contratual para aceite',
    'Versão ' || v_next || ' do contrato ' || v_r.code || ' aguarda seu aceite.', '/app/locacoes/' || p_rental);
  return v_version;
end $$;

create or replace function public.accept_contract(p_version uuid, p_user_agent text default null, p_ip text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_v record; v_r record; v_acc uuid; v_name text; v_calc_hash text;
begin
  select * into v_v from public.contract_versions where id = p_version for update;
  if v_v.id is null then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_r from public.rentals where id = v_v.rental_id for update;
  if v_r.renter_id <> auth.uid() or not public.has_org_role(v_r.organization_id, 'renter') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_v.status not in ('pending','sent','viewed') or v_r.current_version_id <> v_v.id
     or v_r.status not in ('pending_acceptance','active') then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_v.expires_at is not null and v_v.expires_at < now() then
    update public.contract_versions set status = 'expired' where id = v_v.id;
    raise exception 'MOVIX_CONTRACT_EXPIRED' using errcode = 'P0001';
  end if;
  -- Validação criptográfica do hash SHA-256 no servidor antes de registrar aceite
  v_calc_hash := encode(sha256(convert_to(v_v.clauses || v_v.terms::text, 'UTF8')), 'hex');
  if v_calc_hash <> v_v.content_hash then
    raise exception 'MOVIX_CONTRACT_HASH_MISMATCH' using errcode = '42501';
  end if;

  select full_name into v_name from public.profiles where id = auth.uid();
  insert into public.contract_acceptances (contract_version_id, rental_id, organization_id, renter_id, content_hash,
    acceptance_statement, user_agent, ip_address)
  values (v_v.id, v_r.id, v_r.organization_id, auth.uid(), v_v.content_hash,
    'Eu, ' || coalesce(nullif(v_name, ''), 'locatário') || ', li e aceito eletronicamente a versão ' || v_v.version ||
    ' do contrato ' || v_r.code || '.', left(p_user_agent, 400), left(p_ip, 64))
  returning id into v_acc;

  update public.contract_versions set status = 'accepted', viewed_at = coalesce(viewed_at, now()) where id = v_v.id;
  insert into public.contract_events (rental_id, contract_version_id, organization_id, actor_id, event_type, content_hash, ip_address, user_agent, details)
  values (v_r.id, v_v.id, v_r.organization_id, auth.uid(), 'accepted', v_v.content_hash, left(p_ip, 64), left(p_user_agent, 400),
    jsonb_build_object('acceptance_id', v_acc, 'version', v_v.version));

  if v_r.status = 'pending_acceptance' then
    update public.rentals set status = 'active', activated_at = now() where id = v_r.id;
    update public.vehicles set status = case when v_r.start_date <= current_date then 'rented' else 'reserved' end
    where id = v_r.vehicle_id and status in ('available','reserved');
  end if;
  perform public.notify_org_owners(v_r.organization_id, 'contract', 'Contrato aceito',
    'Versão ' || v_v.version || ' do contrato ' || v_r.code || ' foi aceita pelo locatário.', '/painel/contratos/' || v_r.id);
  return v_acc;
end $$;

create or replace function public.simulate_payment(p_installment uuid, p_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_i record; v_r record; v_ref text; v_remaining numeric(12,2);
begin
  if p_method not in ('pix','card') then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  select * into v_i from public.installments where id = p_installment for update;
  if v_i.id is null then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_r from public.rentals where id = v_i.rental_id;
  if not (public.has_org_permission(v_r.organization_id, 'finance:write') or public.is_rental_renter(v_r.id)) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_i.status not in ('pending','partially_paid','overdue') or v_r.status not in ('active','completed') then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  v_remaining := greatest(0, v_i.amount - v_i.paid_amount);
  if v_remaining <= 0 then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  v_ref := 'SIMULADO-' || upper(p_method) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  update public.installments
  set status = 'paid', paid_amount = amount, paid_at = now(), payment_method = p_method
  where id = v_i.id;
  insert into public.simulated_payments (installment_id, rental_id, organization_id, method, amount, reference, created_by)
  values (v_i.id, v_r.id, v_r.organization_id, p_method, v_remaining, v_ref, auth.uid());
  insert into public.financial_entries (
    organization_id, rental_id, installment_id, vehicle_id, entry_type, direction, amount, is_simulated,
    payment_method, reference, justification, actor_id
  ) values (
    v_r.organization_id, v_r.id, v_i.id, v_r.vehicle_id, 'payment_confirmed', 'credit', v_remaining, true,
    p_method, v_ref, 'Pagamento simulado no ambiente MOVIX', auth.uid()
  );
  perform public.notify_org_owners(v_r.organization_id, 'payment', 'Pagamento simulado confirmado',
    'Parcela ' || v_i.number || ' do contrato ' || v_r.code || ' · R$ ' || replace(to_char(v_remaining, 'FM999999990.00'), '.', ','),
    '/painel/financeiro');
  perform public.notify_user(v_r.renter_id, v_r.organization_id, 'payment', 'Pagamento simulado registrado',
    'Parcela ' || v_i.number || ' marcada como paga (ambiente de demonstração).', '/app/parcelas');
  return v_ref;
end $$;

-- Baixa manual auditável (suporta pagamento total ou parcial, exige justificativa e permissão finance:write)
create or replace function public.settle_installment_manually(
  p_installment uuid, p_amount numeric, p_method text, p_justification text, p_paid_at timestamptz default now()
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_i record; v_r record; v_ref text; v_new_paid numeric(12,2); v_new_status text;
begin
  if p_method not in ('pix','card','cash','transfer','boleto','manual') then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  if coalesce(trim(p_justification), '') = '' or char_length(trim(p_justification)) < 3 then
    raise exception 'MOVIX_NOTES_REQUIRED' using errcode = '22023';
  end if;
  select * into v_i from public.installments where id = p_installment for update;
  if v_i.id is null or not public.has_org_permission(v_i.organization_id, 'finance:write') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_r from public.rentals where id = v_i.rental_id;
  if v_i.status not in ('pending','partially_paid','overdue','predicted') or v_r.status not in ('active','completed') then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or round(v_i.paid_amount + p_amount, 2) > v_i.amount then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;

  v_new_paid := round(v_i.paid_amount + p_amount, 2);
  v_new_status := case when v_new_paid >= v_i.amount then 'paid' else 'partially_paid' end;
  v_ref := 'BAIXA-MANUAL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  update public.installments
  set status = v_new_status,
      paid_amount = v_new_paid,
      paid_at = coalesce(p_paid_at, now()),
      payment_method = p_method,
      settled_by = auth.uid(),
      settlement_notes = left(trim(p_justification), 500)
  where id = v_i.id;

  insert into public.financial_entries (
    organization_id, rental_id, installment_id, vehicle_id, entry_type, direction, amount, is_simulated,
    payment_method, reference, justification, actor_id, occurred_at
  ) values (
    v_i.organization_id, v_r.id, v_i.id, v_r.vehicle_id,
    case when v_new_status = 'paid' then 'manual_settlement' else 'partial_payment' end,
    'credit', round(p_amount, 2), false, p_method, v_ref, left(trim(p_justification), 500), auth.uid(), coalesce(p_paid_at, now())
  );

  perform public.log_audit(v_i.organization_id, 'manual_settlement', 'installments', v_i.id,
    jsonb_build_object('amount', round(p_amount, 2), 'paid_amount', v_new_paid, 'status', v_new_status, 'method', p_method, 'reference', v_ref));

  perform public.notify_user(v_r.renter_id, v_i.organization_id, 'payment',
    case when v_new_status = 'paid' then 'Parcela quitada pela locadora' else 'Pagamento parcial registrado' end,
    'Parcela ' || v_i.number || ' do contrato ' || v_r.code || ' atualizada.', '/app/parcelas');

  return v_ref;
end $$;

-- Estorno auditável: não apaga transação original, registra movimento inverso no livro razão
create or replace function public.refund_installment_payment(
  p_installment uuid, p_amount numeric, p_reason text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_i record; v_r record; v_ref text; v_refundable numeric(12,2); v_new_refunded numeric(12,2);
begin
  if coalesce(trim(p_reason), '') = '' or char_length(trim(p_reason)) < 3 then
    raise exception 'MOVIX_NOTES_REQUIRED' using errcode = '22023';
  end if;
  select * into v_i from public.installments where id = p_installment for update;
  if v_i.id is null or not public.has_org_permission(v_i.organization_id, 'finance:refund') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_r from public.rentals where id = v_i.rental_id;
  v_refundable := v_i.paid_amount - v_i.refunded_amount;
  if v_i.status not in ('paid','partially_paid') or p_amount is null or p_amount <= 0 or round(p_amount, 2) > v_refundable then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;

  v_new_refunded := round(v_i.refunded_amount + p_amount, 2);
  v_ref := 'ESTORNO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  update public.installments
  set refunded_amount = v_new_refunded,
      status = case when v_new_refunded >= v_i.paid_amount then 'refunded' else 'partially_paid' end,
      settlement_notes = left(coalesce(settlement_notes || ' · ', '') || 'Estorno: ' || trim(p_reason), 500)
  where id = v_i.id;

  insert into public.financial_entries (
    organization_id, rental_id, installment_id, vehicle_id, entry_type, direction, amount, is_simulated,
    payment_method, reference, justification, actor_id
  ) values (
    v_i.organization_id, v_r.id, v_i.id, v_r.vehicle_id, 'refund', 'debit', round(p_amount, 2), false,
    v_i.payment_method, v_ref, left(trim(p_reason), 500), auth.uid()
  );

  perform public.log_audit(v_i.organization_id, 'refund', 'installments', v_i.id,
    jsonb_build_object('refund_amount', round(p_amount, 2), 'total_refunded', v_new_refunded, 'reference', v_ref));

  return v_ref;
end $$;

-- Processador idempotente de webhook de pagamento (reenvio do mesmo event_id não duplica lançamentos)
create or replace function public.process_payment_webhook(
  p_provider text, p_event_id text, p_event_type text, p_installment uuid,
  p_amount numeric, p_method text default 'pix', p_is_simulated boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_i record; v_r record; v_existing record; v_new_paid numeric(12,2); v_new_status text;
begin
  select * into v_i from public.installments where id = p_installment for update;
  if v_i.id is null or not public.has_org_permission(v_i.organization_id, 'finance:write') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;

  select * into v_existing from public.webhook_receipts
  where provider = trim(p_provider) and event_id = trim(p_event_id);
  if v_existing.id is not null then
    return jsonb_build_object('status', 'duplicate_ignored', 'receipt_id', v_existing.id);
  end if;

  insert into public.webhook_receipts (organization_id, provider, event_id, event_type, installment_id, payload, status)
  values (v_i.organization_id, trim(p_provider), trim(p_event_id), trim(p_event_type), v_i.id,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'simulated', p_is_simulated), 'processed')
  returning * into v_existing;

  if p_event_type = 'payment.confirmed' and p_amount > 0 then
    select * into v_r from public.rentals where id = v_i.rental_id;
    v_new_paid := least(v_i.amount, round(v_i.paid_amount + p_amount, 2));
    v_new_status := case when v_new_paid >= v_i.amount then 'paid' else 'partially_paid' end;

    update public.installments
    set status = v_new_status, paid_amount = v_new_paid, paid_at = coalesce(paid_at, now()), payment_method = p_method
    where id = v_i.id;

    insert into public.financial_entries (
      organization_id, rental_id, installment_id, vehicle_id, entry_type, direction, amount, is_simulated,
      payment_method, reference, idempotency_key, justification, actor_id
    ) values (
      v_i.organization_id, v_r.id, v_i.id, v_r.vehicle_id,
      case when v_new_status = 'paid' then 'payment_confirmed' else 'partial_payment' end,
      'credit', round(p_amount, 2), p_is_simulated, p_method, trim(p_provider) || ':' || trim(p_event_id),
      trim(p_provider) || ':' || trim(p_event_id), 'Webhook ' || trim(p_provider), auth.uid()
    ) on conflict (organization_id, idempotency_key) where idempotency_key is not null do nothing;
  end if;

  return jsonb_build_object('status', 'processed', 'receipt_id', v_existing.id);
end $$;

-- ===========================================================================
-- 6. VISTORIAS DE RETIRADA E DEVOLUÇÃO (3.7 / P0)
-- ===========================================================================

alter table public.inspections
  drop constraint if exists inspections_status_check;

alter table public.inspections
  add column if not exists mileage_justification text check (mileage_justification is null or char_length(mileage_justification) <= 500),
  add column if not exists contested_by uuid references public.profiles (id),
  add column if not exists contested_at timestamptz,
  add column if not exists contestation_notes text check (contestation_notes is null or char_length(contestation_notes) <= 2000);

alter table public.inspections
  add constraint inspections_status_check
  check (status in ('draft','submitted','approved','correction_requested','contested'));

-- Trigger de integridade de vistorias:
-- 1) Quilometragem da devolução não pode ser menor que a da retirada sem justificativa.
-- 2) Vistoria aprovada não pode ter leituras/checklist/danos alterados silenciosamente.
create or replace function public.validate_inspection_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_pickup_km int;
begin
  -- Se o usuário não tem acesso à locação, deixa a policy RLS rejeitar sem vazar estado interno
  if auth.uid() is not null
     and not (public.is_org_owner(new.organization_id) or public.is_rental_renter(new.rental_id)) then
    return new;
  end if;

  if TG_OP = 'UPDATE' and old.status = 'approved' then
    if new.fuel_level is distinct from old.fuel_level
       or new.mileage is distinct from old.mileage
       or new.checklist is distinct from old.checklist
       or new.damages is distinct from old.damages
       or new.kind is distinct from old.kind
       or new.rental_id is distinct from old.rental_id
       or new.status not in ('approved','contested') then
      raise exception 'MOVIX_INSPECTION_IMMUTABLE' using errcode = '42501';
    end if;
  end if;

  if new.kind = 'return' then
    select mileage into v_pickup_km
    from public.inspections
    where rental_id = new.rental_id and kind = 'pickup' and status in ('approved','submitted')
    order by (status = 'approved') desc, submitted_at desc
    limit 1;

    if v_pickup_km is not null and new.mileage < v_pickup_km and coalesce(trim(new.mileage_justification), '') = '' then
      raise exception 'MOVIX_MILEAGE_REGRESSION' using errcode = '22023';
    end if;
  end if;

  return new;
end $$;
create trigger inspections_validate_rules before insert or update on public.inspections
  for each row execute function public.validate_inspection_rules();

create or replace function public.contest_inspection(p_inspection uuid, p_notes text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_i record;
begin
  if coalesce(trim(p_notes), '') = '' then
    raise exception 'MOVIX_NOTES_REQUIRED' using errcode = '22023';
  end if;
  select * into v_i from public.inspections where id = p_inspection for update;
  if v_i.id is null or not (public.has_org_permission(v_i.organization_id, 'inspection:review') or public.is_rental_renter(v_i.rental_id)) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_i.status not in ('submitted','approved','correction_requested') then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.inspections
  set status = 'contested',
      contested_by = auth.uid(),
      contested_at = now(),
      contestation_notes = left(trim(p_notes), 2000)
  where id = p_inspection;
  perform public.log_audit(v_i.organization_id, 'contest_inspection', 'inspections', v_i.id,
    jsonb_build_object('previous_status', v_i.status));
  perform public.notify_org_owners(v_i.organization_id, 'inspection', 'Vistoria contestada',
    'Uma vistoria recebeu contestação e requer análise.', '/painel/vistorias/' || v_i.id);
end $$;

-- ===========================================================================
-- 7. MANUTENÇÃO E ALERTAS / FILA DE NOTIFICAÇÕES (3.8 e 3.11 / P1)
-- ===========================================================================

alter table public.maintenance_records
  drop constraint if exists maintenance_records_status_check;

alter table public.maintenance_records
  add column if not exists next_due_date date,
  add column if not exists next_due_km int check (next_due_km is null or next_due_km >= 0),
  add column if not exists block_calendar boolean not null default false,
  add column if not exists attachment_path text;

alter table public.maintenance_records
  add constraint maintenance_records_status_check
  check (status in ('scheduled','in_progress','completed','cancelled'));

create table if not exists public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('in_app','email','push','whatsapp')),
  kind text not null check (kind in ('membership','contract','payment','inspection','maintenance','incident','fine','system')),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (user_id, channel, kind)
);

create table if not exists public.notification_templates (
  key text primary key check (char_length(key) between 3 and 80),
  kind text not null check (kind in ('membership','contract','payment','inspection','maintenance','incident','fine','system')),
  channel text not null default 'in_app' check (channel in ('in_app','email','push','whatsapp')),
  title_template text not null,
  body_template text not null,
  created_at timestamptz not null default now()
);

insert into public.notification_templates (key, kind, channel, title_template, body_template) values
  ('contract.issued', 'contract', 'in_app', 'Novo contrato para aceite', 'Seu contrato {{code}} está disponível para leitura e aceite eletrônico.'),
  ('contract.accepted', 'contract', 'in_app', 'Contrato aceito', 'A versão {{version}} do contrato {{code}} foi aceita eletronicamente.'),
  ('payment.overdue', 'payment', 'in_app', 'Parcela em atraso', 'A parcela {{number}} do contrato {{code}} encontra-se vencida.'),
  ('maintenance.due', 'maintenance', 'in_app', 'Manutenção próxima ou vencida', 'O veículo {{plate}} possui manutenção programada pendente.'),
  ('inspection.reviewed', 'inspection', 'in_app', 'Vistoria analisada', 'A locadora registrou parecer na sua vistoria.')
on conflict (key) do nothing;

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  channel text not null default 'in_app' check (channel in ('in_app','email','push','whatsapp')),
  status text not null default 'delivered' check (status in ('queued','delivered','failed','skipped')),
  attempts int not null default 1 check (attempts >= 0),
  last_error text,
  last_attempt_at timestamptz not null default now(),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (notification_id, channel)
);
create index if not exists notification_deliveries_user_idx on public.notification_deliveries (user_id, created_at desc);

create or replace function public.on_notification_created_delivery()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notification_deliveries (notification_id, user_id, organization_id, channel, status, attempts, delivered_at)
  values (new.id, new.user_id, new.organization_id, 'in_app', 'delivered', 1, now())
  on conflict (notification_id, channel) do nothing;
  return new;
end $$;
create trigger notifications_delivery_after_insert after insert on public.notifications
  for each row execute function public.on_notification_created_delivery();

create or replace function public.retry_notification_delivery(p_delivery uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_d record; v_enabled boolean;
begin
  select * into v_d from public.notification_deliveries where id = p_delivery for update;
  if v_d.id is null or not (v_d.user_id = auth.uid() or (v_d.organization_id is not null and public.is_org_owner(v_d.organization_id))) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_d.status = 'delivered' then
    return jsonb_build_object('status', 'already_delivered', 'attempts', v_d.attempts);
  end if;

  select coalesce(
    (select p.enabled from public.notification_preferences p
     join public.notifications n on n.id = v_d.notification_id
     where p.user_id = v_d.user_id and p.channel = v_d.channel and p.kind = n.kind),
    true
  ) into v_enabled;

  if not v_enabled then
    update public.notification_deliveries
    set status = 'skipped', last_attempt_at = now(), last_error = 'Canal desativado nas preferências do usuário'
    where id = p_delivery;
    return jsonb_build_object('status', 'skipped', 'attempts', v_d.attempts);
  end if;

  if v_d.channel = 'in_app' then
    update public.notification_deliveries
    set status = 'delivered', attempts = attempts + 1, last_attempt_at = now(), delivered_at = now(), last_error = null
    where id = p_delivery;
    return jsonb_build_object('status', 'delivered', 'attempts', v_d.attempts + 1);
  else
    -- Canais externos (email, push, whatsapp) não simulam entrega real sem provedor configurado
    update public.notification_deliveries
    set status = 'failed', attempts = attempts + 1, last_attempt_at = now(),
        last_error = 'Provedor externo (' || v_d.channel || ') não configurado neste ambiente'
    where id = p_delivery;
    return jsonb_build_object('status', 'failed', 'attempts', v_d.attempts + 1);
  end if;
end $$;

-- ===========================================================================
-- 8. ASSISTENTE VIX IA (3.10 / P2) & MOVIX CORE SUBSCRIPTIONS (5 / P2)
-- ===========================================================================

create table if not exists public.assistant_feedback (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  mode text not null check (mode in ('ia','roteiro')),
  model_version text not null,
  prompt_version text not null,
  intent_key text,
  is_critical boolean not null default false,
  rating smallint not null check (rating in (-1, 1)),
  comment text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists assistant_feedback_org_idx on public.assistant_feedback (organization_id, created_at desc);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_key text not null check (product_key in ('rent','connect','mechanic','wash','fleet')),
  plan_key text not null default 'starter' check (plan_key in ('trial','starter','pro','enterprise')),
  status text not null default 'active' check (status in ('trialing','active','past_due','suspended','cancelled')),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null default (now() + interval '365 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, product_key)
);
create index if not exists subscriptions_org_idx on public.subscriptions (organization_id, status);

create or replace function public.provision_default_subscription()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subscriptions (organization_id, product_key, plan_key, status)
  values (new.id, 'rent', 'pro', 'active')
  on conflict (organization_id, product_key) do nothing;
  return new;
end $$;
create trigger organizations_provision_subscription after insert on public.organizations
  for each row execute function public.provision_default_subscription();

insert into public.subscriptions (organization_id, product_key, plan_key, status)
select id, 'rent', 'pro', 'active' from public.organizations
on conflict (organization_id, product_key) do nothing;

-- ===========================================================================
-- 9. MOVIX CONNECT, SELO ECOSYS E INTEGRAÇÃO DO ECOSSISTEMA (3.13 a 3.15 / P3)
-- ===========================================================================

create table if not exists public.connect_categories (
  key text primary key check (char_length(key) between 2 and 40),
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

insert into public.connect_categories (key, name, description) values
  ('mechanic', 'Oficina Mecânica', 'Manutenção preventiva, corretiva, freios, suspensão e diagnóstico'),
  ('wash', 'Lava-Jato e Estética', 'Lavagem técnica, higienização interna e preparação para entrega'),
  ('tires', 'Borracharia e Pneus', 'Alinhamento, balanceamento, rodízio e reparo de pneus'),
  ('tow', 'Guincho e Assistência', 'Reboque e socorro emergencial'),
  ('parts', 'Autopeças', 'Peças e componentes de reposição')
on conflict (key) do nothing;

create table if not exists public.connect_providers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  category_key text not null references public.connect_categories (key),
  display_name text not null check (char_length(display_name) between 2 and 120),
  description text check (description is null or char_length(description) <= 1000),
  phone text check (phone is null or phone ~ '^[0-9]{10,11}$'),
  city text not null check (char_length(city) between 2 and 80),
  state text not null check (state ~ '^[A-Z]{2}$'),
  address text,
  latitude numeric(9,6) not null check (latitude between -90 and 90),
  longitude numeric(9,6) not null check (longitude between -180 and 180),
  service_radius_km numeric(6,2) not null default 25 check (service_radius_km between 1 and 500),
  business_hours text not null default 'Seg a Sex 08h-18h',
  is_verified boolean not null default true,
  is_active boolean not null default true,
  rating_avg numeric(3,2) not null default 0 check (rating_avg between 0 and 5),
  rating_count int not null default 0 check (rating_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists connect_providers_cat_idx on public.connect_providers (category_key, is_active);

-- Elegibilidade do Selo MOVIX EcoSys:
-- Representa PARTICIPAÇÃO ATIVA no ecossistema (assinatura ativa e empresa não suspensa), nunca certificação técnica.
create or replace function public.has_ecosys_seal(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organizations o
    join public.subscriptions s on s.organization_id = o.id
    where o.id = p_org
      and o.suspended_at is null
      and s.status in ('active','trialing')
      and s.current_period_end >= now()
  );
$$;

create table if not exists public.connect_services (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.connect_providers (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  description text check (description is null or char_length(description) <= 500),
  base_price numeric(12,2) check (base_price is null or base_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.connect_benefits (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.connect_providers (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  rules text not null check (char_length(rules) between 5 and 500),
  discount_percent numeric(5,2) check (discount_percent is null or (discount_percent > 0 and discount_percent <= 100)),
  valid_from date not null default current_date,
  valid_until date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (valid_until is null or valid_until >= valid_from)
);

create table if not exists public.connect_service_requests (
  id uuid primary key default gen_random_uuid(),
  requester_org_id uuid not null references public.organizations (id) on delete cascade,
  provider_id uuid not null references public.connect_providers (id) on delete cascade,
  provider_org_id uuid not null references public.organizations (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  category_key text not null references public.connect_categories (key),
  title text not null check (char_length(title) between 3 and 120),
  description text not null check (char_length(description) between 3 and 2000),
  status text not null default 'pending'
    check (status in ('pending','accepted','in_progress','completed','cancelled','rejected')),
  originProduct text not null default 'rent' check (originProduct in ('rent','connect')),
  requested_by uuid references public.profiles (id),
  scheduled_for timestamptz,
  completed_at timestamptz,
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists connect_requests_requester_idx on public.connect_service_requests (requester_org_id, status);
create index if not exists connect_requests_provider_idx on public.connect_service_requests (provider_org_id, status);

create table if not exists public.connect_appointments (
  id uuid primary key default gen_random_uuid(),
  service_request_id uuid not null unique references public.connect_service_requests (id) on delete cascade,
  provider_id uuid not null references public.connect_providers (id) on delete cascade,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  confirmed_by_provider boolean not null default false,
  status text not null default 'proposed' check (status in ('proposed','confirmed','completed','cancelled')),
  created_at timestamptz not null default now(),
  check (scheduled_end > scheduled_start)
);

create table if not exists public.connect_reviews (
  id uuid primary key default gen_random_uuid(),
  service_request_id uuid not null unique references public.connect_service_requests (id) on delete cascade,
  provider_id uuid not null references public.connect_providers (id) on delete cascade,
  reviewer_org_id uuid not null references public.organizations (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  provider_reply text check (provider_reply is null or char_length(provider_reply) <= 1000),
  status text not null default 'published' check (status in ('published','flagged','removed')),
  flag_reason text,
  flagged_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.shared_data_grants (
  id uuid primary key default gen_random_uuid(),
  source_org_id uuid not null references public.organizations (id) on delete cascade,
  target_org_id uuid not null references public.organizations (id) on delete cascade,
  service_request_id uuid references public.connect_service_requests (id) on delete cascade,
  vehicle_id uuid references public.vehicles (id) on delete cascade,
  purpose text not null check (char_length(purpose) between 3 and 200),
  shared_fields text[] not null default array['brand','model','year','plate','mileage'],
  shared_payload jsonb not null default '{}'::jsonb,
  granted_by uuid references public.profiles (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.integration_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  target_org_id uuid references public.organizations (id) on delete set null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'delivered' check (status in ('pending','delivered','failed','reconciled')),
  error_message text,
  created_at timestamptz not null default now(),
  reconciled_at timestamptz
);

-- RPCs do ecossistema (Connect / Rent ↔ Prestadores)
create or replace function public.create_ecosystem_service_request(
  p_provider uuid, p_vehicle uuid, p_category text, p_title text, p_description text, p_scheduled_for timestamptz default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_veh record; v_prov record; v_req uuid;
begin
  select * into v_veh from public.vehicles where id = p_vehicle;
  if v_veh.id is null or not public.has_org_permission(v_veh.organization_id, 'connect:write') then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_prov from public.connect_providers where id = p_provider and is_active = true;
  if v_prov.id is null then
    raise exception 'MOVIX_PROVIDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.connect_service_requests (
    requester_org_id, provider_id, provider_org_id, vehicle_id, category_key, title, description, requested_by, scheduled_for
  ) values (
    v_veh.organization_id, v_prov.id, v_prov.organization_id, v_veh.id, p_category, trim(p_title), trim(p_description), auth.uid(), p_scheduled_for
  ) returning id into v_req;

  -- Compartilhamento mínimo autorizado (apenas dados básicos do veículo; NUNCA contratos ou dados financeiros!)
  insert into public.shared_data_grants (
    source_org_id, target_org_id, service_request_id, vehicle_id, purpose, shared_fields, shared_payload, granted_by
  ) values (
    v_veh.organization_id, v_prov.organization_id, v_req, v_veh.id,
    'Solicitação de serviço automotivo via MOVIX Connect',
    array['brand','model','year','plate','mileage','fuel'],
    jsonb_build_object('brand', v_veh.brand, 'model', v_veh.model, 'year', v_veh.year, 'plate', v_veh.plate, 'mileage', v_veh.mileage, 'fuel', v_veh.fuel),
    auth.uid()
  );

  insert into public.integration_events (organization_id, target_org_id, event_type, entity_type, entity_id, payload)
  values (v_veh.organization_id, v_prov.organization_id, 'service_request.created', 'connect_service_requests', v_req,
    jsonb_build_object('category', p_category, 'vehicle_plate', v_veh.plate));

  perform public.log_audit(v_veh.organization_id, 'ecosystem_request_created', 'connect_service_requests', v_req,
    jsonb_build_object('provider_org_id', v_prov.organization_id, 'shared_fields', array['brand','model','year','plate','mileage','fuel']));

  return v_req;
end $$;

create or replace function public.update_ecosystem_service_request_status(
  p_request uuid, p_status text, p_notes text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_r record; v_is_requester boolean; v_is_provider boolean;
begin
  if p_status not in ('accepted','in_progress','completed','cancelled','rejected') then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  select * into v_r from public.connect_service_requests where id = p_request for update;
  if v_r.id is null then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  v_is_requester := public.has_org_permission(v_r.requester_org_id, 'connect:write');
  v_is_provider := public.is_org_owner(v_r.provider_org_id);
  if not (v_is_requester or v_is_provider) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  -- Apenas o prestador aceita, rejeita, inicia ou conclui; solicitante pode cancelar antes da conclusão
  if p_status in ('accepted','rejected','in_progress','completed') and not v_is_provider then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_r.status in ('completed','cancelled','rejected') then
    raise exception 'MOVIX_INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.connect_service_requests
  set status = p_status,
      completed_at = case when p_status = 'completed' then now() else completed_at end,
      resolution_notes = coalesce(left(trim(p_notes), 1000), resolution_notes),
      updated_at = now()
  where id = p_request;

  -- Ao concluir com confirmação válida do prestador, registra evento no histórico do veículo sem alterar status de locação automaticamente
  if p_status = 'completed' then
    insert into public.vehicle_status_events (vehicle_id, organization_id, actor_id, event_type, details)
    values (v_r.vehicle_id, v_r.requester_org_id, auth.uid(), 'edited',
      jsonb_build_object('origin', 'ecosystem_connect', 'service_request_id', v_r.id, 'title', v_r.title, 'notes', left(trim(p_notes), 300)));
  end if;

  insert into public.integration_events (organization_id, target_org_id, event_type, entity_type, entity_id, payload)
  values (v_r.provider_org_id, v_r.requester_org_id, 'service_request.' || p_status, 'connect_service_requests', v_r.id,
    jsonb_build_object('status', p_status));
end $$;

create or replace function public.submit_connect_review(
  p_request uuid, p_rating int, p_comment text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_r record; v_rev uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'MOVIX_INVALID_INPUT' using errcode = '22023';
  end if;
  select * into v_r from public.connect_service_requests where id = p_request;
  if v_r.id is null or not public.is_org_owner(v_r.requester_org_id) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  if v_r.status <> 'completed' then
    raise exception 'MOVIX_REVIEW_NOT_ELIGIBLE' using errcode = 'P0001';
  end if;

  insert into public.connect_reviews (service_request_id, provider_id, reviewer_org_id, reviewer_id, rating, comment)
  values (v_r.id, v_r.provider_id, v_r.requester_org_id, auth.uid(), p_rating, left(nullif(trim(p_comment), ''), 1000))
  returning id into v_rev;

  update public.connect_providers
  set rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.connect_reviews where provider_id = v_r.provider_id and status = 'published'), 0),
      rating_count = (select count(*) from public.connect_reviews where provider_id = v_r.provider_id and status = 'published'),
      updated_at = now()
  where id = v_r.provider_id;

  return v_rev;
end $$;

create or replace function public.flag_connect_review(p_review uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rev record; v_prov record;
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'MOVIX_NOTES_REQUIRED' using errcode = '22023';
  end if;
  select * into v_rev from public.connect_reviews where id = p_review for update;
  if v_rev.id is null then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select * into v_prov from public.connect_providers where id = v_rev.provider_id;
  if not (public.is_org_owner(v_prov.organization_id) or public.is_platform_admin()) then
    raise exception 'MOVIX_NOT_AUTHORIZED' using errcode = '42501';
  end if;

  update public.connect_reviews
  set status = 'flagged', flag_reason = left(trim(p_reason), 500), flagged_by = auth.uid()
  where id = p_review;
end $$;

-- ===========================================================================
-- 10. RLS E GRANTS PARA TODAS AS NOVAS TABELAS E FUNÇÕES
-- ===========================================================================

alter table public.organization_units enable row level security;
alter table public.role_permissions enable row level security;
alter table public.vehicle_documents enable row level security;
alter table public.vehicle_status_events enable row level security;
alter table public.contract_events enable row level security;
alter table public.financial_entries enable row level security;
alter table public.webhook_receipts enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.assistant_feedback enable row level security;
alter table public.subscriptions enable row level security;
alter table public.connect_categories enable row level security;
alter table public.connect_providers enable row level security;
alter table public.connect_services enable row level security;
alter table public.connect_benefits enable row level security;
alter table public.connect_service_requests enable row level security;
alter table public.connect_appointments enable row level security;
alter table public.connect_reviews enable row level security;
alter table public.shared_data_grants enable row level security;
alter table public.integration_events enable row level security;

revoke all on
  public.organization_units, public.role_permissions, public.vehicle_documents, public.vehicle_status_events,
  public.contract_events, public.financial_entries, public.webhook_receipts,
  public.notification_preferences, public.notification_templates, public.notification_deliveries,
  public.assistant_feedback, public.subscriptions,
  public.connect_categories, public.connect_providers, public.connect_services, public.connect_benefits,
  public.connect_service_requests, public.connect_appointments, public.connect_reviews,
  public.shared_data_grants, public.integration_events
from public, anon, authenticated;

grant select on
  public.organization_units, public.role_permissions, public.vehicle_documents, public.vehicle_status_events,
  public.contract_events, public.financial_entries, public.webhook_receipts,
  public.notification_preferences, public.notification_templates, public.notification_deliveries,
  public.assistant_feedback, public.subscriptions,
  public.connect_categories, public.connect_providers, public.connect_services, public.connect_benefits,
  public.connect_service_requests, public.connect_appointments, public.connect_reviews,
  public.shared_data_grants, public.integration_events
to authenticated;

grant insert, update, delete on public.organization_units, public.vehicle_documents, public.notification_preferences,
  public.connect_providers, public.connect_services, public.connect_benefits to authenticated;
grant insert on public.assistant_feedback to authenticated;

-- Policies
create policy organization_units_select on public.organization_units for select to authenticated
  using (public.is_org_member(organization_id));
create policy organization_units_write on public.organization_units for all to authenticated
  using (public.has_org_permission(organization_id, 'unit:manage'))
  with check (public.has_org_permission(organization_id, 'unit:manage'));

create policy role_permissions_select on public.role_permissions for select to authenticated
  using (true);

create policy vehicle_documents_select on public.vehicle_documents for select to authenticated
  using (public.has_org_permission(organization_id, 'fleet:read') or public.has_active_rental(vehicle_id));
create policy vehicle_documents_write on public.vehicle_documents for all to authenticated
  using (public.has_org_permission(organization_id, 'fleet:write'))
  with check (public.has_org_permission(organization_id, 'fleet:write'));

create policy vehicle_status_events_select on public.vehicle_status_events for select to authenticated
  using (public.has_org_permission(organization_id, 'fleet:read') and not public.has_org_role(organization_id, 'renter'));

create policy contract_events_select on public.contract_events for select to authenticated
  using (public.has_org_permission(organization_id, 'rental:read') or public.is_rental_renter(rental_id));

create policy financial_entries_select on public.financial_entries for select to authenticated
  using (public.has_org_permission(organization_id, 'finance:read') or (rental_id is not null and public.is_rental_renter(rental_id)));

create policy webhook_receipts_select on public.webhook_receipts for select to authenticated
  using (organization_id is not null and public.has_org_permission(organization_id, 'finance:read'));

create policy notification_preferences_own on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy notification_templates_select on public.notification_templates for select to authenticated
  using (true);

create policy notification_deliveries_select on public.notification_deliveries for select to authenticated
  using (user_id = (select auth.uid()) or (organization_id is not null and public.is_org_owner(organization_id)));

create policy assistant_feedback_select on public.assistant_feedback for select to authenticated
  using (user_id = (select auth.uid()) or (organization_id is not null and public.is_org_owner(organization_id)));
create policy assistant_feedback_insert on public.assistant_feedback for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.is_org_owner(organization_id));

create policy connect_categories_select on public.connect_categories for select to authenticated
  using (true);

create policy connect_providers_select on public.connect_providers for select to authenticated
  using (is_active = true or public.is_org_owner(organization_id));
create policy connect_providers_write on public.connect_providers for all to authenticated
  using (public.is_org_owner(organization_id))
  with check (public.is_org_owner(organization_id));

create policy connect_services_select on public.connect_services for select to authenticated
  using (is_active = true or public.is_org_owner(organization_id));
create policy connect_services_write on public.connect_services for all to authenticated
  using (public.is_org_owner(organization_id))
  with check (public.is_org_owner(organization_id));

create policy connect_benefits_select on public.connect_benefits for select to authenticated
  using ((is_active = true and (valid_until is null or valid_until >= current_date)) or public.is_org_owner(organization_id));
create policy connect_benefits_write on public.connect_benefits for all to authenticated
  using (public.is_org_owner(organization_id))
  with check (public.is_org_owner(organization_id));

create policy connect_requests_select on public.connect_service_requests for select to authenticated
  using (public.is_org_owner(requester_org_id) or public.is_org_owner(provider_org_id));

create policy connect_appointments_select on public.connect_appointments for select to authenticated
  using (exists (
    select 1 from public.connect_service_requests r
    where r.id = connect_appointments.service_request_id
      and (public.is_org_owner(r.requester_org_id) or public.is_org_owner(r.provider_org_id))
  ));

create policy connect_reviews_select on public.connect_reviews for select to authenticated
  using (status = 'published' or public.is_org_owner(reviewer_org_id) or exists (
    select 1 from public.connect_providers p where p.id = connect_reviews.provider_id and public.is_org_owner(p.organization_id)
  ));

create policy shared_data_grants_select on public.shared_data_grants for select to authenticated
  using (public.is_org_owner(source_org_id) or (revoked_at is null and public.is_org_owner(target_org_id)));

create policy integration_events_select on public.integration_events for select to authenticated
  using (public.is_org_owner(organization_id) or (target_org_id is not null and public.is_org_owner(target_org_id)));

-- Revoke de funções internas de trigger
revoke all on function public.guard_vehicle_mileage() from public, anon, authenticated;
revoke all on function public.track_vehicle_events() from public, anon, authenticated;
revoke all on function public.validate_inspection_rules() from public, anon, authenticated;
revoke all on function public.on_notification_created_delivery() from public, anon, authenticated;
revoke all on function public.provision_default_subscription() from public, anon, authenticated;

-- Grant de execução das novas RPCs para authenticated
do $$
declare f text;
begin
  foreach f in array array[
    'has_org_permission(uuid, text)',
    'check_vehicle_availability(uuid, date, date, uuid)',
    'mark_contract_viewed(uuid, text, text)',
    'reject_contract(uuid, text, text, text)',
    'verify_contract_hash(uuid)',
    'settle_installment_manually(uuid, numeric, text, text, timestamptz)',
    'refund_installment_payment(uuid, numeric, text)',
    'process_payment_webhook(text, text, text, uuid, numeric, text, boolean)',
    'contest_inspection(uuid, text)',
    'retry_notification_delivery(uuid)',
    'has_ecosys_seal(uuid)',
    'create_ecosystem_service_request(uuid, uuid, text, text, text, timestamptz)',
    'update_ecosystem_service_request_status(uuid, text, text)',
    'submit_connect_review(uuid, int, text)',
    'flag_connect_review(uuid, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
