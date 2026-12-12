-- ============================================================================
-- Revision 0008: IT-APM, Outbound Webhooks, Transactional Outbox & ERP Sync
-- Layer: integrations_platform | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.erp_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    kind text NOT NULL,
    name text NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    secret_enc bytea,
    enabled boolean DEFAULT true NOT NULL,
    allow_non_production boolean DEFAULT false NOT NULL,
    status text DEFAULT 'new'::text NOT NULL,
    last_ok_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT erp_connections_kind_check CHECK ((kind = ANY (ARRAY['odoo'::text, 'csv'::text, 'webhook'::text]))),
    CONSTRAINT erp_connections_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);
CREATE TABLE public.erp_id_map (
    org_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    entity text NOT NULL,
    external_id text NOT NULL,
    local_id uuid NOT NULL,
    external_ver text,
    inactive boolean DEFAULT false NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT erp_id_map_entity_check CHECK ((entity = ANY (ARRAY['product'::text, 'work_order'::text, 'work_center'::text, 'reason'::text])))
);
CREATE TABLE public.erp_product (
    org_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT erp_product_code_check CHECK (((length(code) >= 1) AND (length(code) <= 200)))
);
CREATE TABLE public.erp_staging (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    entity text NOT NULL,
    external_id text NOT NULL,
    payload jsonb NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.erp_sync_cursor (
    org_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    entity text NOT NULL,
    cursor text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.erp_sync_run (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    entity text NOT NULL,
    dry_run boolean DEFAULT false NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    added integer DEFAULT 0 NOT NULL,
    updated integer DEFAULT 0 NOT NULL,
    skipped integer DEFAULT 0 NOT NULL,
    bad integer DEFAULT 0 NOT NULL,
    staged integer DEFAULT 0 NOT NULL,
    error text,
    CONSTRAINT erp_sync_run_error_check CHECK (((error IS NULL) OR (length(error) <= 2000)))
);
CREATE TABLE public.erp_work_order (
    org_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    product_code text NOT NULL,
    qty_planned numeric,
    due_at timestamp with time zone,
    status text NOT NULL,
    device_id uuid
);
CREATE TABLE public.external_endpoints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    model_id uuid NOT NULL,
    provider text NOT NULL,
    url text NOT NULL,
    key_enc bytea,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT external_endpoints_provider_check CHECK ((provider = ANY (ARRAY['roboflow'::text, 'hf'::text, 'generic'::text]))),
    CONSTRAINT external_endpoints_url_check CHECK (((length(url) >= 8) AND (length(url) <= 1000)))
);
CREATE TABLE public.incident_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    incident_id uuid NOT NULL,
    kind text NOT NULL,
    author_id uuid NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT incident_events_body_check CHECK ((length(body) <= 2000)),
    CONSTRAINT incident_events_kind_check CHECK ((kind = ANY (ARRAY['created'::text, 'status'::text, 'note'::text])))
);
CREATE TABLE public.incidents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    title text NOT NULL,
    severity text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    acked_at timestamp with time zone,
    resolved_at timestamp with time zone,
    alarm_id uuid,
    owner_team_id uuid,
    CONSTRAINT incidents_check CHECK (((status = 'resolved'::text) = (resolved_at IS NOT NULL))),
    CONSTRAINT incidents_check1 CHECK (((status = 'active'::text) OR (acked_at IS NOT NULL))),
    CONSTRAINT incidents_severity_check CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text]))),
    CONSTRAINT incidents_status_check CHECK ((status = ANY (ARRAY['active'::text, 'acknowledged'::text, 'resolved'::text]))),
    CONSTRAINT incidents_title_check CHECK (((length(title) >= 1) AND (length(title) <= 200)))
);
CREATE TABLE public.integration_outbox (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    event_type text NOT NULL,
    idempotency_key text NOT NULL,
    payload jsonb NOT NULL,
    payload_ver integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_try_at timestamp with time zone DEFAULT now() NOT NULL,
    last_code integer,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT integration_outbox_last_error_check CHECK (((last_error IS NULL) OR (length(last_error) <= 2000))),
    CONSTRAINT integration_outbox_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sent'::text, 'dead'::text])))
);
CREATE TABLE public.jobs (
    id bigint NOT NULL,
    org_id uuid,
    kind text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    run_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    done_at timestamp with time zone,
    locked_at timestamp with time zone,
    CONSTRAINT jobs_kind_check CHECK (((length(kind) >= 1) AND (length(kind) <= 60))),
    CONSTRAINT jobs_last_error_check CHECK (((last_error IS NULL) OR (length(last_error) <= 4000))),
    CONSTRAINT jobs_max_attempts_check CHECK (((max_attempts >= 1) AND (max_attempts <= 25))),
    CONSTRAINT jobs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'running'::text, 'done'::text, 'dead'::text])))
);
CREATE TABLE public.slo_corrections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    slo_id uuid NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    reason text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT slo_corrections_check CHECK ((ends_at > starts_at)),
    CONSTRAINT slo_corrections_check1 CHECK (((ends_at - starts_at) <= '30 days'::interval)),
    CONSTRAINT slo_corrections_reason_check CHECK (((length(reason) >= 1) AND (length(reason) <= 500)))
);
CREATE TABLE public.slos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    target double precision NOT NULL,
    warning double precision NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT slos_check CHECK (((warning >= target) AND (warning <= (100)::double precision))),
    CONSTRAINT slos_description_check CHECK ((length(description) <= 500)),
    CONSTRAINT slos_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT slos_target_check CHECK (((target > (0)::double precision) AND (target < (100)::double precision)))
);
CREATE TABLE public.team_members (
    org_id uuid NOT NULL,
    team_id uuid NOT NULL,
    user_id uuid NOT NULL
);
CREATE TABLE public.teams (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT teams_description_check CHECK ((length(description) <= 500)),
    CONSTRAINT teams_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80)))
);
CREATE TABLE public.webhook_cursor (
    org_id uuid DEFAULT public.wds_ctx_org() NOT NULL,
    source text NOT NULL,
    last_ts timestamp with time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    last_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL
);
CREATE TABLE public.webhook_deliveries (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    endpoint_id uuid NOT NULL,
    event text NOT NULL,
    job_id bigint,
    status text DEFAULT 'queued'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_code integer,
    last_error text,
    at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT webhook_deliveries_last_error_check CHECK (((last_error IS NULL) OR (length(last_error) <= 2000))),
    CONSTRAINT webhook_deliveries_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'delivered'::text, 'failed'::text])))
);
CREATE TABLE public.webhook_endpoints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    url text NOT NULL,
    secret_enc bytea NOT NULL,
    events text[] NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT webhook_endpoints_events_v2 CHECK ((((cardinality(events) >= 1) AND (cardinality(events) <= 8)) AND (events <@ ARRAY['alarm_raised'::text, 'alarm_cleared'::text, 'downtime_classified'::text, 'incident_opened'::text, 'shift_summary.closed'::text, 'hour_summary.closed'::text, 'work_order.progress'::text]))),
    CONSTRAINT webhook_endpoints_url_check CHECK ((((length(url) >= 8) AND (length(url) <= 1000)) AND (url ~ '^https://'::text)))
);

