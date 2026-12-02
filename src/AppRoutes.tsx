import { AppLayout } from '@components/AppLayout';
import { AI_ENABLED } from '@constants/features';
import { AdminPage } from '@pages/AdminPage';
import { AiDisabledPage } from '@pages/AiDisabledPage';
import { CalculatorPage } from '@pages/Calculator';
import { CalendarPage } from '@pages/CalendarPage';
import { ChatPage } from '@pages/ChatPage';
import { DiaryPage } from '@pages/DiaryPage';
import { MainPage } from '@pages/MainPage';
import { MusclesPage } from '@pages/MusclesPage';
import { ReportsPage } from '@pages/ReportsPage';
import { AccountSettingsPage } from '@pages/settings/AccountSettingsPage';
import { CategoriesSettingsPage } from '@pages/settings/CategoriesSettingsPage';
import { McpSettingsPage } from '@pages/settings/McpSettingsPage';
import { PreferencesSettingsPage } from '@pages/settings/PreferencesSettingsPage';
import { ProfileSettingsPage } from '@pages/settings/ProfileSettingsPage';
import { SystemPage } from '@pages/SystemPage';
import { ExercisesPage } from '@pages/training/ExercisesPage';
import { LiveWorkoutPage } from '@pages/training/LiveWorkoutPage';
import { PlanAdjustPage } from '@pages/training/PlanAdjustPage';
import { PlanEditorPage } from '@pages/training/PlanEditorPage';
import { PlansPage } from '@pages/training/PlansPage';
import { PlanViewPage } from '@pages/training/PlanViewPage';
import { QuickLogPage } from '@pages/training/QuickLogPage';
import { WorkoutEditorPage } from '@pages/training/WorkoutEditorPage';
import { WorkoutReprocessPage } from '@pages/training/WorkoutReprocessPage';
import { WorkoutsPage } from '@pages/training/WorkoutsPage';
import { WorkoutViewPage } from '@pages/training/WorkoutViewPage';
import { Navigate, Route, Routes } from 'react-router-dom';

const PageRoutes = () => (
  <Routes>
    <Route element={<MainPage />} path={'/'} />

    <Route element={<MainPage />} path={'/dashboard'} />

    <Route element={<DiaryPage />} path={'/diary'} />

    <Route element={<CalendarPage />} path={'/calendar'} />

    <Route element={<CalculatorPage />} path={'/calculator'} />

    {AI_ENABLED && <Route element={<ReportsPage />} path={'/reports'} />}

    {AI_ENABLED && <Route element={<SystemPage />} path={'/system'} />}

    <Route element={<WorkoutsPage />} path={'/workouts'} />

    <Route element={<LiveWorkoutPage />} path={'/live'} />

    {AI_ENABLED && (
      <Route element={<QuickLogPage />} path={'/workouts/quick'} />
    )}

    <Route element={<WorkoutEditorPage />} path={'/workouts/new'} />

    <Route element={<WorkoutViewPage />} path={'/workouts/:workoutId'} />

    <Route element={<WorkoutEditorPage />} path={'/workouts/:workoutId/edit'} />

    {AI_ENABLED && (
      <Route
        element={<WorkoutReprocessPage />}
        path={'/workouts/:workoutId/reprocess'}
      />
    )}

    <Route element={<PlansPage />} path={'/plans'} />

    <Route element={<PlanEditorPage />} path={'/plans/new'} />

    <Route element={<PlanViewPage />} path={'/plans/:planId'} />

    <Route element={<PlanEditorPage />} path={'/plans/:planId/edit'} />

    {AI_ENABLED && (
      <Route element={<PlanAdjustPage />} path={'/plans/:planId/adjust'} />
    )}

    <Route element={<ExercisesPage />} path={'/exercises'} />

    <Route element={<MusclesPage />} path={'/muscles'} />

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

    <Route element={<AccountSettingsPage />} path={'/settings/account'} />

    <Route element={<McpSettingsPage />} path={'/settings/mcp'} />

    <Route element={<AdminPage />} path={'/admin'} />

    {!AI_ENABLED && <Route element={<AiDisabledPage />} path={'/chat'} />}

    <Route element={<Navigate replace to={'/'} />} path={'*'} />
  </Routes>
);

export const AppRoutes = () => (
  <AppLayout
    chatContent={
      AI_ENABLED ? (
        <Routes>
          <Route element={<ChatPage />} path={'/chat'} />
        </Routes>
      ) : null
    }
  >
    <PageRoutes />
  </AppLayout>
);
