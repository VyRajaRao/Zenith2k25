// Test setup - only run database connection test for non-property tests
const isPropertyTest = process.argv.some(arg => arg.includes('property'));

if (!isPropertyTest) {
  const db = require('../database/connection');

  // Test database setup for integration tests
  beforeAll(async () => {
    // Test database connection
    const connected = await db.testConnection();
    if (!connected) {
      throw new Error('Cannot connect to test database');
    }
  });

  afterAll(async () => {
    // Close database connections after all tests
    await db.close();
  });

  // Helper function to clean up test data
  global.cleanupTestData = async (tableName, whereClause = '', params = []) => {
    try {
      const query = `DELETE FROM ${tableName} ${whereClause}`;
      await db.query(query, params);
    } catch (error) {
      console.warn(`Cleanup warning for ${tableName}:`, error.message);
    }
  };
}