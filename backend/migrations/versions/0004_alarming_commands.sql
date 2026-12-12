-- ============================================================================
-- Revision 0004: ISA-18.2 Alarming, Escalations, Insights & Guarded Commands
-- Layer: alarming_commands | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Tables ──
CREATE TABLE public.ack_tokens (
    jti uuid NOT NULL,
    org_id uuid NOT NULL,
    alarm_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    used_by uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.alarm_events (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    alarm_id uuid NOT NULL,
    kind text NOT NULL,
    author text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT alarm_events_author_check CHECK (((length(author) >= 1) AND (length(author) <= 200))),
    CONSTRAINT alarm_events_body_check CHECK ((length(body) <= 2000)),
    CONSTRAINT alarm_events_kind_check CHECK ((kind = ANY (ARRAY['comment'::text, 'assign'::text, 'shelve'::text, 'unshelve'::text, 'ack'::text])))
);
CREATE TABLE public.alarm_notify_state (
    org_id uuid NOT NULL,
    episode text NOT NULL,
    channel_id uuid NOT NULL,
    kind text NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT alarm_notify_state_episode_check CHECK (((length(episode) >= 1) AND (length(episode) <= 200))),
    CONSTRAINT alarm_notify_state_kind_check CHECK ((kind = ANY (ARRAY['raised'::text, 'cleared'::text, 'vision'::text])))
);
CREATE TABLE public.alarm_rule_approvals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    rule_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    decision text,
    decided_by uuid,
    decided_at timestamp with time zone,
    reason text,
    CONSTRAINT alarm_rule_approvals_check CHECK (((decision IS NULL) = (decided_by IS NULL))),
    CONSTRAINT alarm_rule_approvals_check1 CHECK (((decided_by IS NULL) OR (decided_by <> requested_by))),
    CONSTRAINT alarm_rule_approvals_decision_check CHECK ((decision = ANY (ARRAY['approved'::text, 'rejected'::text]))),
    CONSTRAINT alarm_rule_approvals_reason_check CHECK (((reason IS NULL) OR (length(reason) <= 500)))
);
CREATE TABLE public.alarm_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    threshold double precision,
    stale_s integer,
    deadband double precision DEFAULT 0 NOT NULL,
    severity text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    window_s integer,
    notify_channel_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    notify_team_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    notify_oncall_team uuid,
    notify_min_severity text DEFAULT 'info'::text NOT NULL,
    notify_on_clear boolean DEFAULT false NOT NULL,
    approval text DEFAULT 'approved'::text NOT NULL,
    CONSTRAINT alarm_rules_approval_check CHECK ((approval = ANY (ARRAY['approved'::text, 'pending'::text, 'rejected'::text]))),
    CONSTRAINT alarm_rules_deadband_check CHECK ((deadband >= (0)::double precision)),
    CONSTRAINT alarm_rules_kind_check CHECK ((kind = ANY (ARRAY['hi'::text, 'hihi'::text, 'lo'::text, 'lolo'::text, 'stale'::text, 'roc'::text, 'anomaly'::text, 'forecast'::text]))),
    CONSTRAINT alarm_rules_notify_min_severity_check CHECK ((notify_min_severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text]))),
    CONSTRAINT alarm_rules_severity_check CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text]))),
    CONSTRAINT alarm_rules_shape_check CHECK ((((kind = 'stale'::text) AND (stale_s IS NOT NULL)) OR ((kind = ANY (ARRAY['roc'::text, 'anomaly'::text, 'forecast'::text])) AND (threshold IS NOT NULL) AND (window_s IS NOT NULL)) OR ((kind = ANY (ARRAY['hi'::text, 'hihi'::text, 'lo'::text, 'lolo'::text])) AND (threshold IS NOT NULL)))),
    CONSTRAINT alarm_rules_stale_s_check CHECK (((stale_s IS NULL) OR ((stale_s >= 5) AND (stale_s <= 86400)))),
    CONSTRAINT alarm_rules_window_s_check CHECK (((window_s IS NULL) OR ((window_s >= 30) AND (window_s <= 86400))))
);
CREATE TABLE public.alarms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    rule_id uuid,
    severity text NOT NULL,
    state text NOT NULL,
    raised_at timestamp with time zone NOT NULL,
    acked_at timestamp with time zone,
    acked_by uuid,
    cleared_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    esc_level integer DEFAULT 0 NOT NULL,
    esc_level_at timestamp with time zone,
    shelved_until timestamp with time zone,
    assigned_to uuid,
    late boolean DEFAULT false NOT NULL,
    rule_name text,
    shelved_at timestamp with time zone,
    shelved_by uuid,
    shelve_reason text,
    CONSTRAINT alarms_severity_check CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text]))),
    CONSTRAINT alarms_state_check CHECK ((state = ANY (ARRAY['active'::text, 'acked'::text, 'rtn_unack'::text, 'cleared'::text])))
);
CREATE TABLE public.command_events (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    command_id uuid NOT NULL,
    from_status text,
    to_status text NOT NULL,
    actor text NOT NULL,
    reason text,
    at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE public.command_outbox (
    command_id uuid NOT NULL,
    org_id uuid NOT NULL,
    topic text NOT NULL,
    payload jsonb NOT NULL,
    not_after timestamp with time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.commands (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    site_id uuid NOT NULL,
    edge_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    value jsonb NOT NULL,
    status text NOT NULL,
    reason text,
    ttl_s integer NOT NULL,
    idempotency_key text,
    note text,
    actor_user_id uuid NOT NULL,
    issued_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT commands_idempotency_key_check CHECK (((idempotency_key IS NULL) OR ((length(idempotency_key) >= 1) AND (length(idempotency_key) <= 64)))),
    CONSTRAINT commands_note_check CHECK (((note IS NULL) OR (length(note) <= 200))),
    CONSTRAINT commands_status_check CHECK ((status = ANY (ARRAY['accepted'::text, 'dispatched'::text, 'acknowledged'::text, 'rejected'::text, 'failed'::text, 'unknown'::text, 'timeout'::text]))),
    CONSTRAINT commands_ttl_s_check CHECK (((ttl_s >= 1) AND (ttl_s <= 60)))
);
CREATE TABLE public.escalation_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    rule_id uuid,
    name text NOT NULL,
    levels jsonb NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT escalation_policies_levels_check CHECK (((jsonb_typeof(levels) = 'array'::text) AND ((jsonb_array_length(levels) >= 1) AND (jsonb_array_length(levels) <= 10)))),
    CONSTRAINT escalation_policies_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120)))
);
CREATE TABLE public.insights (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    kind text,
    severity text,
    score real,
    state text DEFAULT 'open'::text NOT NULL,
    ts_start timestamp with time zone NOT NULL,
    ts_end timestamp with time zone,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT insights_kind_check CHECK ((kind = ANY (ARRAY['anomaly'::text, 'drift'::text, 'flatline'::text, 'flapping'::text]))),
    CONSTRAINT insights_severity_check CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text]))),
    CONSTRAINT insights_state_check CHECK ((state = ANY (ARRAY['open'::text, 'closed'::text])))
);
CREATE TABLE public.notification_channels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    team_id uuid,
    name text NOT NULL,
    type text NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    secrets_enc bytea,
    enabled boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_channels_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT notification_channels_type_check CHECK ((type = ANY (ARRAY['email'::text, 'line'::text, 'webhook'::text, 'teams'::text, 'slack'::text, 'webpush'::text])))
);
CREATE TABLE public.notification_deliveries (
    id bigint NOT NULL,
    org_id uuid NOT NULL,
    channel_id uuid,
    alarm_id uuid,
    kind text DEFAULT 'notify'::text NOT NULL,
    target text DEFAULT ''::text NOT NULL,
    status text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_deliveries_kind_check CHECK ((kind = ANY (ARRAY['test'::text, 'raised'::text, 'cleared'::text, 'escalation'::text, 'email'::text, 'vision'::text]))),
    CONSTRAINT notification_deliveries_last_error_check CHECK (((last_error IS NULL) OR (length(last_error) <= 1000))),
    CONSTRAINT notification_deliveries_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'failed'::text, 'retrying'::text, 'suppressed'::text]))),
    CONSTRAINT notification_deliveries_target_check CHECK ((length(target) <= 300))
);
CREATE TABLE public.oncall_overrides (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT oncall_overrides_check CHECK ((ends_at > starts_at))
);
CREATE TABLE public.oncall_rotations (
    org_id uuid NOT NULL,
    team_id uuid NOT NULL,
    user_ids uuid[] NOT NULL,
    anchor timestamp with time zone NOT NULL,
    handoff_s integer DEFAULT 604800 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT oncall_rotations_handoff_s_check CHECK (((handoff_s >= 3600) AND (handoff_s <= 2592000)))
);
CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    ua text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_ok_at timestamp with time zone,
    CONSTRAINT push_subscriptions_auth_check CHECK (((length(auth) >= 20) AND (length(auth) <= 30))),
    CONSTRAINT push_subscriptions_endpoint_check CHECK (((length(endpoint) >= 20) AND (length(endpoint) <= 1000))),
    CONSTRAINT push_subscriptions_p256dh_check CHECK (((length(p256dh) >= 80) AND (length(p256dh) <= 100))),
    CONSTRAINT push_subscriptions_ua_check CHECK ((length(ua) <= 300))
);

