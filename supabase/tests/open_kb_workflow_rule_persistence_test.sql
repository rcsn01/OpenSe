-- Workflow rule RPC persistence and RLS contract.
-- Each call runs as the authenticated caller so table policies remain active.
BEGIN;

SELECT plan(1);

DO $$
DECLARE
  c_org_o CONSTANT UUID := 'eeee5555-0000-4000-8000-0000000000e0';
  c_org_x CONSTANT UUID := 'ffff6666-0000-4000-8000-0000000000f0';
  c_user_o CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000001';
  c_user_l CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000002';
  c_user_x CONSTANT UUID := 'ffff6666-0000-4000-8000-000000000001';
  c_rule_edit CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000010';
  c_rule_state CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000011';
  c_rule_delete CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000012';
  c_rule_misscoped CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000013';
  c_action_edit CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000020';
  c_action_edit_deleted CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000021';
  c_action_delete_1 CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000022';
  c_action_delete_2 CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000023';
  c_action_delete_old CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000024';
  c_action_misscoped CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000025';
  c_action_bad_scope CONSTANT UUID := 'eeee5555-0000-4000-8000-000000000026';
  c_old_deleted_at CONSTANT TIMESTAMPTZ := '2020-01-02 03:04:05+00';
  c_previous_updated_at CONSTANT TIMESTAMPTZ := '2020-02-03 04:05:06+00';
  v_project_a UUID;
  v_project_b UUID;
  v_project_x UUID;
  v_state_a UUID;
  v_member_id UUID;
  v_limited_role_id UUID;
  v_rule_id UUID;
  v_replacement_action_id UUID;
  v_deleted_at TIMESTAMPTZ;
  v_before JSONB;
  v_count_before BIGINT;
  v_error TEXT;
  v_error_seen BOOLEAN;
