import { IOSInstallPrompt } from '@components/IOSInstallPrompt';
import { Toaster } from '@components/ui/sonner';
import { ActivePersonProvider } from '@contexts/ActivePersonProvider';
import { PersonScope } from '@contexts/PersonScope';
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { AppRoutes } from './AppRoutes';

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

  return (
    <BrowserRouter>
      <ActivePersonProvider>
        <PersonScope>
          <AppRoutes />
          <IOSInstallPrompt />
        </PersonScope>
      </ActivePersonProvider>

      <Toaster />
    </BrowserRouter>
  );
};
