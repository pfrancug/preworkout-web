import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PreferencesSettingsPage } from './PreferencesSettingsPage';

const mockChangeLanguage = vi.fn();
const mockUpdatePreference = vi.fn();

vi.mock('@contexts/useSettings', () => ({
  useSettings: () => ({
    preferences: {
      sidebarOpen: true,
      chatPanelOpen: false,
      language: 'en',
      defaultCalendarView: 'month',
    },
    updatePreference: (...args: unknown[]) => mockUpdatePreference(...args),
    changeLanguage: (...args: unknown[]) => mockChangeLanguage(...args),
  }),
}));

describe('PreferencesSettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders page title', () => {
    render(<PreferencesSettingsPage />);

    expect(screen.getByText('Preferences')).toBeInTheDocument();
  });

  it('renders language, layout and calendar view sections', () => {
    render(<PreferencesSettingsPage />);

    expect(screen.getByText('Language')).toBeInTheDocument();
    expect(screen.getByText('Desktop Layout')).toBeInTheDocument();
    expect(screen.getByText('Calendar')).toBeInTheDocument();
  });

  it('toggles sidebar preference', async () => {
    const user = userEvent.setup();
    render(<PreferencesSettingsPage />);

    await user.click(screen.getByRole('switch', { name: /sidebar/i }));

    expect(mockUpdatePreference).toHaveBeenCalledWith('sidebarOpen', false);
  });

  it('toggles chat panel preference', async () => {
    const user = userEvent.setup();
    render(<PreferencesSettingsPage />);

    await user.click(screen.getByRole('switch', { name: /chat panel/i }));

    expect(mockUpdatePreference).toHaveBeenCalledWith('chatPanelOpen', true);
  });
});