-- ── Sequences & Defaults ──
ALTER TABLE public.alarm_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.alarm_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.command_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.command_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE public.notification_deliveries ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.notification_deliveries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- ── Primary Keys, Unique & Check Constraints ──
ALTER TABLE ONLY public.ack_tokens
    ADD CONSTRAINT ack_tokens_org_id_jti_key UNIQUE (org_id, jti);
ALTER TABLE ONLY public.ack_tokens
    ADD CONSTRAINT ack_tokens_pkey PRIMARY KEY (jti);
ALTER TABLE ONLY public.alarm_events
    ADD CONSTRAINT alarm_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.alarm_notify_state
    ADD CONSTRAINT alarm_notify_state_pkey PRIMARY KEY (org_id, episode, channel_id, kind);
ALTER TABLE ONLY public.alarm_rule_approvals
    ADD CONSTRAINT alarm_rule_approvals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.alarm_rules
    ADD CONSTRAINT alarm_rules_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.alarm_rules
    ADD CONSTRAINT alarm_rules_org_id_tag_id_id_key UNIQUE (org_id, tag_id, id);
ALTER TABLE ONLY public.alarm_rules
    ADD CONSTRAINT alarm_rules_org_id_tag_id_name_key UNIQUE (org_id, tag_id, name);
ALTER TABLE ONLY public.alarm_rules
    ADD CONSTRAINT alarm_rules_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.command_events
    ADD CONSTRAINT command_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.command_outbox
    ADD CONSTRAINT command_outbox_pkey PRIMARY KEY (command_id);
