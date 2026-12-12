-- ============================================================================
-- Revision 0006: 3D Plant Twin, Dashboards, Notebooks & Shift Handover
-- Layer: plant_twin_workspace | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.dashboards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    author_id uuid NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    shared boolean DEFAULT true NOT NULL,
    body jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dashboards_title_check CHECK (((length(title) >= 1) AND (length(title) <= 120)))
);
CREATE TABLE public.notebooks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    author_id uuid NOT NULL,
    title text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    shared boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notebooks_body_check CHECK ((length(body) <= 100000)),
    CONSTRAINT notebooks_title_check CHECK (((length(title) >= 1) AND (length(title) <= 120)))
);
CREATE TABLE public.plant_board_captures (
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    model_sha text NOT NULL,
    part_key text NOT NULL,
    w integer NOT NULL,
    h integer NOT NULL,
    view text NOT NULL,
    png bytea NOT NULL,
    box jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plant_board_captures_h_check CHECK (((h >= 1) AND (h <= 2048))),
    CONSTRAINT plant_board_captures_model_sha_check CHECK (((length(model_sha) >= 4) AND (length(model_sha) <= 64))),
    CONSTRAINT plant_board_captures_part_key_check CHECK (((length(part_key) >= 1) AND (length(part_key) <= 40))),
    CONSTRAINT plant_board_captures_png_check CHECK (((octet_length(png) >= 8) AND (octet_length(png) <= 524288))),
    CONSTRAINT plant_board_captures_view_check CHECK ((view = ANY (ARRAY['side'::text, 'front'::text]))),
    CONSTRAINT plant_board_captures_w_check CHECK (((w >= 1) AND (w <= 2048)))
);
CREATE TABLE public.plant_boards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    model_id uuid,
    model_sha text NOT NULL,
    version integer,
    status text NOT NULL,
    layout jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plant_boards_check CHECK (((status = 'draft'::text) = (version IS NULL))),
    CONSTRAINT plant_boards_layout_check CHECK (((jsonb_typeof(layout) = 'object'::text) AND (octet_length((layout)::text) <= 262144))),
    CONSTRAINT plant_boards_model_sha_check CHECK (((length(model_sha) >= 4) AND (length(model_sha) <= 64))),
    CONSTRAINT plant_boards_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text]))),
    CONSTRAINT plant_boards_version_check CHECK ((version >= 1))
);
CREATE TABLE public.plant_models (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    name text NOT NULL,
    filename text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 text NOT NULL,
    storage_key text NOT NULL,
    node_count integer NOT NULL,
    active boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plant_models_filename_check CHECK (((length(filename) >= 1) AND (length(filename) <= 255))),
    CONSTRAINT plant_models_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT plant_models_node_count_check CHECK ((node_count >= 0)),
    CONSTRAINT plant_models_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT plant_models_size_bytes_check CHECK ((size_bytes > 0))
);
CREATE TABLE public.plant_parts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    model_id uuid NOT NULL,
    label text NOT NULL,
    kind text NOT NULL,
    nodes integer[] NOT NULL,
    bindings jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    params jsonb DEFAULT '{}'::jsonb NOT NULL,
    device_id uuid,
    CONSTRAINT plant_parts_kind_check CHECK ((kind = ANY (ARRAY['motor'::text, 'conveyor'::text, 'vessel'::text, 'valve'::text, 'pump'::text, 'mixer'::text, 'indicator'::text, 'pipe'::text, 'slider'::text]))),
    CONSTRAINT plant_parts_label_check CHECK (((length(label) >= 1) AND (length(label) <= 120))),
    CONSTRAINT plant_parts_nodes_check CHECK (((cardinality(nodes) >= 1) AND (cardinality(nodes) <= 500))),
    CONSTRAINT plant_parts_params_small CHECK ((pg_column_size(params) <= 2048))
);
CREATE TABLE public.shift_handovers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    outgoing_by uuid NOT NULL,
    outgoing_name text NOT NULL,
    outgoing_at timestamp with time zone DEFAULT now() NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    snapshot jsonb NOT NULL,
    incoming_by uuid,
    incoming_name text,
    incoming_at timestamp with time zone,
    CONSTRAINT shift_handovers_check CHECK ((((incoming_by IS NULL) = (incoming_at IS NULL)) AND ((incoming_name IS NULL) = (incoming_at IS NULL)))),
    CONSTRAINT shift_handovers_check1 CHECK (((incoming_by IS NULL) OR (incoming_by <> outgoing_by))),
    CONSTRAINT shift_handovers_note_check CHECK ((length(note) <= 2000)),
    CONSTRAINT shift_handovers_snapshot_check CHECK (((jsonb_typeof(snapshot) = 'object'::text) AND (octet_length((snapshot)::text) <= 262144)))
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.dashboards
    ADD CONSTRAINT dashboards_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.dashboards
    ADD CONSTRAINT dashboards_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.notebooks
    ADD CONSTRAINT notebooks_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.plant_board_captures
    ADD CONSTRAINT plant_board_captures_pkey PRIMARY KEY (org_id, site_id, model_sha, part_key);
