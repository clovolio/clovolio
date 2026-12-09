import { readFileSync } from 'node:fs';
import { OWNER, expect, login, test } from './fixtures.ts';

test.describe.configure({ mode: 'serial' });

test('first run: setup, platform, holdings, check-in with review, goal', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'setup runs once');
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup$/);
  // Submitting empty marks the empty fields and moves focus to the first one.
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.getByLabel('Server name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Server name')).toBeFocused();
  await expect(page.getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Server name').fill(OWNER.server);
  await page.getByLabel('Your name').fill(OWNER.name);
  await page.getByLabel('Email').fill(OWNER.email);
  // Live hints while typing: strength, then whether the confirm field matches.
  await page.getByLabel('Password', { exact: true }).fill('short');
  await expect(page.getByText('Weak: use at least 10 characters.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
  await page.getByLabel('Confirm password').fill('not-the-same-password');
  await expect(page.getByText('The passwords do not match.')).toBeVisible();
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.getByText('The passwords do not match.')).toHaveCount(1);
  await page.getByLabel('Confirm password').fill(OWNER.password);
  await expect(page.getByText('The passwords match.')).toBeVisible();
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(
    page.getByRole('heading', { name: 'Start with one promise to yourself' }),
  ).toBeVisible();

  // Before any holdings or check-in, Check before buying shows what to do first, not the form.
  await page.goto('/buy');
  await expect(page.getByRole('heading', { name: 'First, add your numbers' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Accounts' })).toBeVisible();
  await expect(page.getByLabel('Paying from')).toHaveCount(0);

  // Platform with an IDR and a USD holding.
  await page.getByRole('link', { name: 'Accounts' }).first().click();
  await page.getByLabel('New platform').fill('Demo Bank');
  await page.getByRole('button', { name: 'Add platform' }).click();
  await page.getByLabel('Holding name').fill('Savings');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Savings', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '+ Add holding to Demo Bank' }).click();
  await page.getByLabel('Holding name').fill('Dollar account');
  await page.getByLabel('Recorded in').selectOption('USD');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Dollar account', { exact: true })).toBeVisible();

  // Check-in: amounts, the USD rate, review, save.
  await page
    .getByRole('link', { name: /Check-in/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: /check-in/ })).toBeVisible();
  await page.getByLabel('Savings').fill('31,000,000');
  await page.getByLabel('Dollar account').fill('500');
  await page.getByRole('button', { name: 'Review against goals' }).click();
  await expect(
    page.getByText('Add a rate for every currency or coin in this check-in.'),
  ).toBeVisible();
  await page.getByLabel('1 USD in IDR').fill('16,500');
  await expect(page.getByText('≈ Rp 8.3M')).toBeVisible();
  await expect(page.getByText('Typed by you')).toBeVisible();
  await page.getByRole('button', { name: 'Review against goals' }).click();
  await expect(page.getByRole('heading', { name: 'All floors kept' })).toBeVisible();
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('heading', { name: /is saved/ })).toBeVisible();

  // Goal: cash floor of Rp 40 jt → broken (31 jt + 500 USD in cash = 39.25 jt).
  await page.goto('/goals/new');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.getByLabel('Goal name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Goal name')).toBeFocused();
  await page.getByLabel('Goal name').fill('Cash floor');
  await expect(page.getByLabel('Goal name')).not.toHaveAttribute('aria-invalid', 'true');
  // Amounts group as you type and accept only digits and the decimal mark.
  await page.getByLabel('Amount').pressSequentially('4000x0000.5');
  await expect(page.getByLabel('Amount')).toHaveValue('40,000,000.5');
  await page.getByLabel('Amount').fill('40,000,000');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.getByRole('heading', { name: 'Cash floor' })).toBeVisible();
  await expect(page.getByText('Below floor')).toBeVisible();
  // The summary leads with the answer: which floor is below.
  await expect(page.getByText(/Cash floor is below its floor/)).toBeVisible();
  await expect(page.getByText('Rp 39.3M').filter({ visible: true }).first()).toBeVisible();
});

