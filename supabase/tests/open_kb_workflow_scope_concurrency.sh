#!/usr/bin/env bash
set -euo pipefail

# Run against the local Supabase Postgres container. The test creates only KB
# projects/rules inside two existing organisations and removes those fixtures;
# it never creates users/organisations or resets the database.
container='supabase_db_opense-stack'
if ! docker ps --filter "name=^/${container}$" --format '{{.Names}}' | grep -Fxq "$container"; then
  echo 'No running local Supabase database container for this project found.' >&2
  exit 1
fi

org_rows="$(docker exec "$container" psql -U postgres -d postgres -Atqc \
  'SELECT id FROM public.organisations ORDER BY created_at, id LIMIT 2')"
org_a="${org_rows%%$'\n'*}"
org_b="${org_rows#*$'\n'}"
org_b="${org_b%%$'\n'*}"
if [[ -z "$org_a" || -z "$org_b" || "$org_a" == "$org_b" ]]; then
  echo 'The local database needs two existing organisations for the scope race test.' >&2
  exit 1
fi

uuid() { python3 -c 'import uuid; print(uuid.uuid4())'; }
project_a="$(uuid)"
project_b="$(uuid)"
rule_id="$(uuid)"
project_ident_a="RA${project_a:0:8}"
project_ident_b="RB${project_b:0:8}"
rule_name="scope-race-${rule_id}"
app_a='workflow-rule-scope-race'
app_b='workflow-action-insert-race'
app_c='workflow-project-scope-race'
app_d='workflow-rule-insert-race'
a_pid=''
b_pid=''

wait_for_activity() {
  local app="$1"
  local event="$2"
  for _ in $(seq 1 100); do
    if [[ "$(docker exec "$container" psql -U postgres -d postgres -Atqc \
      "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = '${app}' AND ${event})")" == 't' ]]; then
      return 0
    fi
    sleep 0.05
  done
  echo "Timed out waiting for local database session ${app}." >&2
  return 1
}

cleanup() {
  local status=$?
  if [[ -n "$b_pid" ]]; then kill "$b_pid" 2>/dev/null || true; wait "$b_pid" 2>/dev/null || true; fi
  if [[ -n "$a_pid" ]]; then kill "$a_pid" 2>/dev/null || true; wait "$a_pid" 2>/dev/null || true; fi
  if ! docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
    -v project_a="$project_a" -v project_b="$project_b" <<'SQL' >/dev/null
BEGIN;
ALTER TABLE kb.project_tabs DISABLE TRIGGER trg_kb_validate_project_tab;
DELETE FROM kb.project_tabs WHERE project_id IN (:'project_a'::uuid, :'project_b'::uuid);
ALTER TABLE kb.project_tabs ENABLE TRIGGER trg_kb_validate_project_tab;
DELETE FROM kb.projects WHERE id IN (:'project_a'::uuid, :'project_b'::uuid);
COMMIT;
SQL
  then
    echo 'Failed to remove the scope-race project fixtures.' >&2
    status=1
  fi
  exit "$status"
}
trap cleanup EXIT

docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -v org_a="$org_a" -v project_a="$project_a" -v project_b="$project_b" \
  -v project_ident_a="$project_ident_a" -v project_ident_b="$project_ident_b" \
  -v rule_id="$rule_id" -v rule_name="$rule_name" <<'SQL'
INSERT INTO kb.projects (id, organisation_id, name, identifier)
VALUES (:'project_a'::uuid, :'org_a'::uuid, :'rule_name' || ' project A', :'project_ident_a'),
       (:'project_b'::uuid, :'org_a'::uuid, :'rule_name' || ' project B', :'project_ident_b');

INSERT INTO kb.workflow_rules (id, organisation_id, project_id, name, trigger_event)
VALUES (:'rule_id'::uuid, :'org_a'::uuid, :'project_a'::uuid, :'rule_name', 'issue_created');
SQL

