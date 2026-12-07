import os from 'os';
import path from 'path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const aliases = {
  '@app-types': path.resolve(__dirname, 'src/types'),
  '@components': path.resolve(__dirname, 'src/components'),
  '@constants': path.resolve(__dirname, 'src/constants'),
  '@contexts': path.resolve(__dirname, 'src/contexts'),
  '@data': path.resolve(__dirname, 'src/data'),
  '@hooks': path.resolve(__dirname, 'src/hooks'),
  '@i18n': path.resolve(__dirname, 'src/i18n'),
  '@lib': path.resolve(__dirname, 'src/lib'),
  '@pages': path.resolve(__dirname, 'src/pages'),
  '@styles': path.resolve(__dirname, 'src/styles'),
};

const apiPort = process.env.API_PORT ?? '3001';

/**
 * LAN exposure is opt-in only: the dev server binds to 127.0.0.1 by default.
 * `PREWORKOUT_LAN=1` binds 0.0.0.0 so a phone on the same Wi-Fi can reach it
 * (the API server applies the same flag to its local-dev owner bypass). Local
 * dev has no login and talks to the production Turso database, so LAN mode
 * must only ever run on a trusted home network.
 */
const lanEnabled = process.env.PREWORKOUT_LAN === '1';

/** Virtual adapters (Hyper-V / WSL / Docker / VMs) are not reachable from a phone. */
const VIRTUAL_ADAPTER =
  /vethernet|wsl|docker|virtualbox|vmware|hyper-v|loopback/i;

/** `http://<IPv4>:<port>` of the real network adapters (Wi-Fi / Ethernet). */
const lanUrls = (port: number): string[] =>
  Object.entries(os.networkInterfaces()).flatMap(([name, addresses]) =>
    VIRTUAL_ADAPTER.test(name)
      ? []
      : (addresses ?? [])
          .filter(
            (a) =>
              a.family === 'IPv4' &&
              !a.internal &&
              !a.address.startsWith('169.254.'),
          )
          .map((a) => `http://${a.address}:${port}`),
  );

/**
 * Print the URL to open on a phone in the same Wi-Fi. Only runs when the dev
 * server actually listens on a LAN interface (`PREWORKOUT_LAN=1`, or an
 * explicit `--host` override); skipped on the default loopback binding.
 */
const lanInfo = (): Plugin => ({
  configureServer: (server) => {
    const { host } = server.config.server;
    if (host !== true && host !== '0.0.0.0') {
      return;
    }
    if (lanEnabled) {
      server.config.logger.warn(
        '  WARNING: PREWORKOUT_LAN=1 - dev server exposed on the LAN (0.0.0.0). ' +
          'Local dev has NO login and reaches the production Turso database: ' +
          'anyone on this network can read and change all data. ' +
          'Home network only - stop the dev server when you leave.',
      );
    }
    server.httpServer?.once('listening', () => {
      const address = server.httpServer?.address();
      const port =
        typeof address === 'object' && address
          ? address.port
          : (server.config.server.port ?? 5173);
      const urls = lanUrls(port);
      const { logger } = server.config;
      setTimeout(() => {
        if (urls.length === 0) {
          logger.warn('  LAN: no Wi-Fi / Ethernet IPv4 address found');

          return;
        }
        logger.info('');
        urls.forEach((url) =>
          logger.info(
            `  Phone (same Wi-Fi, no login - home network only): ${url}`,
          ),
        );
        logger.info('');
      }, 200);
    });
  },
  name: 'preworkout-lan-info',
});

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return;
          }
          // Core React runtime
          if (
            id.includes('/react-dom/') ||
            id.includes('/react/') ||
            id.includes('/react-router-dom/') ||
            id.includes('/react-router/')
          ) {
            return 'react';
          }
          // Charts (recharts + d3 deps)
          if (id.includes('/recharts/') || id.includes('/d3-')) {
            return 'charts';
          }
          // FullCalendar
          if (id.includes('/@fullcalendar/')) {
            return 'fullcalendar';
          }
          // UI primitives
          if (
            id.includes('/radix-ui/') ||
            id.includes('/@radix-ui/') ||
            id.includes('/lucide-react/') ||
            id.includes('/class-variance-authority/') ||
            id.includes('/react-day-picker/')
          ) {
            return 'ui';
          }
          // i18n
          if (id.includes('/i18next/') || id.includes('/react-i18next/')) {
            return 'i18n';
          }
          // Forms
          if (id.includes('/react-hook-form/') || id.includes('/@hookform/')) {
            return 'forms';
          }
          // AI SDK (server-side, but referenced in client chat)
          if (id.includes('/@ai-sdk/') || id.includes('/ai/')) {
            return 'ai';
          }
          // TanStack Table
          if (id.includes('/@tanstack/')) {
            return 'table';
          }
        },
      },
    },
  },
  plugins: [react(), tailwindcss(), lanInfo()],
  resolve: { alias: aliases },
  // Default: loopback only (127.0.0.1). LAN exposure (phone: http://<PC-LAN-IP>:5173)
  // only via PREWORKOUT_LAN=1 (0.0.0.0, with the startup warning above). The API
  // stays on 127.0.0.1 behind this proxy, so a phone only ever talks to Vite
  // (same origin, relative `/api` URLs). IP hosts pass Vite's host check.
  server: {
    host: lanEnabled ? '0.0.0.0' : '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        changeOrigin: true,
        target: `http://127.0.0.1:${apiPort}`,
      },
      '/.well-known/oauth-': {
        changeOrigin: true,
        target: `http://127.0.0.1:${apiPort}`,
      },
    },
  },
});
