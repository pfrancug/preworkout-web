import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

// Same aliases as vite.config.ts / tsconfig.app.json.
const aliases = {
  '@app-types': `${rootDir}/src/types`,
  '@components': `${rootDir}/src/components`,
  '@constants': `${rootDir}/src/constants`,
  '@contexts': `${rootDir}/src/contexts`,
  '@data': `${rootDir}/src/data`,
  '@hooks': `${rootDir}/src/hooks`,
  '@i18n': `${rootDir}/src/i18n`,
  '@lib': `${rootDir}/src/lib`,
  '@pages': `${rootDir}/src/pages`,
  '@styles': `${rootDir}/src/styles`,
};

export default defineConfig({
  resolve: { alias: aliases },
  test: {
    environment: 'node',
    include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'src/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
  },
});
