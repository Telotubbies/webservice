-- ============================================================================
-- Revision 0007: Manufacturing Operations, OEE, Shifts & Reporting
-- Layer: production_oee | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.downtime_reasons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    parent_id uuid,
    code text NOT NULL,
    name_th text NOT NULL,
    name_en text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT downtime_reasons_code_check CHECK ((code ~ '^[a-z0-9][a-z0-9_-]{0,39}$'::text)),
    CONSTRAINT downtime_reasons_name_en_check CHECK (((length(name_en) >= 1) AND (length(name_en) <= 120))),
    CONSTRAINT downtime_reasons_name_th_check CHECK (((length(name_th) >= 1) AND (length(name_th) <= 120)))
);
CREATE TABLE public.downtimes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    rule_id uuid,
    description text DEFAULT ''::text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone,
    recurring boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'window'::text NOT NULL,
    site_id uuid,
    device_id uuid,
    state text,
    needs_reason boolean DEFAULT false NOT NULL,
    reason_id uuid,
    note text,
    classified_by uuid,
    classified_at timestamp with time zone,
    CONSTRAINT downtimes_check CHECK ((ends_at > starts_at)),
    CONSTRAINT downtimes_check1 CHECK (((NOT recurring) OR ((ends_at - starts_at) <= '7 days'::interval))),
    CONSTRAINT downtimes_description_check CHECK ((length(description) <= 500)),
    CONSTRAINT downtimes_kind_check CHECK ((kind = ANY (ARRAY['window'::text, 'stop'::text]))),
    CONSTRAINT downtimes_note_check CHECK (((note IS NULL) OR (length(note) <= 500))),
    CONSTRAINT downtimes_state_check CHECK (((state IS NULL) OR (state = ANY (ARRAY['idle'::text, 'stopped'::text, 'fault'::text]))))
);
CREATE TABLE public.hour_summary (
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    device_id uuid NOT NULL,
    hour_start timestamp with time zone NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    qty_total numeric,
    qty_good numeric,
    qty_scrap numeric,
    run_s integer,
    stop_s integer,
    coverage_pct real,
    data_origin text DEFAULT 'production'::text NOT NULL,
    closed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.machine_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    device_id uuid NOT NULL,
    product text NOT NULL,
    ideal_cycle_s double precision NOT NULL,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT machine_products_ideal_cycle_s_check CHECK (((ideal_cycle_s > (0)::double precision) AND (ideal_cycle_s <= (86400)::double precision))),
    CONSTRAINT machine_products_product_check CHECK (((length(product) >= 1) AND (length(product) <= 80)))
);
CREATE TABLE public.machine_state_map (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    device_id uuid NOT NULL,
    state_tag_id uuid NOT NULL,
    count_tag_id uuid,
    reject_tag_id uuid,
    states jsonb DEFAULT '{}'::jsonb NOT NULL,
    stop_threshold_s integer DEFAULT 300 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT machine_state_map_states_check CHECK ((jsonb_typeof(states) = 'object'::text)),
    CONSTRAINT machine_state_map_stop_threshold_s_check CHECK (((stop_threshold_s >= 30) AND (stop_threshold_s <= 86400)))
);
CREATE TABLE public.nonworking_days (
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    day date NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    CONSTRAINT nonworking_days_reason_check CHECK ((length(reason) <= 200))
);
CREATE TABLE public.report_schedules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid,
    template text NOT NULL,
    to_addrs jsonb DEFAULT '[]'::jsonb NOT NULL,
    send_time time without time zone DEFAULT '07:00:00'::time without time zone NOT NULL,
    send_day smallint,
    enabled boolean DEFAULT true NOT NULL,
    last_run_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT report_schedules_check CHECK (((template <> 'weekly_oee'::text) OR ((send_day >= 1) AND (send_day <= 7)))),
    CONSTRAINT report_schedules_check1 CHECK (((template <> 'monthly_alarms'::text) OR ((send_day >= 1) AND (send_day <= 28)))),
    CONSTRAINT report_schedules_send_day_check CHECK (((send_day >= 1) AND (send_day <= 31))),
    CONSTRAINT report_schedules_template_check CHECK ((template = ANY (ARRAY['shift'::text, 'daily'::text, 'weekly_oee'::text, 'monthly_alarms'::text]))),
    CONSTRAINT report_schedules_to_addrs_check CHECK (((jsonb_typeof(to_addrs) = 'array'::text) AND ((jsonb_array_length(to_addrs) >= 1) AND (jsonb_array_length(to_addrs) <= 20))))
);
CREATE TABLE public.shift_summary (
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    device_id uuid NOT NULL,
    shift_name text NOT NULL,
    shift_date date NOT NULL,
    from_ts timestamp with time zone NOT NULL,
    to_ts timestamp with time zone NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    qty_total numeric,
    qty_good numeric,
    qty_scrap numeric,
    run_s integer,
    stop_s integer,
    coverage_pct real,
    work_order_id uuid,
    data_origin text DEFAULT 'production'::text NOT NULL,
    closed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.shifts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    name text NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    days_of_week smallint[] DEFAULT '{}'::smallint[] NOT NULL,
    breaks jsonb DEFAULT '[]'::jsonb NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT shifts_breaks_check CHECK ((jsonb_typeof(breaks) = 'array'::text)),
    CONSTRAINT shifts_breaks_check1 CHECK ((jsonb_array_length(breaks) <= 16)),
    CONSTRAINT shifts_check CHECK ((start_time <> end_time)),
    CONSTRAINT shifts_days_of_week_check CHECK ((days_of_week <@ '{1,2,3,4,5,6,7}'::smallint[])),
    CONSTRAINT shifts_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80)))
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.downtime_reasons
    ADD CONSTRAINT downtime_reasons_org_id_code_key UNIQUE (org_id, code);
