import AxeBuilder from '@axe-core/playwright';
import { expect, login, test } from './fixtures.ts';

// One worker runs files in name order, so this runs after smoke.spec.ts has created data.
// It only reads.
test.describe.configure({ mode: 'serial' });

const PAGES = [
  '/',
  '/checkin',
  '/buy',
  '/accounts',
  '/timeline',
  '/household',
  '/settings',
  '/settings?section=prices',
  '/settings?section=reminders',
  '/settings?section=backup',
  '/settings?section=security',
  '/settings?section=server',
  '/goals/new',
  '/import',
];

test('login page has no WCAG A/AA violations', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
});

// One test per page: each gets its own time (all pages in one test ran past 30 s on WebKit) and
// a failure names the page.
for (const path of PAGES) {
  test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
    await login(page);
    // Let Goals (where login lands) finish loading: WebKit reports requests cut off by the next
    // navigation as console errors ("… due to access control checks").
    await page.waitForLoadState('networkidle');
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual(
      [],
    );
  });
}

test('every screen in Indonesian fits at 320, 390 and 1280 px', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own sizes');
  await login(page);
  await page.goto('/settings');
  await page.locator('#settings-language').selectOption('id');
  await expect(page.getByRole('heading', { name: 'Pengaturan', level: 1 })).toBeVisible();
  try {
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', 'id');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings');
    await page.locator('#settings-language').selectOption('en');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  }
});

test('two-step login: turn on, log in with a code, turn off', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'writes data once');
  const { base32Decode, hotp } = await import('../../server/src/lib/totp.ts');
  // The next 30-second step, so the server sees a fresh code each time.
  const code = (secret: string, ahead = 0) =>
    hotp(base32Decode(secret), Math.floor(Date.now() / 30000) + ahead);
  await login(page);
  await page.goto('/settings?section=security');
  await expect(page.getByText(/^Off\. Turn it on so a stolen password/)).toBeVisible();
  // Scope to the two-step card: the reminders card above it has its own "Turn on".
  const twoStep = page.locator('.ts-card');
  await twoStep.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  const secret = (await page.getByText(/Or type this key:/).textContent())!.split(': ')[1]!.trim();
  await page.getByLabel('Code').fill(code(secret));
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(
    page.getByRole('list', { name: 'Save your recovery codes' }).locator('li'),
  ).toHaveCount(8);
  await page.getByRole('button', { name: 'I saved them' }).click();
  await expect(page.getByText('On. 8 recovery codes left.')).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).first().click();
  await page.goto('/login');
  await page.getByLabel('Email').fill('e2e-owner@example.com');
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Two-step login' })).toBeVisible();
  // A step later than the one used to confirm (codes cannot be replayed).
  await page.getByLabel('Code').fill(code(secret, 1));
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your goals' })).toBeVisible();

  await page.goto('/settings?section=security');
  await expect(page.getByText(/^On\. \d recovery codes left\./)).toBeVisible();
  await page.locator('.ts-card').getByRole('button', { name: 'Turn off' }).click();
  await page.getByLabel('Your password, to turn it off').fill('e2e-password-123');
  await page.locator('.ts-card').getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Two-step login is off.')).toBeVisible();
});

test('keyboard: the skip link comes first and focus is visible', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard on desktop');
  await login(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your goals' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  // Tab to the first control in the page and check the focus ring (2 px).
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    return { width: Number.parseFloat(s.outlineWidth), style: s.outlineStyle, tag: el.tagName };
  });
  expect(outline.style).not.toBe('none');
  expect(outline.width).toBeGreaterThanOrEqual(2);
});
