-- ============================================================================
-- Revision 0001: Core IAM, Multi-Tenancy, Plans & Tamper-Evident Audit
-- Layer: core_iam_tenancy | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid,
    title text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    severity text DEFAULT 'info'::text NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT announcements_body_check CHECK ((length(body) <= 2000)),
    CONSTRAINT announcements_severity_check CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text]))),
    CONSTRAINT announcements_title_check CHECK (((length(title) >= 1) AND (length(title) <= 200)))
);
CREATE TABLE public.api_keys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    prefix text NOT NULL,
    key_hash text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    allow_control boolean DEFAULT false NOT NULL,
    scopes text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT api_keys_key_hash_check CHECK ((length(key_hash) = 64)),
    CONSTRAINT api_keys_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80))),
    CONSTRAINT api_keys_scopes_check CHECK ((scopes <@ ARRAY['read:production'::text, 'write:orders'::text]))
);
CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    seq bigint NOT NULL,
    at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actor text NOT NULL,
    action text NOT NULL,
    target jsonb,
    detail jsonb,
    prev_hash text,
    hash text NOT NULL
);
CREATE TABLE public.consents (
    user_id uuid NOT NULL,
    doc text NOT NULL,
    version text NOT NULL,
    consented_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT consents_doc_check CHECK ((doc = ANY (ARRAY['tos'::text, 'privacy'::text]))),
    CONSTRAINT consents_version_check CHECK ((version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'::text))
);
CREATE TABLE public.invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    email text NOT NULL,
    role text NOT NULL,
    token_hash text NOT NULL,
    invited_by uuid,
    expires_at timestamp with time zone NOT NULL,
    accepted_at timestamp with time zone,
    accepted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invites_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'operator'::text, 'viewer'::text])))
);
CREATE TABLE public.memberships (
    org_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT memberships_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'operator'::text, 'viewer'::text])))
);
CREATE TABLE public.org_deletion_certificate (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    org_name text NOT NULL,
    deleted_at timestamp with time zone,
    purged_at timestamp with time zone DEFAULT now() NOT NULL,
    row_counts jsonb NOT NULL,
    audit_tip text,
    backup_note text NOT NULL,
    sha256 text NOT NULL,
    CONSTRAINT org_deletion_certificate_sha256_check CHECK ((length(sha256) = 64))
);
CREATE TABLE public.org_exports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    file_path text,
    size_bytes bigint,
    error text,
    requested_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ready_at timestamp with time zone,
    expires_at timestamp with time zone,
    CONSTRAINT org_exports_error_check CHECK (((error IS NULL) OR (length(error) <= 2000))),
    CONSTRAINT org_exports_size_bytes_check CHECK (((size_bytes IS NULL) OR (size_bytes >= 0))),
    CONSTRAINT org_exports_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'running'::text, 'done'::text, 'failed'::text])))
);
CREATE TABLE public.org_feature_flags (
    org_id uuid NOT NULL,
    flag text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT org_feature_flags_flag_check CHECK ((flag ~ '^[a-z0-9_.-]{1,60}$'::text))
);
CREATE TABLE public.organizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    plan_limits jsonb DEFAULT '{"max_tags": 500, "max_edges": 10, "max_sites": 5}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    slug text DEFAULT ('org-'::text || substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)) NOT NULL,
    timezone text DEFAULT 'Asia/Bangkok'::text NOT NULL,
    language text DEFAULT 'en'::text NOT NULL,
    plan text DEFAULT 'trial'::text NOT NULL,
    trial_ends_at timestamp with time zone,
    suspended_at timestamp with time zone,
    suspended_reason text,
    mfa_required boolean DEFAULT false NOT NULL,
    mobile_control boolean DEFAULT false NOT NULL,
    CONSTRAINT organizations_language_check CHECK ((language = ANY (ARRAY['en'::text, 'th'::text]))),
    CONSTRAINT organizations_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT organizations_slug_format CHECK ((((length(slug) >= 3) AND (length(slug) <= 40)) AND (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text))),
    CONSTRAINT organizations_suspended_reason_check CHECK (((suspended_reason IS NULL) OR (length(suspended_reason) <= 500)))
);
CREATE TABLE public.plans (
    code text NOT NULL,
    name text NOT NULL,
    trial_days integer DEFAULT 0 NOT NULL,
    max_sites integer,
    max_edges integer,
    max_tags integer,
    max_users integer,
    max_cameras integer,
    max_vision_models integer,
    retention_days integer,
    gpu_hours_monthly double precision DEFAULT 0 NOT NULL,
    sso boolean DEFAULT false NOT NULL,
    audit_export boolean DEFAULT false NOT NULL,
    sms boolean DEFAULT false NOT NULL,
    assistant boolean DEFAULT false NOT NULL,
    api_rate_per_min integer DEFAULT 120 NOT NULL,
    ingest_msgs_per_min integer,
    CONSTRAINT plans_api_rate_per_min_check CHECK ((api_rate_per_min >= 1)),
    CONSTRAINT plans_code_check CHECK ((code ~ '^[a-z]+$'::text)),
    CONSTRAINT plans_gpu_hours_monthly_check CHECK ((gpu_hours_monthly >= (0)::double precision)),
    CONSTRAINT plans_ingest_msgs_per_min_check CHECK (((ingest_msgs_per_min IS NULL) OR (ingest_msgs_per_min >= 1))),
    CONSTRAINT plans_max_cameras_check CHECK (((max_cameras IS NULL) OR (max_cameras >= 0))),
    CONSTRAINT plans_max_edges_check CHECK (((max_edges IS NULL) OR (max_edges >= 0))),
    CONSTRAINT plans_max_sites_check CHECK (((max_sites IS NULL) OR (max_sites >= 0))),
    CONSTRAINT plans_max_tags_check CHECK (((max_tags IS NULL) OR (max_tags >= 0))),
    CONSTRAINT plans_max_users_check CHECK (((max_users IS NULL) OR (max_users >= 0))),
    CONSTRAINT plans_max_vision_models_check CHECK (((max_vision_models IS NULL) OR (max_vision_models >= 0))),
    CONSTRAINT plans_name_check CHECK (((length(name) >= 1) AND (length(name) <= 60))),
    CONSTRAINT plans_retention_days_check CHECK (((retention_days IS NULL) OR (retention_days >= 1))),
    CONSTRAINT plans_trial_days_check CHECK ((trial_days >= 0))
);
CREATE TABLE public.platform_admins (
    user_id uuid NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT platform_admins_note_check CHECK ((length(note) <= 200))
);
CREATE TABLE public.revoked_sessions (
    sid text NOT NULL,
    revoked_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.support_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    admin_user_id uuid NOT NULL,
    reason text NOT NULL,
    read_only boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT support_sessions_check CHECK ((expires_at <= (created_at + '01:00:00'::interval))),
    CONSTRAINT support_sessions_check1 CHECK ((expires_at > created_at)),
    CONSTRAINT support_sessions_reason_check CHECK (((length(reason) >= 3) AND (length(reason) <= 500)))
);
CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sub text NOT NULL,
    email text,
    email_verified boolean DEFAULT false NOT NULL,
    display_name text,
    locale text DEFAULT 'en'::text NOT NULL,
    disabled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_locale_check CHECK ((locale = ANY (ARRAY['en'::text, 'th'::text])))
);

