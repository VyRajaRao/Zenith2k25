const db = require('./connection');
const bcrypt = require('bcryptjs');

class DatabaseSeeder {
  constructor() {
    this.seedData = {
      roles: [
        {
          name: 'Student',
          description: 'Student role with access to academic calendar, hall tickets, and study materials',
          permissions: ['view_calendar', 'download_hall_ticket', 'access_study_materials', 'view_progress']
        },
        {
          name: 'Admin',
          description: 'Administrator role with full system access',
          permissions: ['manage_users', 'manage_courses', 'manage_exams', 'approve_events', 'view_reports', 'system_admin']
        },
        {
          name: 'SeatingManager',
          description: 'Seating manager role for exam seating allocation',
          permissions: ['manage_seating', 'generate_seating_plans', 'export_seating_charts', 'manage_rooms']
        },
        {
          name: 'ClubCoordinator',
          description: 'Club coordinator role for event management',
          permissions: ['submit_events', 'manage_club', 'view_event_status']
        }
      ],
      rooms: [
        { name: 'Room A101', building: 'Academic Block A', capacity: 60, benches_per_row: 10, total_benches: 30 },
        { name: 'Room A102', building: 'Academic Block A', capacity: 80, benches_per_row: 10, total_benches: 40 },
        { name: 'Room B201', building: 'Academic Block B', capacity: 100, benches_per_row: 12, total_benches: 50 },
        { name: 'Room B202', building: 'Academic Block B', capacity: 120, benches_per_row: 12, total_benches: 60 },
        { name: 'Hall C301', building: 'Main Hall', capacity: 200, benches_per_row: 15, total_benches: 100 }
      ],
      courses: [
        { code: 'CS101', name: 'Introduction to Computer Science', department: 'Computer Science', credits: 3, description: 'Basic concepts of computer science and programming' },
        { code: 'CS201', name: 'Data Structures and Algorithms', department: 'Computer Science', credits: 4, description: 'Fundamental data structures and algorithmic techniques' },
        { code: 'MATH101', name: 'Calculus I', department: 'Mathematics', credits: 4, description: 'Differential and integral calculus' },
        { code: 'PHYS101', name: 'Physics I', department: 'Physics', credits: 3, description: 'Mechanics and thermodynamics' },
        { code: 'ENG101', name: 'English Composition', department: 'English', credits: 3, description: 'Academic writing and communication skills' }
      ],
      clubs: [
        { name: 'Computer Science Club', description: 'Club for computer science students and enthusiasts', department: 'Computer Science' },
        { name: 'Mathematics Society', description: 'Mathematics club for problem solving and competitions', department: 'Mathematics' },
        { name: 'Physics Club', description: 'Physics club for experiments and research', department: 'Physics' },
        { name: 'Literary Society', description: 'Club for literature and creative writing', department: 'English' }
      ]
    };
  }

  // Clear all data from tables (for development/testing)
  async clearData() {
    const tables = [
      'student_progress', 'mind_maps', 'study_resources', 'event_approvals', 'events', 'clubs',
      'hall_tickets', 'seat_assignments', 'seating_plans', 'exam_rooms', 'exams', 'rooms',
      'course_enrollments', 'syllabus', 'courses', 'students', 'users', 'roles'
    ];

    try {
      await db.transaction(async (client) => {
        // Disable foreign key checks temporarily
        await client.query('SET session_replication_role = replica;');
        
        for (const table of tables) {
          await client.query(`TRUNCATE TABLE ${table} RESTART IDENTITY CASCADE`);
        }
        
        // Re-enable foreign key checks
        await client.query('SET session_replication_role = DEFAULT;');
      });
      
      console.log('✓ All data cleared from database');
    } catch (error) {
      console.error('Error clearing data:', error);
      throw error;
    }
  }

  // Seed roles
  async seedRoles() {
    try {
      for (const role of this.seedData.roles) {
        await db.query(
          `INSERT INTO roles (name, description, permissions) 
           VALUES ($1, $2, $3) 
           ON CONFLICT (name) DO UPDATE SET 
           description = EXCLUDED.description,
           permissions = EXCLUDED.permissions`,
          [role.name, role.description, JSON.stringify(role.permissions)]
        );
      }
      console.log('✓ Roles seeded successfully');
    } catch (error) {
      console.error('Error seeding roles:', error);
      throw error;
    }
  }

