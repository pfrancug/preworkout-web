import { expect, test } from './auth';

test.describe('Dashboard Today card — new user', () => {
  test.describe('Weight & macros input', () => {
    test('new user can input weight, protein, fat, and carbs on the today card', async ({
      loginAsUser,
      page,
    }) => {
      await loginAsUser();

      // Verify we are on the dashboard
      await expect(
        page.getByRole('heading', { name: 'Dashboard' }),
      ).toBeVisible();

      // Verify the Today card is visible
      await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

      // Verify diary page has only today's auto-created empty row (clean new user)
      await page.getByRole('link', { name: /diary/i }).click();
      await expect(page).toHaveURL(/\/diary/);
      await expect(page.locator('table tbody tr')).toHaveCount(1);

      // Navigate back to dashboard
      await page.getByRole('link', { name: /dashboard/i }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // Fill in weight
      const weightInput = page
        .locator('div')
        .filter({ hasText: /^Weight kg$/ })
        .getByRole('spinbutton');
      await weightInput.fill('82.5');
      await expect(weightInput).toHaveValue('82.5');

      // Fill in protein
      const proteinInput = page
        .locator('div')
        .filter({ hasText: /^Protein g$/ })
        .getByRole('spinbutton');
      await proteinInput.fill('150');
      await expect(proteinInput).toHaveValue('150');

      // Fill in fat
      const fatInput = page
        .locator('div')
        .filter({ hasText: /^Fat g$/ })
        .getByRole('spinbutton');
      await fatInput.fill('65');
      await expect(fatInput).toHaveValue('65');

      // Fill in carbs
      const carbsInput = page
        .locator('div')
        .filter({ hasText: /^Carbs g$/ })
        .getByRole('spinbutton');
      await carbsInput.fill('220');
      await expect(carbsInput).toHaveValue('220');

      // Wait for debounced save to Firebase (500ms debounce + margin)
      await page.waitForTimeout(1000);

      // Reload and verify values persisted
      await page.reload({ waitUntil: 'networkidle' });

      await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

      await expect(
        page
          .locator('div')
          .filter({ hasText: /^Weight kg$/ })
          .getByRole('spinbutton'),
      ).toHaveValue('82.5');

      await expect(
        page
          .locator('div')
          .filter({ hasText: /^Protein g$/ })
          .getByRole('spinbutton'),
      ).toHaveValue('150');

      await expect(
        page
          .locator('div')
          .filter({ hasText: /^Fat g$/ })
          .getByRole('spinbutton'),
      ).toHaveValue('65');

      await expect(
        page
          .locator('div')
          .filter({ hasText: /^Carbs g$/ })
          .getByRole('spinbutton'),
      ).toHaveValue('220');

      // Verify the diary page now has one row with today's data
      await page.getByRole('link', { name: /diary/i }).click();
      await expect(page).toHaveURL(/\/diary/);
      await expect(page.locator('table tbody tr')).toHaveCount(1);
      await expect(page.locator('table').getByText('82.5')).toBeVisible();
    });
  });

  test.describe('Activities input', () => {
    test('new user can add activities from the today card', async ({
      loginAsUser,
      page,
    }) => {
      await loginAsUser();

      // Verify we are on the dashboard
      await expect(
        page.getByRole('heading', { name: 'Dashboard' }),
      ).toBeVisible();

      // Verify the Today card is visible
      await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

      // Verify diary page has only today's auto-created empty row (clean new user)
      await page.getByRole('link', { name: /diary/i }).click();
      await expect(page).toHaveURL(/\/diary/);
      await expect(page.locator('table tbody tr')).toHaveCount(1);

      // Navigate back to dashboard
      await page.getByRole('link', { name: /dashboard/i }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // Verify no activities are displayed initially
      await expect(page.getByText('No activities')).toBeVisible();

      // Open the activity dropdown (the "+" button)
      await page
        .locator('button')
        .filter({ has: page.locator('svg.lucide-plus') })
        .click();

      // The default categories should be available: Run, Workout, Personal Training
      await expect(page.getByRole('menuitem', { name: 'Run' })).toBeVisible();
      await expect(
        page.getByRole('menuitem', { name: 'Workout' }),
      ).toBeVisible();
      await expect(
        page.getByRole('menuitem', { name: 'Personal Training' }),
      ).toBeVisible();

      // Add "Run" activity
      await page.getByRole('menuitem', { name: 'Run' }).click();

      // "No activities" should disappear, "Run" should be shown as an active activity
      await expect(page.getByText('No activities')).not.toBeVisible();
      await expect(page.getByRole('button', { name: 'Run' })).toBeVisible();

      // Open dropdown again and add "Workout"
      await page
        .locator('button')
        .filter({ has: page.locator('svg.lucide-plus') })
        .click();

      // "Run" should no longer appear in the dropdown (already added)
      await expect(
        page.getByRole('menuitem', { name: 'Run' }),
      ).not.toBeVisible();

      // Add "Workout"
      await page.getByRole('menuitem', { name: 'Workout' }).click();

      // Both activities should be visible
      await expect(page.getByRole('button', { name: 'Run' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Workout' })).toBeVisible();

      // Reload and verify activities persisted
      await page.reload({ waitUntil: 'networkidle' });

      await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

      await expect(page.getByRole('button', { name: 'Run' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Workout' })).toBeVisible();

      // Remove an activity by clicking on it
      await page.getByRole('button', { name: 'Run' }).click();

      // "Run" should be removed
      await expect(page.getByRole('button', { name: 'Run' })).not.toBeVisible();

      // "Workout" should still be visible
      await expect(page.getByRole('button', { name: 'Workout' })).toBeVisible();
    });
  });
});
