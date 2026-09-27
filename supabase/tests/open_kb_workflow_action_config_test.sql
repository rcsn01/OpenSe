-- Workflow action configuration is checked for both RPC and direct table writes,
-- then checked again before issue-trigger effects.
BEGIN;

SELECT plan(1);

DO $$
DECLARE
  c_org CONSTANT UUID := 'abca0000-0000-4000-8000-000000000001';
  c_other_org CONSTANT UUID := 'abca0000-0000-4000-8000-000000000002';
  c_owner CONSTANT UUID := 'abca0000-0000-4000-8000-000000000010';
  c_member CONSTANT UUID := 'abca0000-0000-4000-8000-000000000011';
  c_no_seat CONSTANT UUID := 'abca0000-0000-4000-8000-000000000012';
  c_other_owner CONSTANT UUID := 'abca0000-0000-4000-8000-000000000013';
  v_shared_action_contract_cases CONSTANT JSONB := $workflow_action_contract_cases$
[
  {"id":"assign-users-duplicate-id","action_type":"assign_users","config":{"profile_ids":["abca0000-0000-4000-8000-000000000011","abca0000-0000-4000-8000-000000000011"]},"accepts":true},
  {"id":"assign-users-mixed-case-uuid","action_type":"assign_users","config":{"profile_ids":["ABCA0000-0000-4000-8000-000000000011"]},"accepts":true},
  {"id":"assign-users-not-array","action_type":"assign_users","config":{"profile_ids":"abca0000-0000-4000-8000-000000000011"},"accepts":false,"error_field":"profile_ids"},
  {"id":"assign-users-empty-list","action_type":"assign_users","config":{"profile_ids":[]},"accepts":false,"error_field":"profile_ids"},
  {"id":"assign-users-empty-uuid","action_type":"assign_users","config":{"profile_ids":[""]},"accepts":false,"error_field":"profile_ids[0]"},
  {"id":"assign-users-malformed-profile-uuid","action_type":"assign_users","config":{"profile_ids":["private-invalid-profile"]},"accepts":false,"error_field":"profile_ids[0]"},
  {"id":"assign-users-non-string-entry","action_type":"assign_users","config":{"profile_ids":[42]},"accepts":false,"error_field":"profile_ids[0]"},
  {"id":"assign-users-unknown-key","action_type":"assign_users","config":{"profile_ids":["abca0000-0000-4000-8000-000000000011"],"unexpected":true},"accepts":false,"error_field":"config.unexpected"},
  {"id":"assign-team-valid-uuid","action_type":"assign_team","config":{"team_id":"abca0000-0000-4000-8000-000000000099"},"accepts":true},
  {"id":"assign-team-mixed-case-uuid","action_type":"assign_team","config":{"team_id":"ABCA0000-0000-4000-8000-000000000099"},"accepts":true},
  {"id":"assign-team-missing-id","action_type":"assign_team","config":{},"accepts":false,"error_field":"team_id"},
  {"id":"assign-team-empty-id","action_type":"assign_team","config":{"team_id":""},"accepts":false,"error_field":"team_id"},
  {"id":"assign-team-malformed-id","action_type":"assign_team","config":{"team_id":"not-a-team-uuid"},"accepts":false,"error_field":"team_id"},
  {"id":"assign-team-non-string-id","action_type":"assign_team","config":{"team_id":42},"accepts":false,"error_field":"team_id"},
  {"id":"assign-team-unknown-key","action_type":"assign_team","config":{"team_id":"abca0000-0000-4000-8000-000000000099","extra":true},"accepts":false,"error_field":"config.extra"},
  {"id":"due-date-absolute-first-day","action_type":"set_due_date","config":{"mode":"absolute","date":"0001-01-01"},"accepts":true},
  {"id":"due-date-absolute-leap-day","action_type":"set_due_date","config":{"mode":"absolute","date":"2000-02-29"},"accepts":true},
  {"id":"due-date-absolute-last-day","action_type":"set_due_date","config":{"mode":"absolute","date":"9999-12-31"},"accepts":true},
  {"id":"due-date-relative-zero","action_type":"set_due_date","config":{"mode":"relative","days":0},"accepts":true},
  {"id":"due-date-relative-negative","action_type":"set_due_date","config":{"mode":"relative","days":-1},"accepts":true},
  {"id":"due-date-unsupported-mode","action_type":"set_due_date","config":{"mode":"calendar","date":"2026-06-20"},"accepts":false,"error_field":"mode"},
  {"id":"due-date-missing-mode","action_type":"set_due_date","config":{"date":"2026-06-20"},"accepts":false,"error_field":"mode"},
  {"id":"due-date-absolute-missing-date","action_type":"set_due_date","config":{"mode":"absolute"},"accepts":false,"error_field":"date"},
  {"id":"due-date-absolute-non-string-date","action_type":"set_due_date","config":{"mode":"absolute","date":20260620},"accepts":false,"error_field":"date"},
  {"id":"due-date-year-zero","action_type":"set_due_date","config":{"mode":"absolute","date":"0000-01-01"},"accepts":false,"error_field":"date"},
  {"id":"due-date-century-not-leap","action_type":"set_due_date","config":{"mode":"absolute","date":"1900-02-29"},"accepts":false,"error_field":"date"},
  {"id":"due-date-impossible-day","action_type":"set_due_date","config":{"mode":"absolute","date":"2026-02-30"},"accepts":false,"error_field":"date"},
  {"id":"due-date-invalid-format","action_type":"set_due_date","config":{"mode":"absolute","date":"2026-2-03"},"accepts":false,"error_field":"date"},
  {"id":"due-date-timestamp","action_type":"set_due_date","config":{"mode":"absolute","date":"2026-06-20T00:00:00Z"},"accepts":false,"error_field":"date"},
  {"id":"due-date-relative-missing-days","action_type":"set_due_date","config":{"mode":"relative"},"accepts":false,"error_field":"days"},
  {"id":"due-date-relative-string-days","action_type":"set_due_date","config":{"mode":"relative","days":"3"},"accepts":false,"error_field":"days"},
  {"id":"due-date-relative-fractional-days","action_type":"set_due_date","config":{"mode":"relative","days":1.5},"accepts":false,"error_field":"days"},
  {"id":"due-date-days-over-integer-range","action_type":"set_due_date","config":{"mode":"relative","days":2147483648},"accepts":false,"error_field":"days"},
  {"id":"due-date-days-under-integer-range","action_type":"set_due_date","config":{"mode":"relative","days":-2147483649},"accepts":false,"error_field":"days"},
  {"id":"due-date-absolute-unknown-key","action_type":"set_due_date","config":{"mode":"absolute","date":"2026-06-20","days":1},"accepts":false,"error_field":"config.days"},
  {"id":"due-date-relative-unknown-key","action_type":"set_due_date","config":{"mode":"relative","days":1,"date":"2026-06-20"},"accepts":false,"error_field":"config.date"},
  {"id":"comment-valid-text","action_type":"add_comment","config":{"text":"Ready for review"},"accepts":true},
  {"id":"comment-non-ascii-whitespace","action_type":"add_comment","config":{"text":"\u00a0"},"accepts":true},
  {"id":"comment-missing-text","action_type":"add_comment","config":{},"accepts":false,"error_field":"text"},
  {"id":"comment-ascii-whitespace-only","action_type":"add_comment","config":{"text":" \t\n\u000b\u000c\r"},"accepts":false,"error_field":"text"},
  {"id":"comment-non-string-text","action_type":"add_comment","config":{"text":12},"accepts":false,"error_field":"text"},
  {"id":"comment-unknown-key","action_type":"add_comment","config":{"text":"valid","silent":true},"accepts":false,"error_field":"config.silent"},
  {"id":"subtasks-valid-with-blank-draft","action_type":"create_subtasks","config":{"items":[{"title":"  "},{"title":"Review"}]},"accepts":true},
  {"id":"subtasks-null-optional-fields","action_type":"create_subtasks","config":{"items":[{"title":"Review","state_id":null,"priority":null}]},"accepts":true},
  {"id":"subtasks-all-valid-priorities","action_type":"create_subtasks","config":{"items":[{"title":"None","priority":"none"},{"title":"Low","priority":"low"},{"title":"Medium","priority":"medium"},{"title":"High","priority":"high"},{"title":"Urgent","priority":"urgent"}]},"accepts":true},
  {"id":"subtasks-tab-newline-title","action_type":"create_subtasks","config":{"items":[{"title":"Keep"},{"title":"\tTab and newline\ncontent"}]},"accepts":true},
  {"id":"subtasks-items-not-array","action_type":"create_subtasks","config":{"items":"not-an-array"},"accepts":false,"error_field":"items"},
  {"id":"subtasks-empty-items","action_type":"create_subtasks","config":{"items":[]},"accepts":false,"error_field":"items"},
  {"id":"subtasks-all-blank","action_type":"create_subtasks","config":{"items":[{"title":" "},{"title":"\t\n\u000b\u000c"}]},"accepts":false,"error_field":"items"},
  {"id":"subtasks-non-object-item","action_type":"create_subtasks","config":{"items":[null,{"title":"Review"}]},"accepts":false,"error_field":"items[0]"},
  {"id":"subtasks-missing-title","action_type":"create_subtasks","config":{"items":[{"priority":"high"}]},"accepts":false,"error_field":"items[0].title"},
  {"id":"subtasks-non-string-title","action_type":"create_subtasks","config":{"items":[{"title":2}]},"accepts":false,"error_field":"items[0].title"},
  {"id":"subtasks-malformed-state-id","action_type":"create_subtasks","config":{"items":[{"title":"Review","state_id":"bad"}]},"accepts":false,"error_field":"items[0].state_id"},
  {"id":"subtasks-empty-state-id","action_type":"create_subtasks","config":{"items":[{"title":"Review","state_id":""}]},"accepts":false,"error_field":"items[0].state_id"},
  {"id":"subtasks-non-string-state-id","action_type":"create_subtasks","config":{"items":[{"title":"Review","state_id":42}]},"accepts":false,"error_field":"items[0].state_id"},
  {"id":"subtasks-invalid-priority","action_type":"create_subtasks","config":{"items":[{"title":"Review","priority":"critical"}]},"accepts":false,"error_field":"items[0].priority"},
  {"id":"subtasks-non-string-priority","action_type":"create_subtasks","config":{"items":[{"title":"Review","priority":4}]},"accepts":false,"error_field":"items[0].priority"},
  {"id":"subtasks-unknown-top-level-key","action_type":"create_subtasks","config":{"items":[{"title":"Review"}],"mode":"bad"},"accepts":false,"error_field":"config.mode"},
  {"id":"subtasks-unknown-item-key","action_type":"create_subtasks","config":{"items":[{"title":"Review","extra":true}]},"accepts":false,"error_field":"items[0].extra"},
  {"id":"unsupported-action-type","action_type":"new_action","config":{},"accepts":false,"error_field":"action_type"},
  {"id":"config-root-null","action_type":"add_comment","config":null,"accepts":false,"error_field":"config"},
  {"id":"config-root-array","action_type":"add_comment","config":[],"accepts":false,"error_field":"config"},
  {"id":"config-root-scalar","action_type":"add_comment","config":42,"accepts":false,"error_field":"config"}
]
$workflow_action_contract_cases$::JSONB;
  c_bad_create CONSTANT TEXT := 'contract-invalid-create';
  c_bad_update CONSTANT TEXT := 'contract-invalid-update';
  c_failed_issue_team CONSTANT UUID := 'abca0000-0000-4000-8000-000000000101';
  c_failed_issue_member CONSTANT UUID := 'abca0000-0000-4000-8000-000000000102';
  c_failed_issue_state CONSTANT UUID := 'abca0000-0000-4000-8000-000000000103';
  v_project UUID;
  v_project_other UUID;
  v_project_external UUID;
  v_project_move UUID;
  v_state UUID;
  v_orgwide_state UUID;
  v_other_state UUID;
  v_state_same_project UUID;
  v_external_state UUID;
  v_stale_state UUID;
  v_deleted_state UUID;
  v_team UUID;
  v_team_later UUID;
  v_rule_rpc UUID;
  v_rule_direct UUID;
  v_rule_shared UUID;
  v_rule_other UUID;
  v_rule_update UUID;
  v_rule_effects UUID;
  v_rule_state_entered UUID;
  v_rule_bad_team UUID;
  v_rule_bad_member UUID;
  v_rule_move UUID;
  v_bad_member_action UUID;
  v_stale_state_action UUID;
  v_reactivation_action UUID;
  v_direct_comment_action UUID;
  v_issue UUID;
  v_error_seen BOOLEAN;
  v_error TEXT;
  v_error_sqlstate TEXT;
  v_case RECORD;
  v_rows_before BIGINT;
  v_action kb.workflow_rule_actions%ROWTYPE;
  v_issue_row kb.issues%ROWTYPE;
