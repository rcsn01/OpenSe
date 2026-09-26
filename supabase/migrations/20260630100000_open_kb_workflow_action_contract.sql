-- Validate workflow action JSON and its project/rule references at writes and execution.
BEGIN;

CREATE FUNCTION kb.validate_workflow_action_config(p_action kb.workflow_rule_actions)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, kb, public
AS $$
DECLARE
  v_project_org UUID;
  v_rule_org UUID;
  v_rule_project UUID;
  v_extra_key TEXT;
  v_value JSONB;
  v_item JSONB;
  v_text TEXT;
  v_profile_id UUID;
  v_state_id UUID;
  v_state_org UUID;
  v_state_project UUID;
  v_state_deleted_at TIMESTAMPTZ;
  v_days NUMERIC;
  v_integer_days INTEGER;
  v_year INTEGER;
  v_month INTEGER;
  v_day INTEGER;
  v_due_date DATE;
  v_nonblank_title BOOLEAN := false;
  v_index BIGINT;
  v_ascii_whitespace CONSTANT TEXT :=
    pg_catalog.chr(9) || pg_catalog.chr(10) || pg_catalog.chr(11)
    || pg_catalog.chr(12) || pg_catalog.chr(13) || ' ';
BEGIN
  IF p_action.id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Workflow action row is missing its ID';
  END IF;

  SELECT p.organisation_id
  INTO v_project_org
  FROM kb.projects AS p
  WHERE p.id = p_action.project_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s references an unknown project', p_action.id
    );
  END IF;

  IF v_project_org IS DISTINCT FROM p_action.organisation_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s has a project/organisation scope mismatch', p_action.id
    );
  END IF;

  SELECT r.organisation_id, r.project_id
  INTO v_rule_org, v_rule_project
  FROM kb.workflow_rules AS r
  WHERE r.id = p_action.rule_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s references an unknown rule', p_action.id
    );
  END IF;

  IF v_rule_org IS DISTINCT FROM p_action.organisation_id
    OR v_rule_project IS DISTINCT FROM p_action.project_id
  THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s does not match its parent rule scope', p_action.id
    );
  END IF;

  IF p_action.action_type IS NULL OR p_action.action_type NOT IN (
    'assign_users', 'assign_team', 'set_due_date', 'add_comment', 'create_subtasks'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s has an unsupported action type', p_action.id
    );
  END IF;

  IF pg_catalog.jsonb_typeof(p_action.config) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s config must be a JSON object', p_action.id
    );
  END IF;

  CASE p_action.action_type
    WHEN 'assign_users' THEN
      SELECT key INTO v_extra_key
      FROM pg_catalog.jsonb_object_keys(p_action.config) AS fields(key)
      WHERE key <> ALL (ARRAY['profile_ids']::TEXT[])
      LIMIT 1;
      IF v_extra_key IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s has an unknown config field', p_action.id
        );
      END IF;

      IF pg_catalog.jsonb_typeof(p_action.config -> 'profile_ids') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires a profile_ids array', p_action.id
        );
      END IF;
      IF pg_catalog.jsonb_array_length(p_action.config -> 'profile_ids') = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires at least one profile ID', p_action.id
        );
      END IF;

      FOR v_value, v_index IN
        SELECT item.value, item.ordinality
        FROM pg_catalog.jsonb_array_elements(p_action.config -> 'profile_ids')
          WITH ORDINALITY AS item(value, ordinality)
      LOOP
        IF pg_catalog.jsonb_typeof(v_value) IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s has an invalid profile_ids[%s] value', p_action.id, v_index - 1
          );
        END IF;

        v_text := v_value #>> '{}';
        IF v_text !~ '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s has an invalid profile_ids[%s] UUID', p_action.id, v_index - 1
          );
        END IF;
        v_profile_id := v_text::UUID;

        IF NOT EXISTS (
          SELECT 1
          FROM public.organisation_members AS om
          JOIN public.organisation_member_app_seats AS seat
            ON seat.org_member_id = om.id
           AND seat.app_code = 'open-kb'
          WHERE om.org_id = p_action.organisation_id
            AND om.user_id = v_profile_id
        ) THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow rule %s action %s references a profile without an Open-KB seat in its organisation',
            p_action.rule_id, p_action.id
          );
        END IF;
      END LOOP;

    WHEN 'assign_team' THEN
      SELECT key INTO v_extra_key
      FROM pg_catalog.jsonb_object_keys(p_action.config) AS fields(key)
      WHERE key <> ALL (ARRAY['team_id']::TEXT[])
      LIMIT 1;
      IF v_extra_key IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s has an unknown config field', p_action.id
        );
      END IF;

      IF pg_catalog.jsonb_typeof(p_action.config -> 'team_id') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires a team UUID string', p_action.id
        );
      END IF;
      v_text := p_action.config ->> 'team_id';
      IF v_text !~ '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s has an invalid team UUID', p_action.id
        );
      END IF;

    WHEN 'set_due_date' THEN
      IF pg_catalog.jsonb_typeof(p_action.config -> 'mode') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires a due-date mode', p_action.id
        );
      END IF;

      IF p_action.config ->> 'mode' = 'absolute' THEN
        SELECT key INTO v_extra_key
        FROM pg_catalog.jsonb_object_keys(p_action.config) AS fields(key)
        WHERE key <> ALL (ARRAY['mode', 'date']::TEXT[])
        LIMIT 1;
        IF v_extra_key IS NOT NULL THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s has an unknown config field', p_action.id
          );
        END IF;

        IF pg_catalog.jsonb_typeof(p_action.config -> 'date') IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s requires an absolute date string', p_action.id
          );
        END IF;
        v_text := p_action.config ->> 'date';
        IF v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s has an invalid absolute date format', p_action.id
          );
        END IF;

        v_year := pg_catalog.substr(v_text, 1, 4)::INTEGER;
        v_month := pg_catalog.substr(v_text, 6, 2)::INTEGER;
        v_day := pg_catalog.substr(v_text, 9, 2)::INTEGER;
        BEGIN
          IF v_year < 1 OR v_year > 9999 THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Date year is outside the supported range';
          END IF;
          v_due_date := pg_catalog.make_date(v_year, v_month, v_day);
        EXCEPTION
          WHEN datetime_field_overflow OR invalid_parameter_value THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow action %s has an invalid calendar date', p_action.id
            );
        END;

      ELSIF p_action.config ->> 'mode' = 'relative' THEN
        SELECT key INTO v_extra_key
        FROM pg_catalog.jsonb_object_keys(p_action.config) AS fields(key)
        WHERE key <> ALL (ARRAY['mode', 'days']::TEXT[])
        LIMIT 1;
        IF v_extra_key IS NOT NULL THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s has an unknown config field', p_action.id
          );
        END IF;

        IF pg_catalog.jsonb_typeof(p_action.config -> 'days') IS DISTINCT FROM 'number' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s requires a numeric day offset', p_action.id
          );
        END IF;
        BEGIN
          v_days := (p_action.config ->> 'days')::NUMERIC;
        EXCEPTION
          WHEN numeric_value_out_of_range OR invalid_text_representation THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow action %s has an invalid day offset', p_action.id
            );
        END;

        IF pg_catalog.trunc(v_days) IS DISTINCT FROM v_days
          OR v_days < -2147483648::NUMERIC
          OR v_days > 2147483647::NUMERIC
        THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s has a day offset outside the PostgreSQL integer range', p_action.id
          );
        END IF;
        v_integer_days := v_days::INTEGER;

        BEGIN
          v_due_date := CURRENT_DATE + v_integer_days;
        EXCEPTION
          WHEN datetime_field_overflow THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow action %s day offset exceeds the PostgreSQL date range', p_action.id
            );
        END;
      ELSE
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s has an unsupported due-date mode', p_action.id
        );
      END IF;

    WHEN 'add_comment' THEN
      SELECT key INTO v_extra_key
      FROM pg_catalog.jsonb_object_keys(p_action.config) AS fields(key)
      WHERE key <> ALL (ARRAY['text']::TEXT[])
      LIMIT 1;
      IF v_extra_key IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s has an unknown config field', p_action.id
        );
      END IF;

      IF pg_catalog.jsonb_typeof(p_action.config -> 'text') IS DISTINCT FROM 'string'
        OR pg_catalog.btrim(p_action.config ->> 'text', v_ascii_whitespace) = ''
      THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires non-whitespace comment text', p_action.id
        );
      END IF;

    WHEN 'create_subtasks' THEN
      SELECT key INTO v_extra_key
      FROM pg_catalog.jsonb_object_keys(p_action.config) AS fields(key)
      WHERE key <> ALL (ARRAY['items']::TEXT[])
      LIMIT 1;
      IF v_extra_key IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s has an unknown config field', p_action.id
        );
      END IF;

      IF pg_catalog.jsonb_typeof(p_action.config -> 'items') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires an items array', p_action.id
        );
      END IF;
      IF pg_catalog.jsonb_array_length(p_action.config -> 'items') = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires at least one subtask', p_action.id
        );
      END IF;

      v_nonblank_title := false;
      FOR v_item, v_index IN
        SELECT item.value, item.ordinality
        FROM pg_catalog.jsonb_array_elements(p_action.config -> 'items')
          WITH ORDINALITY AS item(value, ordinality)
      LOOP
        IF pg_catalog.jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s item %s must be an object', p_action.id, v_index - 1
          );
        END IF;

        SELECT key INTO v_extra_key
        FROM pg_catalog.jsonb_object_keys(v_item) AS fields(key)
        WHERE key <> ALL (ARRAY['title', 'state_id', 'priority']::TEXT[])
        LIMIT 1;
        IF v_extra_key IS NOT NULL THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s item %s has an unknown field', p_action.id, v_index - 1
          );
        END IF;

        IF pg_catalog.jsonb_typeof(v_item -> 'title') IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
            'Workflow action %s item %s requires a title string', p_action.id, v_index - 1
          );
        END IF;
        v_text := v_item ->> 'title';
        IF pg_catalog.btrim(v_text, v_ascii_whitespace) <> '' THEN
          v_nonblank_title := true;
        END IF;

        IF v_item ? 'state_id' AND pg_catalog.jsonb_typeof(v_item -> 'state_id') <> 'null' THEN
          IF pg_catalog.jsonb_typeof(v_item -> 'state_id') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow action %s item %s has an invalid state ID type', p_action.id, v_index - 1
            );
          END IF;
          v_text := v_item ->> 'state_id';
          IF v_text !~ '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow action %s item %s has an invalid state UUID', p_action.id, v_index - 1
            );
          END IF;
          v_state_id := v_text::UUID;

          v_state_org := NULL;
          v_state_project := NULL;
          v_state_deleted_at := NULL;
          SELECT s.organisation_id, s.project_id, s.deleted_at
          INTO v_state_org, v_state_project, v_state_deleted_at
          FROM kb.states AS s
          WHERE s.id = v_state_id
          FOR SHARE;

          IF NOT FOUND OR v_state_deleted_at IS NOT NULL
            OR v_state_org IS DISTINCT FROM p_action.organisation_id
            OR (v_state_project IS NOT NULL AND v_state_project IS DISTINCT FROM p_action.project_id)
          THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow rule %s action %s item %s references a missing, deleted, or out-of-scope state',
              p_action.rule_id, p_action.id, v_index - 1
            );
          END IF;
        END IF;

        IF v_item ? 'priority' AND pg_catalog.jsonb_typeof(v_item -> 'priority') <> 'null' THEN
          IF pg_catalog.jsonb_typeof(v_item -> 'priority') IS DISTINCT FROM 'string'
            OR v_item ->> 'priority' NOT IN ('none', 'low', 'medium', 'high', 'urgent')
          THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
              'Workflow action %s item %s has an invalid priority', p_action.id, v_index - 1
            );
          END IF;
        END IF;
      END LOOP;

      IF NOT v_nonblank_title THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
          'Workflow action %s requires at least one non-whitespace subtask title', p_action.id
        );
      END IF;
  END CASE;