-- ── Sequences & Defaults ──
ALTER TABLE public.audit_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.org_deletion_certificate ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.org_deletion_certificate_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_key_hash_key UNIQUE (key_hash);
ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_org_id_seq_key UNIQUE (org_id, seq);
ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_pkey PRIMARY KEY (user_id, doc);
ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_token_hash_key UNIQUE (token_hash);
ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (org_id, user_id);
ALTER TABLE ONLY public.org_deletion_certificate
    ADD CONSTRAINT org_deletion_certificate_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.org_exports
    ADD CONSTRAINT org_exports_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.org_feature_flags
    ADD CONSTRAINT org_feature_flags_pkey PRIMARY KEY (org_id, flag);
ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_slug_key UNIQUE (slug);
ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (code);
ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY public.revoked_sessions
    ADD CONSTRAINT revoked_sessions_pkey PRIMARY KEY (sid);
ALTER TABLE ONLY public.support_sessions
    ADD CONSTRAINT support_sessions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_sub_key UNIQUE (sub);

-- ── Indexes ──
CREATE INDEX announcements_active ON public.announcements USING btree (starts_at DESC) WHERE (revoked_at IS NULL);
CREATE INDEX api_keys_org ON public.api_keys USING btree (org_id, created_at DESC);
CREATE INDEX audit_log_org_at ON public.audit_log USING btree (org_id, at DESC);
CREATE INDEX memberships_user ON public.memberships USING btree (user_id);
CREATE INDEX org_exports_org ON public.org_exports USING btree (org_id, created_at DESC);
CREATE INDEX support_sessions_live ON public.support_sessions USING btree (admin_user_id) WHERE (revoked_at IS NULL);
CREATE INDEX support_sessions_org ON public.support_sessions USING btree (org_id, created_at DESC);

