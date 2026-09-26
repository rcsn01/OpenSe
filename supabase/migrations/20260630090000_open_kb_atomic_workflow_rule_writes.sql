-- Keep workflow rule and action writes in one transaction per API operation.

CREATE FUNCTION kb.create_workflow_rule(p_input JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  v_rule_id UUID;
  v_action JSONB;
  v_index BIGINT;
BEGIN
  IF pg_catalog.jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule input must be a JSON object';
  END IF;

  IF pg_catalog.jsonb_typeof(p_input -> 'actions') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule actions must be a JSON array';
  END IF;

  INSERT INTO kb.workflow_rules (
    organisation_id,
    project_id,
    name,
    trigger_event,
    state_id,
    enabled,
    sort_order
  )
  VALUES (
    (p_input ->> 'organisation_id')::UUID,
    (p_input ->> 'project_id')::UUID,
    p_input ->> 'name',
    p_input ->> 'trigger_event',
    (p_input ->> 'state_id')::UUID,
    COALESCE((p_input ->> 'enabled')::BOOLEAN, true),
    COALESCE((p_input ->> 'sort_order')::INTEGER, 0)
  )
  RETURNING id INTO v_rule_id;

  FOR v_action, v_index IN
    SELECT action.value, action.ordinality
    FROM pg_catalog.jsonb_array_elements(p_input -> 'actions') WITH ORDINALITY AS action(value, ordinality)
  LOOP
    INSERT INTO kb.workflow_rule_actions (
      organisation_id,
      project_id,
      rule_id,
      action_type,
      config,
      sort_order
    )
    VALUES (
      (p_input ->> 'organisation_id')::UUID,
      (p_input ->> 'project_id')::UUID,
      v_rule_id,
      v_action ->> 'action_type',
      COALESCE(v_action -> 'config', '{}'::JSONB),
      COALESCE((v_action ->> 'sort_order')::INTEGER, v_index::INTEGER * 10)
    );
  END LOOP;
END;
$$;

CREATE FUNCTION kb.update_workflow_rule(p_input JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  v_rule_id UUID;
  v_organisation_id UUID;
  v_project_id UUID;
  v_row_count BIGINT;
  v_action JSONB;
  v_index BIGINT;
BEGIN
  IF pg_catalog.jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule update must be a JSON object';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_object_keys(p_input) AS input_key(key)
    WHERE input_key.key NOT IN (
      'id', 'organisation_id', 'project_id', 'name', 'trigger_event',
      'state_id', 'enabled', 'sort_order', 'actions'
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule update contains an unknown field';
  END IF;

  IF NOT (p_input ?| ARRAY['name', 'trigger_event', 'state_id', 'enabled', 'sort_order', 'actions']) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule update must include a patch field';
  END IF;

  IF p_input ? 'actions'
    AND pg_catalog.jsonb_typeof(p_input -> 'actions') IS DISTINCT FROM 'array'
  THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule actions must be a JSON array';
  END IF;

  v_rule_id := (p_input ->> 'id')::UUID;
  v_organisation_id := (p_input ->> 'organisation_id')::UUID;
  v_project_id := (p_input ->> 'project_id')::UUID;

  UPDATE kb.workflow_rules AS rule
  SET name = CASE WHEN p_input ? 'name' THEN pg_catalog.btrim(p_input ->> 'name') ELSE rule.name END,
      trigger_event = CASE WHEN p_input ? 'trigger_event' THEN p_input ->> 'trigger_event' ELSE rule.trigger_event END,
      state_id = CASE WHEN p_input ? 'state_id' THEN (p_input ->> 'state_id')::UUID ELSE rule.state_id END,
      enabled = CASE WHEN p_input ? 'enabled' THEN (p_input ->> 'enabled')::BOOLEAN ELSE rule.enabled END,
      sort_order = CASE WHEN p_input ? 'sort_order' THEN (p_input ->> 'sort_order')::INTEGER ELSE rule.sort_order END
  WHERE rule.id = v_rule_id
    AND rule.organisation_id = v_organisation_id
    AND rule.project_id = v_project_id;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count = 0 THEN
    RAISE EXCEPTION 'Workflow rule not found after update';
  END IF;

  IF p_input ? 'actions' THEN
    UPDATE kb.workflow_rule_actions AS action
    SET deleted_at = pg_catalog.transaction_timestamp()
    WHERE action.organisation_id = v_organisation_id
      AND action.project_id = v_project_id
      AND action.rule_id = v_rule_id
      AND action.deleted_at IS NULL;

    FOR v_action, v_index IN
      SELECT action_input.value, action_input.ordinality
      FROM pg_catalog.jsonb_array_elements(p_input -> 'actions') WITH ORDINALITY AS action_input(value, ordinality)
    LOOP
      INSERT INTO kb.workflow_rule_actions (
        organisation_id,
        project_id,
        rule_id,
        action_type,
        config,
        sort_order
      )
      VALUES (
        v_organisation_id,
        v_project_id,
        v_rule_id,
        v_action ->> 'action_type',
        COALESCE(v_action -> 'config', '{}'::JSONB),
        COALESCE((v_action ->> 'sort_order')::INTEGER, v_index::INTEGER * 10)
      );
    END LOOP;
  END IF;
END;
$$;

CREATE FUNCTION kb.delete_workflow_rule(p_input JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  v_rule_id UUID;
  v_organisation_id UUID;
  v_project_id UUID;
  v_deleted_at TIMESTAMPTZ := pg_catalog.transaction_timestamp();
  v_row_count BIGINT;
BEGIN
  IF pg_catalog.jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow rule delete must be a JSON object';
  END IF;

  v_organisation_id := (p_input ->> 'organisation_id')::UUID;
  v_project_id := (p_input ->> 'project_id')::UUID;
  v_rule_id := (p_input ->> 'rule_id')::UUID;

  UPDATE kb.workflow_rules AS rule
  SET deleted_at = v_deleted_at
  WHERE rule.id = v_rule_id
    AND rule.organisation_id = v_organisation_id
    AND rule.project_id = v_project_id;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count = 0 THEN
    RETURN;
  END IF;

  UPDATE kb.workflow_rule_actions AS action
  SET deleted_at = v_deleted_at
  WHERE action.organisation_id = v_organisation_id
    AND action.project_id = v_project_id
    AND action.rule_id = v_rule_id
    AND action.deleted_at IS NULL;
END;
$$;

REVOKE ALL PRIVILEGES ON FUNCTION kb.create_workflow_rule(JSONB) FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON FUNCTION kb.update_workflow_rule(JSONB) FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON FUNCTION kb.delete_workflow_rule(JSONB) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION kb.create_workflow_rule(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION kb.update_workflow_rule(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION kb.delete_workflow_rule(JSONB) TO authenticated;
