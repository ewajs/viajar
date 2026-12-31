import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['{src,scripts,server,tests}/**/*.test.ts'], exclude: ['tests/e2e/**'] },
});