# Session A moves the parent rule while retaining its row lock. The action insert
# waits on that row, then must observe the moved scope and fail with 22023.
docker exec -i -e PGAPPNAME="$app_a" "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -v rule_id="$rule_id" -v project_b="$project_b" <<'SQL' >/dev/null &
BEGIN;
UPDATE kb.workflow_rules SET project_id = :'project_b'::uuid WHERE id = :'rule_id'::uuid;
SELECT pg_sleep(2);
COMMIT;
SQL
a_pid=$!
wait_for_activity "$app_a" "query LIKE '%pg_sleep%'"

docker exec -i -e PGAPPNAME="$app_b" "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -v org_a="$org_a" -v project_a="$project_a" -v rule_id="$rule_id" <<'SQL' >/dev/null &
SELECT set_config('openkb.race_org_a', :'org_a', false);
SELECT set_config('openkb.race_project_a', :'project_a', false);
SELECT set_config('openkb.race_rule_id', :'rule_id', false);
DO $$
DECLARE
  v_rejected BOOLEAN := false;
BEGIN
  BEGIN
    INSERT INTO kb.workflow_rule_actions (organisation_id, project_id, rule_id, action_type, config)
    VALUES (
      current_setting('openkb.race_org_a')::uuid,
      current_setting('openkb.race_project_a')::uuid,
      current_setting('openkb.race_rule_id')::uuid,
      'add_comment', '{"text":"race"}'::jsonb
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Expected action insert rejection after parent scope move'; END IF;
END;
$$;
SQL
b_pid=$!
wait_for_activity "$app_b" "wait_event_type = 'Lock'"
wait "$b_pid"
b_pid=''
wait "$a_pid"
a_pid=''

if [[ "$(docker exec "$container" psql -U postgres -d postgres -Atqc \
  "SELECT count(*) FROM kb.workflow_rule_actions WHERE rule_id = '${rule_id}'::uuid")" != '0' ]]; then
  echo 'A mismatched action committed during a rule move.' >&2
  exit 1
fi

# Session A moves a project to another organisation. A concurrent rule insert
# waits for the project row, then must observe its new organisation and fail.
docker exec -i -e PGAPPNAME="$app_c" "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -v org_b="$org_b" -v project_a="$project_a" <<'SQL' >/dev/null &
BEGIN;
UPDATE kb.projects SET organisation_id = :'org_b'::uuid WHERE id = :'project_a'::uuid;
SELECT pg_sleep(2);
COMMIT;
SQL
a_pid=$!
wait_for_activity "$app_c" "query LIKE '%pg_sleep%'"

docker exec -i -e PGAPPNAME="$app_d" "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -v org_a="$org_a" -v project_a="$project_a" -v rule_name="$rule_name" <<'SQL' >/dev/null &
SELECT set_config('openkb.race_org_a', :'org_a', false);
SELECT set_config('openkb.race_project_a', :'project_a', false);
SELECT set_config('openkb.race_rule_name', :'rule_name', false);
DO $$
DECLARE
  v_rejected BOOLEAN := false;
BEGIN
  BEGIN
    INSERT INTO kb.workflow_rules (organisation_id, project_id, name, trigger_event)
    VALUES (
      current_setting('openkb.race_org_a')::uuid,
      current_setting('openkb.race_project_a')::uuid,
      current_setting('openkb.race_rule_name') || ' concurrent rule',
      'issue_created'
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Expected rule insert rejection after project organisation move'; END IF;
END;
$$;
SQL
b_pid=$!
wait_for_activity "$app_d" "wait_event_type = 'Lock'"
wait "$b_pid"
b_pid=''
wait "$a_pid"
a_pid=''

if [[ "$(docker exec "$container" psql -U postgres -d postgres -Atqc \
  "SELECT organisation_id FROM kb.projects WHERE id = '${project_a}'::uuid")" != "$org_b" ]]; then
  echo 'The project organisation update did not commit as expected.' >&2
  exit 1
fi

echo 'Workflow scope races rejected both stale inserts; no mismatched scope committed.'
