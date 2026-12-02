import { AuthGate } from '@components/AuthGate';
import { Toaster } from '@components/ui/sonner';
import { ActivePersonProvider } from '@contexts/ActivePersonProvider';
import { PersonScope } from '@contexts/PersonScope';
import { PrivacyPage } from '@pages/legal/PrivacyPage';
import { SupportPage } from '@pages/legal/SupportPage';
import { OAuthConsentPage } from '@pages/oauth/OAuthConsentPage';
import { useEffect } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';

import { AppRoutes } from './AppRoutes';

/** Providers + routes; a data router so editors can block navigation (useBlocker). */
const Root = () => (
  <>
    <ActivePersonProvider>
      <PersonScope>
        <AppRoutes />
      </PersonScope>
    </ActivePersonProvider>

    <Toaster />
  </>
);

const router = createBrowserRouter([
  { path: '/privacy', element: <PrivacyPage /> },
  { path: '/support', element: <SupportPage /> },
  {
    path: '/oauth/consent',
    element: (
      <AuthGate>
        <OAuthConsentPage />
      </AuthGate>
    ),
  },
  {
    path: '*',
    element: (
      <AuthGate>
        <Root />
      </AuthGate>
    ),
  },
]);

export const App = () => {
  useEffect(() => {
    const preloader = document.getElementById('preloader');
    if (preloader) {
      preloader.style.display = 'none';
    }
    const root = document.getElementById('root');
    if (root) {
      root.style.display = 'block';
    }
  }, []);

  return <RouterProvider router={router} />;
};
