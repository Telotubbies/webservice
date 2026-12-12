-- ============================================================================
-- Revision 0005: Edge Computer Vision, Model Registry & AI Actuation
-- Layer: vision_ai | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.camera_models (
    org_id uuid NOT NULL,
    camera_id uuid NOT NULL,
    model_version_id uuid NOT NULL,
    class_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    placement text DEFAULT 'auto'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT camera_models_placement_check CHECK ((placement = ANY (ARRAY['auto'::text, 'edge'::text, 'cloud'::text])))
);
CREATE TABLE public.cameras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    rtsp_url_enc bytea,
    video_id uuid,
    fps_sample real DEFAULT 5 NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    status text DEFAULT 'unknown'::text NOT NULL,
    status_detail text,
    status_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    material jsonb,
    CONSTRAINT cameras_check CHECK (((kind = 'rtsp'::text) = (rtsp_url_enc IS NOT NULL))),
    CONSTRAINT cameras_check1 CHECK (((kind = 'upload'::text) = (video_id IS NOT NULL))),
    CONSTRAINT cameras_fps_sample_check CHECK (((fps_sample >= (0.5)::double precision) AND (fps_sample <= (15)::double precision))),
    CONSTRAINT cameras_kind_check CHECK ((kind = ANY (ARRAY['rtsp'::text, 'upload'::text]))),
    CONSTRAINT cameras_material_small CHECK (((material IS NULL) OR (pg_column_size(material) <= 8192))),
    CONSTRAINT cameras_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT cameras_status_check CHECK ((status = ANY (ARRAY['unknown'::text, 'ok'::text, 'error'::text])))
);
CREATE TABLE public.class_presets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    model_id uuid NOT NULL,
    name text NOT NULL,
    class_config jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT class_presets_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);
