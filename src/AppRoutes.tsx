import { AuthenticatedLayout } from '@components/AuthenticatedLayout';
import { Loader } from '@components/Loader';
import { ScrollArea } from '@components/ui/scroll-area';
import { useAuth } from '@contexts/useAuth';
import { AdminPage } from '@pages/AdminPage';
import { CalculatorPage } from '@pages/Calculator';
import { CalendarPage } from '@pages/CalendarPage';
import { ChatPage } from '@pages/ChatPage';
import { DiaryPage } from '@pages/DiaryPage';
import { LoginPage } from '@pages/LoginPage';
import { MainPage } from '@pages/MainPage';
import { PrivacyPage } from '@pages/PrivacyPage';
import { CategoriesSettingsPage } from '@pages/settings/CategoriesSettingsPage';
import { DataSettingsPage } from '@pages/settings/DataSettingsPage';
import { PreferencesSettingsPage } from '@pages/settings/PreferencesSettingsPage';
import { ProfileSettingsPage } from '@pages/settings/ProfileSettingsPage';
import { TermsPage } from '@pages/TermsPage';
import { Navigate, Route, Routes } from 'react-router-dom';

const UnauthenticatedRoutes = () => (
  <ScrollArea className={'h-dvh'}>
    <Routes>
      <Route
        path={'/login'}
        element={
          <div
            className={
              'bg-muted flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10'
            }
          >
            <div className={'flex w-full max-w-sm flex-col gap-6'}>
              <LoginPage />
            </div>
          </div>
        }
      />

      <Route
        path={'/privacy'}
        element={
          <div className={'bg-muted min-h-svh'}>
            <PrivacyPage />
          </div>
        }
      />

      <Route
        path={'/terms'}
        element={
          <div className={'bg-muted min-h-svh'}>
            <TermsPage />
          </div>
        }
      />

      <Route element={<Navigate replace to={'/login'} />} path={'*'} />
    </Routes>
  </ScrollArea>
);

const AuthenticatedRoutes = () => (
  <Routes>
    <Route element={<MainPage />} path={'/'} />

    <Route element={<MainPage />} path={'/dashboard'} />

    <Route element={<DiaryPage />} path={'/diary'} />

    <Route element={<CalendarPage />} path={'/calendar'} />

    <Route element={<CalculatorPage />} path={'/calculator'} />

    <Route
      element={<Navigate replace to={'/settings/profile'} />}
      path={'/settings'}
    />

    <Route element={<ProfileSettingsPage />} path={'/settings/profile'} />

    <Route element={<CategoriesSettingsPage />} path={'/settings/categories'} />

    <Route
      element={<PreferencesSettingsPage />}
      path={'/settings/preferences'}
    />

    <Route element={<DataSettingsPage />} path={'/settings/data'} />

    <Route element={<AdminPage />} path={'/admin'} />

    <Route element={<PrivacyPage />} path={'/privacy'} />

    <Route element={<TermsPage />} path={'/terms'} />

    <Route element={<Navigate replace to={'/'} />} path={'/login'} />

    <Route element={<Navigate replace to={'/'} />} path={'*'} />
  </Routes>
);

export const AppRoutes = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <Loader />;
  }

  if (!user) {
    return <UnauthenticatedRoutes />;
  }

  return (
    <AuthenticatedLayout
      chatContent={
        <Routes>
          <Route element={<ChatPage />} path={'/chat'} />
        </Routes>
      }
    >
      <AuthenticatedRoutes />
    </AuthenticatedLayout>
  );
};
