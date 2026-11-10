# Capacitor iOS Mobile Implementation

## Overview

Implement native iOS version of the diet/fitness tracking app using [Capacitor](https://capacitorjs.com/).

**Focus:** iOS first, Android later.

---

## Phase 1: Project Setup

- [ ] Install Capacitor dependencies (`@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`)
- [ ] Initialize Capacitor (`npx cap init`)
- [ ] Add iOS platform (`npx cap add ios`)
- [ ] Configure `capacitor.config.ts` with app ID (e.g., `com.yourname.dietapp`)
- [ ] Set up Xcode project and signing certificates
- [ ] Configure build scripts in `package.json`

---

## Phase 2: Component Considerations

### Login Page

**Decision needed:** Keep existing or create separate mobile version?

| Aspect              | Current Web                             | Mobile Consideration                                                                                                  |
| ------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Google Sign-In      | Web OAuth flow via `signInWithGoogle()` | Use [`@codetrix-studio/capacitor-google-auth`](https://github.com/CodetrixStudio/CapacitorGoogleAuth) for native flow |
| Layout              | Centered card, desktop-friendly         | Already responsive, may work as-is                                                                                    |
| Safari banner       | `IOSInstallPrompt` shown                | Hide/remove in native app context                                                                                     |
| Privacy/Terms links | Web links                               | Open in SafariViewController or in-app browser                                                                        |

**Recommendation:** Keep current `LoginPage.tsx` but:

- Detect native context and use native Google Sign-In plugin
- Hide `IOSInstallPrompt` when running as native app
- Ensure touch targets are 44pt minimum

### Navigation/Menu (AppSidebar)

**Decision needed:** Keep current sidebar or use native tab bar?

| Approach                                     | Pros                                                          | Cons                                       |
| -------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------ |
| Keep sidebar (Sheet on mobile)               | Consistent with web, already implemented, swipe-to-open works | Less native feel                           |
| Bottom tab bar + hamburger                   | Native iOS feel, familiar pattern                             | More work, need separate mobile navigation |
| Hybrid (tabs for main, sidebar for settings) | Best of both                                                  | Complexity                                 |

**Current state:** Sidebar already uses `<Sheet>` on mobile with swipe-to-open (`useSwipeToOpenSidebar`). This works well.

**Recommendation:** Keep current sidebar for v1. Consider bottom tabs for v2 if user feedback requires it.

### Other Components to Review

| Component                 | Consideration                                |
| ------------------------- | -------------------------------------------- |
| `AuthenticatedLayout`     | Already handles mobile/desktop — should work |
| `FullCalendarView`        | Test touch scrolling, swipe gestures         |
| `TodayPanel`              | Review touch targets                         |
| `Chat`                    | Test virtual keyboard handling               |
| DataTables (`dataTable/`) | Test horizontal scrolling, touch selection   |
| Charts (`charts/`)        | Test touch interactions (tap, pinch-zoom)    |
| Forms (react-hook-form)   | Test virtual keyboard, input focus           |
| Modals/Dialogs            | Ensure they work with iOS safe areas         |

---

## Phase 3: Native Features

### Must Have

- [ ] **Safe Area Handling**
  - Use `@capacitor/status-bar` and CSS `env(safe-area-inset-*)`
  - Update `globals.css` with safe area padding
  - Handle notch/Dynamic Island on iPhone

- [ ] **Status Bar**
  - Match status bar style to app theme
  - Handle light/dark mode transitions

- [ ] **Splash Screen**
  - Configure via `@capacitor/splash-screen`
  - Design splash screen assets (various sizes)

- [ ] **App Icon**
  - Generate all required sizes (use tool like `capacitor-assets`)
  - Current: `apple-touch-icon.svg` exists — convert to required formats

- [ ] **Firebase Integration**
  - Option A: Continue using Firebase JS SDK (simpler)
  - Option B: Use `@capacitor-firebase/*` plugins for native performance
  - **Recommendation:** Start with JS SDK, migrate if performance issues

### Nice to Have

- [ ] **Push Notifications**
  - Use `@capacitor/push-notifications`
  - Register for APNs, store device token in Firebase
  - Send notifications for: trainer messages, session reminders

- [ ] **Haptic Feedback**
  - Use `@capacitor/haptics` for button taps, success/error states

- [ ] **Biometric Auth**
  - Use Face ID/Touch ID for app lock
  - Plugin: `@capacitor-community/biometric-auth`

- [ ] **Offline Support**
  - Service worker already exists? Review current caching
  - Consider `@capacitor/network` for connectivity detection
  - Queue Firebase writes when offline

- [ ] **Deep Links**
  - Handle `/invite` links for trainer connections
  - Configure Associated Domains in Xcode

---

## Phase 4: Platform Detection

Add utility to detect running context:

```typescript
// src/lib/platform.ts
import { Capacitor } from '@capacitor/core';

export const isNative = () => Capacitor.isNativePlatform();
export const isIOS = () => Capacitor.getPlatform() === 'ios';
export const isAndroid = () => Capacitor.getPlatform() === 'android';
export const isWeb = () => Capacitor.getPlatform() === 'web';
```

Use this to:

- Hide `IOSInstallPrompt` when native
- Switch auth flow (native vs web Google Sign-In)
- Adjust UI behaviors

---

## Phase 5: Testing

- [ ] Test on iOS Simulator (various devices)
- [ ] Test on physical iPhone (required for push notifications, biometrics)
- [ ] Test keyboard interactions (chat, forms, calculators)
- [ ] Test rotation (portrait/landscape)
- [ ] Test with VoiceOver (accessibility)
- [ ] Test offline behavior
- [ ] Test deep linking

---

## Phase 6: App Store Deployment

- [ ] Create App Store Connect account
- [ ] Configure app metadata, screenshots, privacy policy
- [ ] Set up TestFlight for beta testing
- [ ] Submit for App Store review
- [ ] Handle App Store rejection feedback (common: privacy, content)

---

## File Changes Summary

| File                                  | Change                             |
| ------------------------------------- | ---------------------------------- |
| `package.json`                        | Add Capacitor deps, build scripts  |
| `capacitor.config.ts`                 | New — Capacitor configuration      |
| `src/lib/platform.ts`                 | New — platform detection utilities |
| `src/firebase/auth.ts`                | Add native Google Sign-In flow     |
| `src/components/IOSInstallPrompt.tsx` | Hide when running as native app    |
| `src/styles/globals.css`              | Add safe area padding              |
| `ios/`                                | Generated — Xcode project          |

---

## Open Questions

1. **Bundle ID:** What should the iOS bundle identifier be? (e.g., `com.company.dietapp`)
2. **App Store account:** Personal or organization?
3. **Firebase project:** Same project for web + mobile, or separate?
4. **Monetization:** Free, subscription, one-time purchase?
5. **Minimum iOS version:** iOS 14? 15? 16?

---

## Resources

- [Capacitor Docs](https://capacitorjs.com/docs)
- [Capacitor iOS Config](https://capacitorjs.com/docs/ios/configuration)
- [Capacitor Google Auth Plugin](https://github.com/CodetrixStudio/CapacitorGoogleAuth)
- [Capacitor Firebase Plugins](https://github.com/capawesome-team/capacitor-firebase)
- [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
