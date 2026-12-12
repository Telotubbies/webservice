-- ============================================================================
-- Revision 0003: Time-Series Historian, Declarative Partitioning & Lifecycle
-- Layer: historian_partitioning | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.archive_manifest (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    month date NOT NULL,
    path text NOT NULL,
    row_count bigint NOT NULL,
    sha256 text NOT NULL,
    verified_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT archive_manifest_sha256_check CHECK ((length(sha256) = 64))
);
CREATE TABLE public.retention_policy (
    data_class text NOT NULL,
    default_days integer NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    CONSTRAINT retention_policy_default_days_check CHECK ((default_days >= 1))
);
CREATE TABLE public.tag_history (
    tag_id uuid NOT NULL,
    ts timestamp with time zone NOT NULL,
    org_id uuid NOT NULL,
    v jsonb NOT NULL,
    q text NOT NULL,
    vn double precision,
    CONSTRAINT tag_history_q_check1 CHECK ((q = ANY (ARRAY['good'::text, 'bad'::text, 'stale'::text, 'uncertain'::text])))
)
PARTITION BY RANGE (ts);
CREATE TABLE public.tag_history_default PARTITION OF public.tag_history DEFAULT;
CREATE TABLE public.tag_rollup_1h (
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    bucket timestamp with time zone NOT NULL,
    mn double precision,
    mx double precision,
    sm double precision,
    nn integer DEFAULT 0 NOT NULL,
    n integer NOT NULL,
    lv double precision,
    lts timestamp with time zone,
    n_bad integer DEFAULT 0 NOT NULL
);
CREATE TABLE public.tag_rollup_1m (
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    bucket timestamp with time zone NOT NULL,
    mn double precision,
    mx double precision,
    sm double precision,
    nn integer DEFAULT 0 NOT NULL,
    n integer NOT NULL,
    lv double precision,
    lts timestamp with time zone,
    n_bad integer DEFAULT 0 NOT NULL
);
CREATE TABLE public.usage_daily (
    org_id uuid NOT NULL,
    day date NOT NULL,
    metric text NOT NULL,
    value double precision NOT NULL,
    CONSTRAINT usage_daily_metric_check CHECK (((length(metric) >= 1) AND (length(metric) <= 60))),
    CONSTRAINT usage_daily_value_check CHECK ((value >= (0)::double precision))
);

-- ── Sequences & Defaults ──
ALTER TABLE public.archive_manifest ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.archive_manifest_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.archive_manifest
    ADD CONSTRAINT archive_manifest_org_id_month_key UNIQUE (org_id, month);
ALTER TABLE ONLY public.archive_manifest
    ADD CONSTRAINT archive_manifest_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.retention_policy
    ADD CONSTRAINT retention_policy_pkey PRIMARY KEY (data_class);
ALTER TABLE public.tag_history
    ADD CONSTRAINT tag_history_pkey PRIMARY KEY (tag_id, ts);
ALTER TABLE ONLY public.tag_rollup_1h
    ADD CONSTRAINT tag_rollup_1h_pkey PRIMARY KEY (tag_id, bucket);
ALTER TABLE ONLY public.tag_rollup_1m
    ADD CONSTRAINT tag_rollup_1m_pkey PRIMARY KEY (tag_id, bucket);
ALTER TABLE ONLY public.usage_daily
    ADD CONSTRAINT usage_daily_pkey PRIMARY KEY (org_id, day, metric);

-- ── Indexes ──
CREATE INDEX tag_history_ts_brin ON public.tag_history USING brin (ts);
CREATE INDEX tag_rollup_1h_bucket ON public.tag_rollup_1h USING btree (bucket);
CREATE INDEX tag_rollup_1m_bucket ON public.tag_rollup_1m USING btree (bucket);

-- ── Functions ──
CREATE FUNCTION public.wds_history_drop_before(p_cutoff timestamp with time zone) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  r       record;
  dropped integer := 0;
BEGIN
  FOR r IN
    SELECT c.relname AS nm,
           to_date(substring(c.relname FROM 'y(\d{4}m\d{2})$'), 'YYYY"m"MM') AS m
      FROM pg_inherits i
      JOIN pg_class c ON c.oid = i.inhrelid
     WHERE i.inhparent = 'public.tag_history'::regclass
       AND c.relname ~ '^tag_history_y\d{4}m\d{2}$'
  LOOP
    IF ((r.m + interval '1 month')::timestamp AT TIME ZONE 'UTC') <= p_cutoff THEN
      EXECUTE format('DROP TABLE %I', r.nm);
      dropped := dropped + 1;
    END IF;
  END LOOP;
  RETURN dropped;
END $_$;
CREATE FUNCTION public.wds_history_ensure_partitions(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  d    date := date_trunc('month', p_from)::date;
  made integer := 0;
  nm   text;
  lo   timestamptz;
  hi   timestamptz;
BEGIN
  IF p_to - p_from > 3700 THEN
    RAISE EXCEPTION 'partition range too large';
  END IF;
  WHILE d <= p_to LOOP
    nm := format('tag_history_y%sm%s', to_char(d, 'YYYY'), to_char(d, 'MM'));
    IF to_regclass(format('public.%I', nm)) IS NULL THEN
      lo := d::timestamp AT TIME ZONE 'UTC';
      hi := (d + interval '1 month')::timestamp AT TIME ZONE 'UTC';
      -- Rows that already fell into the default partition would make the new
      -- partition's constraint check fail, so lift them out first and put them
      -- back into the child. Written to the child, not the parent: the child
      -- has no RLS (the owner has no tenant context) and its inherited FK is
      -- still enforced by the RI triggers. The lock keeps ingest from adding
      -- more to the default partition meanwhile.
      LOCK TABLE tag_history_default IN SHARE ROW EXCLUSIVE MODE;
      DROP TABLE IF EXISTS _hist_moved;
      CREATE TEMP TABLE _hist_moved ON COMMIT DROP AS
        WITH m AS (DELETE FROM tag_history_default
                    WHERE ts >= lo AND ts < hi RETURNING *)
        SELECT * FROM m;
      EXECUTE format('CREATE TABLE %I PARTITION OF tag_history'
                     ' FOR VALUES FROM (%L) TO (%L)', nm, lo, hi);
      EXECUTE format('INSERT INTO %I SELECT * FROM _hist_moved', nm);
      made := made + 1;
    END IF;
    d := (d + interval '1 month')::date;
  END LOOP;
  RETURN made;
END $$;

-- ── Reference Seed Data & Partitions ──
INSERT INTO retention_policy(data_class, default_days) VALUES
  ('alarms_cleared', 365), ('downtimes', 730), ('vision_events', 90), ('edge_logs', 30),
  ('outbox_sent', 30), ('org_exports_expired', 7);
SELECT public.wds_history_ensure_partitions(now()::date, (now() + interval '3 months')::date);
