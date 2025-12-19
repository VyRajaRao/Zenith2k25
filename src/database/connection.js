require('dotenv').config();
const AutoDatabaseSetup = require('./auto-setup');

// Database connection utilities with automatic setup
class DatabaseConnection {
  constructor() {
    this.autoSetup = new AutoDatabaseSetup();
    this.connection = null;
    this.isInitialized = false;
  }

  // Initialize database connection with auto-setup
  async initialize() {
    if (this.isInitialized) {
      return this.connection;
    }

    try {
      this.connection = await this.autoSetup.initialize();
      this.isInitialized = true;
      return this.connection;
    } catch (error) {
      console.error('Failed to initialize database:', error);
      throw error;
    }
  }

  // Get a client from the pool (for PostgreSQL compatibility)
  async getClient() {
    await this.initialize();
    
    if (this.autoSetup.getDatabaseType() === 'postgresql') {
      return await this.connection.connect();
    } else {
      // For SQLite, return the connection itself
      return {
        query: this.connection.query.bind(this.connection),
        release: () => {} // No-op for SQLite
      };
    }
  }

  // Execute a query with error handling
  async query(text, params = []) {
    await this.initialize();
    
    try {
      const start = Date.now();
      const result = await this.connection.query(text, params);
      const duration = Date.now() - start;
      
      if (process.env.NODE_ENV === 'development') {
        console.log('Executed query', { 
          text: text.substring(0, 100) + (text.length > 100 ? '...' : ''), 
          duration, 
          rows: result.rowCount 
        });
      }
      
      return result;
    } catch (error) {
      console.error('Database query error:', error.message);
      throw error;
    }
  }

  // Execute a transaction
  async transaction(callback) {
    await this.initialize();
    
    try {
      return await this.connection.transaction(callback);
    } catch (error) {
      console.error('Transaction error:', error);
      throw error;
    }
  }

  // Test database connection
  async testConnection() {
    try {
      await this.initialize();
      const result = await this.connection.testConnection();
      if (result) {
        console.log(`✅ Database connection successful (${this.autoSetup.getDatabaseType()})`);
      }
      return result;
    } catch (error) {
      console.error('Database connection test failed:', error);
      return false;
    }
  }

  // Close all connections
  async close() {
    try {
      if (this.connection) {
        await this.connection.close();
        console.log('Database connections closed');
      }
    } catch (error) {
      console.error('Error closing database connections:', error);
    }
  }

  // Get pool status
  getPoolStatus() {
    if (this.connection && this.connection.getPoolStatus) {
      return this.connection.getPoolStatus();
    }
    return {
      totalCount: 1,
      idleCount: 1,
      waitingCount: 0
    };
  }

  // Get database type
  getDatabaseType() {
    return this.autoSetup.getDatabaseType();
  }
}

// Create singleton instance
const db = new DatabaseConnection();

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Received SIGINT, closing database connections...');
  await db.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, closing database connections...');
  await db.close();
  process.exit(0);
});

module.exports = db;