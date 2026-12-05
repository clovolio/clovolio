import { OWNER, expect, login, test } from './fixtures.ts';

test.describe.configure({ mode: 'serial' });

test('first run: setup, platform, holdings, check-in with a rate, goal', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'setup runs once');
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByLabel('Server name').fill(OWNER.server);
  await page.getByLabel('Your name').fill(OWNER.name);
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password').fill(OWNER.password);
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(
    page.getByRole('heading', { name: 'Start with one promise to yourself' }),
  ).toBeVisible();

  // Platform with an IDR and a USD holding.
  await page.getByRole('link', { name: 'Accounts' }).first().click();
  await page.getByLabel('New platform').fill('Demo Bank');
  await page.getByRole('button', { name: 'Add platform' }).click();
  await page.getByLabel('Holding name').fill('Savings');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Savings')).toBeVisible();
  await page.getByRole('button', { name: '+ Add holding to Demo Bank' }).click();
  await page.getByLabel('Holding name').fill('Dollar account');
  await page.getByLabel('Recorded in').selectOption('USD');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Dollar account')).toBeVisible();

  // Check-in: amounts and the USD rate.
  await page
    .getByRole('link', { name: /Check-in/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: /check-in/ })).toBeVisible();
  await page.getByLabel('Savings').fill('31,000,000');
  await page.getByLabel('Dollar account').fill('500');
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(
    page.getByText('Add a rate for every currency or coin in this check-in.'),
  ).toBeVisible();
  await page.getByLabel('1 USD in IDR').fill('16,500');
  await expect(page.getByText('≈ Rp 8.3 jt')).toBeVisible();
  await page.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByRole('heading', { name: /is saved/ })).toBeVisible();

  // Goal: cash floor of Rp 40 jt → broken (31 jt cash; USD account is cash too → 39.25 jt).
  await page.goto('/goals/new');
  await page.getByLabel('Goal name').fill('Cash floor');
  await page.getByLabel('Amount').fill('40,000,000');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.getByRole('heading', { name: 'Cash floor' })).toBeVisible();
  await expect(page.getByText('Below floor')).toBeVisible();
  await expect(page.getByText(/Ingat: Cash floor is below its floor/)).toBeVisible();
  await expect(page.getByText('Rp 39.3 jt').first()).toBeVisible();
});

test('log out and back in, see goals on this screen size', async ({ page }) => {
  await login(page);
  await expect(page.getByText('Below floor')).toBeVisible();
  // No horizontal overflow at this width.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'Accounts and holdings' })).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});

test('wrong password shows the shared login error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email or password is not right.');
});