ALTER TABLE ONLY public.plant_boards
    ADD CONSTRAINT plant_boards_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.plant_boards
    ADD CONSTRAINT plant_boards_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.plant_models
    ADD CONSTRAINT plant_models_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.plant_models
    ADD CONSTRAINT plant_models_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.plant_parts
    ADD CONSTRAINT plant_parts_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.plant_parts
    ADD CONSTRAINT plant_parts_org_id_model_id_label_key UNIQUE (org_id, model_id, label);
ALTER TABLE ONLY public.plant_parts
    ADD CONSTRAINT plant_parts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.shift_handovers
    ADD CONSTRAINT shift_handovers_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.shift_handovers
    ADD CONSTRAINT shift_handovers_pkey PRIMARY KEY (id);

-- ── Indexes ──
CREATE INDEX dashboards_org ON public.dashboards USING btree (org_id, updated_at DESC);
CREATE INDEX notebooks_org ON public.notebooks USING btree (org_id, updated_at DESC);
CREATE UNIQUE INDEX plant_boards_one_draft ON public.plant_boards USING btree (org_id, site_id, model_sha) WHERE (status = 'draft'::text);
CREATE UNIQUE INDEX plant_boards_version ON public.plant_boards USING btree (org_id, site_id, model_sha, version) WHERE (status = 'published'::text);
CREATE UNIQUE INDEX plant_models_one_active ON public.plant_models USING btree (org_id, site_id) WHERE active;
CREATE INDEX plant_models_site ON public.plant_models USING btree (org_id, site_id, created_at DESC);
CREATE INDEX plant_parts_device ON public.plant_parts USING btree (org_id, device_id) WHERE (device_id IS NOT NULL);
CREATE INDEX plant_parts_model ON public.plant_parts USING btree (org_id, model_id, sort);
CREATE INDEX shift_handovers_site ON public.shift_handovers USING btree (org_id, site_id, outgoing_at DESC);

-- ── Functions ──
CREATE FUNCTION public.shift_handovers_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  outgoing_new jsonb;
  outgoing_old jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'shift handover is signed and immutable' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.incoming_at IS NOT NULL THEN
    RAISE EXCEPTION 'shift handover is signed and immutable' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  outgoing_new := to_jsonb(NEW) - 'incoming_by' - 'incoming_name' - 'incoming_at';
  outgoing_old := to_jsonb(OLD) - 'incoming_by' - 'incoming_name' - 'incoming_at';
  IF outgoing_new IS DISTINCT FROM outgoing_old THEN
    RAISE EXCEPTION 'shift handover is signed and immutable' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

-- ── Triggers ──
CREATE TRIGGER shift_handovers_guard BEFORE DELETE OR UPDATE ON public.shift_handovers FOR EACH ROW EXECUTE FUNCTION public.shift_handovers_guard();