CREATE TABLE public.datasets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    name text NOT NULL,
    tag_ids uuid[] NOT NULL,
    from_ts timestamp with time zone NOT NULL,
    to_ts timestamp with time zone NOT NULL,
    bucket_s integer NOT NULL,
    train_pct integer DEFAULT 70 NOT NULL,
    val_pct integer DEFAULT 15 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT datasets_bucket_s_check CHECK (((bucket_s >= 1) AND (bucket_s <= 86400))),
    CONSTRAINT datasets_check CHECK ((from_ts < to_ts)),
    CONSTRAINT datasets_check1 CHECK (((train_pct + val_pct) < 100)),
    CONSTRAINT datasets_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT datasets_tag_ids_check CHECK (((cardinality(tag_ids) >= 1) AND (cardinality(tag_ids) <= 50))),
    CONSTRAINT datasets_train_pct_check CHECK (((train_pct >= 1) AND (train_pct <= 98))),
    CONSTRAINT datasets_val_pct_check CHECK (((val_pct >= 0) AND (val_pct <= 98)))
);
CREATE TABLE public.decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    subject text NOT NULL,
    option_key text NOT NULL,
    reason text NOT NULL,
    snapshot jsonb NOT NULL,
    decided_by uuid,
    decided_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT decisions_option_key_check CHECK ((option_key = ANY (ARRAY['refill_now'::text, 'refill_later'::text, 'switch_source'::text]))),
    CONSTRAINT decisions_reason_check CHECK (((length(btrim(reason)) >= 3) AND (length(btrim(reason)) <= 500))),
    CONSTRAINT decisions_snapshot_check CHECK (((jsonb_typeof(snapshot) = 'object'::text) AND (octet_length((snapshot)::text) <= 32768))),
    CONSTRAINT decisions_subject_check CHECK (((length(subject) >= 1) AND (length(subject) <= 200)))
);
CREATE TABLE public.inference_usage (
    org_id uuid NOT NULL,
    day date NOT NULL,
    placement text NOT NULL,
    frames bigint DEFAULT 0 NOT NULL,
    gpu_seconds double precision DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inference_usage_frames_check CHECK ((frames >= 0)),
    CONSTRAINT inference_usage_gpu_seconds_check CHECK ((gpu_seconds >= (0)::double precision)),
    CONSTRAINT inference_usage_placement_check CHECK ((placement = ANY (ARRAY['edge'::text, 'cloud'::text])))
);
CREATE TABLE public.model_artifacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    version_id uuid NOT NULL,
    kind text NOT NULL,
    sha256 text NOT NULL,
    source_sha256 text,
    scan_result text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT model_artifacts_kind_check CHECK ((kind = ANY (ARRAY['pt'::text, 'onnx'::text]))),
    CONSTRAINT model_artifacts_scan_result_check CHECK ((scan_result = ANY (ARRAY['clean'::text, 'rescanned_clean'::text, 'refused'::text]))),
    CONSTRAINT model_artifacts_sha256_check CHECK ((length(sha256) = 64)),
    CONSTRAINT model_artifacts_source_sha256_check CHECK (((source_sha256 IS NULL) OR (length(source_sha256) = 64)))
);
CREATE TABLE public.site_ai_arming (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    armed_by uuid NOT NULL,
    armed_at timestamp with time zone DEFAULT now() NOT NULL,
    evidence_ref text NOT NULL,
    revoked_at timestamp with time zone,
    revoked_by uuid,
    CONSTRAINT site_ai_arming_evidence_ref_check CHECK (((length(evidence_ref) >= 3) AND (length(evidence_ref) <= 500)))
);
CREATE TABLE public.videos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    filename text NOT NULL,
    content_type text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 text NOT NULL,
    storage_key text NOT NULL,
    uploaded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT videos_content_type_check CHECK ((content_type = ANY (ARRAY['video/mp4'::text, 'video/webm'::text]))),
    CONSTRAINT videos_filename_check CHECK (((length(filename) >= 1) AND (length(filename) <= 255))),
    CONSTRAINT videos_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT videos_size_bytes_check CHECK ((size_bytes > 0))
);
CREATE TABLE public.vision_event_reviews (
    event_id uuid NOT NULL,
    org_id uuid NOT NULL,
    verdict text NOT NULL,
    corrected_class_id integer,
    reviewed_by uuid,
    reviewed_at timestamp with time zone DEFAULT now() NOT NULL,
    true_material text,
    CONSTRAINT vision_event_reviews_corrected_class_id_check CHECK (((corrected_class_id IS NULL) OR (corrected_class_id >= 0))),
    CONSTRAINT vision_event_reviews_true_material_check CHECK (((true_material IS NULL) OR (true_material = ANY (ARRAY['gravel'::text, 'sand'::text, 'no-material'::text])))),
    CONSTRAINT vision_event_reviews_verdict_check CHECK ((verdict = ANY (ARRAY['correct'::text, 'wrong'::text])))
);
CREATE TABLE public.vision_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    camera_id uuid NOT NULL,
    rule_id uuid,
    kind text NOT NULL,
    class_id integer,
    score real,
    bbox jsonb,
    model_version_id uuid,
    thumb bytea,
    severity text,
    blocked_reason text,
    detail jsonb,
    fired_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vision_events_blocked_reason_check CHECK (((blocked_reason IS NULL) OR (length(blocked_reason) <= 200))),
    CONSTRAINT vision_events_class_id_check CHECK (((class_id IS NULL) OR (class_id >= 0))),
    CONSTRAINT vision_events_kind_check CHECK ((kind = ANY (ARRAY['rule_fire'::text, 'blocked'::text, 'dry_run'::text, 'alert_object'::text, 'material'::text]))),
    CONSTRAINT vision_events_score_check CHECK (((score IS NULL) OR ((score >= (0)::double precision) AND (score <= (1)::double precision)))),
    CONSTRAINT vision_events_severity_check CHECK (((severity IS NULL) OR (severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text])))),
    CONSTRAINT vision_events_thumb_check CHECK (((thumb IS NULL) OR (octet_length(thumb) <= 131072)))
);
CREATE TABLE public.vision_metrics (
    org_id uuid NOT NULL,
    camera_id uuid NOT NULL,
    ts timestamp with time zone DEFAULT now() NOT NULL,
    fps real,
    latency_ms real,
    infer_n integer,
    det_n integer,
    gate text,
    sand_frac real,
    coverage real,
    CONSTRAINT vision_metrics_coverage_check CHECK (((coverage IS NULL) OR ((coverage >= (0)::double precision) AND (coverage <= (1)::double precision)))),
    CONSTRAINT vision_metrics_det_n_check CHECK (((det_n IS NULL) OR (det_n >= 0))),
    CONSTRAINT vision_metrics_fps_check CHECK (((fps IS NULL) OR (fps >= (0)::double precision))),
    CONSTRAINT vision_metrics_gate_check CHECK (((gate IS NULL) OR (gate = ANY (ARRAY['empty'::text, 'present'::text])))),
    CONSTRAINT vision_metrics_infer_n_check CHECK (((infer_n IS NULL) OR (infer_n >= 0))),
    CONSTRAINT vision_metrics_latency_ms_check CHECK (((latency_ms IS NULL) OR (latency_ms >= (0)::double precision))),
    CONSTRAINT vision_metrics_sand_frac_check CHECK (((sand_frac IS NULL) OR ((sand_frac >= (0)::double precision) AND (sand_frac <= (1)::double precision))))
);
CREATE TABLE public.vision_model_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    model_id uuid NOT NULL,
    version integer NOT NULL,
    status text NOT NULL,
    source_format text NOT NULL,
    artifact_key text,
    sha256 text,
    size_bytes bigint,
    imgsz integer,
    stride integer,
    classes jsonb,
    ultralytics_version text,
    opset integer,
    notes text,
    failure_reason text,
    license_attested_by uuid,
    license_attested_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    class_count integer,
    CONSTRAINT vision_model_versions_check CHECK (((status <> 'active'::text) OR (license_attested_at IS NOT NULL))),
    CONSTRAINT vision_model_versions_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT vision_model_versions_source_format_check CHECK ((source_format = ANY (ARRAY['onnx'::text, 'pt'::text]))),
    CONSTRAINT vision_model_versions_status_check CHECK ((status = ANY (ARRAY['processing'::text, 'draft'::text, 'active'::text, 'archived'::text, 'failed'::text]))),
    CONSTRAINT vision_model_versions_version_check CHECK ((version >= 1))
);
CREATE TABLE public.vision_models (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    name text NOT NULL,
    task text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'file'::text NOT NULL,
    gate_min_accuracy double precision,
    gate_min_samples integer,
    CONSTRAINT vision_models_gate_min_accuracy_check CHECK (((gate_min_accuracy IS NULL) OR ((gate_min_accuracy >= (0)::double precision) AND (gate_min_accuracy <= (1)::double precision)))),
    CONSTRAINT vision_models_gate_min_samples_check CHECK (((gate_min_samples IS NULL) OR ((gate_min_samples >= 1) AND (gate_min_samples <= 100000)))),
    CONSTRAINT vision_models_kind_check CHECK ((kind = ANY (ARRAY['file'::text, 'external'::text]))),
    CONSTRAINT vision_models_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT vision_models_task_check CHECK ((task = ANY (ARRAY['detect'::text, 'segment'::text])))
);
CREATE TABLE public.vision_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    camera_id uuid NOT NULL,
    model_version_id uuid,
    name text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    dry_run boolean DEFAULT true NOT NULL,
    allow_cloud_write boolean DEFAULT false NOT NULL,
    conditions jsonb DEFAULT '{}'::jsonb NOT NULL,
    actions jsonb DEFAULT '[]'::jsonb NOT NULL,
    offline_write_window_s integer,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vision_rules_actions_check CHECK ((jsonb_typeof(actions) = 'array'::text)),
    CONSTRAINT vision_rules_conditions_check CHECK ((jsonb_typeof(conditions) = 'object'::text)),
    CONSTRAINT vision_rules_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT vision_rules_offline_write_window_s_check CHECK (((offline_write_window_s IS NULL) OR ((offline_write_window_s >= 0) AND (offline_write_window_s <= 86400))))
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.camera_models
    ADD CONSTRAINT camera_models_pkey PRIMARY KEY (camera_id);
ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_org_id_edge_id_name_key UNIQUE (org_id, edge_id, name);
ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.class_presets
    ADD CONSTRAINT class_presets_org_id_model_id_name_key UNIQUE (org_id, model_id, name);
