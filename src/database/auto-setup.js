const fs = require('fs').promises;
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

/**
 * Automatic Database Setup
 * 
 * This module provides automatic database setup and fallback mechanisms
 * for the Academic Management System. It will:
 * 1. Try to connect to PostgreSQL if available
 * 2. Fall back to SQLite for development if PostgreSQL is not available
 * 3. Automatically create and seed the database
 */

class AutoDatabaseSetup {
  constructor() {
    this.dbType = null;
    this.connection = null;
    this.sqliteDbPath = path.join(__dirname, '..', '..', 'data', 'academic_management.db');
  }

  /**
   * Initialize database with automatic setup
   */
  async initialize() {
    console.log('🔧 Starting automatic database setup...');
    
    // Try PostgreSQL first
    try {
      await this.tryPostgreSQL();
      console.log('✅ PostgreSQL connection established');
      return this.connection;
    } catch (error) {
      console.log('⚠️  PostgreSQL not available, falling back to SQLite');
      console.log('   Error:', error.message);
    }

    // Fall back to SQLite
    try {
      await this.setupSQLite();
      console.log('✅ SQLite database setup complete');
      return this.connection;
    } catch (error) {
      console.error('❌ Failed to setup SQLite database:', error);
      throw error;
    }
  }

  /**
   * Try to connect to PostgreSQL
   */
  async tryPostgreSQL() {
    const { Pool } = require('pg');
    
    const dbConfig = {
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 5432,
      database: process.env.DB_NAME || 'academic_management_test',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'password',
      connectionTimeoutMillis: 3000,
    };

    const pool = new Pool(dbConfig);
    
    // Test connection
    const client = await pool.connect();
    await client.query('SELECT NOW()');
    client.release();
    
    this.dbType = 'postgresql';
    this.connection = pool;
    
    // Setup PostgreSQL schema
    await this.setupPostgreSQLSchema();
  }

  /**
   * Setup SQLite database
   */
  async setupSQLite() {
    // Ensure data directory exists
    const dataDir = path.dirname(this.sqliteDbPath);
    try {
      await fs.mkdir(dataDir, { recursive: true });
    } catch (error) {
      // Directory might already exist
    }

    return new Promise((resolve, reject) => {
      const db = new sqlite3.Database(this.sqliteDbPath, (err) => {
        if (err) {
          reject(err);
          return;
        }

        this.dbType = 'sqlite';
        this.connection = new SQLiteWrapper(db);
        
        // Setup SQLite schema
        this.setupSQLiteSchema()
          .then(() => resolve(this.connection))
          .catch(reject);
      });
    });
  }

  /**
   * Setup PostgreSQL schema
   */
  async setupPostgreSQLSchema() {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schema = await fs.readFile(schemaPath, 'utf8');
    
    await this.connection.query(schema);
    console.log('✅ PostgreSQL schema created');
    
    // Run seed data
    await this.seedPostgreSQLData();
  }

