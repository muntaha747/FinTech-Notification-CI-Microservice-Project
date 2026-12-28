import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      // lcov is what SonarCloud reads (sonar.javascript.lcov.reportPaths=coverage/lcov.info)
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.js'],
      // server.js and the Kafka client need a real broker; the MySQL store needs a real database.
      // They are covered by integration tests, not unit tests.
      exclude: ['src/server.js', 'src/events/kafka-consumer.js', 'src/services/mysql-store.js'],
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