  // Seed default admin user
  async seedDefaultUsers() {
    try {
      // Get role IDs
      const rolesResult = await db.query('SELECT id, name FROM roles');
      const roleMap = {};
      rolesResult.rows.forEach(role => {
        roleMap[role.name] = role.id;
      });

      // Create default admin user
      const adminPassword = await bcrypt.hash('admin123', 10);
      
      const adminResult = await db.query(
        `INSERT INTO users (email, password_hash, role_id) 
         VALUES ($1, $2, $3) 
         ON CONFLICT (email) DO UPDATE SET 
         password_hash = EXCLUDED.password_hash,
         role_id = EXCLUDED.role_id
         RETURNING id`,
        ['admin@academic.edu', adminPassword, roleMap['Admin']]
      );

      // Create default seating manager user
      const seatingPassword = await bcrypt.hash('seating123', 10);
      
      await db.query(
        `INSERT INTO users (email, password_hash, role_id) 
         VALUES ($1, $2, $3) 
         ON CONFLICT (email) DO UPDATE SET 
         password_hash = EXCLUDED.password_hash,
         role_id = EXCLUDED.role_id`,
        ['seating@academic.edu', seatingPassword, roleMap['SeatingManager']]
      );

      console.log('✓ Default users seeded successfully');
      console.log('  Admin: admin@academic.edu / admin123');
      console.log('  Seating Manager: seating@academic.edu / seating123');
      
    } catch (error) {
      console.error('Error seeding default users:', error);
      throw error;
    }
  }

  // Seed rooms
  async seedRooms() {
    try {
      for (const room of this.seedData.rooms) {
        await db.query(
          `INSERT INTO rooms (name, building, capacity, benches_per_row, total_benches) 
           VALUES ($1, $2, $3, $4, $5) 
           ON CONFLICT (name) DO UPDATE SET 
           building = EXCLUDED.building,
           capacity = EXCLUDED.capacity,
           benches_per_row = EXCLUDED.benches_per_row,
           total_benches = EXCLUDED.total_benches`,
          [room.name, room.building, room.capacity, room.benches_per_row, room.total_benches]
        );
      }
      console.log('✓ Rooms seeded successfully');
    } catch (error) {
      console.error('Error seeding rooms:', error);
      throw error;
    }
  }

  // Seed courses
  async seedCourses() {
    try {
      for (const course of this.seedData.courses) {
        await db.query(
          `INSERT INTO courses (code, name, department, credits, description) 
           VALUES ($1, $2, $3, $4, $5) 
           ON CONFLICT (code) DO UPDATE SET 
           name = EXCLUDED.name,
           department = EXCLUDED.department,
           credits = EXCLUDED.credits,
           description = EXCLUDED.description`,
          [course.code, course.name, course.department, course.credits, course.description]
        );
      }
      console.log('✓ Courses seeded successfully');
    } catch (error) {
      console.error('Error seeding courses:', error);
      throw error;
    }
  }

  // Seed clubs
  async seedClubs() {
    try {
      for (const club of this.seedData.clubs) {
        await db.query(
          `INSERT INTO clubs (name, description, department) 
           VALUES ($1, $2, $3) 
           ON CONFLICT DO NOTHING`,
          [club.name, club.description, club.department]
        );
      }
      console.log('✓ Clubs seeded successfully');
    } catch (error) {
      console.error('Error seeding clubs:', error);
      throw error;
    }
  }

  // Run all seed operations
  async seed() {
    try {
      console.log('Starting database seeding...');
      
      await this.seedRoles();
      await this.seedDefaultUsers();
      await this.seedRooms();
      await this.seedCourses();
      await this.seedClubs();
      
      console.log('✓ Database seeding completed successfully');
      
    } catch (error) {
      console.error('Seeding failed:', error);
      throw error;
    }
  }

  // Reset database (clear and seed)
  async reset() {
    try {
      console.log('Resetting database...');
      await this.clearData();
      await this.seed();
      console.log('✓ Database reset completed successfully');
    } catch (error) {
      console.error('Database reset failed:', error);
      throw error;
    }
  }
}

// CLI interface
async function main() {
  const seeder = new DatabaseSeeder();
  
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
      case 'clear':
        await seeder.clearData();
        break;
      case 'reset':
        await seeder.reset();
        break;
      default:
        await seeder.seed();
    }
    
  } catch (error) {
    console.error('Seeding process failed:', error);
    process.exit(1);
  } finally {
    await db.close();
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = DatabaseSeeder;