  /**
   * Setup SQLite schema
   */
  async setupSQLiteSchema() {
    const schema = `
      -- Enable foreign keys
      PRAGMA foreign_keys = ON;

      -- Roles table
      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL CHECK (name IN ('Student', 'Admin', 'SeatingManager', 'ClubCoordinator')),
        description TEXT,
        permissions TEXT NOT NULL DEFAULT '[]',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Users table
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role_id TEXT NOT NULL,
        is_active BOOLEAN DEFAULT 1,
        last_login DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (role_id) REFERENCES roles(id)
      );

      -- Students table
      CREATE TABLE IF NOT EXISTS students (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE,
        student_number TEXT UNIQUE NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        department TEXT NOT NULL,
        year INTEGER NOT NULL CHECK (year >= 1 AND year <= 6),
        kaggle_source_id TEXT,
        phone TEXT,
        address TEXT,
        date_of_birth DATE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      -- Courses table
      CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        department TEXT NOT NULL,
        credits INTEGER NOT NULL CHECK (credits > 0),
        description TEXT,
        semester TEXT NOT NULL,
        academic_year TEXT NOT NULL,
        instructor_id TEXT,
        max_enrollment INTEGER DEFAULT 100 CHECK (max_enrollment > 0),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (instructor_id) REFERENCES users(id)
      );

      -- Syllabus table
      CREATE TABLE IF NOT EXISTS syllabus (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT,
        pdf_path TEXT,
        topics TEXT DEFAULT '[]',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id)
      );

      -- Course enrollments table
      CREATE TABLE IF NOT EXISTS course_enrollments (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        course_id TEXT NOT NULL,
        enrollment_date DATE DEFAULT CURRENT_DATE,
        status TEXT DEFAULT 'active' CHECK (status IN ('active', 'dropped', 'completed')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(id),
        FOREIGN KEY (course_id) REFERENCES courses(id),
        UNIQUE(student_id, course_id)
      );

      -- Rooms table
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        building TEXT,
        capacity INTEGER NOT NULL CHECK (capacity > 0),
        benches_per_row INTEGER DEFAULT 10,
        total_benches INTEGER NOT NULL CHECK (total_benches > 0),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Exams table
      CREATE TABLE IF NOT EXISTS exams (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        exam_date DATE NOT NULL,
        start_time TEXT NOT NULL,
        duration INTEGER NOT NULL CHECK (duration > 0),
        total_marks INTEGER DEFAULT 100,
        instructions TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id)
      );

      -- Exam room assignments
      CREATE TABLE IF NOT EXISTS exam_rooms (
        id TEXT PRIMARY KEY,
        exam_id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_id) REFERENCES exams(id),
        FOREIGN KEY (room_id) REFERENCES rooms(id),
        UNIQUE(exam_id, room_id)
      );

      -- Seating plans table
      CREATE TABLE IF NOT EXISTS seating_plans (
        id TEXT PRIMARY KEY,
        exam_id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        generated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        generated_by TEXT,
        is_finalized BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (exam_id) REFERENCES exams(id),
        FOREIGN KEY (room_id) REFERENCES rooms(id),
        FOREIGN KEY (generated_by) REFERENCES users(id),
        UNIQUE(exam_id, room_id)
      );

      -- Seat assignments table
      CREATE TABLE IF NOT EXISTS seat_assignments (
        id TEXT PRIMARY KEY,
        seating_plan_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        seat_number TEXT NOT NULL,
        bench_number TEXT NOT NULL,
        row_number INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (seating_plan_id) REFERENCES seating_plans(id),
        FOREIGN KEY (student_id) REFERENCES students(id),
        UNIQUE(seating_plan_id, student_id),
        UNIQUE(seating_plan_id, seat_number)
      );

      -- Hall tickets table
      CREATE TABLE IF NOT EXISTS hall_tickets (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        exam_id TEXT NOT NULL,
        seat_assignment_id TEXT,
        ticket_number TEXT UNIQUE NOT NULL,
        qr_code TEXT NOT NULL,
        qr_data TEXT NOT NULL,
        generated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        is_verified BOOLEAN DEFAULT 0,
        verified_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(id),
        FOREIGN KEY (exam_id) REFERENCES exams(id),
        FOREIGN KEY (seat_assignment_id) REFERENCES seat_assignments(id),
        UNIQUE(student_id, exam_id)
      );

      -- Clubs table
      CREATE TABLE IF NOT EXISTS clubs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        coordinator_id TEXT,
        department TEXT,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (coordinator_id) REFERENCES users(id)
      );

      -- Events table
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        club_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        proposed_date DATE NOT NULL,
        start_time TEXT,
        end_time TEXT,
        venue TEXT,
        expected_participants INTEGER,
        budget DECIMAL(10,2),
        status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
        submitted_by TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (club_id) REFERENCES clubs(id),
        FOREIGN KEY (submitted_by) REFERENCES users(id)
      );

      -- Event approvals table
      CREATE TABLE IF NOT EXISTS event_approvals (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        reviewer_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('approved', 'rejected')),
        comments TEXT,
        reviewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (event_id) REFERENCES events(id),
        FOREIGN KEY (reviewer_id) REFERENCES users(id)
      );

      -- Study resources table
      CREATE TABLE IF NOT EXISTS study_resources (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        resource_type TEXT NOT NULL CHECK (resource_type IN ('pdf', 'link', 'video', 'document')),
        resource_url TEXT,
        file_path TEXT,
        tags TEXT DEFAULT '[]',
        uploaded_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id),
        FOREIGN KEY (uploaded_by) REFERENCES users(id)
      );

      -- Mind maps table
      CREATE TABLE IF NOT EXISTS mind_maps (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        syllabus_id TEXT,
        map_data TEXT NOT NULL DEFAULT '{}',
        nodes TEXT NOT NULL DEFAULT '[]',
        connections TEXT NOT NULL DEFAULT '[]',
        created_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id),
        FOREIGN KEY (syllabus_id) REFERENCES syllabus(id),
        FOREIGN KEY (created_by) REFERENCES users(id)
      );

      -- Student progress table
      CREATE TABLE IF NOT EXISTS student_progress (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        mind_map_id TEXT,
        resource_id TEXT,
        progress_type TEXT NOT NULL CHECK (progress_type IN ('viewed', 'completed', 'bookmarked', 'noted')),
        progress_data TEXT DEFAULT '{}',
        progress_percentage INTEGER DEFAULT 0 CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
        last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(id),
        FOREIGN KEY (mind_map_id) REFERENCES mind_maps(id),
        FOREIGN KEY (resource_id) REFERENCES study_resources(id)
      );

      -- Exam enrollments table
      CREATE TABLE IF NOT EXISTS exam_enrollments (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        exam_id TEXT NOT NULL,
        enrollment_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        status TEXT DEFAULT 'enrolled' CHECK (status IN ('enrolled', 'completed', 'absent', 'cancelled')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(id),
        FOREIGN KEY (exam_id) REFERENCES exams(id),
        UNIQUE(student_id, exam_id)
      );

      -- Calendar events table
      CREATE TABLE IF NOT EXISTS calendar_events (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        event_type TEXT NOT NULL CHECK (event_type IN ('course_start', 'course_end', 'exam_date', 'assignment_due', 'holiday', 'semester_break', 'registration_open', 'registration_close')),
        start_date DATE NOT NULL,
        end_date DATE,
        course_id TEXT,
        is_recurring BOOLEAN DEFAULT 0,
        recurrence_pattern TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id)
      );

      -- Create indexes for frequently queried columns
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);
      CREATE INDEX IF NOT EXISTS idx_students_student_number ON students(student_number);
      CREATE INDEX IF NOT EXISTS idx_students_user_id ON students(user_id);
      CREATE INDEX IF NOT EXISTS idx_students_department ON students(department);
      CREATE INDEX IF NOT EXISTS idx_courses_code ON courses(code);
      CREATE INDEX IF NOT EXISTS idx_courses_department ON courses(department);
      CREATE INDEX IF NOT EXISTS idx_course_enrollments_student_id ON course_enrollments(student_id);
      CREATE INDEX IF NOT EXISTS idx_course_enrollments_course_id ON course_enrollments(course_id);
      CREATE INDEX IF NOT EXISTS idx_exams_course_id ON exams(course_id);
      CREATE INDEX IF NOT EXISTS idx_exams_date ON exams(exam_date);
      CREATE INDEX IF NOT EXISTS idx_seating_plans_exam_id ON seating_plans(exam_id);
      CREATE INDEX IF NOT EXISTS idx_seating_plans_room_id ON seating_plans(room_id);
      CREATE INDEX IF NOT EXISTS idx_seat_assignments_student_id ON seat_assignments(student_id);
      CREATE INDEX IF NOT EXISTS idx_seat_assignments_seating_plan_id ON seat_assignments(seating_plan_id);
      CREATE INDEX IF NOT EXISTS idx_hall_tickets_student_id ON hall_tickets(student_id);
      CREATE INDEX IF NOT EXISTS idx_hall_tickets_exam_id ON hall_tickets(exam_id);
      CREATE INDEX IF NOT EXISTS idx_hall_tickets_ticket_number ON hall_tickets(ticket_number);
      CREATE INDEX IF NOT EXISTS idx_events_club_id ON events(club_id);
      CREATE INDEX IF NOT EXISTS idx_events_status ON events(status);
      CREATE INDEX IF NOT EXISTS idx_events_proposed_date ON events(proposed_date);
      CREATE INDEX IF NOT EXISTS idx_event_approvals_event_id ON event_approvals(event_id);
      CREATE INDEX IF NOT EXISTS idx_study_resources_course_id ON study_resources(course_id);
      CREATE INDEX IF NOT EXISTS idx_mind_maps_course_id ON mind_maps(course_id);
      CREATE INDEX IF NOT EXISTS idx_student_progress_student_id ON student_progress(student_id);
      CREATE INDEX IF NOT EXISTS idx_exam_enrollments_student_id ON exam_enrollments(student_id);
      CREATE INDEX IF NOT EXISTS idx_exam_enrollments_exam_id ON exam_enrollments(exam_id);
      CREATE INDEX IF NOT EXISTS idx_calendar_events_start_date ON calendar_events(start_date);
      CREATE INDEX IF NOT EXISTS idx_calendar_events_event_type ON calendar_events(event_type);
      CREATE INDEX IF NOT EXISTS idx_calendar_events_course_id ON calendar_events(course_id);
    `;

    await this.connection.exec(schema);
    console.log('✅ SQLite schema created');
    
    // Run seed data
    await this.seedSQLiteData();
  }

