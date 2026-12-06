import { Buffer } from 'node:buffer';
import { expect, test } from '@playwright/test';

const user = {
  role: 'student',
  email: 'student@example.com',
  full_name: 'Sample Student',
  campus: 'Pretoria Campus',
};
const accessToken = `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.test`;

test.beforeEach(async ({ context }) => {
  await context.route('**/api/**', async route => {
    const { pathname } = new URL(route.request().url());
    switch (pathname) {
      case '/api/public/metrics':
        return route.fulfill({ json: { listings: 0, verified_students: 12 } });
      case '/api/auth/me':
        return route.request().headers().authorization === `Bearer ${accessToken}`
          ? route.fulfill({ json: user })
          : route.fulfill({ status: 401, json: { detail: 'Expired' } });
      case '/api/auth/login': {
        const fields = new URLSearchParams(route.request().postData() ?? '');
        return fields.get('password') === 'correct-password'
          ? route.fulfill({ json: { ...user, access_token: accessToken } })
          : route.fulfill({ status: 401, json: { detail: 'Incorrect email or password' } });
      }
      case '/api/students/properties':
      case '/api/students/applications/my-applications':
        return route.fulfill({ json: [] });
      default:
        return route.fulfill({ status: 404, json: { detail: 'Unexpected test request' } });
    }
  });
});

test('sign-in errors, visibility, direct navigation, and session sync', async ({ page, context }) => {
  await page.goto('/student/dashboard');
  const signIn = page.getByRole('dialog');
  await expect(signIn.getByRole('status')).toHaveText('Sign in to continue.');
  await signIn.getByLabel('Official Email/TUT Email').fill(user.email);
  const password = signIn.getByLabel('Password', { exact: true });
  await password.fill('wrong-password');
  await expect(password).toHaveAttribute('type', 'password');
  await signIn.getByRole('button', { name: 'Show password' }).press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('wrong-password');
  await signIn.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await password.press('Enter');
  await expect(signIn.getByRole('alert')).toHaveText('Incorrect email or password');

  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await expect(otherTab.getByText('Verified Students')).toBeVisible();

  await password.fill('correct-password');
  await password.press('Enter');
  await expect(page).toHaveURL(/#\/student\/dashboard$/);
  await expect(otherTab).toHaveURL(/#\/student\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'No Properties Found' })).toBeVisible();

  let finishSessionCheck: () => void = () => {};
  const sessionCheck = new Promise<void>(resolve => { finishSessionCheck = resolve; });
  await page.route('**/api/auth/me', async route => {
    await sessionCheck;
    await route.fulfill({ json: user });
  });
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'Checking your session' })).toBeVisible();
  await expect(signIn).toHaveCount(0);
  finishSessionCheck();
  await expect(page.getByRole('heading', { name: 'No Properties Found' })).toBeVisible();
  await page.unroute('**/api/auth/me');

  await page.evaluate(() => { window.location.hash = '/admin/dashboard'; });
  await expect(page.getByRole('alert')).toHaveText('Your account does not have access to this dashboard.');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'No Properties Found' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('link', { name: 'Go to your dashboard' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to your dashboard' }).click();

  await expect(page).toHaveURL(/#\/student\/dashboard$/);
  if (test.info().project.name === 'mobile') {
    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    await toggle.click();
  }
  await page.getByRole('button', { name: 'Logout', exact: true }).filter({ visible: true }).click();
  await expect(otherTab.getByRole('dialog').getByRole('status')).toHaveText('Your session ended in another tab. Sign in to continue.');
});

test('verification waits for confirmation and explains expired and used links', async ({ page, context, browser }) => {
  let redemptions = 0;
  await context.route('**/api/auth/verify-email', async route => {
    expect(route.request().method()).toBe('POST');
    const { token } = route.request().postDataJSON();
    if (token === 'expired') {
      return route.fulfill({ status: 410, json: { detail: 'This verification link has expired. Request a new email below.' } });
    }
    redemptions += 1;
    return redemptions === 1
      ? route.fulfill({ json: { ...user, access_token: accessToken } })
      : route.fulfill({ status: 409, json: { detail: 'This verification link has already been used.' } });
  });
  const verificationPage = await context.newPage();
  await page.close();
  await verificationPage.goto('/#/verify-email?token=one-time');
  const confirm = verificationPage.getByRole('button', { name: 'Verify and sign in' });
  await expect(confirm).toBeVisible();
  expect(redemptions).toBe(0);
  await confirm.click();
  await expect(verificationPage).toHaveURL(/#\/student\/dashboard$/);
  expect(redemptions).toBe(1);
  expect(verificationPage.url()).not.toContain(accessToken);

  const separateContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4173' });
  await separateContext.route('**/api/public/metrics', route => route.fulfill({ json: { listings: 0, verified_students: 12 } }));
  const separatePage = await separateContext.newPage();
  await separatePage.goto('/#/student/dashboard');
  await expect(separatePage.getByRole('dialog')).toBeVisible();
  await separateContext.close();

  await verificationPage.goto('/#/verify-email?token=one-time');
  await confirm.click();
  await expect(verificationPage.getByRole('alert')).toHaveText(/already been used/);
  await verificationPage.goto('/#/verify-email?token=expired');
  await confirm.click();
  await expect(verificationPage.getByRole('alert')).toHaveText(/expired/);
  await context.route('**/api/auth/resend-verification', route => route.fulfill({
    json: { message: 'Check your inbox for a link.' },
  }));
  await verificationPage.getByLabel('Email for a new verification link').fill(user.email);
  await verificationPage.getByRole('button', { name: 'Resend verification email' }).click();
  await expect(verificationPage.getByRole('status')).toHaveText('Check your inbox for a link.');
});

test('zero metrics differ from unavailable data and password reset fields toggle independently', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('dl dd')).toHaveText(['0', '12']);
  await page.route('**/api/public/metrics', route => route.fulfill({ status: 503, json: {} }));
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('CampusStay figures are currently unavailable.');
  await page.unroute('**/api/public/metrics');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('dl dd')).toHaveText(['0', '12']);

  await page.goto('/reset-password?token=example');
  const password = page.getByLabel('New password', { exact: true });
  const confirmation = page.getByLabel('Confirm password', { exact: true });
  await confirmation.fill('sample-password');
  await page.getByRole('button', { name: 'Show confirm password' }).click();
  await expect(confirmation).toHaveAttribute('type', 'text');
  await expect(confirmation).toHaveValue('sample-password');
  await expect(password).toHaveAttribute('type', 'password');
});

test('expired stored sessions return to sign-in with a reason', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('access_token', 'expired-test-token'));
  await page.goto('/#/student/dashboard');
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Your session has ended. Sign in to continue.');
  expect(await page.evaluate(() => localStorage.getItem('access_token'))).toBeNull();
});

test('registration password stays hidden until explicitly shown', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Searching' }).click();
  await page.getByRole('button', { name: "I'm a Student" }).click();
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('sample-password');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('sample-password');
  await expect(page.getByRole('button', { name: 'Create Student Account' })).toBeVisible();
});
