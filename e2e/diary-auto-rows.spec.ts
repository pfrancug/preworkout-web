import { expect, test } from './auth';
import { seedData } from './fixtures/seed';

const formatDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const formatDisplayDate = (date: Date) =>
  new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);

  return d;
};

test.describe('Diary auto-row creation', () => {
  test('new user sees today record in the diary', async ({
    loginAsUser,
    page,
  }) => {
    await loginAsUser();

    // Verify dashboard loads
    await expect(
      page.getByRole('heading', { name: 'Dashboard' }),
    ).toBeVisible();

    // Navigate directly to diary without any edits
    await page.getByRole('link', { name: /diary/i }).click();
    await expect(page).toHaveURL(/\/diary/);

    // Today's row should already be present
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(
      rows.first().getByText(formatDisplayDate(new Date())),
    ).toBeVisible();
  });

  test('returning user sees previous and today records after one day', async ({
    loginAsUser,
    page,
  }) => {
    const yesterday = daysAgo(1);
    const today = new Date();

    const user = await loginAsUser();

    // Seed a diary row for yesterday (simulating previous session)
    await seedData(`users/${user.uid}/data`, [
      {
        id: 0,
        date: formatDateKey(yesterday),
        weight: 80,
        kcal: 2000,
        protein: 140,
        fat: 60,
        carbs: 200,
        completed: true,
      },
    ]);

    // Reload so DataProvider picks up seeded data
    await page.goto('/diary', { waitUntil: 'networkidle' });

    // Should see 2 rows: yesterday and today
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(
      page.locator('table').getByText(formatDisplayDate(yesterday)),
    ).toBeVisible();
    await expect(
      page.locator('table').getByText(formatDisplayDate(today)),
    ).toBeVisible();
  });

  test('returning user after 5 days sees all days including gaps', async ({
    loginAsUser,
    page,
  }) => {
    const initialDay = daysAgo(5);
    const today = new Date();

    const user = await loginAsUser();

    // Seed a diary row for 5 days ago (simulating initial session)
    await seedData(`users/${user.uid}/data`, [
      {
        id: 0,
        date: formatDateKey(initialDay),
        weight: 78,
        kcal: 1900,
        protein: 130,
        fat: 55,
        carbs: 190,
        completed: true,
      },
    ]);

    // Reload so DataProvider picks up seeded data
    await page.goto('/diary', { waitUntil: 'networkidle' });

    // Should see 6 rows: initial day + 4 gap days + today
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(6);

    // Verify first and last dates are visible
    await expect(
      page.locator('table').getByText(formatDisplayDate(initialDay)),
    ).toBeVisible();
    await expect(
      page.locator('table').getByText(formatDisplayDate(today)),
    ).toBeVisible();

    // Verify all intermediate days exist
    for (let i = 1; i < 5; i++) {
      const gapDay = daysAgo(5 - i);
      await expect(
        page.locator('table').getByText(formatDisplayDate(gapDay)),
      ).toBeVisible();
    }
  });
});
