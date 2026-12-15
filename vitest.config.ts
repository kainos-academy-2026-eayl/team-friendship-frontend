import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Test-only value; the app refuses to start without a CSRF signing secret.
    env: { CSRF_SECRET: 'test'.repeat(8) },
  },
});