ALTER TABLE ONLY public.class_presets
    ADD CONSTRAINT class_presets_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.datasets
    ADD CONSTRAINT datasets_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.datasets
    ADD CONSTRAINT datasets_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.decisions
    ADD CONSTRAINT decisions_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.decisions
    ADD CONSTRAINT decisions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.inference_usage
    ADD CONSTRAINT inference_usage_pkey PRIMARY KEY (org_id, day, placement);
ALTER TABLE ONLY public.model_artifacts
    ADD CONSTRAINT model_artifacts_org_id_version_id_kind_key UNIQUE (org_id, version_id, kind);
ALTER TABLE ONLY public.model_artifacts
    ADD CONSTRAINT model_artifacts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.site_ai_arming
    ADD CONSTRAINT site_ai_arming_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.site_ai_arming
    ADD CONSTRAINT site_ai_arming_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.videos
    ADD CONSTRAINT videos_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.videos
    ADD CONSTRAINT videos_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.vision_event_reviews
    ADD CONSTRAINT vision_event_reviews_org_id_event_id_key UNIQUE (org_id, event_id);
ALTER TABLE ONLY public.vision_event_reviews
    ADD CONSTRAINT vision_event_reviews_pkey PRIMARY KEY (event_id);
ALTER TABLE ONLY public.vision_events
    ADD CONSTRAINT vision_events_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.vision_events
    ADD CONSTRAINT vision_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.vision_metrics
    ADD CONSTRAINT vision_metrics_pkey PRIMARY KEY (org_id, camera_id, ts);
