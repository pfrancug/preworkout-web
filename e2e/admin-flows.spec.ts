import { expect, test } from './auth';
import { seedData } from './fixtures/seed';

test.describe('Admin flows', () => {
  test('admin can access admin page', async ({ loginAsUser, page }) => {
    await loginAsUser({ claims: { admin: true } });

    await page.goto('/admin');

    await expect(
      page.getByRole('heading', { name: 'Admin Panel' }),
    ).toBeVisible();
  });

  test('admin sees users table', async ({ loginAsUser, page }) => {
    await loginAsUser({ claims: { admin: true } });

    await page.goto('/admin');

    await expect(page.getByText('Users', { exact: true })).toBeVisible();
  });

  test('non-admin is redirected away from admin page', async ({
    loginAsUser,
    page,
  }) => {
    await loginAsUser();

    await page.goto('/admin');

    // Should redirect to dashboard
    await expect(page).not.toHaveURL(/\/admin/);
  });

  test('admin sees admin role indicator in sidebar menu', async ({
    loginAsUser,
    page,
  }) => {
    await loginAsUser({ claims: { admin: true } });

    // Open the user profile dropdown
    await page.getByRole('button', { name: /Test User/i }).click();

    // Should see the Admin role label in the dropdown
    await expect(
      page.getByRole('menuitem', { name: /admin panel/i }),
    ).toBeVisible();
  });

  test.describe('Admin analytics', () => {
    test('admin sees message analytics for user with chat history', async ({
      loginAsUser,
      page,
    }) => {
      const chatUser = await loginAsUser({
        email: 'chat-analytics@example.com',
        displayName: 'Chat Analytics User',
      });

      // Seed message sends for today
      const now = new Date();
      const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const day = String(now.getDate()).padStart(2, '0');
      await seedData(
        `userDirectory/${chatUser.uid}/messageSends/${yearMonth}/${day}`,
        7,
      );

      // Login as admin and navigate to admin page
      await loginAsUser({ claims: { admin: true } });
      await page.goto('/admin', { waitUntil: 'networkidle' });

      // Find the chat user's row
      const userRow = page
        .locator('tr')
        .filter({ hasText: 'chat-analytics@example.com' });
      await expect(userRow).toBeVisible({ timeout: 10_000 });

      // The row should show the message count (7) in stats columns
      await expect(userRow.getByText('7', { exact: true }).first()).toBeVisible();

      // Analytics card should show aggregate stats with user's message history
      const analyticsCard = page.locator('[class*="grid"]').filter({ hasText: 'All Time Total' });
      await expect(analyticsCard).toBeVisible();
    });
  });

  test.describe('Admin limit management', () => {
    test('admin can change user limit mode', async ({ loginAsUser, page }) => {
      test.setTimeout(60_000);
      await loginAsUser({
        email: 'limit-target@example.com',
        displayName: 'Limit Target',
      });

      await loginAsUser({ claims: { admin: true } });
      await page.goto('/admin', { waitUntil: 'networkidle' });

      // Find the target user's row
      const userRow = page
        .locator('tr')
        .filter({ hasText: 'limit-target@example.com' });
      await expect(userRow).toBeVisible({ timeout: 10_000 });

      // Default mode should be "Limited" — open the dropdown and change to "Unlimited"
      await userRow.getByRole('combobox').click();
      await page.getByRole('option', { name: 'Unlimited' }).click();

      // Wait for Firebase save
      await page.waitForTimeout(1000);

      // Reload and verify persistence
      await page.goto('/admin', { waitUntil: 'networkidle' });

      const userRowAfterReload = page
        .locator('tr')
        .filter({ hasText: 'limit-target@example.com' });
      await expect(userRowAfterReload).toBeVisible({ timeout: 10_000 });
      await expect(userRowAfterReload.getByRole('combobox')).toContainText(
        'Unlimited',
      );
    });
  });

  test.describe('Admin trainer management', () => {
    test('admin sees correct trainer status for users', async ({
      loginAsUser,
      page,
    }) => {
      test.setTimeout(60_000);
      // Create a user without trainer role
      await loginAsUser({
        email: 'non-trainer@example.com',
        displayName: 'Non Trainer User',
      });

      // Create a user WITH trainer role
      const trainerUser = await loginAsUser({
        email: 'is-trainer@example.com',
        displayName: 'Is Trainer User',
        claims: { trainer: true },
      });
      await seedData(`userDirectory/${trainerUser.uid}/isTrainer`, true);

      // Login as admin
      await loginAsUser({ claims: { admin: true } });
      await page.goto('/admin', { waitUntil: 'networkidle' });

      // Non-trainer should have switch unchecked
      const nonTrainerRow = page
        .locator('tr')
        .filter({ hasText: 'non-trainer@example.com' });
      await expect(nonTrainerRow).toBeVisible({ timeout: 10_000 });
      await expect(
        nonTrainerRow.getByRole('switch'),
      ).toHaveAttribute('data-state', 'unchecked');

      // Trainer should have switch checked
      const trainerRow = page
        .locator('tr')
        .filter({ hasText: 'is-trainer@example.com' });
      await expect(trainerRow).toBeVisible({ timeout: 10_000 });
      await expect(
        trainerRow.getByRole('switch'),
      ).toHaveAttribute('data-state', 'checked');
    });

    // NOTE: The toggle action calls /api/admin/set-trainer which requires
    // FIREBASE_AUTH_EMULATOR_HOST to be set for the Vercel dev server.
    // Enable this test once the emulator auth is configured for the API server.
    test.fixme('admin can toggle trainer status for a user', async ({
      loginAsUser,
      page,
    }) => {
      await loginAsUser({
        email: 'trainer-toggle-target@example.com',
        displayName: 'Trainer Toggle Target',
      });

      await loginAsUser({ claims: { admin: true } });
      await page.goto('/admin', { waitUntil: 'networkidle' });

      const userRow = page
        .locator('tr')
        .filter({ hasText: 'trainer-toggle-target@example.com' });
      await expect(userRow).toBeVisible({ timeout: 10_000 });

      // Trainer switch should be unchecked initially
      const trainerSwitch = userRow.getByRole('switch');
      await expect(trainerSwitch).toHaveAttribute('data-state', 'unchecked');

      // Toggle trainer on
      await trainerSwitch.click();

      // Switch should now be checked
      await expect(trainerSwitch).toHaveAttribute('data-state', 'checked', {
        timeout: 10_000,
      });

      // Reload and verify persistence
      await page.goto('/admin', { waitUntil: 'networkidle' });

      const userRowAfterReload = page
        .locator('tr')
        .filter({ hasText: 'trainer-toggle-target@example.com' });
      await expect(userRowAfterReload).toBeVisible({ timeout: 10_000 });
      await expect(
        userRowAfterReload.getByRole('switch'),
      ).toHaveAttribute('data-state', 'checked');
    });
  });
});
