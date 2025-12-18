const fs = require('fs').promises;
const path = require('path');
const db = require('../database/connection');
const bcrypt = require('bcryptjs');

/**
 * Kaggle Dataset Importer
 * 
 * This module simulates importing a realistic student dataset from Kaggle.
 * In a real implementation, this would connect to Kaggle API or process CSV files.
 * For this implementation, we generate realistic student data that matches
 * typical educational datasets found on Kaggle.
 */

class KaggleDatasetImporter {
  constructor() {
    this.departments = [
      'Computer Science', 'Electrical Engineering', 'Mechanical Engineering',
      'Civil Engineering', 'Mathematics', 'Physics', 'Chemistry', 'Biology',
      'Business Administration', 'Economics', 'Psychology', 'English Literature',
      'History', 'Political Science', 'Sociology', 'Art and Design'
    ];

    this.firstNames = [
      'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan',
      'Krishna', 'Ishaan', 'Shaurya', 'Atharv', 'Advik', 'Pranav', 'Rishabh',
      'Ananya', 'Diya', 'Priya', 'Kavya', 'Anika', 'Ira', 'Myra', 'Sara',
      'Zara', 'Kiara', 'Aadhya', 'Saanvi', 'Avni', 'Pari', 'Navya', 'Riya',
      'John', 'Michael', 'David', 'James', 'Robert', 'William', 'Richard', 'Joseph',
      'Thomas', 'Christopher', 'Daniel', 'Paul', 'Mark', 'Donald', 'Steven',
      'Mary', 'Patricia', 'Jennifer', 'Linda', 'Elizabeth', 'Barbara', 'Susan',
      'Jessica', 'Sarah', 'Karen', 'Nancy', 'Lisa', 'Betty', 'Helen', 'Sandra'
    ];

    this.lastNames = [
      'Sharma', 'Verma', 'Singh', 'Kumar', 'Gupta', 'Agarwal', 'Jain', 'Bansal',
      'Mittal', 'Goel', 'Arora', 'Chopra', 'Malhotra', 'Kapoor', 'Mehta',
      'Shah', 'Patel', 'Joshi', 'Desai', 'Modi', 'Thakkar', 'Pandya', 'Vyas',
      'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis',
      'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson',
      'Taylor', 'Thomas', 'Jackson', 'White', 'Harris', 'Martin', 'Thompson'
    ];

    this.coursesByDepartment = {
      'Computer Science': [
        { code: 'CS101', name: 'Introduction to Programming', credits: 4 },
        { code: 'CS201', name: 'Data Structures and Algorithms', credits: 4 },
        { code: 'CS301', name: 'Database Systems', credits: 3 },
        { code: 'CS401', name: 'Software Engineering', credits: 3 },
        { code: 'CS501', name: 'Machine Learning', credits: 4 }
      ],
      'Electrical Engineering': [
        { code: 'EE101', name: 'Circuit Analysis', credits: 4 },
        { code: 'EE201', name: 'Digital Logic Design', credits: 3 },
        { code: 'EE301', name: 'Control Systems', credits: 4 },
        { code: 'EE401', name: 'Power Systems', credits: 3 }
      ],
      'Mathematics': [
        { code: 'MATH101', name: 'Calculus I', credits: 4 },
        { code: 'MATH201', name: 'Linear Algebra', credits: 3 },
        { code: 'MATH301', name: 'Differential Equations', credits: 4 },
        { code: 'MATH401', name: 'Real Analysis', credits: 4 }
      ],
      'Physics': [
        { code: 'PHYS101', name: 'Classical Mechanics', credits: 4 },
        { code: 'PHYS201', name: 'Electromagnetism', credits: 4 },
        { code: 'PHYS301', name: 'Quantum Mechanics', credits: 4 },
        { code: 'PHYS401', name: 'Thermodynamics', credits: 3 }
      ]
    };
  }