ALTER TABLE public.commands
    ADD CONSTRAINT commands_note_required CHECK (((note IS NOT NULL) AND (length(btrim(note)) > 0))) NOT VALID;
ALTER TABLE ONLY public.commands
    ADD CONSTRAINT commands_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.commands
    ADD CONSTRAINT commands_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.escalation_policies
    ADD CONSTRAINT escalation_policies_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.escalation_policies
    ADD CONSTRAINT escalation_policies_org_id_rule_id_key UNIQUE (org_id, rule_id);
ALTER TABLE ONLY public.escalation_policies
    ADD CONSTRAINT escalation_policies_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.insights
    ADD CONSTRAINT insights_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.insights
    ADD CONSTRAINT insights_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.notification_channels
    ADD CONSTRAINT notification_channels_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.notification_channels
    ADD CONSTRAINT notification_channels_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.notification_deliveries
    ADD CONSTRAINT notification_deliveries_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.oncall_overrides
    ADD CONSTRAINT oncall_overrides_org_id_id_key UNIQUE (org_id, id);
ALTER TABLE ONLY public.oncall_overrides
    ADD CONSTRAINT oncall_overrides_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.oncall_rotations
    ADD CONSTRAINT oncall_rotations_org_id_team_id_key UNIQUE (org_id, team_id);
ALTER TABLE ONLY public.oncall_rotations
    ADD CONSTRAINT oncall_rotations_pkey PRIMARY KEY (team_id);
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_org_id_endpoint_key UNIQUE (org_id, endpoint);
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);

-- ── Indexes ──
CREATE INDEX ack_tokens_alarm ON public.ack_tokens USING btree (alarm_id, created_at DESC);
CREATE INDEX alarm_events_alarm ON public.alarm_events USING btree (alarm_id, at, id);
CREATE UNIQUE INDEX alarm_rule_approvals_open ON public.alarm_rule_approvals USING btree (rule_id) WHERE (decision IS NULL);
CREATE UNIQUE INDEX alarms_one_open_per_rule ON public.alarms USING btree (org_id, rule_id) WHERE (state = ANY (ARRAY['active'::text, 'acked'::text, 'rtn_unack'::text]));
CREATE INDEX alarms_org_state ON public.alarms USING btree (org_id, state, raised_at DESC);
CREATE INDEX alarms_shelved ON public.alarms USING btree (shelved_until) WHERE (shelved_until IS NOT NULL);
CREATE INDEX command_events_cmd ON public.command_events USING btree (org_id, command_id, id);
CREATE UNIQUE INDEX commands_idempotency ON public.commands USING btree (org_id, actor_user_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);
CREATE UNIQUE INDEX commands_one_inflight_per_tag ON public.commands USING btree (org_id, tag_id) WHERE (status = ANY (ARRAY['accepted'::text, 'dispatched'::text]));
CREATE INDEX commands_org_issued ON public.commands USING btree (org_id, issued_at DESC);
CREATE UNIQUE INDEX escalation_policies_one_default ON public.escalation_policies USING btree (org_id) WHERE (rule_id IS NULL);
CREATE UNIQUE INDEX insights_open_uq ON public.insights USING btree (org_id, tag_id, kind) WHERE (state = 'open'::text);
CREATE INDEX insights_org_state ON public.insights USING btree (org_id, state, ts_start DESC);
CREATE UNIQUE INDEX notification_channels_name ON public.notification_channels USING btree (org_id, lower(name));
CREATE INDEX notification_deliveries_alarm ON public.notification_deliveries USING btree (alarm_id) WHERE (alarm_id IS NOT NULL);
CREATE INDEX notification_deliveries_org ON public.notification_deliveries USING btree (org_id, created_at DESC);
CREATE INDEX oncall_overrides_team ON public.oncall_overrides USING btree (team_id, ends_at);
CREATE INDEX push_subscriptions_user ON public.push_subscriptions USING btree (org_id, user_id);

-- ── Triggers ──
CREATE TRIGGER command_events_immutable BEFORE DELETE OR UPDATE ON public.command_events FOR EACH ROW EXECUTE FUNCTION public.wds_reject_mutation();
CREATE TRIGGER command_events_no_truncate BEFORE TRUNCATE ON public.command_events FOR EACH STATEMENT EXECUTE FUNCTION public.wds_reject_mutation();