test('backfill a past month that breaks the floor and realign it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  await page.goto('/checkin');
  await page.getByRole('button', { name: 'Add a past month' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Backfilled')).toBeVisible();
  await page.getByLabel('Savings').fill('20,000,000');
  await page.getByLabel('Dollar account').fill('0');
  await page.getByRole('button', { name: 'Review against goals' }).click();
  await expect(page.getByRole('heading', { name: 'A floor broke this month' })).toBeVisible();
  // Floors and targets are grouped; the broken floor shows its bar and shortfall.
  await expect(page.getByRole('heading', { name: 'Floors' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: /Cash floor/ })).toBeVisible();
  await page.getByRole('button', { name: 'Realign Cash floor' }).click();
  await expect(page.getByRole('heading', { name: 'Realign: Cash floor' })).toBeVisible();
  await page.getByRole('button', { name: 'Save plan and check-in' }).click();
  await expect(page.getByText(/Write a short note first/)).toBeVisible();
  await page.getByLabel('Months', { exact: true }).selectOption('4');
  await expect(page.getByText('Save Rp 5M a month for 4 months')).toBeVisible();
  await page.getByLabel(/What happened/).fill('Paid the house roof from cash.');
  await page.getByRole('button', { name: 'Save plan and check-in' }).click();
  await expect(page.getByRole('heading', { name: 'Your goals' })).toBeVisible();
  await expect(page.getByText(/Realign plan:/)).toBeVisible();
  await expect(page.getByText(/you wrote “Paid the house roof from cash.”/)).toBeVisible();
});

test('import two months from pasted rows, then see them on the timeline', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  const now = new Date();
  const ym = (back: number) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  await page.goto('/import');
  // Step 1 shows what a sheet looks like and offers example files that import as they are.
  await expect(
    page.getByRole('heading', { name: 'What the sheet should look like' }),
  ).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Platform' })).toBeVisible();
  for (const [name, layout, first] of [
    ['Example: one row per month (.csv)', 'long', 'Month,Platform,Holding,Amount,Unit,Class'],
    ['Example: months as columns (.csv)', 'wide', 'Platform,Holding,Unit,Class,'],
  ] as const) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name }).click(),
    ]);
    expect(file.suggestedFilename()).toBe(`clovolio-import-example-${layout}.csv`);
    expect(readFileSync((await file.path())!, 'utf8').startsWith(first)).toBe(true);
  }
  await page.getByLabel(/Or paste rows/).fill(
    `Month	Platform	Holding	Amount	Unit
${ym(4)}	Demo Bank	Savings	18,000,000	IDR
${ym(3)}	Demo Bank	Savings	19,000,000	IDR
Total			1	`,
  );
  await page.getByRole('button', { name: 'Read the sheet' }).click();
  await expect(page.getByText('2 months, 2 values read, 1 rows not read')).toBeVisible();
  await page.getByRole('button', { name: 'Check what will be imported' }).click();
  await expect(page.getByText(/Row 4: month not recognised/)).toBeVisible();
  await page.getByRole('button', { name: 'Import 2 months' }).click();
  await expect(page.getByRole('heading', { name: 'Imported 2 months' })).toBeVisible();

  await page.getByRole('link', { name: 'Timeline' }).first().click();
  await expect(page.getByRole('heading', { name: 'Timeline', exact: true })).toBeVisible();
  await expect(page.getByText('Rp 18M').filter({ visible: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '+ Add a life event' }).click();
  await page.getByLabel('Event name').fill('House roof');
  await page.getByLabel('Year').selectOption(String(now.getUTCFullYear() - 1));
  await page.locator('#ev-amount').fill('20,000,000');
  await page.getByRole('button', { name: 'Add event' }).click();
  await expect(page.getByText(/before your first check-in/)).toBeVisible();
  // The event shows in the month-by-month feed.
  await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible();
  await expect(page.getByText('House roof', { exact: true })).toBeVisible();
  // Without an amount the event is a fact; the events list numbers it and says so.
  // The form stays open after adding.
  await page.getByLabel('Event name').fill('Family trip');
  await page.getByRole('button', { name: 'Add event' }).click();
  await expect(page.getByRole('heading', { name: 'Events', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Fact' })).toBeVisible();
  // The chart is a slider: keys pick a month for the readout.
  const chart = page.getByRole('slider', { name: 'Pick a month on the chart' });
  await chart.focus();
  await chart.press('Home');
  await expect(chart).toHaveAttribute('aria-valuenow', '0');
  await chart.press('End');
  await expect(chart).not.toHaveAttribute('aria-valuenow', '0');
});

test('a dated target shows the monthly amount needed', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  await page.goto('/goals/new');
  await page.getByLabel('Goal name').fill('House fund');
  await page.getByText('Build up to this over time.').click();
  await page.getByLabel('Amount').fill('100,000,000');
  const y = new Date().getUTCFullYear() + 2;
  await page.getByLabel('Target date (optional)').fill(`${y}-12`);
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.getByText(new RegExp(`a month to reach it by Dec ${y}`))).toBeVisible();
});

