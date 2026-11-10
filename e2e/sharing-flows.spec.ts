import { expect, signInAs, test } from './auth';
import { seedData } from './fixtures/seed';

test.describe('Sharing preferences', () => {
  test.describe('Trainee sharing page', () => {
    const setupConnection = async (traineeUid: string, trainerUid: string) => {
      const connectionId = 'conn-sharing-test';
      await seedData(`trainerConnections/${connectionId}`, {
        trainerId: trainerUid,
        traineeId: traineeUid,
        status: 'active',
        createdAt: Date.now(),
      });
      await seedData(`users/${traineeUid}/trainerId`, trainerUid);
      await seedData(`users/${traineeUid}/trainerConnectionId`, connectionId);

      return connectionId;
    };

    test('trainee can access sharing page and see toggles', async ({
      loginAsUser,
      page,
    }) => {
      // Create trainer first (we only need the uid)
      const trainer = await loginAsUser({
        email: 'trainer-sharing@example.com',
        displayName: 'Sharing Trainer',
        claims: { trainer: true },
      });

      // Create trainee, seed connection
      const trainee = await loginAsUser({
        email: 'trainee-sharing@example.com',
        displayName: 'Sharing Trainee',
      });
      await setupConnection(trainee.uid, trainer.uid);

      // Navigate directly to sharing page
      await page.goto('/trainer/sharing', { waitUntil: 'networkidle' });

      // Should see the toggles
      await expect(
        page.getByRole('heading', { name: /data sharing/i }),
      ).toBeVisible();
      await expect(page.getByText('Always shared')).toBeVisible();
      await expect(page.getByLabel('Calendar Activities')).toBeVisible();
      await expect(page.getByLabel('Diary')).toBeVisible();

      // Both toggles should be off by default
      await expect(page.getByLabel('Calendar Activities')).toHaveAttribute(
        'data-state',
        'unchecked',
      );
      await expect(page.getByLabel('Diary')).toHaveAttribute(
        'data-state',
        'unchecked',
      );
    });

    test('trainee can enable and disable calendar sharing', async ({
      loginAsUser,
      page,
    }) => {
      const trainer = await loginAsUser({
        email: 'trainer-toggle@example.com',
        displayName: 'Toggle Trainer',
        claims: { trainer: true },
      });

      const trainee = await loginAsUser({
        email: 'trainee-toggle@example.com',
        displayName: 'Toggle Trainee',
      });
      await setupConnection(trainee.uid, trainer.uid);

      await page.goto('/trainer/sharing', { waitUntil: 'networkidle' });

      const calendarSwitch = page.getByLabel('Calendar Activities');
      await expect(calendarSwitch).toHaveAttribute('data-state', 'unchecked');

      // Enable
      await calendarSwitch.click();
      await expect(calendarSwitch).toHaveAttribute('data-state', 'checked');

      // Disable
      await calendarSwitch.click();
      await expect(calendarSwitch).toHaveAttribute('data-state', 'unchecked');
    });

    test('trainee can enable diary sharing', async ({ loginAsUser, page }) => {
      const trainer = await loginAsUser({
        email: 'trainer-diary@example.com',
        displayName: 'Diary Trainer',
        claims: { trainer: true },
      });

      const trainee = await loginAsUser({
        email: 'trainee-diary@example.com',
        displayName: 'Diary Trainee',
      });
      await setupConnection(trainee.uid, trainer.uid);

      await page.goto('/trainer/sharing', { waitUntil: 'networkidle' });

      const diarySwitch = page.getByLabel('Diary');
      await expect(diarySwitch).toHaveAttribute('data-state', 'unchecked');

      await diarySwitch.click();
      await expect(diarySwitch).toHaveAttribute('data-state', 'checked');
    });

    test('sharing preferences persist after page reload', async ({
      loginAsUser,
      page,
    }) => {
      const trainer = await loginAsUser({
        email: 'trainer-persist@example.com',
        displayName: 'Persist Trainer',
        claims: { trainer: true },
      });

      const trainee = await loginAsUser({
        email: 'trainee-persist@example.com',
        displayName: 'Persist Trainee',
      });
      await setupConnection(trainee.uid, trainer.uid);

      await page.goto('/trainer/sharing', { waitUntil: 'networkidle' });

      // Enable both toggles
      await page.getByLabel('Calendar Activities').click();
      await page.getByLabel('Diary').click();

      // Wait for save
      await page.waitForTimeout(500);

      // Reload page
      await page.goto('/trainer/sharing', { waitUntil: 'networkidle' });

      // Both should still be enabled
      await expect(page.getByLabel('Calendar Activities')).toHaveAttribute(
        'data-state',
        'checked',
      );
      await expect(page.getByLabel('Diary')).toHaveAttribute(
        'data-state',
        'checked',
      );
    });
  });

  test.describe('Trainer view of shared data', () => {
    const setupConnectionWithSharing = async (
      traineeUid: string,
      trainerUid: string,
      sharing: { shareDiary?: boolean; shareCalendarActivities?: boolean } = {},
    ) => {
      const connectionId = `conn-${traineeUid}`;
      await seedData(`trainerConnections/${connectionId}`, {
        trainerId: trainerUid,
        traineeId: traineeUid,
        status: 'active',
        inviteCode: 'SHARE1',
        createdAt: Date.now(),
      });
      await seedData(`users/${traineeUid}/trainerId`, trainerUid);
      await seedData(
        `users/${traineeUid}/trainerConnectionId`,
        connectionId,
      );

      if (Object.keys(sharing).length > 0) {
        await seedData(
          `users/${traineeUid}/sharingPreferences`,
          sharing,
        );
      }
    };

    test('trainer sees diary tab when trainee has shared diary', async ({
      loginAsUser,
      page,
    }) => {
      test.setTimeout(60_000);
      const trainer = await loginAsUser({
        email: 'trainer-share-view@example.com',
        displayName: 'Share View Trainer',
        claims: { trainer: true },
      });

      const trainee = await loginAsUser({
        email: 'trainee-share-view@example.com',
        displayName: 'Share View Trainee',
      });

      await setupConnectionWithSharing(trainee.uid, trainer.uid, {
        shareDiary: true,
      });

      // Sign in as trainer
      await signInAs(page, 'trainer-share-view@example.com');

      // Navigate to trainee view
      await page.goto(`/trainer/${trainee.uid}`, {
        waitUntil: 'networkidle',
      });

      // Diary tab button should be visible in the tab bar
      await expect(
        page.getByRole('button', { name: /diary/i }),
      ).toBeVisible({ timeout: 10_000 });
    });

    test('trainer does not see diary tab when diary is not shared', async ({
      loginAsUser,
      page,
    }) => {
      test.setTimeout(60_000);
      const trainer = await loginAsUser({
        email: 'trainer-noshare@example.com',
        displayName: 'NoShare Trainer',
        claims: { trainer: true },
      });

      const trainee = await loginAsUser({
        email: 'trainee-noshare@example.com',
        displayName: 'NoShare Trainee',
      });

      // Connection without diary sharing
      await setupConnectionWithSharing(trainee.uid, trainer.uid);

      await signInAs(page, 'trainer-noshare@example.com');
      await page.goto(`/trainer/${trainee.uid}`, {
        waitUntil: 'networkidle',
      });

      // Calendar tab should be visible but diary tab should not
      await expect(
        page.getByRole('button', { name: /calendar/i }),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.getByRole('button', { name: /diary/i }),
      ).not.toBeVisible();
    });

    test('trainee sharing changes are reflected in trainer view', async ({
      loginAsUser,
      page,
    }) => {
      test.setTimeout(60_000);
      const trainer = await loginAsUser({
        email: 'trainer-reflect@example.com',
        displayName: 'Reflect Trainer',
        claims: { trainer: true },
      });

      const trainee = await loginAsUser({
        email: 'trainee-reflect@example.com',
        displayName: 'Reflect Trainee',
      });

      const connectionId = `conn-${trainee.uid}`;
      await seedData(`trainerConnections/${connectionId}`, {
        trainerId: trainer.uid,
        traineeId: trainee.uid,
        status: 'active',
        inviteCode: 'RFLCT1',
        createdAt: Date.now(),
      });
      await seedData(`users/${trainee.uid}/trainerId`, trainer.uid);
      await seedData(
        `users/${trainee.uid}/trainerConnectionId`,
        connectionId,
      );

      // As trainee: enable diary sharing via UI
      await page.goto('/trainer/sharing', { waitUntil: 'networkidle' });
      await page.getByLabel('Diary').click();
      await expect(page.getByLabel('Diary')).toHaveAttribute(
        'data-state',
        'checked',
      );

      // Wait for Firebase save
      await page.waitForTimeout(1000);

      // Switch to trainer
      await signInAs(page, 'trainer-reflect@example.com');

      // Navigate to trainee view — diary tab should be visible
      await page.goto(`/trainer/${trainee.uid}`, {
        waitUntil: 'networkidle',
      });

      await expect(
        page.getByRole('button', { name: /diary/i }),
      ).toBeVisible({ timeout: 10_000 });
    });
  });
});
