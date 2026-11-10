import { AppLayout } from '@components/AppLayout';
import { AdminPage } from '@pages/AdminPage';
import { CalculatorPage } from '@pages/Calculator';
import { CalendarPage } from '@pages/CalendarPage';
import { ChatPage } from '@pages/ChatPage';
import { DiaryPage } from '@pages/DiaryPage';
import { MainPage } from '@pages/MainPage';
import { PrivacyPage } from '@pages/PrivacyPage';
import { CategoriesSettingsPage } from '@pages/settings/CategoriesSettingsPage';
import { DataSettingsPage } from '@pages/settings/DataSettingsPage';
import { PreferencesSettingsPage } from '@pages/settings/PreferencesSettingsPage';
import { ProfileSettingsPage } from '@pages/settings/ProfileSettingsPage';
import { TermsPage } from '@pages/TermsPage';
import { Navigate, Route, Routes } from 'react-router-dom';

const PageRoutes = () => (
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

    <Route element={<Navigate replace to={'/'} />} path={'*'} />
  </Routes>
);

export const AppRoutes = () => (
  <AppLayout
    chatContent={
      <Routes>
        <Route element={<ChatPage />} path={'/chat'} />
      </Routes>
    }
  >
    <PageRoutes />
  </AppLayout>
);
