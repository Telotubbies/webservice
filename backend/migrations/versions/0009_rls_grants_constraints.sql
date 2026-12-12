-- ============================================================================
-- Revision 0009: Cross-Domain FKs, Purge Routine, FORCE-RLS & Least-Privilege Grants
-- Layer: rls_grants_constraints | Transactional DDL (wds_owner only)
-- ============================================================================

-- ── Foreign Key Constraints (Referential Integrity) ──
ALTER TABLE ONLY public.ack_tokens
    ADD CONSTRAINT ack_tokens_org_id_alarm_id_fkey FOREIGN KEY (org_id, alarm_id) REFERENCES public.alarms(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.alarm_events
    ADD CONSTRAINT alarm_events_org_id_alarm_id_fkey FOREIGN KEY (org_id, alarm_id) REFERENCES public.alarms(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.alarm_rule_approvals
    ADD CONSTRAINT alarm_rule_approvals_org_id_rule_id_fkey FOREIGN KEY (org_id, rule_id) REFERENCES public.alarm_rules(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.alarm_rules
    ADD CONSTRAINT alarm_rules_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_acked_by_fkey FOREIGN KEY (acked_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id);
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_org_id_tag_id_rule_id_fkey FOREIGN KEY (org_id, tag_id, rule_id) REFERENCES public.alarm_rules(org_id, tag_id, id) ON DELETE SET NULL (rule_id);
ALTER TABLE ONLY public.alarms
    ADD CONSTRAINT alarms_shelved_by_fkey FOREIGN KEY (shelved_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.archive_manifest
    ADD CONSTRAINT archive_manifest_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.area_grants
    ADD CONSTRAINT area_grants_org_id_area_id_fkey FOREIGN KEY (org_id, area_id) REFERENCES public.areas(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.area_grants
    ADD CONSTRAINT area_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id);
ALTER TABLE ONLY public.camera_models
    ADD CONSTRAINT camera_models_org_id_camera_id_fkey FOREIGN KEY (org_id, camera_id) REFERENCES public.cameras(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.camera_models
    ADD CONSTRAINT camera_models_org_id_model_version_id_fkey FOREIGN KEY (org_id, model_version_id) REFERENCES public.vision_model_versions(org_id, id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_org_id_site_id_edge_id_fkey FOREIGN KEY (org_id, site_id, edge_id) REFERENCES public.edges(org_id, site_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_org_id_video_id_fkey FOREIGN KEY (org_id, video_id) REFERENCES public.videos(org_id, id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.class_presets
    ADD CONSTRAINT class_presets_org_id_model_id_fkey FOREIGN KEY (org_id, model_id) REFERENCES public.vision_models(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.command_events
    ADD CONSTRAINT command_events_org_id_command_id_fkey FOREIGN KEY (org_id, command_id) REFERENCES public.commands(org_id, id);
ALTER TABLE ONLY public.command_outbox
    ADD CONSTRAINT command_outbox_org_id_command_id_fkey FOREIGN KEY (org_id, command_id) REFERENCES public.commands(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.commands
    ADD CONSTRAINT commands_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id);
ALTER TABLE ONLY public.commands
    ADD CONSTRAINT commands_org_id_site_id_edge_id_fkey FOREIGN KEY (org_id, site_id, edge_id) REFERENCES public.edges(org_id, site_id, id);
ALTER TABLE ONLY public.commands
    ADD CONSTRAINT commands_org_id_site_id_tag_id_fkey FOREIGN KEY (org_id, site_id, tag_id) REFERENCES public.tags(org_id, site_id, id);
ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.dashboards
    ADD CONSTRAINT dashboards_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.data_sources
    ADD CONSTRAINT data_sources_org_id_site_id_edge_id_fkey FOREIGN KEY (org_id, site_id, edge_id) REFERENCES public.edges(org_id, site_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.data_sources
    ADD CONSTRAINT data_sources_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.datasets
    ADD CONSTRAINT datasets_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.decisions
    ADD CONSTRAINT decisions_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.devices
    ADD CONSTRAINT devices_org_id_line_id_fkey FOREIGN KEY (org_id, line_id) REFERENCES public.lines(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.downtime_reasons
    ADD CONSTRAINT downtime_reasons_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.downtime_reasons
    ADD CONSTRAINT downtime_reasons_org_id_parent_id_fkey FOREIGN KEY (org_id, parent_id) REFERENCES public.downtime_reasons(org_id, id) ON DELETE SET NULL (parent_id);
ALTER TABLE ONLY public.downtimes
    ADD CONSTRAINT downtimes_org_id_device_id_fkey FOREIGN KEY (org_id, device_id) REFERENCES public.devices(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.downtimes
    ADD CONSTRAINT downtimes_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.downtimes
    ADD CONSTRAINT downtimes_org_id_reason_id_fkey FOREIGN KEY (org_id, reason_id) REFERENCES public.downtime_reasons(org_id, id) ON DELETE SET NULL (reason_id);
ALTER TABLE ONLY public.downtimes
    ADD CONSTRAINT downtimes_org_id_rule_id_fkey FOREIGN KEY (org_id, rule_id) REFERENCES public.alarm_rules(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.downtimes
    ADD CONSTRAINT downtimes_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.edge_capabilities
    ADD CONSTRAINT edge_capabilities_org_id_edge_id_fkey FOREIGN KEY (org_id, edge_id) REFERENCES public.edges(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.edge_enrollments
    ADD CONSTRAINT edge_enrollments_org_id_edge_id_fkey FOREIGN KEY (org_id, edge_id) REFERENCES public.edges(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.edge_identities
    ADD CONSTRAINT edge_identities_org_id_edge_id_fkey FOREIGN KEY (org_id, edge_id) REFERENCES public.edges(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.edge_logs
    ADD CONSTRAINT edge_logs_org_id_site_id_edge_id_fkey FOREIGN KEY (org_id, site_id, edge_id) REFERENCES public.edges(org_id, site_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.edges
    ADD CONSTRAINT edges_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.erp_connections
    ADD CONSTRAINT erp_connections_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.erp_id_map
    ADD CONSTRAINT erp_id_map_org_id_connection_id_fkey FOREIGN KEY (org_id, connection_id) REFERENCES public.erp_connections(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.erp_staging
    ADD CONSTRAINT erp_staging_org_id_connection_id_fkey FOREIGN KEY (org_id, connection_id) REFERENCES public.erp_connections(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.erp_sync_cursor
    ADD CONSTRAINT erp_sync_cursor_org_id_connection_id_fkey FOREIGN KEY (org_id, connection_id) REFERENCES public.erp_connections(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.erp_sync_run
    ADD CONSTRAINT erp_sync_run_org_id_connection_id_fkey FOREIGN KEY (org_id, connection_id) REFERENCES public.erp_connections(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.escalation_policies
    ADD CONSTRAINT escalation_policies_org_id_rule_id_fkey FOREIGN KEY (org_id, rule_id) REFERENCES public.alarm_rules(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.external_endpoints
    ADD CONSTRAINT external_endpoints_org_id_model_id_fkey FOREIGN KEY (org_id, model_id) REFERENCES public.vision_models(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.incident_events
    ADD CONSTRAINT incident_events_org_id_incident_id_fkey FOREIGN KEY (org_id, incident_id) REFERENCES public.incidents(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_org_id_alarm_id_fkey FOREIGN KEY (org_id, alarm_id) REFERENCES public.alarms(org_id, id) ON DELETE SET NULL (alarm_id);
ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_org_id_owner_team_id_fkey FOREIGN KEY (org_id, owner_team_id) REFERENCES public.teams(org_id, id) ON DELETE SET NULL (owner_team_id);
ALTER TABLE ONLY public.inference_usage
    ADD CONSTRAINT inference_usage_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.insights
    ADD CONSTRAINT insights_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id);
ALTER TABLE ONLY public.insights
    ADD CONSTRAINT insights_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.integration_outbox
    ADD CONSTRAINT integration_outbox_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.jobs
    ADD CONSTRAINT jobs_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.lines
    ADD CONSTRAINT lines_org_id_area_id_fkey FOREIGN KEY (org_id, area_id) REFERENCES public.areas(org_id, id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.lines
    ADD CONSTRAINT lines_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.machine_products
    ADD CONSTRAINT machine_products_org_id_device_id_fkey FOREIGN KEY (org_id, device_id) REFERENCES public.devices(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.machine_products
    ADD CONSTRAINT machine_products_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_count_tag_id_fkey FOREIGN KEY (org_id, count_tag_id) REFERENCES public.tags(org_id, id) ON DELETE SET NULL (count_tag_id);
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_device_id_fkey FOREIGN KEY (org_id, device_id) REFERENCES public.devices(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_reject_tag_id_fkey FOREIGN KEY (org_id, reject_tag_id) REFERENCES public.tags(org_id, id) ON DELETE SET NULL (reject_tag_id);
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.machine_state_map
    ADD CONSTRAINT machine_state_map_org_id_state_tag_id_fkey FOREIGN KEY (org_id, state_tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.model_artifacts
    ADD CONSTRAINT model_artifacts_org_id_version_id_fkey FOREIGN KEY (org_id, version_id) REFERENCES public.vision_model_versions(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.nonworking_days
    ADD CONSTRAINT nonworking_days_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.notebooks
    ADD CONSTRAINT notebooks_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.notification_channels
    ADD CONSTRAINT notification_channels_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.notification_channels
    ADD CONSTRAINT notification_channels_org_id_team_id_fkey FOREIGN KEY (org_id, team_id) REFERENCES public.teams(org_id, id) ON DELETE SET NULL (team_id);
ALTER TABLE ONLY public.notification_deliveries
    ADD CONSTRAINT notification_deliveries_org_id_alarm_id_fkey FOREIGN KEY (org_id, alarm_id) REFERENCES public.alarms(org_id, id) ON DELETE SET NULL (alarm_id);
ALTER TABLE ONLY public.notification_deliveries
    ADD CONSTRAINT notification_deliveries_org_id_channel_id_fkey FOREIGN KEY (org_id, channel_id) REFERENCES public.notification_channels(org_id, id) ON DELETE SET NULL (channel_id);
ALTER TABLE ONLY public.oncall_overrides
    ADD CONSTRAINT oncall_overrides_org_id_team_id_fkey FOREIGN KEY (org_id, team_id) REFERENCES public.teams(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.oncall_overrides
    ADD CONSTRAINT oncall_overrides_org_id_user_id_fkey FOREIGN KEY (org_id, user_id) REFERENCES public.memberships(org_id, user_id) ON DELETE CASCADE;
ALTER TABLE ONLY public.oncall_rotations
    ADD CONSTRAINT oncall_rotations_org_id_team_id_fkey FOREIGN KEY (org_id, team_id) REFERENCES public.teams(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.org_exports
    ADD CONSTRAINT org_exports_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.org_feature_flags
    ADD CONSTRAINT org_feature_flags_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_plan_fkey FOREIGN KEY (plan) REFERENCES public.plans(code);
ALTER TABLE ONLY public.plant_board_captures
    ADD CONSTRAINT plant_board_captures_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.plant_boards
    ADD CONSTRAINT plant_boards_org_id_model_id_fkey FOREIGN KEY (org_id, model_id) REFERENCES public.plant_models(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.plant_boards
    ADD CONSTRAINT plant_boards_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.plant_models
    ADD CONSTRAINT plant_models_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.plant_parts
    ADD CONSTRAINT plant_parts_org_id_device_id_fkey FOREIGN KEY (org_id, device_id) REFERENCES public.devices(org_id, id) ON DELETE SET NULL (device_id);
ALTER TABLE ONLY public.plant_parts
    ADD CONSTRAINT plant_parts_org_id_model_id_fkey FOREIGN KEY (org_id, model_id) REFERENCES public.plant_models(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.report_schedules
    ADD CONSTRAINT report_schedules_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.report_schedules
    ADD CONSTRAINT report_schedules_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.shift_handovers
    ADD CONSTRAINT shift_handovers_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.shift_handovers
    ADD CONSTRAINT shift_handovers_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.shifts
    ADD CONSTRAINT shifts_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.shifts
    ADD CONSTRAINT shifts_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.site_ai_arming
    ADD CONSTRAINT site_ai_arming_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.slo_corrections
    ADD CONSTRAINT slo_corrections_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.slo_corrections
    ADD CONSTRAINT slo_corrections_org_id_slo_id_fkey FOREIGN KEY (org_id, slo_id) REFERENCES public.slos(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.slos
    ADD CONSTRAINT slos_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.slos
    ADD CONSTRAINT slos_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.support_sessions
    ADD CONSTRAINT support_sessions_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.support_sessions
    ADD CONSTRAINT support_sessions_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tag_formulas
    ADD CONSTRAINT tag_formulas_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE public.tag_history
    ADD CONSTRAINT tag_history_org_id_tag_id_fkey1 FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tag_latest
    ADD CONSTRAINT tag_latest_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tag_rollup_1h
    ADD CONSTRAINT tag_rollup_1h_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tag_rollup_1m
    ADD CONSTRAINT tag_rollup_1m_org_id_tag_id_fkey FOREIGN KEY (org_id, tag_id) REFERENCES public.tags(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_org_id_device_id_fkey FOREIGN KEY (org_id, device_id) REFERENCES public.devices(org_id, id);
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_org_id_site_id_edge_id_fkey FOREIGN KEY (org_id, site_id, edge_id) REFERENCES public.edges(org_id, site_id, id);
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_source_fk FOREIGN KEY (org_id, source_id) REFERENCES public.data_sources(org_id, id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_org_id_team_id_fkey FOREIGN KEY (org_id, team_id) REFERENCES public.teams(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_org_id_user_id_fkey FOREIGN KEY (org_id, user_id) REFERENCES public.memberships(org_id, user_id) ON DELETE CASCADE;
ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.videos
    ADD CONSTRAINT videos_org_id_site_id_fkey FOREIGN KEY (org_id, site_id) REFERENCES public.sites(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_event_reviews
    ADD CONSTRAINT vision_event_reviews_org_id_event_id_fkey FOREIGN KEY (org_id, event_id) REFERENCES public.vision_events(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_event_reviews
    ADD CONSTRAINT vision_event_reviews_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);
ALTER TABLE ONLY public.vision_events
    ADD CONSTRAINT vision_events_org_id_camera_id_fkey FOREIGN KEY (org_id, camera_id) REFERENCES public.cameras(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_events
    ADD CONSTRAINT vision_events_org_id_model_version_id_fkey FOREIGN KEY (org_id, model_version_id) REFERENCES public.vision_model_versions(org_id, id) ON DELETE SET NULL;
ALTER TABLE ONLY public.vision_events
    ADD CONSTRAINT vision_events_org_id_rule_id_fkey FOREIGN KEY (org_id, rule_id) REFERENCES public.vision_rules(org_id, id) ON DELETE SET NULL;
ALTER TABLE ONLY public.vision_metrics
    ADD CONSTRAINT vision_metrics_org_id_camera_id_fkey FOREIGN KEY (org_id, camera_id) REFERENCES public.cameras(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_model_versions
    ADD CONSTRAINT vision_model_versions_org_id_model_id_fkey FOREIGN KEY (org_id, model_id) REFERENCES public.vision_models(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_models
    ADD CONSTRAINT vision_models_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_rules
    ADD CONSTRAINT vision_rules_org_id_camera_id_fkey FOREIGN KEY (org_id, camera_id) REFERENCES public.cameras(org_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.vision_rules
    ADD CONSTRAINT vision_rules_org_id_model_version_id_fkey FOREIGN KEY (org_id, model_version_id) REFERENCES public.vision_model_versions(org_id, id) ON DELETE SET NULL;
ALTER TABLE ONLY public.webhook_cursor
    ADD CONSTRAINT webhook_cursor_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.webhook_endpoints
    ADD CONSTRAINT webhook_endpoints_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

-- ── Cross-Domain Functions (Org Purge) ──
CREATE FUNCTION public.wds_purge_organization(target uuid, force boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  del timestamptz;
BEGIN
  IF target IS NULL THEN
    RAISE EXCEPTION 'purge target is null';
  END IF;
  -- FORCE RLS applies to wds_owner too: lift it before the existence check.
  ALTER TABLE organizations NO FORCE ROW LEVEL SECURITY;
  -- refuse to purge a live org: deleted_at must be set (soft delete), and the
  -- delete must be at least 30 days old — the restore window the caller also
  -- schedules against (config.ORG_PURGE_AFTER_DAYS). The guard lives HERE so a
  -- mistimed/manual call cannot wipe a restorable org; force=true is the
  -- documented escape hatch for support-driven immediate purges.
  SELECT deleted_at INTO del FROM organizations WHERE id = target;
  IF del IS NULL THEN
    ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
    RAISE EXCEPTION 'org % is not soft-deleted — refusing purge', target;
  END IF;
  IF NOT force AND del > now() - interval '30 days' THEN
    ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
    RAISE EXCEPTION 'org % soft-deleted less than 30 days ago — refusing purge (pass force=true to override)', target;
  END IF;

  -- append-only tables: immutable triggers off, RLS force off, delete, restore
  ALTER TABLE audit_log NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE audit_log DISABLE TRIGGER audit_log_immutable;
  DELETE FROM audit_log WHERE org_id = target;
  ALTER TABLE audit_log ENABLE TRIGGER audit_log_immutable;
  ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

  ALTER TABLE command_events NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE command_events DISABLE TRIGGER command_events_immutable;
  DELETE FROM command_events WHERE org_id = target;
  ALTER TABLE command_events ENABLE TRIGGER command_events_immutable;
  ALTER TABLE command_events FORCE ROW LEVEL SECURITY;

  -- rows that BLOCK the organizations cascade (NO ACTION / RESTRICT FKs into
  -- cascaded parents, or no cascade path at all)
  ALTER TABLE commands NO FORCE ROW LEVEL SECURITY;
  DELETE FROM commands WHERE org_id = target;
  ALTER TABLE commands FORCE ROW LEVEL SECURITY;

  ALTER TABLE insights NO FORCE ROW LEVEL SECURITY;
  DELETE FROM insights WHERE org_id = target;
  ALTER TABLE insights FORCE ROW LEVEL SECURITY;

  ALTER TABLE notification_deliveries NO FORCE ROW LEVEL SECURITY;
  DELETE FROM notification_deliveries WHERE org_id = target;
  ALTER TABLE notification_deliveries FORCE ROW LEVEL SECURITY;

  -- RESTRICT: versions die with vision_models; pins must go first
  ALTER TABLE camera_models NO FORCE ROW LEVEL SECURITY;
  DELETE FROM camera_models WHERE org_id = target;
  ALTER TABLE camera_models FORCE ROW LEVEL SECURITY;

  -- RESTRICT: data_sources die with sites; referencing tags must go first
  ALTER TABLE tags NO FORCE ROW LEVEL SECURITY;
  DELETE FROM tags WHERE org_id = target;
  ALTER TABLE tags FORCE ROW LEVEL SECURITY;

  -- no FK anywhere: would be orphaned rather than block — delete for PDPA
  ALTER TABLE alarm_notify_state NO FORCE ROW LEVEL SECURITY;
  DELETE FROM alarm_notify_state WHERE org_id = target;
  ALTER TABLE alarm_notify_state FORCE ROW LEVEL SECURITY;

  -- RESTRICT: cameras.video_id -> videos ON DELETE RESTRICT; videos die with
  -- the sites cascade, so the referencing cameras must go first or the
  -- organizations delete fails deterministically for orgs with cameras.
  ALTER TABLE cameras NO FORCE ROW LEVEL SECURITY;
  DELETE FROM cameras WHERE org_id = target;
  ALTER TABLE cameras FORCE ROW LEVEL SECURITY;

  DELETE FROM organizations WHERE id = target;
  ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
END $$;

-- ── Row-Level Security (ENABLE + FORCE RLS) ──
ALTER TABLE ONLY public.ack_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.alarm_events FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.alarm_notify_state FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.alarm_rule_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.alarm_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.alarms FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.announcements FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.api_keys FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.archive_manifest FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.area_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.areas FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.audit_log FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.camera_models FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.cameras FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.class_presets FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.command_events FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.command_outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.commands FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.consents FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.dashboards FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.data_sources FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.datasets FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.devices FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.downtime_reasons FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.downtimes FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.edge_capabilities FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.edge_enrollments FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.edge_identities FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.edge_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.edges FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_connections FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_id_map FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_product FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_staging FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_sync_cursor FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_sync_run FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.erp_work_order FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.escalation_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.external_endpoints FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.hour_summary FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.incident_events FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.incidents FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.inference_usage FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.insights FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.integration_outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.invites FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.lines FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.machine_products FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.machine_state_map FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.model_artifacts FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.nonworking_days FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.notebooks FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.notification_channels FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.notification_deliveries FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.oncall_overrides FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.oncall_rotations FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.org_deletion_certificate FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.org_exports FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.org_feature_flags FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.plans FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.plant_board_captures FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.plant_boards FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.plant_models FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.plant_parts FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.platform_admins FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.push_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.report_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.shift_handovers FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.shift_summary FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.shifts FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.site_ai_arming FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.sites FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.slo_corrections FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.slos FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.support_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.tag_formulas FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.tag_history FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.tag_latest FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.tag_rollup_1h FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.tag_rollup_1m FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.tags FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.team_members FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.teams FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.usage_daily FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.videos FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.vision_event_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.vision_events FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.vision_metrics FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.vision_model_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.vision_models FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.vision_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.webhook_cursor FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.webhook_deliveries FORCE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.webhook_endpoints FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ack_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alarm_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alarm_notify_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alarm_rule_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alarm_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alarms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archive_manifest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.area_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.camera_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cameras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.command_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.command_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.downtime_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.downtimes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edge_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edge_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edge_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edge_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_id_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_product ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_staging ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_sync_cursor ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_sync_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_work_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escalation_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hour_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inference_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_state_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nonworking_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oncall_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oncall_rotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_deletion_certificate ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plant_board_captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plant_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plant_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plant_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_ai_arming ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slo_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tag_formulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tag_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tag_latest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tag_rollup_1h ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tag_rollup_1m ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_event_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_model_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_cursor ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_endpoints ENABLE ROW LEVEL SECURITY;

-- ── Tenant Isolation & Access Policies ──
CREATE POLICY announce_member_read ON public.announcements FOR SELECT TO wds_app USING (((public.wds_ctx_org() IS NOT NULL) AND ((org_id IS NULL) OR (org_id = public.wds_ctx_org()))));
CREATE POLICY consent_self ON public.consents USING ((user_id = public.wds_ctx_user())) WITH CHECK ((user_id = public.wds_ctx_user()));
CREATE POLICY invite_by_token ON public.invites FOR SELECT USING ((token_hash = public.wds_ctx_invite()));
CREATE POLICY key_by_hash ON public.api_keys FOR SELECT USING ((key_hash = public.wds_ctx_apikey()));
CREATE POLICY key_touch ON public.api_keys FOR UPDATE USING ((key_hash = public.wds_ctx_apikey())) WITH CHECK ((key_hash = public.wds_ctx_apikey()));
CREATE POLICY member_self_read ON public.memberships FOR SELECT USING ((user_id = public.wds_ctx_user()));
CREATE POLICY org_member_read ON public.organizations FOR SELECT USING ((id IN ( SELECT m.org_id
   FROM public.memberships m
  WHERE (m.user_id = public.wds_ctx_user()))));
CREATE POLICY org_self ON public.organizations USING ((id = public.wds_ctx_org())) WITH CHECK ((id = public.wds_ctx_org()));
CREATE POLICY plans_read ON public.plans FOR SELECT USING (true);
CREATE POLICY self_admin_read ON public.platform_admins FOR SELECT USING ((user_id = public.wds_ctx_user()));
CREATE POLICY system_all ON public.ack_tokens TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.alarm_events TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.alarm_notify_state TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.announcements TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.escalation_policies TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.hour_summary TO wds_system USING (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org()))) WITH CHECK (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org())));
CREATE POLICY system_all ON public.integration_outbox TO wds_system USING (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org()))) WITH CHECK (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org())));
CREATE POLICY system_all ON public.jobs TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.notification_channels TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.notification_deliveries TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.oncall_overrides TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.oncall_rotations TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.org_deletion_certificate TO wds_system USING (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org()))) WITH CHECK (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org())));
CREATE POLICY system_all ON public.org_exports TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.org_feature_flags TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.plans TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.platform_admins TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.shift_summary TO wds_system USING (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org()))) WITH CHECK (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org())));
CREATE POLICY system_all ON public.support_sessions TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON public.webhook_cursor TO wds_system USING (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org()))) WITH CHECK (((public.wds_ctx_org() IS NULL) OR (org_id = public.wds_ctx_org())));
CREATE POLICY system_all ON public.webhook_endpoints TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_ds_lookup ON public.data_sources FOR SELECT TO wds_system USING (true);
CREATE POLICY system_edge_identity_lookup ON public.edge_identities FOR SELECT TO wds_system USING (true);
CREATE POLICY system_edge_lookup ON public.edges FOR SELECT TO wds_system USING (true);
CREATE POLICY system_enroll_read ON public.edge_enrollments FOR SELECT TO wds_system USING (true);
CREATE POLICY system_enroll_use ON public.edge_enrollments FOR UPDATE TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_insights ON public.insights TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY system_lookup ON public.camera_models FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.cameras FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.edge_capabilities FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.edge_logs FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.external_endpoints FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.inference_usage FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.videos FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.vision_event_reviews FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.vision_events FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.vision_metrics FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.vision_model_versions FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.vision_models FOR SELECT TO wds_system USING (true);
CREATE POLICY system_lookup ON public.vision_rules FOR SELECT TO wds_system USING (true);
CREATE POLICY system_org_list ON public.organizations FOR SELECT TO wds_system USING (true);
CREATE POLICY system_org_update ON public.organizations FOR UPDATE TO wds_system USING (true) WITH CHECK (true);
CREATE POLICY tenant_isolation ON public.ack_tokens USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.alarm_events USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.alarm_notify_state USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.alarm_rule_approvals USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.alarm_rules USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.alarms USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.api_keys USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.archive_manifest USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.area_grants USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.areas USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.audit_log USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.camera_models USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.cameras USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.class_presets USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.command_events USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.command_outbox USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.commands USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.dashboards USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.data_sources USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.datasets USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.decisions USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.devices USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.downtime_reasons USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.downtimes USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.edge_capabilities USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.edge_enrollments USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.edge_identities USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.edge_logs USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.edges USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_connections USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_id_map USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_product USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_staging USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_sync_cursor USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_sync_run USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.erp_work_order USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.escalation_policies USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.external_endpoints USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.hour_summary USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.incident_events USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.incidents USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.inference_usage USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.insights USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.integration_outbox USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.invites USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.jobs USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.lines USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.machine_products USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.machine_state_map USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.memberships USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.model_artifacts USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.nonworking_days USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.notebooks USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.notification_channels USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.notification_deliveries USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.oncall_overrides USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.oncall_rotations USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.org_deletion_certificate USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.org_exports USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.plant_board_captures USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.plant_boards USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.plant_models USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.plant_parts USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.push_subscriptions USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.report_schedules USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.shift_handovers USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.shift_summary USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.shifts USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.site_ai_arming USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.sites USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.slo_corrections USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.slos USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.support_sessions FOR SELECT TO wds_app USING ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.tag_formulas USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.tag_history USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.tag_latest USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.tag_rollup_1h USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.tag_rollup_1m USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.tags USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.team_members USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.teams USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.usage_daily USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.videos USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.vision_event_reviews USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.vision_events USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.vision_metrics USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.vision_model_versions USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.vision_models USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.vision_rules USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.webhook_deliveries USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_isolation ON public.webhook_endpoints USING ((org_id = public.wds_ctx_org())) WITH CHECK ((org_id = public.wds_ctx_org()));
CREATE POLICY tenant_read ON public.org_feature_flags FOR SELECT TO wds_app USING ((org_id = public.wds_ctx_org()));

-- ── Least-Privilege Role Grants (wds_app / wds_system) ──
REVOKE ALL ON FUNCTION public.wds_history_drop_before(p_cutoff timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wds_history_drop_before(p_cutoff timestamp with time zone) TO wds_system;
REVOKE ALL ON FUNCTION public.wds_history_ensure_partitions(p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wds_history_ensure_partitions(p_from date, p_to date) TO wds_app;
GRANT ALL ON FUNCTION public.wds_history_ensure_partitions(p_from date, p_to date) TO wds_system;
REVOKE ALL ON FUNCTION public.wds_purge_organization(target uuid, force boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wds_purge_organization(target uuid, force boolean) TO wds_system;
GRANT SELECT,INSERT ON TABLE public.ack_tokens TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.ack_tokens TO wds_system;
GRANT UPDATE(used_at) ON TABLE public.ack_tokens TO wds_app;
GRANT UPDATE(used_by) ON TABLE public.ack_tokens TO wds_app;
GRANT SELECT,INSERT ON TABLE public.alarm_events TO wds_app;
GRANT SELECT,INSERT ON TABLE public.alarm_events TO wds_system;
GRANT SELECT,USAGE ON SEQUENCE public.alarm_events_id_seq TO wds_app;
GRANT SELECT,USAGE ON SEQUENCE public.alarm_events_id_seq TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.alarm_notify_state TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.alarm_notify_state TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.alarm_rule_approvals TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.alarm_rules TO wds_app;
GRANT SELECT ON TABLE public.alarm_rules TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.alarms TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.alarms TO wds_system;
GRANT SELECT ON TABLE public.alembic_version TO wds_app;
GRANT SELECT ON TABLE public.announcements TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.announcements TO wds_system;
GRANT SELECT,INSERT ON TABLE public.api_keys TO wds_app;
GRANT UPDATE(last_used_at) ON TABLE public.api_keys TO wds_app;
GRANT UPDATE(revoked_at) ON TABLE public.api_keys TO wds_app;
GRANT SELECT ON TABLE public.archive_manifest TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.archive_manifest TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.area_grants TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.areas TO wds_app;
GRANT SELECT,INSERT ON TABLE public.audit_log TO wds_app;
GRANT SELECT,INSERT ON TABLE public.audit_log TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.camera_models TO wds_app;
GRANT SELECT ON TABLE public.camera_models TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cameras TO wds_app;
GRANT SELECT ON TABLE public.cameras TO wds_system;
GRANT UPDATE(status) ON TABLE public.cameras TO wds_system;
GRANT UPDATE(status_detail) ON TABLE public.cameras TO wds_system;
GRANT UPDATE(status_at) ON TABLE public.cameras TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.class_presets TO wds_app;
GRANT SELECT,INSERT ON TABLE public.command_events TO wds_app;
GRANT SELECT,INSERT ON TABLE public.command_events TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.command_outbox TO wds_app;
GRANT SELECT,DELETE,UPDATE ON TABLE public.command_outbox TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.commands TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.commands TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.consents TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dashboards TO wds_app;
GRANT SELECT ON TABLE public.dashboards TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.data_sources TO wds_app;
GRANT SELECT ON TABLE public.data_sources TO wds_system;
GRANT UPDATE(status) ON TABLE public.data_sources TO wds_system;
GRANT UPDATE(status_detail) ON TABLE public.data_sources TO wds_system;
GRANT UPDATE(status_at) ON TABLE public.data_sources TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.datasets TO wds_app;
GRANT SELECT,INSERT ON TABLE public.decisions TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.devices TO wds_app;
GRANT SELECT ON TABLE public.devices TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.downtime_reasons TO wds_app;
GRANT SELECT ON TABLE public.downtime_reasons TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.downtimes TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.downtimes TO wds_system;
GRANT SELECT ON TABLE public.edge_capabilities TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.edge_capabilities TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.edge_enrollments TO wds_app;
GRANT SELECT,UPDATE ON TABLE public.edge_enrollments TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.edge_identities TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.edge_identities TO wds_system;
GRANT SELECT ON TABLE public.edge_logs TO wds_app;
GRANT SELECT,INSERT ON TABLE public.edge_logs TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.edges TO wds_app;
GRANT SELECT(id) ON TABLE public.edges TO wds_system;
GRANT SELECT(org_id) ON TABLE public.edges TO wds_system;
GRANT SELECT(site_id) ON TABLE public.edges TO wds_system;
GRANT SELECT(status),UPDATE(status) ON TABLE public.edges TO wds_system;
GRANT SELECT(mqtt_username),UPDATE(mqtt_username) ON TABLE public.edges TO wds_system;
GRANT SELECT(credential_version),UPDATE(credential_version) ON TABLE public.edges TO wds_system;
GRANT SELECT(credential_fingerprint),UPDATE(credential_fingerprint) ON TABLE public.edges TO wds_system;
GRANT SELECT(last_hb_at),UPDATE(last_hb_at) ON TABLE public.edges TO wds_system;
GRANT SELECT(clock_ok),UPDATE(clock_ok) ON TABLE public.edges TO wds_system;
GRANT SELECT(adapter),UPDATE(adapter) ON TABLE public.edges TO wds_system;
GRANT SELECT(buffer_depth),UPDATE(buffer_depth) ON TABLE public.edges TO wds_system;
GRANT SELECT(buffer_dropped),UPDATE(buffer_dropped) ON TABLE public.edges TO wds_system;
GRANT SELECT(config_version) ON TABLE public.edges TO wds_system;
GRANT SELECT(config_applied),UPDATE(config_applied) ON TABLE public.edges TO wds_system;
GRANT SELECT(config_error),UPDATE(config_error) ON TABLE public.edges TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_connections TO wds_app;
GRANT SELECT ON TABLE public.erp_connections TO wds_system;
GRANT UPDATE(status) ON TABLE public.erp_connections TO wds_system;
GRANT UPDATE(last_ok_at) ON TABLE public.erp_connections TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_id_map TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.erp_id_map TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_product TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_product TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_staging TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_staging TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_sync_cursor TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_sync_cursor TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_sync_run TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_sync_run TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.erp_work_order TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.erp_work_order TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.escalation_policies TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.escalation_policies TO wds_system;
GRANT INSERT,DELETE,UPDATE ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT ON TABLE public.external_endpoints TO wds_system;
GRANT SELECT(id) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(org_id) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(model_id) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(provider) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(url) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(created_by) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(created_at) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT(updated_at) ON TABLE public.external_endpoints TO wds_app;
GRANT SELECT ON TABLE public.hour_summary TO wds_app;
GRANT SELECT,INSERT ON TABLE public.hour_summary TO wds_system;
GRANT SELECT,INSERT ON TABLE public.incident_events TO wds_app;
GRANT SELECT ON TABLE public.incident_events TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.incidents TO wds_app;
GRANT SELECT ON TABLE public.incidents TO wds_system;
GRANT SELECT ON TABLE public.inference_usage TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.inference_usage TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.insights TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.insights TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.integration_outbox TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.integration_outbox TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.invites TO wds_app;
GRANT SELECT ON TABLE public.invites TO wds_system;
GRANT SELECT,INSERT,DELETE ON TABLE public.jobs TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.jobs TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.lines TO wds_app;
GRANT SELECT ON TABLE public.lines TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.machine_products TO wds_app;
GRANT SELECT ON TABLE public.machine_products TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.machine_state_map TO wds_app;
GRANT SELECT ON TABLE public.machine_state_map TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.memberships TO wds_app;
GRANT SELECT ON TABLE public.memberships TO wds_system;
GRANT SELECT,INSERT ON TABLE public.model_artifacts TO wds_app;
GRANT SELECT,INSERT ON TABLE public.model_artifacts TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.nonworking_days TO wds_app;
GRANT SELECT ON TABLE public.nonworking_days TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.notebooks TO wds_app;
GRANT SELECT ON TABLE public.notebooks TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.notification_channels TO wds_system;
GRANT INSERT,DELETE,UPDATE ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(id) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(org_id) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(team_id) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(name) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(type) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(config) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(enabled) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(created_by) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(created_at) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT(updated_at) ON TABLE public.notification_channels TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.notification_deliveries TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.notification_deliveries TO wds_app;
GRANT SELECT,USAGE ON SEQUENCE public.notification_deliveries_id_seq TO wds_app;
GRANT SELECT,USAGE ON SEQUENCE public.notification_deliveries_id_seq TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.oncall_overrides TO wds_app;
GRANT SELECT ON TABLE public.oncall_overrides TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.oncall_rotations TO wds_app;
GRANT SELECT ON TABLE public.oncall_rotations TO wds_system;
GRANT SELECT,INSERT ON TABLE public.org_deletion_certificate TO wds_system;
GRANT SELECT ON TABLE public.org_exports TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.org_exports TO wds_system;
GRANT INSERT(id) ON TABLE public.org_exports TO wds_app;
GRANT INSERT(org_id) ON TABLE public.org_exports TO wds_app;
GRANT INSERT(requested_by) ON TABLE public.org_exports TO wds_app;
GRANT SELECT ON TABLE public.org_feature_flags TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.org_feature_flags TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.organizations TO wds_app;
GRANT SELECT(id) ON TABLE public.organizations TO wds_system;
GRANT SELECT(name),UPDATE(name) ON TABLE public.organizations TO wds_system;
GRANT SELECT(plan_limits),UPDATE(plan_limits) ON TABLE public.organizations TO wds_system;
GRANT SELECT(created_at) ON TABLE public.organizations TO wds_system;
GRANT SELECT(deleted_at) ON TABLE public.organizations TO wds_system;
GRANT SELECT(slug) ON TABLE public.organizations TO wds_system;
GRANT SELECT(timezone) ON TABLE public.organizations TO wds_system;
GRANT SELECT(language) ON TABLE public.organizations TO wds_system;
GRANT SELECT(plan),UPDATE(plan) ON TABLE public.organizations TO wds_system;
GRANT SELECT(trial_ends_at),UPDATE(trial_ends_at) ON TABLE public.organizations TO wds_system;
GRANT SELECT(suspended_at),UPDATE(suspended_at) ON TABLE public.organizations TO wds_system;
GRANT SELECT(suspended_reason),UPDATE(suspended_reason) ON TABLE public.organizations TO wds_system;
GRANT SELECT ON TABLE public.plans TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plans TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plant_board_captures TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plant_boards TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plant_models TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.plant_parts TO wds_app;
GRANT SELECT ON TABLE public.platform_admins TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.platform_admins TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.push_subscriptions TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.report_schedules TO wds_app;
GRANT SELECT,UPDATE ON TABLE public.report_schedules TO wds_system;
GRANT SELECT ON TABLE public.retention_policy TO wds_app;
GRANT SELECT ON TABLE public.retention_policy TO wds_system;
GRANT SELECT,INSERT ON TABLE public.revoked_sessions TO wds_app;
GRANT SELECT ON TABLE public.revoked_sessions TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.shift_handovers TO wds_app;
GRANT SELECT ON TABLE public.shift_summary TO wds_app;
GRANT SELECT,INSERT ON TABLE public.shift_summary TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.shifts TO wds_app;
GRANT SELECT ON TABLE public.shifts TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.site_ai_arming TO wds_app;
GRANT SELECT ON TABLE public.site_ai_arming TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sites TO wds_app;
GRANT SELECT ON TABLE public.sites TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.slo_corrections TO wds_app;
GRANT SELECT ON TABLE public.slo_corrections TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.slos TO wds_app;
GRANT SELECT ON TABLE public.slos TO wds_system;
GRANT SELECT ON TABLE public.support_sessions TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.support_sessions TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.tag_formulas TO wds_app;
GRANT SELECT ON TABLE public.tag_formulas TO wds_system;
GRANT SELECT,INSERT ON TABLE public.tag_history TO wds_app;
GRANT SELECT,INSERT,DELETE ON TABLE public.tag_history TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.tag_latest TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.tag_latest TO wds_system;
GRANT SELECT ON TABLE public.tag_rollup_1h TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.tag_rollup_1h TO wds_system;
GRANT SELECT ON TABLE public.tag_rollup_1m TO wds_app;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.tag_rollup_1m TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.tags TO wds_app;
GRANT SELECT ON TABLE public.tags TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.team_members TO wds_app;
GRANT SELECT ON TABLE public.team_members TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.teams TO wds_app;
GRANT SELECT ON TABLE public.teams TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.usage_daily TO wds_app;
GRANT SELECT ON TABLE public.usage_daily TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.users TO wds_app;
GRANT SELECT ON TABLE public.users TO wds_system;
GRANT SELECT(id) ON TABLE public.users TO wds_system;
GRANT SELECT(sub) ON TABLE public.users TO wds_system;
GRANT SELECT(display_name) ON TABLE public.users TO wds_system;
GRANT SELECT(disabled_at) ON TABLE public.users TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.videos TO wds_app;
GRANT SELECT ON TABLE public.videos TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.vision_event_reviews TO wds_app;
GRANT SELECT ON TABLE public.vision_event_reviews TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.vision_events TO wds_app;
GRANT SELECT,INSERT ON TABLE public.vision_events TO wds_system;
GRANT SELECT ON TABLE public.vision_metrics TO wds_app;
GRANT SELECT,INSERT,DELETE ON TABLE public.vision_metrics TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.vision_model_versions TO wds_app;
GRANT SELECT ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(status) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(artifact_key) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(sha256) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(size_bytes) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(imgsz) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(stride) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(classes) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(ultralytics_version) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(opset) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(failure_reason) ON TABLE public.vision_model_versions TO wds_system;
GRANT UPDATE(class_count) ON TABLE public.vision_model_versions TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.vision_models TO wds_app;
GRANT SELECT ON TABLE public.vision_models TO wds_system;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.vision_rules TO wds_app;
GRANT SELECT ON TABLE public.vision_rules TO wds_system;
GRANT SELECT,INSERT,UPDATE ON TABLE public.webhook_cursor TO wds_system;
GRANT SELECT ON TABLE public.webhook_deliveries TO wds_app;
GRANT SELECT,INSERT,UPDATE ON TABLE public.webhook_deliveries TO wds_system;
GRANT INSERT,DELETE,UPDATE ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT ON TABLE public.webhook_endpoints TO wds_system;
GRANT SELECT(id) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(org_id) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(url) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(events) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(enabled) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(created_by) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(created_at) ON TABLE public.webhook_endpoints TO wds_app;
GRANT SELECT(updated_at) ON TABLE public.webhook_endpoints TO wds_app;