ALTER TABLE ONLY public.vision_model_versions
    ADD CONSTRAINT vision_model_versions_model_id_version_key UNIQUE (model_id, version);
ALTER TABLE ONLY public.vision_model_versions
    ADD CONSTRAINT vision_model_versions_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.vision_model_versions
    ADD CONSTRAINT vision_model_versions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.vision_models
    ADD CONSTRAINT vision_models_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.vision_models
    ADD CONSTRAINT vision_models_org_id_name_key UNIQUE (org_id, name);
ALTER TABLE ONLY public.vision_models
    ADD CONSTRAINT vision_models_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.vision_rules
    ADD CONSTRAINT vision_rules_org_id_camera_id_name_key UNIQUE (org_id, camera_id, name);
ALTER TABLE ONLY public.vision_rules
    ADD CONSTRAINT vision_rules_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.vision_rules
    ADD CONSTRAINT vision_rules_pkey PRIMARY KEY (id);

-- ── Indexes ──
CREATE INDEX camera_models_version ON public.camera_models USING btree (org_id, model_version_id);
CREATE INDEX cameras_edge ON public.cameras USING btree (org_id, edge_id);
CREATE INDEX decisions_site_time ON public.decisions USING btree (org_id, site_id, decided_at DESC);
CREATE UNIQUE INDEX site_ai_arming_one_active ON public.site_ai_arming USING btree (org_id, site_id) WHERE (revoked_at IS NULL);
CREATE INDEX vision_event_reviews_org ON public.vision_event_reviews USING btree (org_id, verdict);
CREATE INDEX vision_events_camera_time ON public.vision_events USING btree (org_id, camera_id, fired_at DESC);
CREATE UNIQUE INDEX vision_events_dedup ON public.vision_events USING btree (org_id, camera_id, rule_id, fired_at);
CREATE INDEX vision_events_material_time ON public.vision_events USING btree (org_id, fired_at DESC) WHERE (kind = 'material'::text);
CREATE INDEX vision_events_org_time ON public.vision_events USING btree (org_id, fired_at DESC);
CREATE INDEX vision_events_rule ON public.vision_events USING btree (org_id, rule_id);
CREATE INDEX vision_metrics_time ON public.vision_metrics USING btree (org_id, ts DESC);
CREATE INDEX vision_model_versions_model ON public.vision_model_versions USING btree (org_id, model_id);
CREATE INDEX vision_rules_camera ON public.vision_rules USING btree (org_id, camera_id);
