import { expect, test } from './auth';
import { readData, seedData } from './fixtures/seed';

test.describe('Account deletion', () => {
  test('deleting all data removes personal data, preserves analytics, and cleans up connections', async ({
    loginAsUser,
    page,
  }) => {
    // Create a trainer (just need uid for connection seeding)
    const trainer = await loginAsUser({
      email: 'trainer-del@example.com',
      displayName: 'Del Trainer',
      claims: { trainer: true },
    });

    // Create admin user last so we stay logged in as admin
    const admin = await loginAsUser({
      email: 'admin-del@example.com',
      displayName: 'Del Admin',
      claims: { admin: true },
    });

    // Seed additional user data beyond defaults
    await seedData(`users/${admin.uid}/data`, [
      {
        id: 0,
        date: '2026-03-20',
        weight: 80,
        kcal: 2200,
        protein: 160,
        fat: 70,
        carbs: 250,
        completed: true,
      },
    ]);
    await seedData(`users/${admin.uid}/messages`, [
      { role: 'user', parts: [{ text: 'Hello AI' }] },
      { role: 'model', parts: [{ text: 'Hello!' }] },
    ]);
    await seedData(`users/${admin.uid}/calendarEntries`, {
      entry1: {
        title: 'Workout',
        date: '2026-03-20',
        type: 'activity',
      },
    });
    await seedData(`users/${admin.uid}/limits`, { mode: 'unlimited' });
    await seedData(`users/${admin.uid}/sharingPreferences`, {
      shareDiary: true,
      shareCalendarActivities: true,
    });

    // Seed analytics (messageSends) — should survive deletion
    const yearMonth = '2026-03';
    await seedData(
      `userDirectory/${admin.uid}/messageSends/${yearMonth}/15`,
      3,
    );
    await seedData(
      `userDirectory/${admin.uid}/messageSends/${yearMonth}/18`,
      5,
    );

    // Seed active trainer connection (admin as trainee)
    const connectionId = `conn-del-${admin.uid}`;
    await seedData(`trainerConnections/${connectionId}`, {
      trainerId: trainer.uid,
      traineeId: admin.uid,
      status: 'active',
      inviteCode: 'DEL001',
      createdAt: Date.now(),
    });
    await seedData(`users/${admin.uid}/trainerId`, trainer.uid);
    await seedData(
      `users/${admin.uid}/trainerConnectionId`,
      connectionId,
    );

    // Navigate to Data & Account settings
    await page.goto('/settings/data', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('heading', { name: /Data & Account/i }),
    ).toBeVisible();

    // Click "Delete All Data" and accept the confirmation dialog
    page.on('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: /Delete All Data/i }).first().click();

    // Wait for the deletion to complete and page to reload
    await expect(
      page.getByRole('heading', { name: /Data & Account/i }),
    ).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle');

    // Verify personal data is removed
    const settings = await readData(`users/${admin.uid}/settings`);
    expect(settings).toBeNull();

    const data = await readData(`users/${admin.uid}/data`);
    expect(data).toBeNull();

    const messages = await readData(`users/${admin.uid}/messages`);
    expect(messages).toBeNull();

    const preferences = await readData(`users/${admin.uid}/preferences`);
    expect(preferences).toBeNull();

    const calendarEntries = await readData(
      `users/${admin.uid}/calendarEntries`,
    );
    expect(calendarEntries).toBeNull();

    const limits = await readData(`users/${admin.uid}/limits`);
    expect(limits).toBeNull();

    const sharingPrefs = await readData(
      `users/${admin.uid}/sharingPreferences`,
    );
    expect(sharingPrefs).toBeNull();

    // Verify PII is scrubbed from user directory
    const email = await readData(`userDirectory/${admin.uid}/email`);
    expect(email).toBeNull();

    const displayName = await readData(
      `userDirectory/${admin.uid}/displayName`,
    );
    expect(displayName).toBeNull();

    const lastLogin = await readData(`userDirectory/${admin.uid}/lastLogin`);
    expect(lastLogin).toBeNull();

    // Verify analytics (messageSends) are preserved
    const messageSends = await readData(
      `userDirectory/${admin.uid}/messageSends`,
    );
    expect(messageSends).toEqual({
      '2026-03': { '15': 3, '18': 5 },
    });

    // Verify trainer connection is soft-deleted
    const connStatus = await readData(
      `trainerConnections/${connectionId}/status`,
    );
    expect(connStatus).toBe('deleted');

    // Verify trainer pointer is removed
    const trainerId = await readData(`users/${admin.uid}/trainerId`);
    expect(trainerId).toBeNull();

    const trainerConnectionId = await readData(
      `users/${admin.uid}/trainerConnectionId`,
    );
    expect(trainerConnectionId).toBeNull();
  });
});