-- ── Functions ──
CREATE FUNCTION public.audit_chain() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  last_seq  bigint;
  last_hash text;
BEGIN
  -- Serialize writers per org so the chain is linear.
  PERFORM pg_advisory_xact_lock(hashtext('wds.audit:' || NEW.org_id::text));
  SELECT a.seq, a.hash INTO last_seq, last_hash
    FROM audit_log a WHERE a.org_id = NEW.org_id ORDER BY a.seq DESC LIMIT 1;
  NEW.seq       := coalesce(last_seq, 0) + 1;
  NEW.at        := clock_timestamp();
  NEW.prev_hash := last_hash;
  NEW.hash      := audit_row_hash(last_hash, NEW.org_id, NEW.seq, NEW.at,
                                  NEW.actor, NEW.action, NEW.target, NEW.detail);
  RETURN NEW;
END $$;
CREATE FUNCTION public.audit_row_hash(prev text, org uuid, seq bigint, at timestamp with time zone, actor text, action text, target jsonb, detail jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT encode(sha256(convert_to(concat_ws('|',
    coalesce(prev, ''), org::text, seq::text,
    to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    actor, action, coalesce(target::text, ''), coalesce(detail::text, '')), 'UTF8')), 'hex')
$$;
CREATE FUNCTION public.wds_ctx_apikey() RETURNS text
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.key_hash', true), '') $$;
CREATE FUNCTION public.wds_ctx_invite() RETURNS text
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.invite_hash', true), '') $$;
CREATE FUNCTION public.wds_ctx_org() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.org_id', true), '')::uuid $$;
CREATE FUNCTION public.wds_ctx_user() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION public.wds_member_cap_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  cap integer;
  n   integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('wds.plan_cap:' || NEW.org_id::text));
  -- Nested IFs on purpose: NEW.user_id must never be planned when the trigger
  -- fires on invites (no such column) - 0033's `IF .. AND EXISTS(.. NEW.user_id)`
  -- raised 'record "new" has no field "user_id"' on every invite insert.
  IF TG_TABLE_NAME = 'memberships' THEN
    IF EXISTS (SELECT 1 FROM users u
                WHERE u.id = NEW.user_id AND u.sub LIKE 'svc:%') THEN
      RETURN NEW;                     -- service accounts don't consume seats
    END IF;
    IF EXISTS (SELECT 1 FROM memberships m
                WHERE m.org_id = NEW.org_id AND m.user_id = NEW.user_id) THEN
      RETURN NEW;                     -- already seated: the upsert only updates
    END IF;
  END IF;
  cap := wds_plan_cap(NEW.org_id, 'max_users');
  IF cap IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO n
    FROM memberships m JOIN users u ON u.id = m.user_id
   WHERE m.org_id = NEW.org_id AND u.sub NOT LIKE 'svc:%';
  IF TG_TABLE_NAME = 'invites' THEN
    SELECT n + count(*) INTO n
      FROM invites i
     WHERE i.org_id = NEW.org_id AND i.accepted_at IS NULL
       AND i.expires_at > now() AND i.id <> NEW.id;
  ELSE
    SELECT n + count(*) INTO n
      FROM invites i
     WHERE i.org_id = NEW.org_id AND i.accepted_at IS NULL
       AND i.expires_at > now();
  END IF;
  IF n >= cap THEN
    RAISE EXCEPTION 'plan_limit:max_users' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION public.wds_plan_cap(org uuid, cap_key text) RETURNS integer
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE
  raw      text;
  ovrd     integer;
  fallback integer;
