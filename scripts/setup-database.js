#!/usr/bin/env node

/**
 * Database Setup Script
 * 
 * This script automatically sets up the database for the Academic Management System.
 * It will:
 * 1. Try to connect to PostgreSQL, fall back to SQLite if not available
 * 2. Create all required tables and indexes
 * 3. Seed the database with initial data
 * 4. Verify that all services can connect
 */

const db = require('../src/database/connection');
const DatabaseSeeder = require('../src/database/seed');

async function setupDatabase() {
  console.log('🚀 Academic Management System - Database Setup\n');
  
  try {
    // Initialize database with auto-setup
    console.log('1. Initializing database...');
    await db.initialize();
    console.log(`   ✅ Database ready (${db.getDatabaseType()})\n`);
    
    // Run migrations
    console.log('2. Running migrations...');
    const DatabaseMigrator = require('../src/database/migrate');
    const migrator = new DatabaseMigrator();
    await migrator.initializeSchema();
    console.log('   ✅ Schema up to date\n');
    
    // Seed data
    console.log('3. Seeding initial data...');
    const seeder = new DatabaseSeeder();
    await seeder.seed();
    console.log('   ✅ Initial data seeded\n');
    
    // Verify setup
    console.log('4. Verifying setup...');
    const tables = ['roles', 'users', 'courses', 'rooms', 'clubs'];
    for (const table of tables) {
      const result = await db.query(`SELECT COUNT(*) as count FROM ${table}`);
      console.log(`   ✅ ${table}: ${result.rows[0].count} records`);
    }
    
    console.log('\n🎉 Database setup completed successfully!');
    console.log('\n📋 What\'s ready:');
    console.log('   • Database schema with all tables');
    console.log('   • Default roles (Student, Admin, SeatingManager, ClubCoordinator)');
    console.log('   • Default admin users:');
    console.log('     - admin@academic.edu / admin123');
    console.log('     - seating@academic.edu / seating123');
    console.log('   • Sample courses and rooms');
    console.log('   • Sample clubs');
    console.log('\n🚀 Ready to start the application!');
    
  } catch (error) {
    console.error('❌ Database setup failed:', error.message);
    process.exit(1);
  } finally {
    await db.close();
  }
}

// Run setup
if (require.main === module) {
  setupDatabase();
}

module.exports = { setupDatabase };