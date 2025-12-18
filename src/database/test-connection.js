const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Test database connection using SQLite for property-based testing
class TestDatabaseConnection {
  constructor() {
    this.db = null;
    this.dbPath = ':memory:'; // In-memory database for testing
  }

  // Initialize SQLite database with schema
  async initialize() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, (err) => {
        if (err) {
          reject(err);
          return;
        }
        
        // Create tables with simplified schema for testing
        const schema = `
          -- Roles table
          CREATE TABLE IF NOT EXISTS roles (
            id TEXT PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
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
            year INTEGER NOT NULL,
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
            credits INTEGER NOT NULL,
            description TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );

          -- Course enrollments table
          CREATE TABLE IF NOT EXISTS course_enrollments (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            enrollment_date DATE DEFAULT CURRENT_DATE,
            status TEXT DEFAULT 'active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (student_id) REFERENCES students(id),
            FOREIGN KEY (course_id) REFERENCES courses(id),
            UNIQUE(student_id, course_id)
          );

          -- Exams table
          CREATE TABLE IF NOT EXISTS exams (
            id TEXT PRIMARY KEY,
            course_id TEXT NOT NULL,
            title TEXT NOT NULL,
            exam_date DATE NOT NULL,
            start_time TEXT NOT NULL,
            duration INTEGER NOT NULL,
            total_marks INTEGER DEFAULT 100,
            instructions TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (course_id) REFERENCES courses(id)
          );

          -- Exam enrollments table
          CREATE TABLE IF NOT EXISTS exam_enrollments (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            exam_id TEXT NOT NULL,
            enrollment_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'enrolled',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (student_id) REFERENCES students(id),
            FOREIGN KEY (exam_id) REFERENCES exams(id),
            UNIQUE(student_id, exam_id)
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

          -- Rooms table
          CREATE TABLE IF NOT EXISTS rooms (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            building TEXT,
            capacity INTEGER NOT NULL,
            benches_per_row INTEGER DEFAULT 10,
            total_benches INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );

          -- Triggers for updated_at
          CREATE TRIGGER IF NOT EXISTS update_users_updated_at 
            AFTER UPDATE ON users
            BEGIN
              UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_students_updated_at 
            AFTER UPDATE ON students
            BEGIN
              UPDATE students SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_rooms_updated_at 
            AFTER UPDATE ON rooms
            BEGIN
              UPDATE rooms SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_exams_updated_at 
            AFTER UPDATE ON exams
            BEGIN
              UPDATE exams SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_exam_enrollments_updated_at 
            AFTER UPDATE ON exam_enrollments
            BEGIN
              UPDATE exam_enrollments SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_seating_plans_updated_at 
            AFTER UPDATE ON seating_plans
            BEGIN
              UPDATE seating_plans SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_seat_assignments_updated_at 
            AFTER UPDATE ON seat_assignments
            BEGIN
              UPDATE seat_assignments SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

          CREATE TRIGGER IF NOT EXISTS update_hall_tickets_updated_at 
            AFTER UPDATE ON hall_tickets
            BEGIN
              UPDATE hall_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;
        `;

        this.db.exec(schema, (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    });
  }

  // Execute a query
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

  // Execute a transaction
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

  // Test connection
  async testConnection() {
    try {
      const result = await this.query('SELECT datetime("now") as current_time');
      return result.rows.length > 0;
    } catch (error) {
      return false;
    }
  }

  // Close connection
  async close() {
    return new Promise((resolve) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) {
            console.error('Error closing test database:', err);
          }
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  // Generate UUID for testing
  generateId() {
    return 'test_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
  }
}

module.exports = TestDatabaseConnection;