ALTER TABLE ONLY public.downtime_reasons
    ADD CONSTRAINT downtime_reasons_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.downtime_reasons
    ADD CONSTRAINT downtime_reasons_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.downtimes
    ADD CONSTRAINT downtimes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.hour_summary
    ADD CONSTRAINT hour_summary_pkey PRIMARY KEY (org_id, device_id, hour_start, version);
ALTER TABLE ONLY public.machine_products
    ADD CONSTRAINT machine_products_org_id_device_id_product_key UNIQUE (org_id, device_id, product);
ALTER TABLE ONLY public.machine_products
    ADD CONSTRAINT machine_products_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.machine_products
    ADD CONSTRAINT machine_products_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_device_id_key UNIQUE (org_id, device_id);
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.nonworking_days
    ADD CONSTRAINT nonworking_days_pkey PRIMARY KEY (site_id, day);
ALTER TABLE ONLY public.report_schedules
    ADD CONSTRAINT report_schedules_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.report_schedules
    ADD CONSTRAINT report_schedules_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.shift_summary
    ADD CONSTRAINT shift_summary_pkey PRIMARY KEY (org_id, device_id, shift_name, shift_date, version);
ALTER TABLE ONLY public.shifts
    ADD CONSTRAINT shifts_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.shifts
    ADD CONSTRAINT shifts_org_id_site_id_name_key UNIQUE (org_id, site_id, name);
ALTER TABLE ONLY public.shifts
    ADD CONSTRAINT shifts_pkey PRIMARY KEY (id);

-- ── Indexes ──
CREATE UNIQUE INDEX downtimes_open_stops ON public.downtimes USING btree (org_id, device_id) WHERE ((kind = 'stop'::text) AND (ends_at IS NULL));
CREATE INDEX downtimes_org ON public.downtimes USING btree (org_id, ends_at DESC);
CREATE INDEX downtimes_reason ON public.downtimes USING btree (org_id, reason_id, starts_at DESC) WHERE (kind = 'stop'::text);
CREATE INDEX machine_products_dev ON public.machine_products USING btree (org_id, device_id);
CREATE INDEX machine_state_map_site ON public.machine_state_map USING btree (org_id, site_id);
CREATE INDEX nonworking_days_org ON public.nonworking_days USING btree (org_id, day);
CREATE INDEX shifts_site ON public.shifts USING btree (org_id, site_id) WHERE enabled;