END;
$$;

-- Keep legacy active rows from becoming invisible to the new checks while the
-- preflight runs and all three table triggers are installed.
LOCK TABLE kb.projects, kb.workflow_rules, kb.workflow_rule_actions
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  v_rule RECORD;
  v_action kb.workflow_rule_actions%ROWTYPE;
  v_failure TEXT;
BEGIN
  SELECT r.id, r.project_id
  INTO v_rule
  FROM kb.workflow_rules AS r
  LEFT JOIN kb.projects AS p ON p.id = r.project_id
  WHERE r.deleted_at IS NULL
    AND (p.id IS NULL OR p.organisation_id IS DISTINCT FROM r.organisation_id)
  ORDER BY r.id
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow rule %s has a project/organisation scope mismatch', v_rule.id
    );
  END IF;

  FOR v_action IN
    SELECT a.*
    FROM kb.workflow_rule_actions AS a
    WHERE a.deleted_at IS NULL
    ORDER BY a.rule_id, a.id
  LOOP
    BEGIN
      PERFORM kb.validate_workflow_action_config(v_action);
    EXCEPTION WHEN SQLSTATE '22023' THEN
      GET STACKED DIAGNOSTICS v_failure = MESSAGE_TEXT;
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
        'Workflow rule %s action %s (%s) failed validation preflight: %s',
        v_action.rule_id, v_action.id, v_action.action_type, v_failure
      );
    END;
  END LOOP;
