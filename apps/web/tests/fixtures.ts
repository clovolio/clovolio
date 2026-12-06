import { expect, test as base, type Page } from '@playwright/test';

/** Test-only account for the throwaway e2e database. */
export const OWNER = {
  server: 'E2E home',
  name: 'E2E Owner',
  email: 'e2e-owner@example.com',
  password: 'e2e-password-123',
};

/** Fails the test on any CSP violation or console error (doc 06 §11.2). */
export const test = base.extend<{ cspGuard: void }>({
  cspGuard: [
    async ({ page }, use) => {
      const problems: string[] = [];
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
        });
      });
      page.on('console', (msg) => {
        // A 401 from /auth/me while logged out is expected; anything else is a failure.
        if (msg.type() === 'error' && !/status of 401/.test(msg.text())) problems.push(msg.text());
      });
      page.on('pageerror', (err) => problems.push(err.message));
      page.on('response', (res) => {
        if (res.status() >= 400 && res.status() !== 401)
          problems.push(
            `${res.request().method()} ${new URL(res.url()).pathname} → ${res.status()}`,
          );
      });
      await use();
      expect(problems, 'console errors / CSP violations').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Your goals' })).toBeVisible();
}