BEGIN
  UPDATE public.platform_instance_settings SET max_organisations = 1000 WHERE id = true;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  VALUES
    ('00000000-0000-0000-0000-000000000000', c_owner, 'authenticated', 'authenticated',
     'workflow-contract-owner@test.invalid', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Contract Owner"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', c_member, 'authenticated', 'authenticated',
     'workflow-contract-member@test.invalid', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Contract Member"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', c_no_seat, 'authenticated', 'authenticated',
     'workflow-contract-no-seat@test.invalid', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Contract No Seat"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', c_other_owner, 'authenticated', 'authenticated',
     'workflow-contract-other@test.invalid', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Contract Other Owner"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()), '', '', '', '')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, email, full_name)
  VALUES
    (c_owner, 'workflow-contract-owner@test.invalid', 'Workflow Contract Owner'),
    (c_member, 'workflow-contract-member@test.invalid', 'Workflow Contract Member'),
    (c_no_seat, 'workflow-contract-no-seat@test.invalid', 'Workflow Contract No Seat'),
    (c_other_owner, 'workflow-contract-other@test.invalid', 'Workflow Contract Other Owner')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.organisations (id, name, owner_id)
  VALUES
    (c_org, 'Workflow Contract Organisation', c_owner),
    (c_other_org, 'Workflow Contract Other Organisation', c_other_owner);

  INSERT INTO public.organisation_members (org_id, user_id, role)
  VALUES (c_org, c_member, 'member'), (c_org, c_no_seat, 'member');

  -- Give the action target a seat; deliberately leave c_no_seat without one.
  INSERT INTO public.organisation_member_app_seats (org_member_id, app_code)
  SELECT id, 'open-kb'
  FROM public.organisation_members
  WHERE org_id = c_org AND user_id = c_member;

  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_org, 'Workflow Contract Project', 'WCP') RETURNING id INTO v_project;
  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_org, 'Workflow Contract Other Project', 'WCO') RETURNING id INTO v_project_other;
  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_other_org, 'Workflow Contract External Project', 'WCE') RETURNING id INTO v_project_external;
  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_org, 'Workflow Contract Move Project', 'WCM') RETURNING id INTO v_project_move;

  SELECT id INTO v_state FROM kb.states WHERE project_id = v_project AND is_default ORDER BY sort_order LIMIT 1;
  SELECT id INTO v_other_state FROM kb.states WHERE project_id = v_project_other AND is_default ORDER BY sort_order LIMIT 1;
  SELECT id INTO v_state_same_project FROM kb.states WHERE project_id = v_project AND NOT is_default ORDER BY sort_order LIMIT 1;
  SELECT id INTO v_external_state FROM kb.states WHERE project_id = v_project_external AND is_default ORDER BY sort_order LIMIT 1;
  INSERT INTO kb.states (organisation_id, project_id, name, group_key)
  VALUES (c_org, NULL, 'Contract organisation-wide state', 'started') RETURNING id INTO v_orgwide_state;
  INSERT INTO kb.states (organisation_id, project_id, name, group_key)
  VALUES (c_org, v_project, 'Contract stale-state target', 'started') RETURNING id INTO v_stale_state;
  INSERT INTO kb.states (organisation_id, project_id, name, group_key)
  VALUES (c_org, v_project, 'Contract deleted-state target', 'started') RETURNING id INTO v_deleted_state;
  UPDATE kb.states SET deleted_at = timezone('utc'::text, now()) WHERE id = v_deleted_state;
  INSERT INTO kb.teams (organisation_id, name, slug)
  VALUES (c_org, 'Workflow Contract Team', 'workflow-contract-team') RETURNING id INTO v_team;

  INSERT INTO public.organisation_members (org_id, user_id, role)
  VALUES (c_other_org, c_other_owner, 'owner')
  ON CONFLICT (org_id, user_id) DO NOTHING;

  -- 1. All five accepted config shapes pass through the atomic RPC.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', c_owner::text, true);

  PERFORM kb.create_workflow_rule(jsonb_build_object(
    'organisation_id', c_org,
    'project_id', v_project,
    'name', 'Contract RPC valid actions',
    'trigger_event', 'issue_created',
    'enabled', false,
    'actions', jsonb_build_array(
      jsonb_build_object('action_type', 'assign_users', 'config', jsonb_build_object('profile_ids', jsonb_build_array(c_member::text, c_member::text))),
      jsonb_build_object('action_type', 'assign_team', 'config', jsonb_build_object('team_id', v_team::text)),
      jsonb_build_object('action_type', 'set_due_date', 'config', jsonb_build_object('mode', 'relative', 'days', 0)),
      jsonb_build_object('action_type', 'add_comment', 'config', jsonb_build_object('text', 'valid RPC comment')),
      jsonb_build_object('action_type', 'create_subtasks', 'config', jsonb_build_object('items', jsonb_build_array(
        jsonb_build_object('title', '  ', 'state_id', NULL, 'priority', NULL),
        jsonb_build_object('title', 'RPC subtask', 'state_id', v_state::text, 'priority', NULL)
      )))
    )
  ));
  SELECT id INTO v_rule_rpc FROM kb.workflow_rules
  WHERE organisation_id = c_org AND project_id = v_project AND name = 'Contract RPC valid actions' AND deleted_at IS NULL;
  IF v_rule_rpc IS NULL OR (SELECT count(*) FROM kb.workflow_rule_actions WHERE rule_id = v_rule_rpc AND deleted_at IS NULL) <> 5 THEN
    RAISE EXCEPTION 'RPC did not persist all five accepted workflow action types';
  END IF;
  IF (SELECT jsonb_array_length(config -> 'profile_ids') FROM kb.workflow_rule_actions WHERE rule_id = v_rule_rpc AND action_type = 'assign_users') <> 2
    OR EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = v_rule_rpc AND config ? 'action_type')
  THEN RAISE EXCEPTION 'Action/config pairing or duplicate profile IDs were not preserved'; END IF;

  -- 2. A direct authenticated parent/action write follows the same validator.
  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, enabled)
  VALUES (c_org, v_project, 'Contract direct valid actions', 'issue_created', false)
  RETURNING id INTO v_rule_direct;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order)
  VALUES
    (c_org, v_project, v_rule_direct, 'add_comment', '{"text":"valid direct comment"}'::jsonb, 10),
    (c_org, v_project, v_rule_direct, 'create_subtasks', jsonb_build_object('items', jsonb_build_array(
      jsonb_build_object('title', 'Project-state subtask', 'state_id', v_state::text, 'priority', 'high')
    )), 20),
    (c_org, v_project, v_rule_direct, 'create_subtasks', jsonb_build_object('items', jsonb_build_array(
      jsonb_build_object('title', 'Organisation-state subtask', 'state_id', v_orgwide_state::text)
    )), 30);
  SELECT id INTO v_direct_comment_action FROM kb.workflow_rule_actions
  WHERE rule_id = v_rule_direct AND action_type = 'add_comment' AND deleted_at IS NULL;
  IF (SELECT count(*) FROM kb.workflow_rule_actions
      WHERE rule_id = v_rule_direct AND action_type = 'create_subtasks'
        AND config #>> '{items,0,state_id}' IN (v_state::text, v_orgwide_state::text)) <> 2 THEN
    RAISE EXCEPTION 'Direct action writes did not accept in-project and organisation-wide states';
  END IF;

  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, enabled)
  VALUES (c_org, v_project, 'Contract shared action-shape cases', 'issue_created', false)
  RETURNING id INTO v_rule_shared;

  FOR v_case IN
    SELECT value AS test_case
    FROM jsonb_array_elements(v_shared_action_contract_cases) AS shared_cases(value)
  LOOP
    v_error_seen := false;
    v_error := NULL;
    v_error_sqlstate := NULL;
    BEGIN
      INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
      VALUES (
        c_org,
        v_project,
        v_rule_shared,
        v_case.test_case ->> 'action_type',
        v_case.test_case -> 'config'
      )
      RETURNING * INTO v_action;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS
        v_error_sqlstate = RETURNED_SQLSTATE,
        v_error = MESSAGE_TEXT;
      v_error_seen := true;
    END;

    IF (v_case.test_case ->> 'accepts')::BOOLEAN THEN
      IF v_error_seen THEN
        RAISE EXCEPTION 'Shared action case % unexpectedly failed with SQLSTATE %: %',
          v_case.test_case ->> 'id', v_error_sqlstate, v_error;
      END IF;
      IF v_action.action_type IS DISTINCT FROM (v_case.test_case ->> 'action_type')
        OR v_action.config IS DISTINCT FROM (v_case.test_case -> 'config')
      THEN
        RAISE EXCEPTION 'Shared action case % stored a different action/config pair (SQLSTATE none)',
          v_case.test_case ->> 'id';
      END IF;
    ELSE
      IF NOT v_error_seen THEN
        RAISE EXCEPTION 'Shared action case % was unexpectedly accepted (SQLSTATE none)',
          v_case.test_case ->> 'id';
      ELSIF v_error_sqlstate IS DISTINCT FROM '22023' THEN
        RAISE EXCEPTION 'Shared action case % failed with SQLSTATE %, expected 22023: %',
          v_case.test_case ->> 'id', v_error_sqlstate, v_error;
      END IF;
      IF v_case.test_case ->> 'id' = 'assign-users-malformed-profile-uuid'
        AND position('private-invalid-profile' IN v_error) > 0
      THEN
        RAISE EXCEPTION 'Shared action case % exposed a private config value (SQLSTATE %)',
          v_case.test_case ->> 'id', v_error_sqlstate;
      END IF;
    END IF;
  END LOOP;

  -- Strict JSON shape and scalar checks, including database-context failures.
  FOR v_case IN
    SELECT * FROM (VALUES
      ('profile without seat', 'assign_users', jsonb_build_object('profile_ids', jsonb_build_array(c_no_seat::text))),
      ('positive date overflow', 'set_due_date', '{"mode":"relative","days":2147483647}'::jsonb),
      ('negative date overflow', 'set_due_date', '{"mode":"relative","days":-2147483648}'::jsonb),
      ('state missing', 'create_subtasks', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('title', 'valid', 'state_id', 'abca0000-0000-4000-8000-000000000099')))),
      ('state other project', 'create_subtasks', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('title', 'valid', 'state_id', v_other_state::text)))),
      ('state other organisation', 'create_subtasks', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('title', 'valid', 'state_id', v_external_state::text)))),
      ('state deleted', 'create_subtasks', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('title', 'valid', 'state_id', v_deleted_state::text))))
    ) AS invalid_cases(label, action_type, config)
  LOOP
    v_error_seen := false;
    BEGIN
      INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
      VALUES (c_org, v_project, v_rule_direct, v_case.action_type, v_case.config);
    EXCEPTION WHEN SQLSTATE '22023' THEN
      GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
      v_error_seen := true;
    END;
    IF NOT v_error_seen THEN
      RAISE EXCEPTION 'Invalid direct action was accepted: %', v_case.label;
    END IF;
  END LOOP;

  -- Project/rule/action scopes are checked on inserts and updates.
  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, enabled)
  VALUES (c_org, v_project_other, 'Contract other project rule', 'issue_created', false)
  RETURNING id INTO v_rule_other;

  v_error_seen := false;
  BEGIN
    INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
    VALUES (c_org, v_project, v_rule_other, 'add_comment', '{"text":"wrong parent"}'::jsonb);
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Mis-scoped parent rule action insert was accepted'; END IF;

  v_error_seen := false;
  BEGIN
    INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
    VALUES (c_other_org, v_project, v_rule_direct, 'add_comment', '{"text":"wrong organisation"}'::jsonb);
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Project/organisation mismatch was accepted'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rule_actions SET config = '{"text":"  "}'::jsonb WHERE id = v_direct_comment_action;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_direct_comment_action AND config = '{"text":"valid direct comment"}'::jsonb
  ) THEN RAISE EXCEPTION 'Action config update was not validated atomically'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rule_actions SET action_type = 'not_an_action' WHERE id = v_direct_comment_action;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_direct_comment_action AND action_type = 'add_comment'
  ) THEN RAISE EXCEPTION 'Action type update was not validated atomically'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rule_actions SET rule_id = v_rule_other WHERE id = v_direct_comment_action;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_direct_comment_action AND rule_id = v_rule_direct
  ) THEN RAISE EXCEPTION 'Action rule_id change was not rejected atomically'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rule_actions SET project_id = v_project_other WHERE id = v_direct_comment_action;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_direct_comment_action AND project_id = v_project
  ) THEN RAISE EXCEPTION 'Action project_id change was not rejected atomically'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rule_actions SET organisation_id = c_other_org WHERE id = v_direct_comment_action;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_direct_comment_action AND organisation_id = c_org
  ) THEN RAISE EXCEPTION 'Action organisation_id change was not rejected atomically'; END IF;

  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
  VALUES (c_org, v_project, v_rule_direct, 'add_comment', '{"text":"reactivation baseline"}'::jsonb)
  RETURNING id INTO v_reactivation_action;
  UPDATE kb.workflow_rule_actions SET deleted_at = timezone('utc'::text, now()) WHERE id = v_reactivation_action;
  EXECUTE 'RESET ROLE';
  EXECUTE 'ALTER TABLE kb.workflow_rule_actions DISABLE TRIGGER trg_kb_validate_workflow_rule_action';
  UPDATE kb.workflow_rule_actions SET config = '{"text":"   "}'::jsonb WHERE id = v_reactivation_action;
  EXECUTE 'ALTER TABLE kb.workflow_rule_actions ENABLE TRIGGER trg_kb_validate_workflow_rule_action';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', c_owner::text, true);
  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rule_actions SET deleted_at = NULL WHERE id = v_reactivation_action;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = v_reactivation_action AND config = '{"text":"   "}'::jsonb AND deleted_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Invalid legacy action config was not rejected on reactivation'; END IF;

  v_error_seen := false;
  BEGIN
    INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event)
    VALUES (c_other_org, v_project, 'Contract bad scope rule', 'issue_created');
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Mis-scoped workflow rule insert was accepted'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rules SET project_id = v_project_other WHERE id = v_rule_direct;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules WHERE id = v_rule_direct AND project_id = v_project
  ) THEN RAISE EXCEPTION 'Rule scope move with active children was not rejected atomically'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rules SET organisation_id = c_other_org WHERE id = v_rule_direct;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules WHERE id = v_rule_direct AND organisation_id = c_org
  ) THEN RAISE EXCEPTION 'Rule organisation change was not rejected atomically'; END IF;

  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rules
    SET project_id = v_project_other, deleted_at = timezone('utc'::text, now())
    WHERE id = v_rule_direct;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules WHERE id = v_rule_direct AND project_id = v_project AND deleted_at IS NULL
  ) THEN RAISE EXCEPTION 'Deleted rule scope update stranded active child actions'; END IF;

  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, enabled)
  VALUES (c_org, v_project_move, 'Contract deleted move rule', 'issue_created', false)
  RETURNING id INTO v_rule_move;
  UPDATE kb.workflow_rules SET deleted_at = timezone('utc'::text, now()) WHERE id = v_rule_move;
  v_error_seen := false;
  BEGIN
    UPDATE kb.projects SET organisation_id = c_other_org WHERE id = v_project_move;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.projects WHERE id = v_project_move AND organisation_id = c_org
  ) THEN RAISE EXCEPTION 'Project organisation change stranded a deleted rule'; END IF;

  -- Seed a legacy deleted rule with invalid scope, then prove reactivation checks it.
  -- This temporarily bypasses only the row trigger for the fixture and is rolled back with this test.
  EXECUTE 'RESET ROLE';
  EXECUTE 'ALTER TABLE kb.workflow_rules DISABLE TRIGGER trg_kb_validate_workflow_rule_scope';
  UPDATE kb.workflow_rules SET organisation_id = c_other_org WHERE id = v_rule_move;
  EXECUTE 'ALTER TABLE kb.workflow_rules ENABLE TRIGGER trg_kb_validate_workflow_rule_scope';
  v_error_seen := false;
  BEGIN
    UPDATE kb.workflow_rules SET deleted_at = NULL WHERE id = v_rule_move;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules
    WHERE id = v_rule_move AND organisation_id = c_other_org AND deleted_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Invalid deleted rule scope was not rejected on reactivation'; END IF;

  -- Invalid RPC create and update both roll back parent/action changes atomically.
  v_rows_before := (SELECT count(*) FROM kb.workflow_rule_actions WHERE config = '{"text":"valid before invalid"}'::jsonb);
  v_error_seen := false;
  BEGIN
    PERFORM kb.create_workflow_rule(jsonb_build_object(
      'organisation_id', c_org, 'project_id', v_project, 'name', c_bad_create,
      'trigger_event', 'issue_created', 'actions', jsonb_build_array(
        jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"valid before invalid"}'::jsonb),
        jsonb_build_object('action_type', 'create_subtasks', 'config', '{"items":[]}'::jsonb)
      )
    ));
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR EXISTS (SELECT 1 FROM kb.workflow_rules WHERE name = c_bad_create)
    OR (SELECT count(*) FROM kb.workflow_rule_actions WHERE config = '{"text":"valid before invalid"}'::jsonb) <> v_rows_before
  THEN RAISE EXCEPTION 'Invalid create did not roll back its parent and earlier action'; END IF;

  PERFORM kb.create_workflow_rule(jsonb_build_object(
    'organisation_id', c_org, 'project_id', v_project, 'name', 'Contract rollback update original',
    'trigger_event', 'issue_created', 'enabled', false,
    'actions', jsonb_build_array(jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"old action"}'::jsonb))
  ));
  SELECT id INTO v_rule_update FROM kb.workflow_rules WHERE name = 'Contract rollback update original';
  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', v_rule_update, 'organisation_id', c_org, 'project_id', v_project,
      'name', 'Contract rollback update changed', 'actions', jsonb_build_array(
        jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"replacement before invalid"}'::jsonb),
        jsonb_build_object('action_type', 'create_subtasks', 'config', '{"items":[]}'::jsonb)
      )
    ));
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules WHERE id = v_rule_update AND name = 'Contract rollback update original'
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = v_rule_update AND config = '{"text":"old action"}'::jsonb AND deleted_at IS NULL
  ) OR EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = v_rule_update AND config = '{"text":"replacement before invalid"}'::jsonb
  ) THEN RAISE EXCEPTION 'Invalid update did not restore the parent and prior child'; END IF;

  -- Service-role table writes still pass through the same trigger.
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE service_role';
  v_error_seen := false;
  BEGIN
    INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
    VALUES (c_org, v_project, v_rule_direct, 'add_comment', '{"text":"  "}'::jsonb);
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Service-role action write bypassed validation'; END IF;

  -- Public, anon, authenticated, and service_role cannot call internal functions.
  IF EXISTS (
    SELECT 1
    FROM pg_proc AS p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS acl
    WHERE p.oid IN (
      'kb.validate_workflow_action_config(kb.workflow_rule_actions)'::regprocedure,
      'kb.validate_workflow_rule_action()'::regprocedure,
      'kb.validate_workflow_rule_scope()'::regprocedure,
      'kb.validate_project_workflow_scope()'::regprocedure,
      'kb.apply_workflow_action(kb.issues,kb.workflow_rule_actions)'::regprocedure,
      'kb.run_issue_workflow_rules()'::regprocedure
    ) AND acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
  ) OR has_function_privilege('anon', 'kb.validate_workflow_action_config(kb.workflow_rule_actions)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'kb.validate_workflow_action_config(kb.workflow_rule_actions)', 'EXECUTE')
    OR has_function_privilege('service_role', 'kb.validate_workflow_action_config(kb.workflow_rule_actions)', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.validate_workflow_rule_action()', 'EXECUTE')
    OR has_function_privilege('authenticated', 'kb.validate_workflow_rule_action()', 'EXECUTE')
    OR has_function_privilege('service_role', 'kb.validate_workflow_rule_action()', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.validate_workflow_rule_scope()', 'EXECUTE')
    OR has_function_privilege('authenticated', 'kb.validate_workflow_rule_scope()', 'EXECUTE')
    OR has_function_privilege('service_role', 'kb.validate_workflow_rule_scope()', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.validate_project_workflow_scope()', 'EXECUTE')
    OR has_function_privilege('authenticated', 'kb.validate_project_workflow_scope()', 'EXECUTE')
    OR has_function_privilege('service_role', 'kb.validate_project_workflow_scope()', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.apply_workflow_action(kb.issues,kb.workflow_rule_actions)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'kb.apply_workflow_action(kb.issues,kb.workflow_rule_actions)', 'EXECUTE')
    OR has_function_privilege('service_role', 'kb.apply_workflow_action(kb.issues,kb.workflow_rule_actions)', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.run_issue_workflow_rules()', 'EXECUTE')
    OR has_function_privilege('authenticated', 'kb.run_issue_workflow_rules()', 'EXECUTE')
    OR has_function_privilege('service_role', 'kb.run_issue_workflow_rules()', 'EXECUTE')
  THEN RAISE EXCEPTION 'An internal workflow SECURITY DEFINER function is directly executable'; END IF;

  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', c_owner::text, true);
  v_error_seen := false;
  BEGIN
    PERFORM kb.validate_workflow_action_config(NULL::kb.workflow_rule_actions);
  EXCEPTION WHEN insufficient_privilege THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Authenticated caller directly executed the validator'; END IF;

  -- All accepted effects run together, with state filtering, ordering, and one
  -- workflow activity per matching rule.
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', c_owner::text, true);
  INSERT INTO kb.teams (organisation_id, name, slug)
  VALUES (c_org, 'Workflow Contract Later Team', 'workflow-contract-later-team') RETURNING id INTO v_team_later;

  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, state_id, sort_order, created_at)
  VALUES (c_org, v_project, 'Contract all-effects rule', 'issue_created', v_state, 30, '2026-06-01 00:00:00+00')
  RETURNING id INTO v_rule_effects;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order)
  VALUES
    (c_org, v_project, v_rule_effects, 'assign_users', jsonb_build_object('profile_ids', jsonb_build_array(c_member::text)), 10),
    (c_org, v_project, v_rule_effects, 'assign_team', jsonb_build_object('team_id', v_team::text), 20),
    (c_org, v_project, v_rule_effects, 'set_due_date', '{"mode":"relative","days":1}'::jsonb, 30),
    (c_org, v_project, v_rule_effects, 'add_comment', '{"text":"  Workflow contract comment  "}'::jsonb, 40),
    (c_org, v_project, v_rule_effects, 'create_subtasks', jsonb_build_object('items', jsonb_build_array(
      jsonb_build_object('title', '   ', 'state_id', NULL, 'priority', NULL),
      jsonb_build_object('title', '  Contract subtask  ', 'state_id', NULL, 'priority', NULL),
      jsonb_build_object('title', E'\tTab subtask\n')
    )), 50),
    (c_org, v_project, v_rule_effects, 'set_due_date', '{"mode":"relative","days":2}'::jsonb, 60);

  -- Insert the sort-40 rule before the sort-10 rule so creation order disagrees
  -- with rule order. The final team proves `sort_order` controls execution.
  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, state_id, sort_order, created_at)
  VALUES (c_org, v_project, 'Contract later team rule', 'issue_created', v_state, 40, '2026-06-02 00:00:00+00')
  RETURNING id INTO v_rule_update;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order)
  VALUES (c_org, v_project, v_rule_update, 'assign_team', jsonb_build_object('team_id', v_team_later::text), 10);

  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, state_id, sort_order, created_at)
  VALUES (c_org, v_project, 'Contract earlier team rule', 'issue_created', v_state, 10, '2026-06-03 00:00:00+00')
  RETURNING id INTO v_rule_other;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order)
  VALUES (c_org, v_project, v_rule_other, 'assign_team', jsonb_build_object('team_id', v_team::text), 10);

  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, state_id, sort_order)
  VALUES (c_org, v_project, 'Contract action ordering rule', 'issue_created', v_state, 50)
  RETURNING id INTO v_rule_state_entered;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order, created_at)
  VALUES
    (c_org, v_project, v_rule_state_entered, 'set_due_date', '{"mode":"relative","days":5}'::jsonb, 20, '2026-06-22 00:00:00+00'),
    (c_org, v_project, v_rule_state_entered, 'set_due_date', '{"mode":"relative","days":3}'::jsonb, 10, '2026-06-23 00:00:00+00'),
    (c_org, v_project, v_rule_state_entered, 'set_due_date', '{"mode":"relative","days":4}'::jsonb, 20, '2026-06-21 00:00:00+00');

  INSERT INTO kb.issues (id, organisation_id, project_id, title, priority, state_id, created_by)
  VALUES ('abca0000-0000-4000-8000-000000000201', c_org, v_project, 'Workflow effects issue', 'high', v_state, c_owner)
  RETURNING id INTO v_issue;

  IF NOT EXISTS (SELECT 1 FROM kb.issues WHERE id = v_issue AND team_id = v_team_later AND target_date = CURRENT_DATE + 5)
    OR NOT EXISTS (SELECT 1 FROM kb.issue_assignees WHERE issue_id = v_issue AND profile_id = c_member AND deleted_at IS NULL)
    OR (SELECT count(*) FROM kb.issue_comments WHERE issue_id = v_issue AND description_text = 'Workflow contract comment') <> 1
    OR (SELECT count(*) FROM kb.issues WHERE parent_issue_id = v_issue) <> 2
    OR NOT EXISTS (SELECT 1 FROM kb.issues WHERE parent_issue_id = v_issue AND title = 'Contract subtask' AND state_id IS NULL AND priority = 'high')
    OR NOT EXISTS (SELECT 1 FROM kb.issues WHERE parent_issue_id = v_issue AND title LIKE '%Tab subtask%' AND left(title, 1) = pg_catalog.chr(9) AND right(title, 1) = pg_catalog.chr(10) AND state_id IS NULL AND priority = 'high')
    OR (SELECT count(*) FROM kb.issue_activities WHERE issue_id = v_issue AND name = 'workflow.executed') <> 4
    OR EXISTS (
      SELECT 1
      FROM unnest(ARRAY[v_rule_other, v_rule_effects, v_rule_update, v_rule_state_entered]) AS expected(rule_id)
      WHERE (
        SELECT count(*)
        FROM kb.issue_activities AS activity
        WHERE activity.issue_id = v_issue
          AND activity.name = 'workflow.executed'
          AND activity.payload ->> 'event' = 'workflow.executed'
          AND activity.payload ->> 'entity' = 'workflow_rule'
          AND activity.payload ->> 'entity_id' = expected.rule_id::TEXT
          AND activity.payload -> 'current' ->> 'rule_id' = expected.rule_id::TEXT
          AND activity.payload -> 'current' ->> 'rule_name' = (
            SELECT rule.name FROM kb.workflow_rules AS rule WHERE rule.id = expected.rule_id
          )
          AND activity.payload -> 'current' ->> 'trigger_event' = 'issue_created'
      ) <> 1
    )
  THEN RAISE EXCEPTION 'Issue-created action effects, ordering, or activity payloads changed'; END IF;

  INSERT INTO kb.issues (id, organisation_id, project_id, title, priority, state_id, created_by)
  VALUES ('abca0000-0000-4000-8000-000000000202', c_org, v_project, 'Workflow nonmatching state issue', 'low', v_state_same_project, c_owner)
  RETURNING id INTO v_issue;
  IF EXISTS (SELECT 1 FROM kb.issue_comments WHERE issue_id = v_issue)
    OR EXISTS (SELECT 1 FROM kb.issue_activities WHERE issue_id = v_issue AND name = 'workflow.executed')
  THEN RAISE EXCEPTION 'Issue-created rules ignored their state filter'; END IF;

  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, state_id, sort_order)
  VALUES (c_org, v_project, 'Contract state-entered rule', 'state_entered', v_state, 10)
  RETURNING id INTO v_rule_state_entered;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
  VALUES (c_org, v_project, v_rule_state_entered, 'add_comment', '{"text":"state entered once"}'::jsonb);
  INSERT INTO kb.issues (id, organisation_id, project_id, title, state_id, created_by)
  VALUES ('abca0000-0000-4000-8000-000000000203', c_org, v_project, 'Workflow state transition issue', v_state_same_project, c_owner)
  RETURNING id INTO v_issue;
  UPDATE kb.issues SET state_id = v_state WHERE id = v_issue;
  UPDATE kb.issues SET state_id = v_state, title = 'same state update' WHERE id = v_issue;
  IF (SELECT count(*) FROM kb.issue_comments WHERE issue_id = v_issue AND description_text = 'state entered once') <> 1
    OR (SELECT count(*) FROM kb.issue_activities WHERE issue_id = v_issue AND name = 'workflow.executed') <> 1
    OR NOT EXISTS (
      SELECT 1 FROM kb.issue_activities
      WHERE issue_id = v_issue
        AND name = 'workflow.executed'
        AND payload ->> 'event' = 'workflow.executed'
        AND payload ->> 'entity' = 'workflow_rule'
        AND payload ->> 'entity_id' = v_rule_state_entered::TEXT
        AND payload -> 'current' ->> 'rule_id' = v_rule_state_entered::TEXT
        AND payload -> 'current' ->> 'trigger_event' = 'state_entered'
        AND payload -> 'current' ->> 'previous_state_id' = v_state_same_project::TEXT
        AND payload -> 'current' ->> 'state_id' = v_state::TEXT
    )
  THEN RAISE EXCEPTION 'State-entered rule must fire only on entry to its configured state with the existing payload'; END IF;

  -- A UUID-shaped but non-existent team is allowed at save time and rejected by
  -- the existing issue-team trigger at execution; earlier effects roll back too.
  UPDATE kb.workflow_rules SET enabled = false WHERE project_id = v_project;
  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, enabled)
  VALUES (c_org, v_project, 'Contract invalid team execution', 'issue_created', true)
  RETURNING id INTO v_rule_bad_team;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order)
  VALUES
    (c_org, v_project, v_rule_bad_team, 'add_comment', '{"text":"must roll back"}'::jsonb, 10),
    (c_org, v_project, v_rule_bad_team, 'assign_team', '{"team_id":"abca0000-0000-4000-8000-000000000099"}'::jsonb, 20);
  v_error_seen := false;
  BEGIN
    INSERT INTO kb.issues (id, organisation_id, project_id, title, state_id, created_by)
    VALUES (c_failed_issue_team, c_org, v_project, 'Invalid team execution', v_state, c_owner);
  EXCEPTION WHEN raise_exception THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR EXISTS (SELECT 1 FROM kb.issues WHERE id = c_failed_issue_team)
    OR EXISTS (SELECT 1 FROM kb.issue_comments WHERE issue_id = c_failed_issue_team)
    OR EXISTS (SELECT 1 FROM kb.issue_activities WHERE issue_id = c_failed_issue_team)
  THEN RAISE EXCEPTION 'Invalid team execution did not roll back the issue and earlier action'; END IF;

  UPDATE kb.workflow_rules SET enabled = false WHERE id = v_rule_bad_team;
  INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event, enabled)
  VALUES (c_org, v_project, 'Contract lost-seat execution', 'issue_created', true)
  RETURNING id INTO v_rule_bad_member;
  INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config, sort_order)
  VALUES
    (c_org, v_project, v_rule_bad_member, 'add_comment', '{"text":"must roll back before stale profile"}'::jsonb, 10),
    (c_org, v_project, v_rule_bad_member, 'assign_users', jsonb_build_object('profile_ids', jsonb_build_array(c_member::text)), 20);
  SELECT id INTO v_bad_member_action FROM kb.workflow_rule_actions
  WHERE rule_id = v_rule_bad_member AND action_type = 'assign_users' AND deleted_at IS NULL;
  EXECUTE 'RESET ROLE';
  DELETE FROM public.organisation_member_app_seats
  WHERE org_member_id = (SELECT id FROM public.organisation_members WHERE org_id = c_org AND user_id = c_member)
    AND app_code = 'open-kb';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', c_owner::text, true);
  v_error_seen := false;
  BEGIN
    INSERT INTO kb.issues (id, organisation_id, project_id, title, state_id, created_by)
    VALUES (c_failed_issue_member, c_org, v_project, 'Lost seat execution', v_state, c_owner);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    v_error_seen := true;
  END;
  IF NOT v_error_seen OR position(v_rule_bad_member::TEXT IN v_error) = 0
    OR position(v_bad_member_action::TEXT IN v_error) = 0
    OR EXISTS (SELECT 1 FROM kb.issues WHERE id = c_failed_issue_member)
    OR EXISTS (SELECT 1 FROM kb.issue_comments WHERE issue_id = c_failed_issue_member)
    OR EXISTS (SELECT 1 FROM kb.issue_activities WHERE issue_id = c_failed_issue_member)
  THEN RAISE EXCEPTION 'Lost-seat action must report its rule/action and roll back the issue transaction'; END IF;

  UPDATE kb.workflow_rules SET enabled = false WHERE id = v_rule_bad_member;
  UPDATE kb.workflow_rules SET enabled = true WHERE id = v_rule_rpc;
  -- Replace the non-executing RPC fixture's actions with a stale-state action.
  PERFORM kb.update_workflow_rule(jsonb_build_object(
    'id', v_rule_rpc, 'organisation_id', c_org, 'project_id', v_project,
    'actions', jsonb_build_array(
      jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"must roll back before stale state"}'::jsonb, 'sort_order', 10),
      jsonb_build_object('action_type', 'create_subtasks', 'config', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('title', 'stale state child', 'state_id', v_stale_state::text))), 'sort_order', 20)
    )
  ));
  SELECT id INTO v_stale_state_action FROM kb.workflow_rule_actions
  WHERE rule_id = v_rule_rpc AND action_type = 'create_subtasks' AND deleted_at IS NULL;
  EXECUTE 'RESET ROLE';
  UPDATE kb.states SET deleted_at = timezone('utc'::text, now()) WHERE id = v_stale_state;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', c_owner::text, true);
  v_error_seen := false;
  BEGIN
    INSERT INTO kb.issues (id, organisation_id, project_id, title, state_id, created_by)
    VALUES (c_failed_issue_state, c_org, v_project, 'Deleted state execution', v_state, c_owner);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    v_error_seen := true;
  END;
  IF NOT v_error_seen OR position(v_rule_rpc::TEXT IN v_error) = 0
    OR position(v_stale_state_action::TEXT IN v_error) = 0
    OR EXISTS (SELECT 1 FROM kb.issues WHERE id = c_failed_issue_state)
    OR EXISTS (SELECT 1 FROM kb.issue_comments WHERE issue_id = c_failed_issue_state)
    OR EXISTS (SELECT 1 FROM kb.issue_activities WHERE issue_id = c_failed_issue_state)
  THEN RAISE EXCEPTION 'Deleted-state action must report its rule/action and roll back the issue transaction'; END IF;

  -- A synthetic malformed row cannot bypass validation by calling the executor.
  EXECUTE 'RESET ROLE';
  SELECT i.* INTO v_issue_row FROM kb.issues AS i WHERE i.id = 'abca0000-0000-4000-8000-000000000201';
  SELECT a.* INTO v_action FROM kb.workflow_rule_actions AS a
  WHERE a.rule_id = v_rule_direct AND a.action_type = 'add_comment' LIMIT 1;
  v_action.config := '{"text":"   "}'::jsonb;
  v_error_seen := false;
  BEGIN
    PERFORM kb.apply_workflow_action(v_issue_row, v_action);
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR EXISTS (SELECT 1 FROM kb.issue_comments WHERE issue_id = v_issue_row.id AND description_text = '')
  THEN RAISE EXCEPTION 'Executor accepted malformed synthetic action config'; END IF;

  -- Ensure newly saved null state and priority values preserve the existing
  -- executor semantics: state stays NULL and priority inherits the parent.
  IF EXISTS (
    SELECT 1 FROM kb.issues
    WHERE parent_issue_id = 'abca0000-0000-4000-8000-000000000201'
      AND title = 'Contract subtask' AND state_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'Subtask null state unexpectedly inherited a project state'; END IF;

  EXECUTE 'RESET ROLE';
END;
$$;

SELECT pass('workflow action configs, row scope, runtime checks, and internal ACLs are enforced');
SELECT * FROM finish();

ROLLBACK;
