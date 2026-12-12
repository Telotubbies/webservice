-- ============================================================================
-- Revision 0002: ISA-95 Hierarchy, Edge Gateways, Data Sources & Tag Catalog
-- Layer: isa95_assets_tags | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.area_grants (
    org_id uuid NOT NULL,
    user_id uuid NOT NULL,
    area_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.areas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    name text NOT NULL,
    code text NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT areas_code_check CHECK ((code ~ '^[a-z0-9][a-z0-9_-]{0,31}$'::text)),
    CONSTRAINT areas_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);
CREATE TABLE public.data_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    name text NOT NULL,
    protocol text NOT NULL,
    connection jsonb DEFAULT '{}'::jsonb NOT NULL,
    secret_enc bytea,
    poll_ms integer DEFAULT 1000 NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    status text DEFAULT 'unknown'::text NOT NULL,
    status_detail text,
    status_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT data_sources_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT data_sources_poll_ms_check CHECK (((poll_ms >= 100) AND (poll_ms <= 60000))),
    CONSTRAINT data_sources_protocol_check CHECK ((protocol = ANY (ARRAY['sim'::text, 'modbus'::text, 's7'::text, 'opcua'::text]))),
    CONSTRAINT data_sources_status_check CHECK ((status = ANY (ARRAY['unknown'::text, 'ok'::text, 'error'::text])))
);
CREATE TABLE public.devices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    line_id uuid NOT NULL,
    name text NOT NULL,
    kind text,
    CONSTRAINT devices_kind_check CHECK ((kind = ANY (ARRAY['motor'::text, 'conveyor'::text, 'vessel'::text, 'valve'::text, 'pump'::text, 'mixer'::text, 'indicator'::text, 'other'::text])))
);
CREATE TABLE public.edge_capabilities (
    org_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    reported_at timestamp with time zone DEFAULT now() NOT NULL,
    cpu_cores integer,
    ram_mb bigint,
    device text,
    providers jsonb DEFAULT '[]'::jsonb NOT NULL,
    loaded jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT edge_capabilities_cpu_cores_check CHECK ((cpu_cores > 0)),
    CONSTRAINT edge_capabilities_device_check CHECK (((device IS NULL) OR (length(device) <= 80))),
    CONSTRAINT edge_capabilities_loaded_check CHECK ((jsonb_typeof(loaded) = 'array'::text)),
    CONSTRAINT edge_capabilities_providers_check CHECK ((jsonb_typeof(providers) = 'array'::text)),
    CONSTRAINT edge_capabilities_ram_mb_check CHECK ((ram_mb >= 0))
);
CREATE TABLE public.edge_enrollments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.edge_identities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    version integer NOT NULL,
    username text NOT NULL,
    fingerprint text,
    status text DEFAULT 'active'::text NOT NULL,
    secret_issued boolean DEFAULT true NOT NULL,
    grace_until timestamp with time zone,
    rotated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT edge_identities_status_check CHECK ((status = ANY (ARRAY['active'::text, 'grace'::text, 'disabled'::text, 'lost'::text])))
);
CREATE TABLE public.edge_logs (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    ts timestamp with time zone NOT NULL,
    level text NOT NULL,
    source text NOT NULL,
    msg text NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT edge_logs_level_check CHECK ((level = ANY (ARRAY['debug'::text, 'info'::text, 'warn'::text, 'error'::text]))),
    CONSTRAINT edge_logs_msg_check CHECK (((length(msg) >= 1) AND (length(msg) <= 2000))),
    CONSTRAINT edge_logs_source_check CHECK (((length(source) >= 1) AND (length(source) <= 80)))
);
CREATE TABLE public.edges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    name text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    mqtt_username text,
    credential_version integer DEFAULT 0 NOT NULL,
    credential_fingerprint text,
    last_hb_at timestamp with time zone,
    clock_ok boolean,
    adapter text,
    buffer_depth integer,
    buffer_dropped bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    config_version bigint DEFAULT 0 NOT NULL,
    config_applied bigint,
    config_error text,
    CONSTRAINT edges_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'disabled'::text])))
);
CREATE TABLE public.lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    name text NOT NULL,
    area_id uuid NOT NULL,
    kind text DEFAULT 'line'::text NOT NULL,
    CONSTRAINT lines_kind_check CHECK ((kind = ANY (ARRAY['line'::text, 'cell'::text, 'unit'::text])))
);
CREATE TABLE public.sites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    name text NOT NULL,
    code text NOT NULL,
    timezone text DEFAULT 'UTC'::text NOT NULL,
    control_enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    data_origin text DEFAULT 'production'::text NOT NULL,
    CONSTRAINT sites_code_check CHECK ((code ~ '^[a-z0-9][a-z0-9_-]{0,31}$'::text)),
    CONSTRAINT sites_data_origin_check CHECK ((data_origin = ANY (ARRAY['production'::text, 'demo'::text, 'simulated'::text, 'test'::text]))),
    CONSTRAINT sites_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);
