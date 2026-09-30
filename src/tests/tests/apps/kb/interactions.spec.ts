import type { Page, Request } from '@playwright/test';
import { ISSUE_ID, NEW_ISSUE_ID, NEW_PROJECT_ID, PROJECT_ID, TEAM_ID, USER_ID, expect, test } from '../../fixtures/openKb';

const fillLastEditor = async (page: Page, text: string) => {
  const editor = page.locator('.open-kb-editor [contenteditable="true"]').last();
  await editor.click();
  await page.keyboard.type(text);
};

type WorkflowWrite = {
  name: string;
  p_input: Record<string, unknown>;
};

const trackWorkflowWrites = (page: Page) => {
  const writes: WorkflowWrite[] = [];
  page.on('request', (request: Request) => {
    const match = request.url().match(/\/rest\/v1\/rpc\/(create|update|delete)_workflow_rule$/);
    if (request.method() !== 'POST' || !match) return;

    writes.push({ name: `${match[1]}_workflow_rule`, p_input: request.postDataJSON().p_input });
  });
  return writes;
};

const workflowRuleCard = (page: Page, name: string) =>
  page.locator('.space-y-3.px-4.py-4').filter({ has: page.getByText(name, { exact: true }) });

test.describe('Open-KB Interactions', () => {
  test('creates an organisation-scoped project and opens the new project detail page', async ({ openKbPage }) => {
    await openKbPage.goto('/projects/new', { waitUntil: 'domcontentloaded' });

    await openKbPage.getByLabel('Name').fill('Customer Knowledge Base');
    await openKbPage.getByLabel('Identifier').fill('CKB');
    await fillLastEditor(openKbPage, 'Shared customer support and product knowledge.');
    await openKbPage.getByRole('button', { name: 'Create project' }).click();

    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${NEW_PROJECT_ID}(?:[?#].*)?$`));
    await expect(openKbPage.getByText('Customer Knowledge Base').first()).toBeVisible();
  });

  test('creates a task from the project list and opens the task detail page', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/list`, { waitUntil: 'domcontentloaded' });

    await openKbPage.getByRole('button', { name: 'Add task', exact: true }).click();
    await openKbPage.getByLabel('Title').fill('Write importer acceptance tests');
    await openKbPage.getByLabel('Priority').selectOption('high');
    await fillLastEditor(openKbPage, 'Verify importer state, redirects, and permissions.');
    await openKbPage.getByRole('button', { name: 'Create task' }).click();

    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/issues/${NEW_ISSUE_ID}(?:[?#].*)?$`));
    await expect(openKbPage.getByLabel('Title', { exact: true })).toHaveValue('Write importer acceptance tests');
    await expect(openKbPage.getByLabel('Priority')).toHaveValue('high');
  });

  test('creates a task from the project timeline', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/timeline`, { waitUntil: 'domcontentloaded' });

    const timeline = openKbPage.getByTestId('project-timeline');
    await expect(timeline).toBeVisible();
    await expect(timeline.getByRole('button')).toHaveCount(1);
    for (const name of ['Add task options', 'Filter', 'Sort', 'Group', 'Options', 'Search tasks']) {
      await expect(timeline.getByRole('button', { name, exact: true })).toHaveCount(0);
    }

    const addTaskButton = timeline.getByRole('button', { name: 'Add task', exact: true });
    await addTaskButton.click();
    const createDialog = openKbPage.getByRole('dialog');
    await expect(createDialog).toBeVisible();
    await expect(openKbPage.getByRole('heading', { name: 'New task', exact: true })).toBeVisible();

    await openKbPage.getByRole('button', { name: 'Close dialog' }).click();
    await expect(createDialog).toHaveCount(0);
    await openKbPage.setViewportSize({ width: 390, height: 844 });
    const buttonBox = await addTaskButton.boundingBox();
    if (!buttonBox) throw new Error('Timeline Add task button has no visible box at narrow width');
    const viewportSize = await openKbPage.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    expect(buttonBox.x).toBeGreaterThanOrEqual(0);
    expect(buttonBox.y).toBeGreaterThanOrEqual(0);
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(viewportSize.width);
    expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(viewportSize.height);
  });

  test('updates a task and adds a rich text comment', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/issues/11110000-0000-4000-8000-00000000e2e2`, { waitUntil: 'domcontentloaded' });

    await openKbPage.getByText('Advanced properties and links').click();
    await expect(openKbPage.getByText('Attachments', { exact: true })).toHaveCount(1);
    await expect(openKbPage.getByLabel('Issue attachment')).toHaveCount(0);
    await expect(openKbPage.locator('input[type="file"]')).toHaveCount(1);
    await expect(openKbPage.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
    await expect(openKbPage.getByRole('button', { name: 'More issue actions' })).toHaveCount(0);
    await expect(openKbPage.getByRole('button', { name: 'Add project metadata' })).toHaveCount(0);
    await expect(openKbPage.getByRole('heading', { name: 'Subtasks' })).toHaveCount(0);
    await expect(openKbPage.getByRole('button', { name: 'Add subtask' })).toHaveCount(0);
    await expect(openKbPage.getByText('Type to add a subtask...')).toHaveCount(0);
    await expect(openKbPage.getByText('Team', { exact: true })).toBeVisible();
    await expect(openKbPage.getByText('Estimate', { exact: true })).toBeVisible();
    await expect(openKbPage.getByRole('button', { name: 'Watch' })).toBeVisible();

    await openKbPage.getByLabel('Title', { exact: true }).fill('Updated issue title from Playwright');
    await openKbPage.getByLabel('Priority').selectOption('urgent');
    const saveResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/issues') && response.request().method() === 'PATCH',
    );
    await openKbPage.getByRole('button', { name: 'Save changes' }).click();
    await expect((await saveResponse).ok()).toBeTruthy();

    await expect(openKbPage.getByLabel('Title', { exact: true })).toHaveValue('Updated issue title from Playwright');
    await expect(openKbPage.getByLabel('Priority')).toHaveValue('urgent');
    await expect(openKbPage.getByRole('button', { name: 'Save changes' })).toBeEnabled();

    await fillLastEditor(openKbPage, 'This comment was created by the interaction coverage.');
    const commentResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/issue_comments') && response.request().method() === 'POST',
    );
    await openKbPage.getByRole('button', { name: 'Add comment' }).click();
    await expect((await commentResponse).ok()).toBeTruthy();

    await expect(openKbPage.getByText('This comment was created by the interaction coverage.')).toBeVisible();
  });

  test('opens a task preview pane from the project list and expands it', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/list`, { waitUntil: 'domcontentloaded' });

    await openKbPage.getByRole('button', { name: /Mock Open-KB issue/ }).click();
    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/list/[^/]+/issues/${ISSUE_ID}(?:[?#].*)?$`));
    await expect(openKbPage.locator('.bg-blue-50').filter({ hasText: 'Mock Open-KB issue' })).toBeVisible();
    await expect(openKbPage.getByRole('button', { name: 'Close issue detail' })).toBeVisible();
    await expect(openKbPage.getByLabel('Title', { exact: true })).toHaveValue('Mock Open-KB issue');

    await openKbPage.getByRole('button', { name: 'Close issue detail' }).click();
    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/list/[^/?#]+(?:[?#].*)?$`));

    await openKbPage.getByRole('button', { name: /Mock Open-KB issue/ }).click();
    await openKbPage.getByRole('button', { name: 'Expand issue' }).click();
    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/issues/${ISSUE_ID}(?:[?#].*)?$`));
    await expect(openKbPage.getByLabel('Title', { exact: true })).toHaveValue('Mock Open-KB issue');
  });

  test('creates a workflow rule from the project workflow tab', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/workflow`, { waitUntil: 'domcontentloaded' });

    await openKbPage.getByRole('button', { name: 'Add rule' }).click();
    await openKbPage.getByLabel('Rule name').fill('  Review comment rule  ');
    await openKbPage.getByLabel('Trigger').selectOption('state_entered');
    const editorSelects = openKbPage.getByRole('dialog').locator('select');
    await editorSelects.nth(1).selectOption({ index: 0 });
    await editorSelects.nth(2).selectOption('add_comment');
    await openKbPage.getByPlaceholder('Workflow comment text').fill('Ready for review');

    const writes = trackWorkflowWrites(openKbPage);
    const saveResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/rpc/create_workflow_rule') && response.request().method() === 'POST',
    );
    await openKbPage.getByRole('button', { name: 'Save rule' }).click();
    const response = await saveResponse;
    await expect(response.ok()).toBeTruthy();
    await expect(openKbPage.getByText('Review comment rule', { exact: true })).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      name: 'create_workflow_rule',
      p_input: {
        name: 'Review comment rule',
        enabled: true,
        sort_order: 0,
        actions: [{ action_type: 'add_comment', config: { text: 'Ready for review' }, sort_order: 10 }],
      },
    });
    const ruleCard = workflowRuleCard(openKbPage, 'Review comment rule');
    await expect(ruleCard.getByText('Add comment', { exact: true })).toBeVisible();
  });

  test('rejects an invalid workflow action before issuing a write RPC', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/workflow`, { waitUntil: 'domcontentloaded' });
    await openKbPage.getByRole('button', { name: 'Add rule' }).click();
    await openKbPage.getByLabel('Rule name').fill('Invalid assignment rule');
    await openKbPage.getByLabel('Trigger').selectOption('issue_created');

    const writes = trackWorkflowWrites(openKbPage);
    await openKbPage.getByRole('button', { name: 'Save rule' }).click();

    await expect(openKbPage.locator('[data-sonner-toast]'))
      .toContainText('actions[0].profile_ids: Select at least one user to assign', { timeout: 1000 });
    expect(writes).toHaveLength(0);
  });

  test('sends all five typed workflow action configs in one create RPC', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/workflow`, { waitUntil: 'domcontentloaded' });
    await openKbPage.getByRole('button', { name: 'Add rule' }).click();
    await openKbPage.getByLabel('Rule name').fill('All typed action shapes');
    await openKbPage.getByLabel('Trigger').selectOption('issue_created');
    await openKbPage.getByLabel('Only when created in status (optional)').selectOption('');

    const dialog = openKbPage.getByRole('dialog');
    const actionTypeSelects = () => dialog.locator('select:has(option[value="assign_users"])');

    await openKbPage.getByRole('button', { name: 'Open-KB E2E User', exact: true }).click();

    await dialog.getByRole('button', { name: 'Action', exact: true }).click();
    await actionTypeSelects().nth(1).selectOption('assign_team');
    await dialog.locator(`select:has(option[value="${TEAM_ID}"])`).selectOption(TEAM_ID);

    await dialog.getByRole('button', { name: 'Action', exact: true }).click();
    await actionTypeSelects().nth(2).selectOption('set_due_date');
    await dialog.locator('select:has(option[value="absolute"])').selectOption('absolute');
    await dialog.locator('input[type="date"]').fill('2026-08-21');

    await dialog.getByRole('button', { name: 'Action', exact: true }).click();
    await actionTypeSelects().nth(3).selectOption('add_comment');
    await dialog.getByPlaceholder('Workflow comment text').fill('Typed action payload');

    await dialog.getByRole('button', { name: 'Action', exact: true }).click();
    await actionTypeSelects().nth(4).selectOption('create_subtasks');
    await dialog.getByPlaceholder('Subtask title').fill('Typed child issue');

    const writes = trackWorkflowWrites(openKbPage);
    const saveResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/rpc/create_workflow_rule') && response.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Save rule' }).click();
    await expect((await saveResponse).ok()).toBeTruthy();
    await expect(workflowRuleCard(openKbPage, 'All typed action shapes')).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0].p_input.actions).toEqual([
      { action_type: 'assign_users', config: { profile_ids: [USER_ID] }, sort_order: 10 },
      { action_type: 'assign_team', config: { team_id: TEAM_ID }, sort_order: 20 },
      { action_type: 'set_due_date', config: { mode: 'absolute', date: '2026-08-21' }, sort_order: 30 },
      { action_type: 'add_comment', config: { text: 'Typed action payload' }, sort_order: 40 },
      { action_type: 'create_subtasks', config: { items: [{ title: 'Typed child issue' }] }, sort_order: 50 },
    ]);
    expect((writes[0].p_input.actions as Array<{ action_type: string; config: Record<string, unknown> }>)
      .every((action) => !Object.prototype.hasOwnProperty.call(action.config, 'action_type'))).toBe(true);
  });

  test('edits a workflow rule and clears its optional status in one RPC', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/workflow`, { waitUntil: 'domcontentloaded' });

    const ruleCard = workflowRuleCard(openKbPage, 'Seeded workflow rule');
    await ruleCard.getByRole('button', { name: 'Edit rule' }).click();
    await openKbPage.getByLabel('Rule name').fill('  Edited seeded workflow  ');
    await openKbPage.getByLabel('Only when created in status (optional)').selectOption('');
    await openKbPage.getByPlaceholder('Workflow comment text').fill('Updated workflow comment');

    const writes = trackWorkflowWrites(openKbPage);
    const saveResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/rpc/update_workflow_rule') && response.request().method() === 'POST',
    );
    await openKbPage.getByRole('button', { name: 'Save rule' }).click();
    const response = await saveResponse;
    await expect(response.ok()).toBeTruthy();
    await expect(openKbPage.getByText('Edited seeded workflow', { exact: true })).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0].name).toBe('update_workflow_rule');
    expect(writes[0].p_input).toMatchObject({
      id: '11110000-0000-4000-8000-00000000e2f1',
      organisation_id: '11110000-0000-4000-8000-00000000e2e0',
      project_id: PROJECT_ID,
      name: 'Edited seeded workflow',
      state_id: null,
      actions: [{ action_type: 'add_comment', config: { text: 'Updated workflow comment' }, sort_order: 10 }],
    });
    expect(Object.prototype.hasOwnProperty.call(writes[0].p_input, 'state_id')).toBe(true);
  });

  test('toggles a workflow rule without replacing its actions', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/workflow`, { waitUntil: 'domcontentloaded' });

    const ruleCard = workflowRuleCard(openKbPage, 'Seeded workflow rule');
    const writes = trackWorkflowWrites(openKbPage);
    const updateResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/rpc/update_workflow_rule') && response.request().method() === 'POST',
    );
    await ruleCard.getByRole('button', { name: 'Disable rule' }).click();
    await expect((await updateResponse).ok()).toBeTruthy();
    await expect(ruleCard.getByText('Disabled', { exact: true })).toBeVisible();
    await expect(ruleCard.getByText('Add comment', { exact: true })).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0].name).toBe('update_workflow_rule');
    expect(writes[0].p_input).toMatchObject({
      id: '11110000-0000-4000-8000-00000000e2f1',
      organisation_id: '11110000-0000-4000-8000-00000000e2e0',
      project_id: PROJECT_ID,
      enabled: false,
    });
    expect(Object.prototype.hasOwnProperty.call(writes[0].p_input, 'state_id')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(writes[0].p_input, 'actions')).toBe(false);
  });

  test('deletes a workflow rule with its scoped identifiers in one RPC', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/workflow`, { waitUntil: 'domcontentloaded' });

    const ruleCard = workflowRuleCard(openKbPage, 'Seeded workflow rule');
    const writes = trackWorkflowWrites(openKbPage);
    const deleteResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/rpc/delete_workflow_rule') && response.request().method() === 'POST',
    );
    await ruleCard.getByRole('button', { name: 'Delete rule' }).click();
    await expect((await deleteResponse).ok()).toBeTruthy();
    await expect(openKbPage.getByText('Seeded workflow rule', { exact: true })).toHaveCount(0);

    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual({
      name: 'delete_workflow_rule',
      p_input: {
        organisation_id: '11110000-0000-4000-8000-00000000e2e0',
        project_id: PROJECT_ID,
        rule_id: '11110000-0000-4000-8000-00000000e2f1',
      },
    });
  });

  test('adds, removes, and protects configurable project tabs', async ({ openKbPage }) => {
    await openKbPage.goto(`/projects/${PROJECT_ID}/list`, { waitUntil: 'domcontentloaded' });

    await openKbPage.getByRole('tab', { name: /^List/ }).click({ button: 'right' });
    await expect(openKbPage.getByRole('button', { name: 'Rename' })).toBeVisible();
    await expect(openKbPage.getByRole('button', { name: 'Make a copy' })).toBeVisible();
    await expect(openKbPage.getByRole('button', { name: 'Remove tab' })).toHaveCount(0);

    await openKbPage.getByLabel('Add project tab').click();
    await expect(openKbPage.getByRole('button', { name: 'Pages', exact: true })).toHaveCount(0);
    await expect(openKbPage.getByRole('button', { name: 'Note', exact: true })).toHaveCount(0);
    const addResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/project_tabs') && response.request().method() === 'POST',
    );
    await openKbPage.getByRole('button', { name: 'Board', exact: true }).click();
    await expect((await addResponse).ok()).toBeTruthy();
    await expect(openKbPage.getByRole('tab', { name: /^Board$/ })).toBeVisible();

    await openKbPage.getByRole('tab', { name: /^Board$/ }).click();
    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/board/[^/?#]+(?:[?#].*)?$`));

    await openKbPage.getByRole('tab', { name: /^Board$/ }).click({ button: 'right' });
    await expect(openKbPage.getByRole('button', { name: 'Rename' })).toBeVisible();
    await expect(openKbPage.getByRole('button', { name: 'Make a copy' })).toBeVisible();
    const removeResponse = openKbPage.waitForResponse((response) =>
      response.url().includes('/rest/v1/project_tabs') && response.request().method() === 'PATCH',
    );
    await openKbPage.getByRole('button', { name: 'Remove tab' }).click();
    await expect((await removeResponse).ok()).toBeTruthy();
    await expect(openKbPage).toHaveURL(new RegExp(`/projects/${PROJECT_ID}/list(?:[?#].*)?$`));
  });
});