  /**
   * Seed PostgreSQL with initial data
   */
  async seedPostgreSQLData() {
    // Insert default roles
    const roles = [
      { name: 'Student', description: 'Student role with basic access', permissions: '["view_courses", "view_exams", "view_hall_tickets"]' },
      { name: 'Admin', description: 'Administrator with full access', permissions: '["*"]' },
      { name: 'SeatingManager', description: 'Seating allocation manager', permissions: '["manage_seating", "view_exams", "generate_hall_tickets"]' },
      { name: 'ClubCoordinator', description: 'Club coordinator role', permissions: '["manage_events", "view_clubs"]' }
    ];

    for (const role of roles) {
      await this.connection.query(
        'INSERT INTO roles (id, name, description, permissions) VALUES (uuid_generate_v4(), $1, $2, $3) ON CONFLICT (name) DO NOTHING',
        [role.name, role.description, role.permissions]
      );
    }

    console.log('✅ PostgreSQL seed data inserted');
  }

  /**
   * Seed SQLite with initial data
   */
  async seedSQLiteData() {
    // Check if roles already exist
    const existingRoles = await this.connection.query('SELECT COUNT(*) as count FROM roles');
    
    if (existingRoles.rows[0].count === 0) {
      // Insert default roles only if none exist
      const roles = [
        { name: 'Student', description: 'Student role with basic access', permissions: '["view_courses", "view_exams", "view_hall_tickets"]' },
        { name: 'Admin', description: 'Administrator with full access', permissions: '["*"]' },
        { name: 'SeatingManager', description: 'Seating allocation manager', permissions: '["manage_seating", "view_exams", "generate_hall_tickets"]' },
        { name: 'ClubCoordinator', description: 'Club coordinator role', permissions: '["manage_events", "view_clubs"]' }
      ];

      for (const role of roles) {
        const id = this.generateId();
        await this.connection.query(
          'INSERT OR IGNORE INTO roles (id, name, description, permissions) VALUES (?, ?, ?, ?)',
          [id, role.name, role.description, role.permissions]
        );
      }

      console.log('✅ SQLite seed data inserted');
    } else {
      console.log('✅ SQLite roles already exist, skipping seed');
    }
  }

