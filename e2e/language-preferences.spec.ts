import { expect, test } from './auth';
import { seedData, seedUser, seedUserDirectory } from './fixtures/seed';

const EMULATOR_DB_URL = 'http://127.0.0.1:9000';
const PROJECT_ID = 'demo-preworkout';

const readData = async (path: string): Promise<unknown> => {
  const res = await fetch(
    `${EMULATOR_DB_URL}/${path}.json?ns=${PROJECT_ID}-default-rtdb&access_token=owner`,
  );

  return res.json();
};

const seedNewUser = async (
  seedData: (path: string, data: unknown) => Promise<void>,
  seedUserDirectory: (
    uid: string,
    entry: { displayName?: string; email?: string },
  ) => Promise<void>,
  uid: string,
  email: string,
) => {
  await seedData(`users/${uid}/settings`, {
    name: 'Test User',
    age: '30',
    height: '175',
    sex: 'male',
  });
  await seedUserDirectory(uid, {
    displayName: 'Test User',
    email,
  });
};

test.describe('Language preferences', () => {
  test.describe('First-time user — Polish browser', () => {
    test.use({ locale: 'pl-PL' });

    test('new user with Polish browser sees Polish UI and preference is saved', async ({
      loginAsUser,
      page,
    }) => {
      const user = await loginAsUser({ seedDefaults: false });
      await seedNewUser(seedData, seedUserDirectory, user.uid, user.email);

      await page.goto('/dashboard', { waitUntil: 'networkidle' });

      await expect(page.getByRole('heading', { name: 'Pulpit' })).toBeVisible();

      const prefs = (await readData(`users/${user.uid}/preferences`)) as Record<
        string,
        unknown
      > | null;
      expect(prefs).not.toBeNull();
      expect(prefs?.language).toBe('pl');
    });
  });

  test.describe('First-time user — English browser', () => {
    test.use({ locale: 'en-US' });

    test('new user with English browser sees English UI and preference is saved', async ({
      loginAsUser,
      page,
    }) => {
      const user = await loginAsUser({ seedDefaults: false });
      await seedNewUser(seedData, seedUserDirectory, user.uid, user.email);

      await page.goto('/dashboard', { waitUntil: 'networkidle' });

      await expect(
        page.getByRole('heading', { name: 'Dashboard' }),
      ).toBeVisible();

      const prefs = (await readData(`users/${user.uid}/preferences`)) as Record<
        string,
        unknown
      > | null;
      expect(prefs).not.toBeNull();
      expect(prefs?.language).toBe('en');
    });
  });

  test.describe('First-time user — unsupported browser language', () => {
    test.use({ locale: 'de-DE' });

    test('new user with unsupported language falls back to English', async ({
      loginAsUser,
      page,
    }) => {
      const user = await loginAsUser({ seedDefaults: false });
      await seedNewUser(seedData, seedUserDirectory, user.uid, user.email);

      await page.goto('/dashboard', { waitUntil: 'networkidle' });

      await expect(
        page.getByRole('heading', { name: 'Dashboard' }),
      ).toBeVisible();

      const prefs = (await readData(`users/${user.uid}/preferences`)) as Record<
        string,
        unknown
      > | null;
      expect(prefs).not.toBeNull();
      expect(prefs?.language).toBe('en');
    });
  });

  test.describe('Returning user — saved preference', () => {
    test('returning user with Polish preference sees Polish UI', async ({
      loginAsUser,
      page,
    }) => {
      const user = await loginAsUser({
        seedDefaults: false,
      });

      // Seed settings and Polish language preference
      await seedUser(user.uid, {
        preferences: {
          sidebarOpen: true,
          chatPanelOpen: false,
          language: 'pl',
          defaultCalendarView: 'month',
        },
      });
      await seedUserDirectory(user.uid, {
        displayName: 'Test User',
        email: user.email,
      });

      // Reload so SettingsProvider picks up seeded preferences
      await page.goto('/dashboard', { waitUntil: 'networkidle' });

      // Dashboard heading should be in Polish
      await expect(page.getByRole('heading', { name: 'Pulpit' })).toBeVisible();

      // Today card title should be in Polish
      await expect(
        page.getByRole('heading', { name: 'Dzisiaj' }),
      ).toBeVisible();

      // Sidebar language toggle should show "English" (indicating current is Polish)
      await expect(
        page.getByRole('button', { name: /english/i }),
      ).toBeVisible();
    });
  });
});