BEGIN
  UPDATE public.platform_instance_settings
  SET max_organisations = 1000
  WHERE id = true;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  VALUES
    ('00000000-0000-0000-0000-000000000000', c_user_o, 'authenticated', 'authenticated',
     'workflow-owner@orgo.test', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Owner"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()),
     '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', c_user_l, 'authenticated', 'authenticated',
     'workflow-limited@orgo.test', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Limited"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()),
     '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', c_user_x, 'authenticated', 'authenticated',
     'workflow-owner@orgx.test', extensions.crypt('!Password1', extensions.gen_salt('bf')),
     timezone('utc'::text, now()), '{"provider":"email","providers":["email"]}'::jsonb,
     '{"full_name":"Workflow Other Owner"}'::jsonb, timezone('utc'::text, now()), timezone('utc'::text, now()),
     '', '', '', '')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, email, full_name)
  VALUES
    (c_user_o, 'workflow-owner@orgo.test', 'Workflow Owner'),
    (c_user_l, 'workflow-limited@orgo.test', 'Workflow Limited'),
    (c_user_x, 'workflow-owner@orgx.test', 'Workflow Other Owner')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.organisations (id, name, owner_id)
  VALUES (c_org_o, 'Workflow Organisation O', c_user_o), (c_org_x, 'Workflow Organisation X', c_user_x);

  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_org_o, 'Workflow Project A', 'WFA')
  RETURNING id INTO v_project_a;

  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_org_o, 'Workflow Project B', 'WFB')
  RETURNING id INTO v_project_b;

  INSERT INTO kb.projects (organisation_id, name, identifier)
  VALUES (c_org_x, 'Workflow Project X', 'WFX')
  RETURNING id INTO v_project_x;

  INSERT INTO kb.states (organisation_id, project_id, name, group_key)
  VALUES (c_org_o, v_project_a, 'Workflow status A', 'started')
  RETURNING id INTO v_state_a;


  INSERT INTO kb.workflow_rules (
    id, organisation_id, project_id, name, trigger_event, state_id, enabled, sort_order, updated_at
  )
  VALUES
    (c_rule_edit, c_org_o, v_project_a, 'Seeded editable workflow', 'issue_created', v_state_a, true, 35, c_previous_updated_at),
    (c_rule_state, c_org_o, v_project_a, 'Seeded state workflow', 'state_entered', v_state_a, true, 40, c_previous_updated_at),
    (c_rule_delete, c_org_o, v_project_a, 'Seeded deletable workflow', 'issue_created', NULL, true, 50, c_previous_updated_at),
    (c_rule_misscoped, c_org_o, v_project_b, 'Parent in project B', 'issue_created', NULL, true, 60, c_previous_updated_at);

  INSERT INTO kb.workflow_rule_actions (
    id, organisation_id, project_id, rule_id, action_type, config, sort_order, deleted_at
  )
  VALUES
    (c_action_edit, c_org_o, v_project_a, c_rule_edit, 'add_comment', '{"text":"original"}'::jsonb, 10, NULL),
    (c_action_edit_deleted, c_org_o, v_project_a, c_rule_edit, 'set_due_date', '{"mode":"relative","days":2}'::jsonb, 20, c_old_deleted_at),
    (c_action_delete_1, c_org_o, v_project_a, c_rule_delete, 'add_comment', '{"text":"first"}'::jsonb, 10, NULL),
    (c_action_delete_2, c_org_o, v_project_a, c_rule_delete, 'add_comment', '{"text":"second"}'::jsonb, 20, NULL),
    (c_action_delete_old, c_org_o, v_project_a, c_rule_delete, 'set_due_date', '{"mode":"relative","days":9}'::jsonb, 30, c_old_deleted_at),
    (c_action_misscoped, c_org_o, v_project_b, c_rule_misscoped, 'add_comment', '{"text":"scoped to project B"}'::jsonb, 10, NULL);

  -- A child whose row scope disagrees with its parent must be rejected rather
  -- than seeded as the legacy mismatch the new trigger now prevents.
  v_error_seen := false;
  BEGIN
    INSERT INTO kb.workflow_rule_actions (
      id, organisation_id, project_id, rule_id, action_type, config, sort_order, deleted_at
    ) VALUES (
      c_action_bad_scope, c_org_o, v_project_a, c_rule_misscoped,
      'add_comment', '{"text":"bad scope"}'::jsonb, 10, NULL
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_error_seen := true;
  END;
  IF NOT v_error_seen OR EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_bad_scope) THEN
    RAISE EXCEPTION 'Mis-scoped action insert must fail with SQLSTATE 22023';
  END IF;

  -- The limited seat-holder can view and access the project, but cannot edit it.
  INSERT INTO public.organisation_members (org_id, user_id, role)
  VALUES (c_org_o, c_user_l, 'member')
  RETURNING id INTO v_member_id;

  INSERT INTO public.organisation_member_app_seats (org_member_id, app_code)
  VALUES (v_member_id, 'open-kb');

  INSERT INTO kb.roles (organisation_id, name, role_rank)
  VALUES (c_org_o, 'Workflow View Only', 10)
  RETURNING id INTO v_limited_role_id;

  INSERT INTO kb.role_permissions (role_id, permission_code)
  VALUES (v_limited_role_id, 'projects.view');

  UPDATE kb.organisation_member_roles
  SET role_id = v_limited_role_id
  WHERE org_member_id = v_member_id;

  INSERT INTO kb.project_members (organisation_id, project_id, profile_id, role)
  VALUES (c_org_o, v_project_a, c_user_l, 'member');

  -- Check the explicit function ACLs and caller mode before using the API.
  IF has_function_privilege('anon', 'kb.create_workflow_rule(jsonb)', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.update_workflow_rule(jsonb)', 'EXECUTE')
    OR has_function_privilege('anon', 'kb.delete_workflow_rule(jsonb)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Anonymous callers must not execute workflow persistence RPCs';
  END IF;

  IF NOT has_function_privilege('authenticated', 'kb.create_workflow_rule(jsonb)', 'EXECUTE')
    OR NOT has_function_privilege('authenticated', 'kb.update_workflow_rule(jsonb)', 'EXECUTE')
    OR NOT has_function_privilege('authenticated', 'kb.delete_workflow_rule(jsonb)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Authenticated callers must execute workflow persistence RPCs';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'kb'
      AND p.proname IN ('create_workflow_rule', 'update_workflow_rule', 'delete_workflow_rule')
      AND p.prosecdef
  ) OR (
    SELECT count(*)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'kb'
      AND p.proname IN ('create_workflow_rule', 'update_workflow_rule', 'delete_workflow_rule')
      AND pg_get_function_identity_arguments(p.oid) = 'p_input jsonb'
  ) <> 3 THEN
    RAISE EXCEPTION 'Workflow persistence functions must be SECURITY INVOKER jsonb RPCs';
  END IF;

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', c_user_o::text, true);

  -- Create uses table defaults and derives all action scope from the parent.
  PERFORM kb.create_workflow_rule(jsonb_build_object(
    'organisation_id', c_org_o,
    'project_id', v_project_a,
    'name', 'Atomic ordered workflow',
    'trigger_event', 'issue_created',
    'actions', jsonb_build_array(
      jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"first"}'::jsonb),
      jsonb_build_object('action_type', 'set_due_date', 'config', '{"mode":"relative","days":3}'::jsonb, 'sort_order', 25),
      jsonb_build_object('action_type', 'create_subtasks', 'config', '{"items":[{"title":"third"}]}'::jsonb, 'sort_order', NULL)
    )
  ));

  SELECT id INTO v_rule_id
  FROM kb.workflow_rules
  WHERE organisation_id = c_org_o
    AND project_id = v_project_a
    AND name = 'Atomic ordered workflow'
    AND deleted_at IS NULL;

  IF v_rule_id IS NULL THEN RAISE EXCEPTION 'Create did not persist its rule'; END IF;
  IF NOT (SELECT enabled AND sort_order = 0 AND state_id IS NULL
          FROM kb.workflow_rules WHERE id = v_rule_id) THEN
    RAISE EXCEPTION 'Create did not preserve enabled/sort/state defaults';
  END IF;

  IF (SELECT array_agg(sort_order ORDER BY sort_order)
      FROM kb.workflow_rule_actions WHERE rule_id = v_rule_id AND deleted_at IS NULL) <> ARRAY[10, 25, 30] THEN
    RAISE EXCEPTION 'Create action sort-order defaults were not preserved';
  END IF;

  IF (SELECT count(*) FROM kb.workflow_rule_actions
      WHERE rule_id = v_rule_id
        AND organisation_id = c_org_o
        AND project_id = v_project_a
        AND deleted_at IS NULL) <> 3
    OR EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = v_rule_id AND project_id <> v_project_a)
    OR NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = v_rule_id AND action_type = 'set_due_date' AND config = '{"mode":"relative","days":3}'::jsonb AND sort_order = 25)
    OR NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = v_rule_id AND action_type = 'create_subtasks' AND config = '{"items":[{"title":"third"}]}'::jsonb AND sort_order = 30) THEN
    RAISE EXCEPTION 'Create action contents or scope were not preserved';
  END IF;

  -- A failing later child insert rolls the parent and earlier action insert back.
  SELECT count(*) INTO v_count_before
  FROM kb.workflow_rule_actions
  WHERE config = '{"text":"valid first"}'::jsonb;

  v_error_seen := false;
  BEGIN
    PERFORM kb.create_workflow_rule(jsonb_build_object(
      'organisation_id', c_org_o,
      'project_id', v_project_a,
      'name', 'Must roll back create',
      'trigger_event', 'issue_created',
      'actions', jsonb_build_array(
        jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"valid first"}'::jsonb),
        jsonb_build_object('action_type', 'not_an_action', 'config', '{}'::jsonb)
      )
    ));
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Invalid create action must fail its RPC'; END IF;
  IF EXISTS (SELECT 1 FROM kb.workflow_rules WHERE name = 'Must roll back create')
    OR (SELECT count(*) FROM kb.workflow_rule_actions WHERE config = '{"text":"valid first"}'::jsonb) <> v_count_before THEN
    RAISE EXCEPTION 'Failed create left a parent or an earlier child behind';
  END IF;

  -- Missing and non-array actions are rejected before a create can write.
  v_error_seen := false;
  BEGIN
    PERFORM kb.create_workflow_rule(jsonb_build_object(
      'organisation_id', c_org_o, 'project_id', v_project_a,
      'name', 'Missing actions', 'trigger_event', 'issue_created'
    ));
  EXCEPTION WHEN invalid_parameter_value THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR EXISTS (SELECT 1 FROM kb.workflow_rules WHERE name = 'Missing actions') THEN
    RAISE EXCEPTION 'Create must reject a missing actions array before insert';
  END IF;

  v_error_seen := false;
  BEGIN
    PERFORM kb.create_workflow_rule(jsonb_build_object(
      'organisation_id', c_org_o, 'project_id', v_project_a,
      'name', 'Non-array actions', 'trigger_event', 'issue_created', 'actions', 'null'::jsonb
    ));
  EXCEPTION WHEN invalid_parameter_value THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR EXISTS (SELECT 1 FROM kb.workflow_rules WHERE name = 'Non-array actions') THEN
    RAISE EXCEPTION 'Create must reject non-array actions before insert';
  END IF;

  -- A child constraint failure after parent update and soft-delete rolls back both.
  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_edit,
      'organisation_id', c_org_o,
      'project_id', v_project_a,
      'name', 'Failed replacement name',
      'actions', jsonb_build_array(
        jsonb_build_object('action_type', 'add_comment', 'config', '{"text":"replacement"}'::jsonb),
        jsonb_build_object('action_type', 'bad_action', 'config', '{}'::jsonb)
      )
    ));
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Invalid replacement action must fail update'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules
    WHERE id = c_rule_edit AND name = 'Seeded editable workflow'
      AND enabled AND state_id = v_state_a AND sort_order = 35
      AND updated_at = c_previous_updated_at
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = c_action_edit AND deleted_at IS NULL AND config = '{"text":"original"}'::jsonb
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = c_action_edit_deleted AND deleted_at = c_old_deleted_at
  ) OR EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE config = '{"text":"replacement"}'::jsonb
  ) THEN
    RAISE EXCEPTION 'Failed update did not restore the parent and existing actions';
  END IF;

  -- Omitted actions/state stay untouched during a scalar-only update.
  PERFORM kb.update_workflow_rule(jsonb_build_object(
    'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a, 'enabled', false
  ));
  IF NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules
    WHERE id = c_rule_edit AND name = 'Seeded editable workflow'
      AND trigger_event = 'issue_created' AND state_id = v_state_a
      AND enabled = false AND sort_order = 35
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = c_action_edit AND deleted_at IS NULL AND config = '{"text":"original"}'::jsonb
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = c_action_edit_deleted AND deleted_at = c_old_deleted_at
  ) THEN
    RAISE EXCEPTION 'Scalar-only update changed omitted fields or actions';
  END IF;

  -- Explicit null clears an issue_created state's optional filter.
  PERFORM kb.update_workflow_rule(jsonb_build_object(
    'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a, 'state_id', NULL
  ));
  IF (SELECT state_id FROM kb.workflow_rules WHERE id = c_rule_edit) IS NOT NULL THEN
    RAISE EXCEPTION 'Explicit null state_id must clear the optional state filter';
  END IF;

  -- The existing state_entered constraint still rejects clearing its required state.
  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_state, 'organisation_id', c_org_o, 'project_id', v_project_a, 'state_id', NULL
    ));
  EXCEPTION WHEN check_violation THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules WHERE id = c_rule_state AND state_id = v_state_a
  ) THEN
    RAISE EXCEPTION 'Clearing a state_entered status must fail without changing the rule';
  END IF;

  -- Action-only updates write-lock and touch the parent but preserve domain fields.
  PERFORM kb.update_workflow_rule(jsonb_build_object(
    'id', c_rule_edit,
    'organisation_id', c_org_o,
    'project_id', v_project_a,
    'actions', jsonb_build_array(
      jsonb_build_object('action_type', 'set_due_date', 'config', '{"mode":"absolute","date":"2026-08-21"}'::jsonb, 'sort_order', 45)
    )
  ));
  SELECT id INTO v_replacement_action_id
  FROM kb.workflow_rule_actions
  WHERE rule_id = c_rule_edit AND deleted_at IS NULL;
  IF v_replacement_action_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rules
    WHERE id = c_rule_edit AND name = 'Seeded editable workflow'
      AND trigger_event = 'issue_created' AND state_id IS NULL AND NOT enabled AND sort_order = 35
      AND updated_at IS NOT NULL AND updated_at <> c_previous_updated_at
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = v_replacement_action_id AND action_type = 'set_due_date'
      AND config = '{"mode":"absolute","date":"2026-08-21"}'::jsonb AND sort_order = 45
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_edit AND deleted_at IS NOT NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_edit_deleted AND deleted_at = c_old_deleted_at
  ) THEN
    RAISE EXCEPTION 'Action-only update failed to replace actions or retain parent fields';
  END IF;

  -- A non-array action patch is rejected before changing either parent or children.
  SELECT to_jsonb(r) INTO v_before FROM kb.workflow_rules r WHERE r.id = c_rule_edit;
  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a,
      'name', 'Must remain unchanged', 'actions', 'null'::jsonb
    ));
  EXCEPTION WHEN invalid_parameter_value THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR (SELECT to_jsonb(r) FROM kb.workflow_rules r WHERE r.id = c_rule_edit) <> v_before
    OR NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_replacement_action_id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Non-array update actions must fail before any write';
  END IF;

  -- Empty patch and unknown fields are rejected before writes.
  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a
    ));
  EXCEPTION WHEN invalid_parameter_value THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Empty update patch must be rejected'; END IF;

  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a, 'metadata', '{}'::jsonb
    ));
  EXCEPTION WHEN invalid_parameter_value THEN v_error_seen := true;
  END;
  IF NOT v_error_seen OR (SELECT name FROM kb.workflow_rules WHERE id = c_rule_edit) <> 'Seeded editable workflow' THEN
    RAISE EXCEPTION 'Unknown update keys must be rejected before writes';
  END IF;

  -- Update with [] soft-deletes every active child and retains prior delete timestamps.
  SELECT deleted_at INTO v_deleted_at FROM kb.workflow_rule_actions WHERE id = c_action_edit_deleted;
  PERFORM kb.update_workflow_rule(jsonb_build_object(
    'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a, 'actions', '[]'::jsonb
  ));
  IF EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE rule_id = c_rule_edit AND deleted_at IS NULL)
    OR NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE id = v_replacement_action_id AND deleted_at IS NOT NULL)
    OR NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_edit_deleted AND deleted_at = v_deleted_at) THEN
    RAISE EXCEPTION 'Empty actions must soft-delete active children and preserve deleted rows';
  END IF;

  -- A target that is absent or scoped to another project fails before touching children.
  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', 'eeee5555-0000-4000-8000-000000000099'::uuid,
      'organisation_id', c_org_o, 'project_id', v_project_a,
      'actions', jsonb_build_array(jsonb_build_object('action_type', 'add_comment', 'config', '{}'::jsonb))
    ));
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    IF v_error <> 'Workflow rule not found after update' THEN RAISE; END IF;
    v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Missing update target must raise not found'; END IF;

  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_misscoped,
      'organisation_id', c_org_o,
      'project_id', v_project_a,
      'actions', jsonb_build_array(jsonb_build_object('action_type', 'add_comment', 'config', '{}'::jsonb))
    ));
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    IF v_error <> 'Workflow rule not found after update' THEN RAISE; END IF;
    v_error_seen := true;
  END;
  IF NOT v_error_seen OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_misscoped AND project_id = v_project_b AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Mis-scoped update must not change the child row';
  END IF;

  -- Delete updates parent first and gives all active children the same timestamp.
  PERFORM kb.delete_workflow_rule(jsonb_build_object(
    'organisation_id', c_org_o, 'project_id', v_project_a, 'rule_id', c_rule_delete
  ));
  SELECT deleted_at INTO v_deleted_at FROM kb.workflow_rules WHERE id = c_rule_delete;
  IF v_deleted_at IS NULL OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id IN (c_action_delete_1, c_action_delete_2)
      AND deleted_at = v_deleted_at
    GROUP BY deleted_at HAVING count(*) = 2
  ) OR NOT EXISTS (
    SELECT 1 FROM kb.workflow_rule_actions
    WHERE id = c_action_delete_old AND deleted_at = c_old_deleted_at
  ) THEN
    RAISE EXCEPTION 'Delete must share one timestamp and retain prior child tombstones';
  END IF;

  -- A missing or mis-scoped delete is a no-op and cannot affect a visible stray child.
  PERFORM kb.delete_workflow_rule(jsonb_build_object(
    'organisation_id', c_org_o, 'project_id', v_project_a,
    'rule_id', 'eeee5555-0000-4000-8000-000000000098'::uuid
  ));
  PERFORM kb.delete_workflow_rule(jsonb_build_object(
    'organisation_id', c_org_o, 'project_id', v_project_a, 'rule_id', c_rule_misscoped
  ));
  IF NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_misscoped AND project_id = v_project_b AND deleted_at IS NULL)
    OR (SELECT deleted_at FROM kb.workflow_rules WHERE id = c_rule_misscoped) IS NOT NULL THEN
    RAISE EXCEPTION 'Missing/mis-scoped delete must not change a parent or child';
  END IF;

  -- The rule-scope trigger rejects a cross-organisation project before any write.
  v_error_seen := false;
  BEGIN
    PERFORM kb.create_workflow_rule(jsonb_build_object(
      'organisation_id', c_org_o, 'project_id', v_project_x,
      'name', 'Cross-organisation project', 'trigger_event', 'issue_created', 'actions', '[]'::jsonb
    ));
  EXCEPTION WHEN SQLSTATE '22023' THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Project scope validation must reject a project outside the caller organisation'; END IF;

  -- Authenticated project member without projects.edit cannot create or update.
  PERFORM set_config('request.jwt.claim.sub', c_user_l::text, true);
  v_error_seen := false;
  BEGIN
    PERFORM kb.create_workflow_rule(jsonb_build_object(
      'organisation_id', c_org_o, 'project_id', v_project_a,
      'name', 'Limited user write', 'trigger_event', 'issue_created', 'actions', '[]'::jsonb
    ));
  EXCEPTION WHEN insufficient_privilege THEN v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Project member without projects.edit must not create rules'; END IF;

  v_error_seen := false;
  BEGIN
    PERFORM kb.update_workflow_rule(jsonb_build_object(
      'id', c_rule_edit, 'organisation_id', c_org_o, 'project_id', v_project_a, 'enabled', true
    ));
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    IF v_error <> 'Workflow rule not found after update' THEN RAISE; END IF;
    v_error_seen := true;
  END;
  IF NOT v_error_seen THEN RAISE EXCEPTION 'Project member without projects.edit must not update rules'; END IF;

  -- Delete retains its successful no-op result when RLS hides the parent.
  PERFORM kb.delete_workflow_rule(jsonb_build_object(
    'organisation_id', c_org_o, 'project_id', v_project_a, 'rule_id', c_rule_edit
  ));

  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM kb.workflow_rules WHERE id = c_rule_edit AND enabled = false AND deleted_at IS NULL)
    OR NOT EXISTS (SELECT 1 FROM kb.workflow_rule_actions WHERE id = c_action_edit AND deleted_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM kb.workflow_rules WHERE name = 'Limited user write') THEN
    RAISE EXCEPTION 'RLS-denied calls changed workflow rows';
  END IF;
END;
$$;

SELECT pass('workflow RPC writes are atomic, scope derived, and governed by authenticated RLS');
SELECT * FROM finish();

ROLLBACK;