CREATE TABLE public.tag_formulas (
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    expr text NOT NULL,
    inputs jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tag_formulas_expr_check CHECK (((length(expr) >= 1) AND (length(expr) <= 500))),
    CONSTRAINT tag_formulas_inputs_check CHECK ((jsonb_typeof(inputs) = 'object'::text))
);
CREATE TABLE public.tag_latest (
    tag_id uuid NOT NULL,
    org_id uuid NOT NULL,
    v jsonb NOT NULL,
    q text NOT NULL,
    ts timestamp with time zone NOT NULL,
    CONSTRAINT tag_latest_q_check CHECK ((q = ANY (ARRAY['good'::text, 'bad'::text, 'stale'::text, 'uncertain'::text])))
);
CREATE TABLE public.tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    edge_id uuid,
    device_id uuid,
    path text NOT NULL,
    name text NOT NULL,
    type text NOT NULL,
    unit text,
    writable boolean DEFAULT false NOT NULL,
    min_value double precision,
    max_value double precision,
    step_value double precision,
    enum_values jsonb,
    requires jsonb DEFAULT '[]'::jsonb NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    source_id uuid,
    address jsonb,
    scale double precision,
    offset_value double precision,
    deadband double precision,
    source text DEFAULT 'device'::text NOT NULL,
    CONSTRAINT tags_check CHECK (((min_value IS NULL) OR (max_value IS NULL) OR (min_value <= max_value))),
    CONSTRAINT tags_derived_shape CHECK (((source = 'device'::text) OR ((edge_id IS NULL) AND (source_id IS NULL) AND (NOT writable)))),
    CONSTRAINT tags_path_check CHECK ((path ~ '^[a-z0-9_]+(/[a-z0-9_]+){1,7}$'::text)),
    CONSTRAINT tags_source_check CHECK ((source = ANY (ARRAY['device'::text, 'derived'::text]))),
    CONSTRAINT tags_type_check CHECK ((type = ANY (ARRAY['bool'::text, 'number'::text])))
);

-- ── Sequences & Defaults ──
ALTER TABLE public.edge_logs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.edge_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.area_grants
    ADD CONSTRAINT area_grants_pkey PRIMARY KEY (org_id, user_id, area_id);
ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_org_id_site_id_code_key UNIQUE (org_id, site_id, code);
ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.data_sources
    ADD CONSTRAINT data_sources_org_id_edge_id_name_key UNIQUE (org_id, edge_id, name);
ALTER TABLE ONLY public.data_sources
    ADD CONSTRAINT data_sources_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.data_sources
    ADD CONSTRAINT data_sources_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.devices
    ADD CONSTRAINT devices_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.devices
    ADD CONSTRAINT devices_org_id_line_id_name_key UNIQUE (org_id, line_id, name);
ALTER TABLE ONLY public.devices
    ADD CONSTRAINT devices_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.edge_capabilities
    ADD CONSTRAINT edge_capabilities_pkey PRIMARY KEY (edge_id);
ALTER TABLE ONLY public.edge_enrollments
    ADD CONSTRAINT edge_enrollments_code_hash_key UNIQUE (code_hash);
ALTER TABLE ONLY public.edge_enrollments
    ADD CONSTRAINT edge_enrollments_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.edge_enrollments
    ADD CONSTRAINT edge_enrollments_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.edge_identities
    ADD CONSTRAINT edge_identities_org_id_edge_id_version_key UNIQUE (org_id, edge_id, version);