  // Generate realistic student data
  generateStudentData(count = 500) {
    const students = [];
    const usedEmails = new Set();
    const usedStudentNumbers = new Set();

    for (let i = 0; i < count; i++) {
      const firstName = this.getRandomElement(this.firstNames);
      const lastName = this.getRandomElement(this.lastNames);
      const department = this.getRandomElement(this.departments);
      const year = Math.floor(Math.random() * 4) + 1; // 1-4 years
      
      // Generate unique email
      let email;
      let attempts = 0;
      do {
        const emailPrefix = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${Math.floor(Math.random() * 100)}`;
        email = `${emailPrefix}@student.university.edu`;
        attempts++;
      } while (usedEmails.has(email) && attempts < 10);
      usedEmails.add(email);

      // Generate unique student number
      let studentNumber;
      do {
        studentNumber = `${year}${department.substring(0, 2).toUpperCase()}${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`;
      } while (usedStudentNumbers.has(studentNumber));
      usedStudentNumbers.add(studentNumber);

      const student = {
        firstName,
        lastName,
        email,
        studentNumber,
        department,
        year,
        phone: this.generatePhoneNumber(),
        address: this.generateAddress(),
        dateOfBirth: this.generateDateOfBirth(year),
        kaggleSourceId: `kaggle_student_${i + 1}`,
        gpa: Math.round((Math.random() * 2 + 2) * 100) / 100, // 2.0 - 4.0 GPA
        enrollmentDate: this.generateEnrollmentDate(year)
      };

      students.push(student);
    }

    return students;
  }

  // Generate course enrollment data
  generateCourseEnrollments(students, courses) {
    const enrollments = [];
    
    students.forEach(student => {
      // Get courses for student's department
      const departmentCourses = courses.filter(course => 
        course.department === student.department
      );
      
      // Add some general education courses
      const generalCourses = courses.filter(course => 
        ['Mathematics', 'Physics', 'English Literature'].includes(course.department)
      );
      
      const availableCourses = [...departmentCourses, ...generalCourses.slice(0, 2)];
      
      // Enroll student in 3-6 courses based on their year
      const courseCount = Math.min(
        Math.floor(Math.random() * 4) + 3, // 3-6 courses
        availableCourses.length
      );
      
      const selectedCourses = this.shuffleArray(availableCourses).slice(0, courseCount);
      
      selectedCourses.forEach(course => {
        enrollments.push({
          studentId: student.id,
          courseId: course.id,
          enrollmentDate: student.enrollmentDate,
          status: Math.random() > 0.05 ? 'active' : 'completed' // 95% active, 5% completed
        });
      });
    });
    
    return enrollments;
  }

  // Import dataset into database
  async importDataset() {
    try {
      console.log('🔄 Starting Kaggle dataset import...');
      
      // Generate student data
      const studentData = this.generateStudentData(500);
      console.log(`📊 Generated ${studentData.length} student records`);
      
      // Get existing roles
      const rolesResult = await db.query('SELECT id, name FROM roles');
      const roleMap = {};
      rolesResult.rows.forEach(role => {
        roleMap[role.name] = role.id;
      });
      
      if (!roleMap['Student']) {
        throw new Error('Student role not found in database. Please run seed first.');
      }
      
      // Import students in batches
      const batchSize = 50;
      const importedStudents = [];
      
      for (let i = 0; i < studentData.length; i += batchSize) {
        const batch = studentData.slice(i, i + batchSize);
        const batchResults = await this.importStudentBatch(batch, roleMap['Student']);
        importedStudents.push(...batchResults);
        
        console.log(`✅ Imported batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(studentData.length / batchSize)}`);
      }
      
      // Generate and import courses
      await this.importCourses();
      
      // Generate and import course enrollments
      const coursesResult = await db.query('SELECT id, code, department FROM courses');
      const courses = coursesResult.rows;
      
      const enrollments = this.generateCourseEnrollments(importedStudents, courses);
      await this.importEnrollments(enrollments);
      
      console.log('✅ Kaggle dataset import completed successfully');
      
      // Return import statistics
      return {
        studentsImported: importedStudents.length,
        coursesImported: courses.length,
        enrollmentsCreated: enrollments.length,
        departments: [...new Set(studentData.map(s => s.department))].length
      };
      
    } catch (error) {
      console.error('❌ Dataset import failed:', error);
      throw error;
    }
  }

  // Import a batch of students
  async importStudentBatch(studentBatch, studentRoleId) {
    const importedStudents = [];
    
    await db.transaction(async (client) => {
      for (const studentData of studentBatch) {
        // Create user account
        const passwordHash = await bcrypt.hash('student123', 10);
        
        const userResult = await client.query(
          `INSERT INTO users (email, password_hash, role_id) 
           VALUES ($1, $2, $3) 
           ON CONFLICT (email) DO NOTHING
           RETURNING id`,
          [studentData.email, passwordHash, studentRoleId]
        );
        
        if (userResult.rows.length === 0) {
          // User already exists, skip
          continue;
        }
        
        const userId = userResult.rows[0].id;
        
        // Create student profile
        const studentResult = await client.query(
          `INSERT INTO students (
            user_id, student_number, first_name, last_name, department, year,
            kaggle_source_id, phone, address, date_of_birth
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (student_number) DO NOTHING
          RETURNING id`,
          [
            userId, studentData.studentNumber, studentData.firstName, studentData.lastName,
            studentData.department, studentData.year, studentData.kaggleSourceId,
            studentData.phone, studentData.address, studentData.dateOfBirth
          ]
        );
        
        if (studentResult.rows.length > 0) {
          importedStudents.push({
            id: studentResult.rows[0].id,
            ...studentData
          });
        }
      }
    });
    
    return importedStudents;
  }

  // Import courses for all departments
  async importCourses() {
    const allCourses = [];
    
    // Add courses for each department
    Object.entries(this.coursesByDepartment).forEach(([department, courses]) => {
      courses.forEach(course => {
        allCourses.push({
          ...course,
          department,
          description: `${course.name} course for ${department} students`
        });
      });
    });
    
    // Add some general education courses
    const generalCourses = [
      { code: 'ENG101', name: 'English Composition', department: 'English Literature', credits: 3 },
      { code: 'HIST101', name: 'World History', department: 'History', credits: 3 },
      { code: 'PSY101', name: 'Introduction to Psychology', department: 'Psychology', credits: 3 }
    ];
    
    allCourses.push(...generalCourses.map(course => ({
      ...course,
      description: `${course.name} - General education requirement`
    })));
    
    // Import courses
    for (const course of allCourses) {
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
    
    console.log(`📚 Imported ${allCourses.length} courses`);
  }

  // Import course enrollments
  async importEnrollments(enrollments) {
    const batchSize = 100;
    
    for (let i = 0; i < enrollments.length; i += batchSize) {
      const batch = enrollments.slice(i, i + batchSize);
      
      await db.transaction(async (client) => {
        for (const enrollment of batch) {
          await client.query(
            `INSERT INTO course_enrollments (student_id, course_id, enrollment_date, status)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (student_id, course_id) DO NOTHING`,
            [enrollment.studentId, enrollment.courseId, enrollment.enrollmentDate, enrollment.status]
          );
        }
      });
    }
    
    console.log(`📝 Created ${enrollments.length} course enrollments`);
  }

  // Utility methods
  getRandomElement(array) {
    return array[Math.floor(Math.random() * array.length)];
  }

  shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  generatePhoneNumber() {
    const areaCode = Math.floor(Math.random() * 900) + 100;
    const exchange = Math.floor(Math.random() * 900) + 100;
    const number = Math.floor(Math.random() * 9000) + 1000;
    return `+1-${areaCode}-${exchange}-${number}`;
  }

  generateAddress() {
    const streets = ['Main St', 'Oak Ave', 'Pine Rd', 'Elm St', 'Cedar Ln', 'Park Ave'];
    const cities = ['Springfield', 'Riverside', 'Franklin', 'Georgetown', 'Clinton', 'Madison'];
    const states = ['CA', 'NY', 'TX', 'FL', 'IL', 'PA', 'OH', 'GA', 'NC', 'MI'];
    
    const streetNumber = Math.floor(Math.random() * 9999) + 1;
    const street = this.getRandomElement(streets);
    const city = this.getRandomElement(cities);
    const state = this.getRandomElement(states);
    const zip = Math.floor(Math.random() * 90000) + 10000;
    
    return `${streetNumber} ${street}, ${city}, ${state} ${zip}`;
  }

  generateDateOfBirth(year) {
    const currentYear = new Date().getFullYear();
    const birthYear = currentYear - 18 - (4 - year); // Typical age for year level
    const month = Math.floor(Math.random() * 12) + 1;
    const day = Math.floor(Math.random() * 28) + 1; // Safe day range
    
    return `${birthYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  generateEnrollmentDate(year) {
    const currentYear = new Date().getFullYear();
    const enrollmentYear = currentYear - (year - 1);
    return `${enrollmentYear}-09-01`; // September 1st enrollment
  }

  // Get import statistics
  async getImportStatistics() {
    try {
      const stats = await db.query(`
        SELECT 
          (SELECT COUNT(*) FROM students WHERE kaggle_source_id IS NOT NULL) as kaggle_students,
          (SELECT COUNT(*) FROM courses) as total_courses,
          (SELECT COUNT(*) FROM course_enrollments) as total_enrollments,
          (SELECT COUNT(DISTINCT department) FROM students) as departments
      `);
      
      return stats.rows[0];
    } catch (error) {
      console.error('Error getting import statistics:', error);
      return null;
    }
  }
}

// CLI interface
async function main() {
  const importer = new KaggleDatasetImporter();
  
  try {
    // Test database connection
    const connected = await db.testConnection();
    if (!connected) {
      console.error('Cannot connect to database. Please check your configuration.');
      process.exit(1);
    }
    
    const command = process.argv[2];
    
    switch (command) {
      case 'import':
        const stats = await importer.importDataset();
        console.log('\n📊 Import Statistics:');
        console.log(`   Students: ${stats.studentsImported}`);
        console.log(`   Courses: ${stats.coursesImported}`);
        console.log(`   Enrollments: ${stats.enrollmentsCreated}`);
        console.log(`   Departments: ${stats.departments}`);
        break;
        
      case 'stats':
        const currentStats = await importer.getImportStatistics();
        if (currentStats) {
          console.log('\n📊 Current Dataset Statistics:');
          console.log(`   Kaggle Students: ${currentStats.kaggle_students}`);
          console.log(`   Total Courses: ${currentStats.total_courses}`);
          console.log(`   Total Enrollments: ${currentStats.total_enrollments}`);
          console.log(`   Departments: ${currentStats.departments}`);
        }
        break;
        
      default:
        console.log('Usage: node kaggle-dataset-importer.js [import|stats]');
    }
    
  } catch (error) {
    console.error('Import process failed:', error);
    process.exit(1);
  } finally {
    await db.close();
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = KaggleDatasetImporter;