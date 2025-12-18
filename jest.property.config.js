module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/property/*.test.js'],
  // No setup files for property tests to avoid PostgreSQL connection issues
};