test('show totals in another currency', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  await page.goto('/settings');
  await page.getByLabel('Currency to add').selectOption('USD');
  await page.getByRole('button', { name: 'Add currency' }).click();
  await expect(page.getByRole('button', { name: 'Remove USD' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('radio', { name: 'USD' }).click();
  // On Goals the total is in the summary (the sidebar card shows on the other pages).
  await expect(
    page.getByRole('region', { name: 'Liquid net worth' }).getByText('$2,379', { exact: true }),
  ).toBeVisible();
});

test('a buy that breaks the floor starts a cooling-off', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  await page.getByRole('link', { name: 'Check before buying' }).first().click();
  await expect(page.getByRole('heading', { name: 'Check before buying' })).toBeVisible();
  await page.getByLabel('What are you buying?').fill('BTC');
  await page.getByLabel('Amount').fill('1,000,000,000');
  await expect(page.getByText('This would break your floor “Cash floor”.')).toBeVisible();
  // Each floor shows now, after the buy and the floor itself.
  await expect(page.getByText(/^Now .* · after the buy .* · floor Rp 40M$/)).toBeVisible();
  await page.getByRole('button', { name: 'Start 48-hour cooling-off' }).click();
  await expect(page.getByText(/Cooling off until/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Still want it' })).toBeDisabled();
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Cooling off: BTC, until/ })).toBeVisible();
  // Goals are grouped under a month summary.
  await expect(page.getByRole('heading', { name: 'Floors' })).toBeVisible();
  await expect(page.getByText(/floors safe/)).toBeVisible();
});

test('back up, then restore the file by merging', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  await page.goto('/settings?section=backup');
  await page.getByLabel('Passphrase', { exact: true }).fill('a long test passphrase');
  await page.getByLabel('Confirm passphrase').fill('a different passphrase');
  await expect(page.getByText('The passphrases do not match.')).toBeVisible();
  await page.getByLabel('Confirm passphrase').fill('a long test passphrase');
  await expect(page.getByText('The passphrases match.')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^clovolio-backup-.*\.json\.enc$/);
  const file = await download.path();
  await page.getByRole('radio', { name: 'Restore' }).click();
  await page.getByLabel('Backup file').setInputFiles(file);
  await page.getByLabel(/Passphrase, if the file/).fill('a long test passphrase');
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByText(/Valid backup/)).toBeVisible();
  await expect(page.getByText(/0 new · 0 updated · 1 already here/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByText(/Restored and merged/)).toBeVisible();

  // The same backup, pasted instead of uploaded.
  await page.getByLabel('Or paste the backup').fill(readFileSync(file, 'utf8'));
  await page.getByLabel(/Passphrase, if the file/).fill('a long test passphrase');
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByText(/Valid backup/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Or paste the backup')).toHaveValue('');

  // Without a passphrase the file can be previewed and copied.
  await page.getByRole('radio', { name: 'Back up' }).click();
  await page.getByLabel('Protect with a passphrase').uncheck();
  await expect(page.getByRole('button', { name: 'Copy as text' })).toBeVisible();
  await page.getByText('Look inside the file').click();
  await expect(page.getByText('"format": "clovolio-backup"')).toBeVisible();
});

