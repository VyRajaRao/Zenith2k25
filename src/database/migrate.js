const fs = require('fs').promises;
const path = require('path');
const db = require('./connection');

class DatabaseMigrator {
  constructor() {
    this.migrationsPath = path.join(__dirname, 'migrations');
  }

  // Create migrations table if it doesn't exist
  async createMigrationsTable() {
    // Initialize database first
    await db.initialize();
    
    const dbType = db.getDatabaseType();
    let query;
    
    if (dbType === 'postgresql') {
      query = `
        CREATE TABLE IF NOT EXISTS migrations (
          id SERIAL PRIMARY KEY,
          filename VARCHAR(255) NOT NULL UNIQUE,
          executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `;
    } else {
      // SQLite
      query = `
        CREATE TABLE IF NOT EXISTS migrations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          filename TEXT NOT NULL UNIQUE,
          executed_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `;
    }
    
    try {
      await db.query(query);
      console.log('Migrations table created or already exists');
    } catch (error) {
      console.error('Error creating migrations table:', error);
      throw error;
    }
  }

  // Get list of executed migrations
  async getExecutedMigrations() {
    try {
      const result = await db.query('SELECT filename FROM migrations ORDER BY id');
      return result.rows.map(row => row.filename);
    } catch (error) {
      console.error('Error getting executed migrations:', error);
      throw error;
    }
  }

  // Get list of migration files
  async getMigrationFiles() {
    try {
      // Create migrations directory if it doesn't exist
      try {
        await fs.access(this.migrationsPath);
      } catch {
        await fs.mkdir(this.migrationsPath, { recursive: true });
      }

      const files = await fs.readdir(this.migrationsPath);
      return files
        .filter(file => file.endsWith('.sql'))
        .sort();
    } catch (error) {
      console.error('Error reading migration files:', error);
      return [];
    }
  }

  // Execute a single migration
  async executeMigration(filename) {
    const filePath = path.join(this.migrationsPath, filename);
    
    try {
      const sql = await fs.readFile(filePath, 'utf8');
      
      await db.transaction(async (client) => {
        // Execute the migration SQL
        await client.query(sql);
        
        // Record the migration as executed
        await client.query(
          'INSERT INTO migrations (filename) VALUES ($1)',
          [filename]
        );
      });
      
      console.log(`✓ Executed migration: ${filename}`);
    } catch (error) {
      console.error(`✗ Failed to execute migration ${filename}:`, error);
      throw error;
    }
  }

  // Run all pending migrations
  async migrate() {
    try {
      console.log('Starting database migration...');
      
      // Ensure migrations table exists
      await this.createMigrationsTable();
      
      // Get executed migrations and available migration files
      const [executedMigrations, migrationFiles] = await Promise.all([
        this.getExecutedMigrations(),
        this.getMigrationFiles()
      ]);
      
      // Find pending migrations
      const pendingMigrations = migrationFiles.filter(
        file => !executedMigrations.includes(file)
      );
      
      if (pendingMigrations.length === 0) {
        console.log('No pending migrations found');
        return;
      }
      
      console.log(`Found ${pendingMigrations.length} pending migrations`);
      
      // Execute pending migrations
      for (const migration of pendingMigrations) {
        await this.executeMigration(migration);
      }
      
      console.log('✓ All migrations completed successfully');
      
    } catch (error) {
      console.error('Migration failed:', error);
      throw error;
    }
  }

  // Initialize database with schema
  async initializeSchema() {
    try {
      console.log('Initializing database schema...');
      
      // Use auto-setup to initialize database
      await db.initialize();
      
      console.log('✓ Database schema initialized successfully');
      
    } catch (error) {
      console.error('Schema initialization failed:', error);
      throw error;
    }
  }
}

// CLI interface
async function main() {
  const migrator = new DatabaseMigrator();
  
  try {
    // Test database connection
    const connected = await db.testConnection();
    if (!connected) {
      console.error('Cannot connect to database. Please check your configuration.');
      process.exit(1);
    }
    
    // Check command line arguments
    const command = process.argv[2];
    
    switch (command) {
      case 'init':
        await migrator.initializeSchema();
        break;
      case 'migrate':
        await migrator.migrate();
        break;
      default:
        // Default: initialize schema and run migrations
        await migrator.initializeSchema();
        await migrator.migrate();
    }
    
  } catch (error) {
    console.error('Migration process failed:', error);
    process.exit(1);
  } finally {
    await db.close();
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = DatabaseMigrator;