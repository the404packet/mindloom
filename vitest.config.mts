import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    environmentOptions: {
      jsdom: {
        url: 'http://localhost/?test=1',
      },
    },
    include: ['tests/unit/**/*.test.ts'],
    globals: true,
  },
});
