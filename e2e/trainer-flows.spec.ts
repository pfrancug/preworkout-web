import { expect, signInAs, test } from './auth';
import { seedData } from './fixtures/seed';

test.describe('Trainer flows', () => {
  test.describe('Trainer sidebar', () => {
    test('trainer sees trainer management links', async ({
      loginAsUser,
      page,
    }) => {
      await loginAsUser({ claims: { trainer: true } });

      await expect(page.getByRole('link', { name: /invites/i })).toBeVisible();
      await expect(page.getByRole('link', { name: /trainees/i })).toBeVisible();
    });

    test('regular user does not see trainer links', async ({
      loginAsUser,
      page,
    }) => {
      await loginAsUser();

      await expect(
        page.getByRole('link', { name: /invites/i }),
      ).not.toBeVisible();
    });
  });

  test.describe('Invite codes', () => {
    test('trainer can generate an invite code', async ({
      loginAsUser,
      page,
    }) => {
      await loginAsUser({ claims: { trainer: true } });
      await page.getByRole('link', { name: /invites/i }).click();

      await expect(page).toHaveURL(/\/trainer\/invites/);

      // Generate an invite
      await page.getByRole('button', { name: /generate invite/i }).click();

      // Should show the generated code in monospace font
      await expect(page.locator('.font-mono')).toBeVisible();
    });

    test('trainer can delete an invite code', async ({ loginAsUser, page }) => {
      await loginAsUser({ claims: { trainer: true } });
      await page.getByRole('link', { name: /invites/i }).click();

      // Generate an invite first
      await page.getByRole('button', { name: /generate invite/i }).click();
      await expect(page.locator('.font-mono')).toBeVisible();

      // Accept the confirmation dialog
      page.on('dialog', (dialog) => dialog.accept());

      // Delete the invite
      await page.getByRole('button', { name: /delete/i }).click();

      // Should show empty state
      await expect(page.locator('.font-mono')).not.toBeVisible();
    });
  });

  test.describe('Connected trainees', () => {
    test('trainer sees empty trainees list', async ({ loginAsUser, page }) => {
      await loginAsUser({ claims: { trainer: true } });
      await page.getByRole('link', { name: /trainees/i }).click();

      await expect(page).toHaveURL(/\/trainer\/connected/);
      // Should show empty state message
      await expect(page.getByText(/no trainees/i)).toBeVisible();
    });
  });

  test.describe('Trainee connection', () => {
    test('trainee sees connect form', async ({ loginAsUser, page }) => {
      await loginAsUser();
      await page.getByRole('link', { name: /connection/i }).click();

      await expect(page).toHaveURL(/\/trainer\/connection/);
      await expect(page.getByPlaceholder(/ABC123/i)).toBeVisible();
    });

    test('trainee connects to trainer using invite code', async ({
      loginAsUser,
      page,
    }) => {
      test.setTimeout(60_000);

      // Create trainer and generate an invite code via UI
      await loginAsUser({
        email: 'trainer-connect@example.com',
        displayName: 'Connect Trainer',
        claims: { trainer: true },
      });

      await page.getByRole('link', { name: /invites/i }).click();
      await page.getByRole('button', { name: /generate invite/i }).click();
      const inviteCode = await page.locator('.font-mono').first().textContent();
      expect(inviteCode).toBeTruthy();

      // Login as trainee (replaces trainer session)
      await loginAsUser({
        email: 'trainee-connect@example.com',
        displayName: 'Connect Trainee',
      });

      // Navigate to connection page and enter the invite code
      await page.getByRole('link', { name: /connection/i }).click();
      await expect(page).toHaveURL(/\/trainer\/connection/);

      await page.getByPlaceholder(/ABC123/i).fill(inviteCode!);
      await page.getByRole('button', { name: 'Connect', exact: true }).click();

      // Trainee should see connected state
      await expect(
        page.getByText('Your Trainer'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Active')).toBeVisible({ timeout: 10_000 });
    });

    test('trainee sees connected trainer name and status', async ({
      loginAsUser,
      page,
    }) => {
      // Create trainer
      const trainer = await loginAsUser({
        email: 'trainer-details@example.com',
        displayName: 'Details Trainer',
        claims: { trainer: true },
      });

      // Create trainee (last loginAsUser — stays logged in)
      const trainee = await loginAsUser({
        email: 'trainee-details@example.com',
        displayName: 'Details Trainee',
      });

      // Seed active connection directly
      const connectionId = `conn-${trainee.uid}`;
      await seedData(`trainerConnections/${connectionId}`, {
        trainerId: trainer.uid,
        traineeId: trainee.uid,
        status: 'active',
        inviteCode: 'DTLS01',
        createdAt: Date.now(),
      });
      await seedData(`users/${trainee.uid}/trainerId`, trainer.uid);
      await seedData(
        `users/${trainee.uid}/trainerConnectionId`,
        connectionId,
      );

      // Navigate to connection page as trainee
      await page.goto('/trainer/connection', { waitUntil: 'networkidle' });

      // Trainee should see trainer name and connection status
      await expect(page.getByText('Your Trainer')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Details Trainer')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Active')).toBeVisible({ timeout: 10_000 });
    });

    test('trainer sees connected trainee after connection is established', async ({
      loginAsUser,
      page,
    }) => {
      test.setTimeout(60_000);
      // Create trainer
      const trainer = await loginAsUser({
        email: 'trainer-view@example.com',
        displayName: 'View Trainer',
        claims: { trainer: true },
      });

      // Create trainee (replaces trainer session)
      const trainee = await loginAsUser({
        email: 'trainee-view@example.com',
        displayName: 'View Trainee',
      });

      // Seed active connection directly
      const connectionId = `conn-${trainee.uid}`;
      await seedData(`trainerConnections/${connectionId}`, {
        trainerId: trainer.uid,
        traineeId: trainee.uid,
        status: 'active',
        inviteCode: 'VIEW01',
        createdAt: Date.now(),
      });
      await seedData(`users/${trainee.uid}/trainerId`, trainer.uid);
      await seedData(
        `users/${trainee.uid}/trainerConnectionId`,
        connectionId,
      );

      // Sign back in as trainer
      await signInAs(page, 'trainer-view@example.com');

      // Navigate to connected trainees page
      await page.getByRole('link', { name: /trainees/i }).click();
      await expect(page).toHaveURL(/\/trainer\/connected/);

      // Trainer should see the connected trainee
      await expect(
        page.getByText('View Trainee'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Active')).toBeVisible();
    });
  });
});