BEGIN
  SELECT o.plan_limits ->> cap_key,
         CASE cap_key
           WHEN 'max_sites'         THEN p.max_sites
           WHEN 'max_edges'         THEN p.max_edges
           WHEN 'max_tags'          THEN p.max_tags
           WHEN 'max_users'         THEN p.max_users
           WHEN 'max_cameras'       THEN p.max_cameras
           WHEN 'max_vision_models' THEN p.max_vision_models
           ELSE NULL END
    INTO raw, fallback
    FROM organizations o LEFT JOIN plans p ON p.code = o.plan
   WHERE o.id = org;
  IF raw IS NULL OR raw = '' THEN
    RETURN fallback;
  END IF;
  -- plan_limits is jsonb: a malformed override must fail loudly here, not
  -- 500 the insert with an unhandled cast error (app-side validation writes
  -- ints, anything else is operator error or corruption).
  BEGIN
    ovrd := raw::int;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'plan_limit:invalid_override %=%', cap_key, raw
      USING ERRCODE = 'check_violation';
  END;
  IF ovrd < 0 THEN
    RAISE EXCEPTION 'plan_limit:invalid_override %=%', cap_key, raw
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN ovrd;
END $$;
CREATE FUNCTION public.wds_reject_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION '% is append-only (% rejected)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

-- ── Triggers ──
CREATE TRIGGER audit_log_chain BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.audit_chain();
CREATE TRIGGER audit_log_immutable BEFORE DELETE OR UPDATE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.wds_reject_mutation();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON public.audit_log FOR EACH STATEMENT EXECUTE FUNCTION public.wds_reject_mutation();
CREATE TRIGGER invites_plan_cap BEFORE INSERT ON public.invites FOR EACH ROW EXECUTE FUNCTION public.wds_member_cap_guard();
CREATE TRIGGER memberships_plan_cap BEFORE INSERT ON public.memberships FOR EACH ROW EXECUTE FUNCTION public.wds_member_cap_guard();

-- ── Reference Seed Data & Partitions ──
INSERT INTO plans (code, name, trial_days,
                   max_sites, max_edges, max_tags, max_users,
                   max_cameras, max_vision_models, retention_days,
                   gpu_hours_monthly, sso, audit_export, sms, assistant,
                   api_rate_per_min) VALUES
  ('trial',      'Trial',      14,  1,    1,   100,  5,    1,   1,  7,    2, false, false, false, false,  60),
  ('starter',    'Starter',    0,   1,    2,   500,  10,   2,   2,  90,   0, false, false, false, false, 120),
  ('pro',        'Pro',        0,   5,   10,  5000, 50,   20,  10, 365,  20, true,  true,  false, false, 600),
  ('enterprise', 'Enterprise', 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, true,  true,  true,  true, 2400);