END;
$$;

CREATE FUNCTION kb.validate_workflow_rule_action()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, kb, public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.deleted_at IS NOT NULL
    AND OLD.organisation_id IS NOT DISTINCT FROM NEW.organisation_id
    AND OLD.project_id IS NOT DISTINCT FROM NEW.project_id
    AND OLD.rule_id IS NOT DISTINCT FROM NEW.rule_id
    AND OLD.action_type IS NOT DISTINCT FROM NEW.action_type
    AND OLD.config IS NOT DISTINCT FROM NEW.config
  THEN
    RETURN NEW;
  END IF;

  PERFORM kb.validate_workflow_action_config(NEW);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_kb_validate_workflow_rule_action
  BEFORE INSERT OR UPDATE OF organisation_id, project_id, rule_id, action_type, config, deleted_at
  ON kb.workflow_rule_actions
  FOR EACH ROW
  EXECUTE FUNCTION kb.validate_workflow_rule_action();

CREATE FUNCTION kb.validate_workflow_rule_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, kb, public
AS $$
DECLARE
  v_project_org UUID;
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.deleted_at IS NOT NULL
    AND OLD.organisation_id IS NOT DISTINCT FROM NEW.organisation_id
    AND OLD.project_id IS NOT DISTINCT FROM NEW.project_id
  THEN
    RETURN NEW;
  END IF;

  SELECT p.organisation_id
  INTO v_project_org
  FROM kb.projects AS p
  WHERE p.id = NEW.project_id
  FOR SHARE;

  IF NOT FOUND OR v_project_org IS DISTINCT FROM NEW.organisation_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow rule %s has a project/organisation scope mismatch', NEW.id
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM kb.workflow_rule_actions AS a
    WHERE a.rule_id = NEW.id
      AND a.deleted_at IS NULL
      AND (a.organisation_id IS DISTINCT FROM NEW.organisation_id
        OR a.project_id IS DISTINCT FROM NEW.project_id)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow rule %s scope change would strand active actions', NEW.id
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_kb_validate_workflow_rule_scope
  BEFORE INSERT OR UPDATE OF organisation_id, project_id, deleted_at
  ON kb.workflow_rules
  FOR EACH ROW
  EXECUTE FUNCTION kb.validate_workflow_rule_scope();

