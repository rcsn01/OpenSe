import { expect, PROJECT_ID, test } from '../../fixtures/openKb'

const ORGANISATION_ID = '11110000-0000-4000-8000-00000000e2e0'

test('Settings workflows enable GitHub, create mappings/secrets, and use a local OAuth redirect', async ({ openKbPage }) => {
  await openKbPage.goto('/settings', { waitUntil: 'domcontentloaded' })
  await expect(openKbPage.getByRole('heading', { name: 'Feature flags' })).toBeVisible()

  const featureFlagWrite = openKbPage.waitForResponse((response) =>
    response.url().includes('/rest/v1/feature_flags') && response.request().method() === 'PATCH',
  )
  await openKbPage.getByRole('checkbox', { name: /GitHub sync/ }).click()
  await expect((await featureFlagWrite).ok()).toBeTruthy()
  await expect(openKbPage.getByRole('heading', { name: 'GitHub repositories', exact: true })).toBeVisible()
  await expect(openKbPage.getByRole('checkbox', { name: /GitHub sync/ })).toBeChecked()

  await openKbPage.getByPlaceholder('owner').fill('acme')
  await openKbPage.getByPlaceholder('repository').fill('docs')
  await openKbPage.getByRole('combobox', { name: 'GitHub project' }).selectOption(PROJECT_ID)
  const repositoryWrite = openKbPage.waitForResponse((response) =>
    response.url().includes('/rest/v1/github_repositories') && response.request().method() === 'POST',
  )
  await openKbPage.getByRole('button', { name: 'Link repository' }).click()
  await expect((await repositoryWrite).ok()).toBeTruthy()
  await expect(openKbPage.getByText('acme/docs', { exact: true })).toBeVisible()
  await expect(openKbPage.getByRole('main').getByText('Open-KB E2E', { exact: true })).toBeVisible()

  await openKbPage.getByPlaceholder('Issue event relay').fill('Release relay')
  await openKbPage.getByPlaceholder('https://example.com/open-kb/webhook').fill('https://example.test/open-kb/webhook')
  const webhookWrite = openKbPage.waitForResponse((response) =>
    response.url().includes('/rest/v1/webhooks') && response.request().method() === 'POST',
  )
  await openKbPage.getByRole('button', { name: 'Create webhook' }).click()
  await expect((await webhookWrite).ok()).toBeTruthy()
  await expect(openKbPage.getByText('Release relay', { exact: true })).toBeVisible()
  const webhookSecret = await openKbPage.getByText(/^whsec_/).textContent()

  await openKbPage.getByPlaceholder('Release automation').fill('E2E automation token')
  await openKbPage.getByRole('combobox', { name: 'API token scope' }).selectOption('projects:read')
  await openKbPage.getByRole('combobox', { name: 'API token expiry' }).selectOption('30')
  const tokenWrite = openKbPage.waitForResponse((response) =>
    response.url().includes('/rest/v1/api_tokens') && response.request().method() === 'POST',
  )
  await openKbPage.getByRole('button', { name: 'Create token' }).click()
  await expect((await tokenWrite).ok()).toBeTruthy()
  await expect(openKbPage.getByText('E2E automation token', { exact: true })).toBeVisible()
  const apiToken = await openKbPage.getByText(/^okb_/).textContent()

  await openKbPage.getByPlaceholder('Issue event relay').fill('Draft webhook')
  await openKbPage.getByPlaceholder('Release automation').fill('Draft token')
  await openKbPage.route('**/rest/v1/slack_project_syncs**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await route.fallback()
  })
  const slackSyncRead = openKbPage.waitForResponse((response) =>
    response.url().includes('/rest/v1/slack_project_syncs') && response.request().method() === 'GET',
  )
  const slackFlagWrite = openKbPage.waitForResponse((response) =>
    response.url().includes('/rest/v1/feature_flags') && response.request().method() === 'PATCH',
  )
  await openKbPage.getByRole('checkbox', { name: /Slack sync/ }).click()
  await expect((await slackFlagWrite).ok()).toBeTruthy()
  await expect(openKbPage.getByText('Loading Open-KB...')).toBeVisible()
  await expect((await slackSyncRead).ok()).toBeTruthy()
  await expect(openKbPage.getByRole('heading', { name: 'GitHub repositories', exact: true })).toBeVisible()
  await expect(openKbPage.getByPlaceholder('Issue event relay')).toHaveValue('Draft webhook')
  await expect(openKbPage.getByPlaceholder('Release automation')).toHaveValue('Draft token')
  await expect(openKbPage.getByText(webhookSecret!)).toBeVisible()
  await expect(openKbPage.getByText(apiToken!)).toBeVisible()

  const origin = new URL(openKbPage.url()).origin
  const redirectUrl = new URL('/e2e/github-oauth-complete', origin).toString()
  const corsHeaders = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  }
  await openKbPage.route('**/functions/v1/open-kb-github-oauth', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders, body: '' })
      return
    }

    await route.fulfill({
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: redirectUrl }),
    })
  })
  await openKbPage.route(redirectUrl, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'OAuth redirect intercepted' }))

  await openKbPage.goto('/settings?source=oauth#fragment', { waitUntil: 'domcontentloaded' })
  await expect(openKbPage.getByRole('button', { name: 'Connect GitHub', exact: true })).toBeVisible()
  const oauthRequest = openKbPage.waitForRequest((request) =>
    request.url().includes('/functions/v1/open-kb-github-oauth') && request.method() === 'POST',
  )
  await openKbPage.getByRole('button', { name: 'Connect GitHub', exact: true }).click()
  expect((await oauthRequest).postDataJSON()).toEqual({
    organisationId: ORGANISATION_ID,
    returnTo: `${origin}/settings`,
  })
  await expect(openKbPage).toHaveURL(redirectUrl)
  await expect(openKbPage.getByText('OAuth redirect intercepted')).toBeVisible()
})