ALTER TABLE ONLY public.edge_identities
    ADD CONSTRAINT edge_identities_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.edge_identities
    ADD CONSTRAINT edge_identities_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.edge_identities
    ADD CONSTRAINT edge_identities_username_key UNIQUE (username);
ALTER TABLE ONLY public.edge_logs
    ADD CONSTRAINT edge_logs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.edges
    ADD CONSTRAINT edges_mqtt_username_key UNIQUE (mqtt_username);
ALTER TABLE ONLY public.edges
    ADD CONSTRAINT edges_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.edges
    ADD CONSTRAINT edges_org_id_site_id_id_key UNIQUE (org_id, site_id, id);
ALTER TABLE ONLY public.edges
    ADD CONSTRAINT edges_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.lines
    ADD CONSTRAINT lines_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.lines
    ADD CONSTRAINT lines_org_id_site_id_name_key UNIQUE (org_id, site_id, name);
ALTER TABLE ONLY public.lines
    ADD CONSTRAINT lines_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_org_id_code_key UNIQUE (org_id, code);
ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.tag_formulas
    ADD CONSTRAINT tag_formulas_org_id_tag_id_key UNIQUE (org_id, tag_id);
ALTER TABLE ONLY public.tag_formulas
    ADD CONSTRAINT tag_formulas_pkey PRIMARY KEY (tag_id);
ALTER TABLE ONLY public.tag_latest
    ADD CONSTRAINT tag_latest_pkey PRIMARY KEY (tag_id);
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_org_id_site_id_id_key UNIQUE (org_id, site_id, id);
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_org_id_site_id_path_key UNIQUE (org_id, site_id, path);
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);

-- ── Indexes ──
CREATE INDEX data_sources_edge ON public.data_sources USING btree (org_id, edge_id);
CREATE INDEX edge_enrollments_edge ON public.edge_enrollments USING btree (org_id, edge_id);
CREATE INDEX edge_identities_edge ON public.edge_identities USING btree (org_id, edge_id, version DESC);
CREATE INDEX edge_logs_edge_ts ON public.edge_logs USING btree (org_id, edge_id, ts DESC);
CREATE INDEX edge_logs_level ON public.edge_logs USING btree (org_id, level, ts DESC);
CREATE INDEX edge_logs_org_ts ON public.edge_logs USING btree (org_id, ts DESC);
CREATE INDEX lines_area ON public.lines USING btree (org_id, area_id);
CREATE INDEX tags_source ON public.tags USING btree (org_id, source_id) WHERE (source_id IS NOT NULL);

-- ── Functions ──
CREATE FUNCTION public.lines_default_area() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.area_id IS NULL THEN
    INSERT INTO areas (org_id, site_id, name, code)
    VALUES (NEW.org_id, NEW.site_id, 'General', 'default')
    ON CONFLICT (org_id, site_id, code) DO NOTHING;
    SELECT id INTO NEW.area_id FROM areas
     WHERE org_id = NEW.org_id AND site_id = NEW.site_id AND code = 'default';
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION public.wds_edge_cap_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  cap integer;
  n   integer;
BEGIN
  -- same serialization as the seat guard: count-then-insert is racy under
  -- READ COMMITTED without a per-org lock.
  PERFORM pg_advisory_xact_lock(hashtext('wds.plan_cap:' || NEW.org_id::text));
  -- BEFORE INSERT fires ahead of ON CONFLICT: an idempotent re-insert of an
  -- existing edge adds nothing, so it must not be refused at the cap.
  IF EXISTS (SELECT 1 FROM edges WHERE id = NEW.id) THEN
    RETURN NEW;
  END IF;
  cap := wds_plan_cap(NEW.org_id, 'max_edges');
  IF cap IS NULL THEN
    RETURN NEW;                       -- unlimited plan
  END IF;
  SELECT count(*) INTO n FROM edges
   WHERE org_id = NEW.org_id AND status <> 'disabled';
  IF n >= cap THEN
    RAISE EXCEPTION 'plan_limit:max_edges' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ── Triggers ──
CREATE TRIGGER edges_plan_cap BEFORE INSERT ON public.edges FOR EACH ROW EXECUTE FUNCTION public.wds_edge_cap_guard();
CREATE TRIGGER lines_default_area BEFORE INSERT ON public.lines FOR EACH ROW EXECUTE FUNCTION public.lines_default_area();