CREATE FUNCTION kb.validate_project_workflow_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, kb, public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM kb.workflow_rules AS r
    WHERE r.project_id = OLD.id
      AND r.organisation_id IS DISTINCT FROM NEW.organisation_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Project %s organisation change would strand workflow rules', OLD.id
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_kb_validate_project_workflow_scope
  BEFORE UPDATE OF organisation_id ON kb.projects
  FOR EACH ROW
  WHEN (OLD.organisation_id IS DISTINCT FROM NEW.organisation_id)
  EXECUTE FUNCTION kb.validate_project_workflow_scope();

CREATE OR REPLACE FUNCTION kb.apply_workflow_action(
  p_issue kb.issues,
  p_action kb.workflow_rule_actions
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, kb, public
AS $$
DECLARE
  v_profile_id TEXT;
  v_item JSONB;
  v_subtask_title TEXT;
  v_subtask_state_id UUID;
  v_subtask_priority TEXT;
  v_due_date DATE;
BEGIN
  PERFORM kb.validate_workflow_action_config(p_action);

  IF p_action.organisation_id IS DISTINCT FROM p_issue.organisation_id
    OR p_action.project_id IS DISTINCT FROM p_issue.project_id
  THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = pg_catalog.format(
      'Workflow action %s does not match its issue scope', p_action.id
    );
  END IF;

  CASE p_action.action_type
    WHEN 'assign_users' THEN
      FOR v_profile_id IN
        SELECT jsonb_array_elements_text(coalesce(p_action.config->'profile_ids', '[]'::jsonb))
      LOOP
        IF NOT EXISTS (
          SELECT 1
          FROM kb.issue_assignees ia
          WHERE ia.issue_id = p_issue.id
            AND ia.profile_id = v_profile_id::uuid
            AND ia.deleted_at IS NULL
        ) THEN
          INSERT INTO kb.issue_assignees (
            organisation_id,
            project_id,
            issue_id,
            profile_id
          )
          VALUES (
            p_issue.organisation_id,
            p_issue.project_id,
            p_issue.id,
            v_profile_id::uuid
          );
        END IF;
      END LOOP;

    WHEN 'assign_team' THEN
      IF p_action.config ? 'team_id' AND nullif(p_action.config->>'team_id', '') IS NOT NULL THEN
        UPDATE kb.issues
        SET team_id = (p_action.config->>'team_id')::uuid
        WHERE id = p_issue.id
          AND organisation_id = p_issue.organisation_id;
      END IF;

    WHEN 'set_due_date' THEN
      IF coalesce(p_action.config->>'mode', '') = 'absolute'
        AND nullif(p_action.config->>'date', '') IS NOT NULL THEN
        v_due_date := (p_action.config->>'date')::date;
      ELSIF coalesce(p_action.config->>'mode', '') = 'relative'
        AND (p_action.config->>'days') ~ '^-?[0-9]+$' THEN
        v_due_date := CURRENT_DATE + (p_action.config->>'days')::integer;
      END IF;

      IF v_due_date IS NOT NULL THEN
        UPDATE kb.issues
        SET target_date = v_due_date
        WHERE id = p_issue.id
          AND organisation_id = p_issue.organisation_id;
      END IF;

    WHEN 'add_comment' THEN
      IF nullif(btrim(p_action.config->>'text'), '') IS NOT NULL THEN
        INSERT INTO kb.issue_comments (
          organisation_id,
          project_id,
          issue_id,
          description_text,
          description_json,
          created_by
        )
        VALUES (
          p_issue.organisation_id,
          p_issue.project_id,
          p_issue.id,
          btrim(p_action.config->>'text'),
          jsonb_build_object(
            'type', 'doc',
            'content', jsonb_build_array(
              jsonb_build_object(
                'type', 'paragraph',
                'content', jsonb_build_array(
                  jsonb_build_object('type', 'text', 'text', btrim(p_action.config->>'text'))
                )
              )
            )
          ),
          coalesce(auth.uid(), p_issue.created_by)
        );
      END IF;

    WHEN 'create_subtasks' THEN
      FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(coalesce(p_action.config->'items', '[]'::jsonb))
      LOOP
        v_subtask_title := nullif(btrim(v_item->>'title'), '');
        IF v_subtask_title IS NULL THEN
          CONTINUE;
        END IF;

        v_subtask_state_id := NULL;
        IF nullif(v_item->>'state_id', '') IS NOT NULL THEN
          v_subtask_state_id := (v_item->>'state_id')::uuid;
        END IF;

        v_subtask_priority := coalesce(nullif(v_item->>'priority', ''), p_issue.priority, 'none');
        IF v_subtask_priority NOT IN ('none', 'low', 'medium', 'high', 'urgent') THEN
          v_subtask_priority := 'none';
        END IF;

        INSERT INTO kb.issues (
          organisation_id,
          project_id,
          parent_issue_id,
          title,
          priority,
          state_id,
          created_by
        )
        VALUES (
          p_issue.organisation_id,
          p_issue.project_id,
          p_issue.id,
          v_subtask_title,
          v_subtask_priority,
          v_subtask_state_id,
          coalesce(auth.uid(), p_issue.created_by)
        );
      END LOOP;

    ELSE
      NULL;
  END CASE;
END;
$$;


CREATE OR REPLACE FUNCTION kb.run_issue_workflow_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, kb, public
AS $$
DECLARE
  v_rule RECORD;
  v_action kb.workflow_rule_actions%ROWTYPE;
  v_previous_state_id UUID;
BEGIN
  IF kb.should_skip_workflow() THEN
    RETURN NEW;
  END IF;

  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  PERFORM set_config('kb.skip_workflow', 'on', true);

  IF TG_OP = 'INSERT' THEN
    FOR v_rule IN
      SELECT wr.*
      FROM kb.workflow_rules wr
      WHERE wr.organisation_id = NEW.organisation_id
        AND wr.project_id = NEW.project_id
        AND wr.deleted_at IS NULL
        AND wr.enabled
        AND wr.trigger_event = 'issue_created'
        AND (wr.state_id IS NULL OR wr.state_id = NEW.state_id)
      ORDER BY wr.sort_order, wr.created_at
    LOOP
      FOR v_action IN
        SELECT wra.*
        FROM kb.workflow_rule_actions wra
        WHERE wra.rule_id = v_rule.id
          AND wra.deleted_at IS NULL
        ORDER BY wra.sort_order, wra.created_at
      LOOP
        PERFORM kb.apply_workflow_action(NEW, v_action);
      END LOOP;

      INSERT INTO kb.issue_activities (
        organisation_id,
        project_id,
        issue_id,
        name,
        title,
        status,
        payload
      )
      VALUES (
        NEW.organisation_id,
        NEW.project_id,
        NEW.id,
        'workflow.executed',
        format('Workflow rule "%s" ran', v_rule.name),
        'active',
        jsonb_build_object(
          'event', 'workflow.executed',
          'entity', 'workflow_rule',
          'entity_id', v_rule.id,
          'current', jsonb_build_object(
            'rule_id', v_rule.id,
            'rule_name', v_rule.name,
            'trigger_event', v_rule.trigger_event
          )
        )
      );
    END LOOP;
  ELSIF TG_OP = 'UPDATE' AND NEW.state_id IS DISTINCT FROM OLD.state_id THEN
    v_previous_state_id := OLD.state_id;

    FOR v_rule IN
      SELECT wr.*
      FROM kb.workflow_rules wr
      WHERE wr.organisation_id = NEW.organisation_id
        AND wr.project_id = NEW.project_id
        AND wr.deleted_at IS NULL
        AND wr.enabled
        AND wr.trigger_event = 'state_entered'
        AND wr.state_id = NEW.state_id
      ORDER BY wr.sort_order, wr.created_at
    LOOP
      FOR v_action IN
        SELECT wra.*
        FROM kb.workflow_rule_actions wra
        WHERE wra.rule_id = v_rule.id
          AND wra.deleted_at IS NULL
        ORDER BY wra.sort_order, wra.created_at
      LOOP
        PERFORM kb.apply_workflow_action(NEW, v_action);
      END LOOP;

      INSERT INTO kb.issue_activities (
        organisation_id,
        project_id,
        issue_id,
        name,
        title,
        status,
        payload
      )
      VALUES (
        NEW.organisation_id,
        NEW.project_id,
        NEW.id,
        'workflow.executed',
        format('Workflow rule "%s" ran', v_rule.name),
        'active',
        jsonb_build_object(
          'event', 'workflow.executed',
          'entity', 'workflow_rule',
          'entity_id', v_rule.id,
          'current', jsonb_build_object(
            'rule_id', v_rule.id,
            'rule_name', v_rule.name,
            'trigger_event', v_rule.trigger_event,
            'previous_state_id', v_previous_state_id,
            'state_id', NEW.state_id
          )
        )
      );
    END LOOP;
  END IF;

  PERFORM set_config('kb.skip_workflow', 'off', true);

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    PERFORM set_config('kb.skip_workflow', 'off', true);
    RAISE;
END;
$$;

REVOKE ALL ON FUNCTION kb.validate_workflow_action_config(kb.workflow_rule_actions)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION kb.validate_workflow_rule_action()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION kb.validate_workflow_rule_scope()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION kb.validate_project_workflow_scope()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION kb.apply_workflow_action(kb.issues, kb.workflow_rule_actions)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION kb.run_issue_workflow_rules()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