  /**
   * Generate UUID for SQLite
   */
  generateId() {
    return 'id_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
  }

  /**
   * Get database type
   */
  getDatabaseType() {
    return this.dbType;
  }

  /**
   * Get connection
   */
  getConnection() {
    return this.connection;
  }
}

/**
 * SQLite wrapper to provide PostgreSQL-like interface
 */
class SQLiteWrapper {
  constructor(db) {
    this.db = db;
  }

  async query(sql, params = []) {
    return new Promise((resolve, reject) => {
      if (sql.trim().toUpperCase().startsWith('SELECT')) {
        this.db.all(sql, params, (err, rows) => {
          if (err) {
            reject(err);
          } else {
            resolve({ rows, rowCount: rows.length });
          }
        });
      } else {
        this.db.run(sql, params, function(err) {
          if (err) {
            reject(err);
          } else {
            resolve({ 
              rows: [{ id: this.lastID }], 
              rowCount: this.changes,
              lastID: this.lastID 
            });
          }
        });
      }
    });
  }

  async exec(sql) {
    return new Promise((resolve, reject) => {
      this.db.exec(sql, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  async transaction(callback) {
    await this.query('BEGIN TRANSACTION');
    try {
      const result = await callback(this);
      await this.query('COMMIT');
      return result;
    } catch (error) {
      await this.query('ROLLBACK');
      throw error;
    }
  }

  async testConnection() {
    try {
      const result = await this.query('SELECT datetime("now") as current_time');
      return result.rows.length > 0;
    } catch (error) {
      return false;
    }
  }

  async close() {
    return new Promise((resolve) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) {
            console.error('Error closing SQLite database:', err);
          }
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  getPoolStatus() {
    return {
      totalCount: 1,
      idleCount: 1,
      waitingCount: 0
    };
  }
}

module.exports = AutoDatabaseSetup;