-- ── Sequences & Defaults ──
ALTER TABLE public.erp_staging ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.erp_staging_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.erp_sync_run ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.erp_sync_run_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.integration_outbox ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.integration_outbox_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.jobs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.webhook_deliveries ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.webhook_deliveries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.erp_connections
    ADD CONSTRAINT erp_connections_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.erp_connections
    ADD CONSTRAINT erp_connections_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.erp_id_map
    ADD CONSTRAINT erp_id_map_org_id_connection_id_entity_local_id_key UNIQUE (org_id, connection_id, entity, local_id);
ALTER TABLE ONLY public.erp_id_map
    ADD CONSTRAINT erp_id_map_pkey PRIMARY KEY (org_id, connection_id, entity, external_id);
ALTER TABLE ONLY public.erp_product
    ADD CONSTRAINT erp_product_org_id_code_key UNIQUE (org_id, code);
ALTER TABLE ONLY public.erp_product
    ADD CONSTRAINT erp_product_pkey PRIMARY KEY (org_id, id);
ALTER TABLE ONLY public.erp_staging
    ADD CONSTRAINT erp_staging_org_id_connection_id_entity_external_id_key UNIQUE (org_id, connection_id, entity, external_id);
ALTER TABLE ONLY public.erp_staging
    ADD CONSTRAINT erp_staging_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.erp_sync_cursor
    ADD CONSTRAINT erp_sync_cursor_pkey PRIMARY KEY (org_id, connection_id, entity);
ALTER TABLE ONLY public.erp_sync_run
    ADD CONSTRAINT erp_sync_run_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.erp_work_order
    ADD CONSTRAINT erp_work_order_org_id_code_key UNIQUE (org_id, code);
ALTER TABLE ONLY public.erp_work_order
    ADD CONSTRAINT erp_work_order_pkey PRIMARY KEY (org_id, id);
ALTER TABLE ONLY public.external_endpoints
    ADD CONSTRAINT external_endpoints_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.external_endpoints
    ADD CONSTRAINT external_endpoints_org_id_model_id_key UNIQUE (org_id, model_id);
ALTER TABLE ONLY public.external_endpoints
    ADD CONSTRAINT external_endpoints_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.incident_events
    ADD CONSTRAINT incident_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.integration_outbox
    ADD CONSTRAINT integration_outbox_org_id_connection_id_idempotency_key_key UNIQUE (org_id, connection_id, idempotency_key);
ALTER TABLE ONLY public.integration_outbox
    ADD CONSTRAINT integration_outbox_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.jobs
    ADD CONSTRAINT jobs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.slo_corrections
    ADD CONSTRAINT slo_corrections_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.slos
    ADD CONSTRAINT slos_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.slos
    ADD CONSTRAINT slos_org_id_name_key UNIQUE (org_id, name);
ALTER TABLE ONLY public.slos
    ADD CONSTRAINT slos_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_pkey PRIMARY KEY (team_id, user_id);
ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.webhook_cursor
    ADD CONSTRAINT webhook_cursor_pkey PRIMARY KEY (org_id, source);
ALTER TABLE ONLY public.webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.webhook_endpoints
    ADD CONSTRAINT webhook_endpoints_pkey PRIMARY KEY (id);

-- ── Indexes ──
CREATE INDEX incident_events_inc ON public.incident_events USING btree (incident_id, at);
CREATE INDEX incidents_org ON public.incidents USING btree (org_id, created_at DESC);
CREATE INDEX integration_outbox_due ON public.integration_outbox USING btree (next_try_at) WHERE (status = 'pending'::text);
CREATE INDEX jobs_due ON public.jobs USING btree (run_at) WHERE (status = 'pending'::text);
CREATE INDEX jobs_org ON public.jobs USING btree (org_id, created_at DESC);
CREATE INDEX slo_corrections_slo ON public.slo_corrections USING btree (slo_id, starts_at);
CREATE UNIQUE INDEX teams_name ON public.teams USING btree (org_id, lower(name));
CREATE INDEX webhook_deliveries_org ON public.webhook_deliveries USING btree (org_id, at DESC);
CREATE INDEX webhook_endpoints_org ON public.webhook_endpoints USING btree (org_id) WHERE enabled;