test('invite a viewer who sees percentages only', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  await page.getByRole('link', { name: 'Household' }).first().click();
  await expect(page.getByRole('heading', { name: 'Household' })).toBeVisible();
  await page.getByRole('button', { name: '+ Invite someone' }).click();
  await page.getByLabel(/Invite by email/).fill('e2e-viewer@example.com');
  await page.getByRole('button', { name: 'Send invite' }).click();
  await expect(page.getByText(/Share this link with e2e-viewer@example.com/)).toBeVisible();
  const link = (await page.locator('code').textContent())!.trim();
  await expect(page.getByText('Invited', { exact: true })).toBeVisible();
  await page.getByLabel(/Show amounts and totals/).uncheck();
  await expect(page.getByText('Saved.')).toBeVisible();

  const ctx = await browser.newContext();
  const v = await ctx.newPage();
  await v.goto(new URL(link).pathname);
  await expect(v.getByRole('heading', { name: 'Join E2E home' })).toBeVisible();
  await v.getByLabel('Your name').fill('E2E Viewer');
  await v.getByLabel('Password', { exact: true }).fill('viewer-password-1');
  await v.getByLabel('Confirm password').fill('viewer-password-1');
  await v.getByRole('button', { name: 'Create my account' }).click();
  await expect(v.getByRole('heading', { name: 'Cash floor' })).toBeVisible();
  await expect(
    v.getByText('The owner shares percentages and status only.').filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(v.locator('main')).not.toContainText('Rp');
  await expect(v.getByRole('link', { name: 'Accounts' })).toHaveCount(0);
  await expect(v.getByRole('link', { name: 'Check-in' })).toHaveCount(0);
  await v.goto('/timeline');
  await expect(v.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  await expect(v.locator('main')).not.toContainText('Rp');
  await ctx.close();
});

test('log out and back in, see goals on this screen size', async ({ page }) => {
  await login(page);
  await expect(page.getByText('Below floor')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  for (const [path, heading] of [
    ['/accounts', 'Accounts and holdings'],
    ['/settings', 'Settings'],
    ['/checkin', /check-in|is saved/],
    ['/timeline', 'Timeline'],
    ['/import', 'Import from a spreadsheet'],
    ['/buy', 'Check before buying'],
    ['/household', 'Household'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  }
});

test('wrong password shows the shared login error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email or password is not right.');
});

test('correct a saved month: cancel an edit, then fix a value', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  await login(page);
  // The month backfilled earlier (last month) broke the floor and has a realign plan.
  const d = new Date();
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  const label = `Edit ${last.toLocaleString('en', { month: 'long', timeZone: 'UTC' })} ${last.getUTCFullYear()}`;
  await page.goto('/checkin');
  await expect(page.getByRole('heading', { name: 'Past months' })).toBeVisible();
  // Reopen, then cancel: the month is saved again, unchanged.
  await page.getByRole('button', { name: label }).click();
  await expect(page.getByText(/^You're editing /)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel edit' }).click();
  await expect(page.getByRole('heading', { name: /is saved/ })).toBeVisible();
  // Reopen and correct a value. The floor is still broken, but its plan is kept, so it saves.
  await page
    .getByRole('button', { name: /^Edit [A-Z]/ })
    .first()
    .click();
  await expect(page.getByText(/^You're editing /)).toBeVisible();
  await page.getByLabel('Savings').fill('21,000,000');
  await page.getByRole('button', { name: 'Review against goals' }).click();
  await expect(page.getByRole('heading', { name: 'A floor broke this month' })).toBeVisible();
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('heading', { name: /is saved/ })).toBeVisible();
  // Each saved month on the timeline links to its check-in for corrections.
  await page.goto('/timeline');
  await expect(page.getByRole('link', { name: label }).first()).toBeVisible();
});
