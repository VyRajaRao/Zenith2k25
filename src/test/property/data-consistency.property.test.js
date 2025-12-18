const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 9: Data consistency maintenance**
 * **Validates: Requirements 3.5**
 * 
 * Property: For any system operation involving both imported and generated data, 
 * consistency should be maintained across all related records
 */

describe('Data Consistency Property Tests', () => {
  let testRoleId;
  let testCourseId;

  beforeAll(async () => {
    // Initialize test database
    db = new TestDatabaseConnection();
    await db.initialize();
    
    // Create test role
    testRoleId = db.generateId();
    await db.query(
      `INSERT INTO roles (id, name, description, permissions) 
       VALUES (?, ?, ?, ?)`,
      [testRoleId, 'Student', 'Student role for testing', JSON.stringify(['test_permission'])]
    );

    // Create test course
    testCourseId = db.generateId();
    await db.query(
      `INSERT INTO courses (id, code, name, department, credits) 
       VALUES (?, ?, ?, ?, ?)`,
      [testCourseId, 'TEST101', 'Test Course', 'Computer Science', 3]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 9: Data consistency maintenance - Student-User relationship consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          firstName: fc.string({ minLength: 2, maxLength: 50 }),
          lastName: fc.string({ minLength: 2, maxLength: 50 }),
          studentNumber: fc.string({ minLength: 5, maxLength: 15 }),
          department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
          year: fc.integer({ min: 1, max: 4 })
        }),
        async (studentData) => {
          let createdUserId = null;
          let createdStudentId = null;
          
          try {
            // Create user and student in a consistent manner
            await db.transaction(async (client) => {
              createdUserId = db.generateId();
              await client.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [createdUserId, studentData.email, 'password', testRoleId]
              );
              
              createdStudentId = db.generateId();
              await client.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [createdStudentId, createdUserId, studentData.studentNumber, studentData.firstName, 
                 studentData.lastName, studentData.department, studentData.year]
              );
            });
            
            // Verify consistency between user and student records
            const consistencyResult = await db.query(
              `SELECT u.id as user_id, u.email, u.role_id, s.id as student_id, s.user_id as student_user_id,
                      s.first_name, s.last_name, s.department, s.year
               FROM users u
               JOIN students s ON u.id = s.user_id
               WHERE u.id = ?`,
              [createdUserId]
            );
            
            // Property: User-Student relationship must be consistent
            expect(consistencyResult.rows).toHaveLength(1);
            const record = consistencyResult.rows[0];
            
            expect(record.user_id).toBe(createdUserId);
            expect(record.student_id).toBe(createdStudentId);
            expect(record.student_user_id).toBe(createdUserId); // Foreign key consistency
            expect(record.email).toBe(studentData.email);
            expect(record.role_id).toBe(testRoleId);
            expect(record.first_name).toBe(studentData.firstName);
            expect(record.last_name).toBe(studentData.lastName);
            expect(record.department).toBe(studentData.department);
            expect(record.year).toBe(studentData.year);
            
          } finally {
            // Clean up created data
            if (createdStudentId) {
              await db.query('DELETE FROM students WHERE id = ?', [createdStudentId]);
            }
            if (createdUserId) {
              await db.query('DELETE FROM users WHERE id = ?', [createdUserId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 9: Data consistency maintenance - Course enrollment consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          studentNumber: fc.string({ minLength: 5, maxLength: 15 }),
          firstName: fc.string({ minLength: 2, maxLength: 50 }),
          lastName: fc.string({ minLength: 2, maxLength: 50 }),
          enrollmentStatus: fc.constantFrom('active', 'completed', 'dropped')
        }),
        async (enrollmentData) => {
          let createdUserId = null;
          let createdStudentId = null;
          let createdEnrollmentId = null;
          
          try {
            // Create consistent enrollment data
            await db.transaction(async (client) => {
              createdUserId = db.generateId();
              await client.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [createdUserId, enrollmentData.email, 'password', testRoleId]
              );
              
              createdStudentId = db.generateId();
              await client.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [createdStudentId, createdUserId, enrollmentData.studentNumber, enrollmentData.firstName, 
                 enrollmentData.lastName, 'Computer Science', 1]
              );
              
              createdEnrollmentId = db.generateId();
              await client.query(
                `INSERT INTO course_enrollments (id, student_id, course_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [createdEnrollmentId, createdStudentId, testCourseId, enrollmentData.enrollmentStatus]
              );
            });
            
            // Verify consistency across user, student, course, and enrollment
            const consistencyResult = await db.query(
              `SELECT u.email, s.student_number, s.first_name, s.last_name, 
                      c.code, c.name, ce.status, ce.student_id, ce.course_id
               FROM users u
               JOIN students s ON u.id = s.user_id
               JOIN course_enrollments ce ON s.id = ce.student_id
               JOIN courses c ON ce.course_id = c.id
               WHERE ce.id = ?`,
              [createdEnrollmentId]
            );
            
            // Property: All related records must be consistent
            expect(consistencyResult.rows).toHaveLength(1);
            const record = consistencyResult.rows[0];
            
            expect(record.email).toBe(enrollmentData.email);
            expect(record.student_number).toBe(enrollmentData.studentNumber);
            expect(record.first_name).toBe(enrollmentData.firstName);
            expect(record.last_name).toBe(enrollmentData.lastName);
            expect(record.code).toBe('TEST101');
            expect(record.name).toBe('Test Course');
            expect(record.status).toBe(enrollmentData.enrollmentStatus);
            expect(record.student_id).toBe(createdStudentId);
            expect(record.course_id).toBe(testCourseId);
            
          } finally {
            // Clean up created data in reverse order
            if (createdEnrollmentId) {
              await db.query('DELETE FROM course_enrollments WHERE id = ?', [createdEnrollmentId]);
            }
            if (createdStudentId) {
              await db.query('DELETE FROM students WHERE id = ?', [createdStudentId]);
            }
            if (createdUserId) {
              await db.query('DELETE FROM users WHERE id = ?', [createdUserId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 9: Data consistency maintenance - Referential integrity preservation', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          studentCount: fc.integer({ min: 2, max: 5 }),
          courseCount: fc.integer({ min: 1, max: 3 })
        }),
        async (testData) => {
          const createdUserIds = [];
          const createdStudentIds = [];
          const createdCourseIds = [];
          const createdEnrollmentIds = [];
          
          try {
            // Create multiple related records to test consistency
            await db.transaction(async (client) => {
              // Create students
              for (let i = 0; i < testData.studentCount; i++) {
                const userId = db.generateId();
                const studentId = db.generateId();
                
                await client.query(
                  `INSERT INTO users (id, email, password_hash, role_id) 
                   VALUES (?, ?, ?, ?)`,
                  [userId, `student${i}@test.com`, 'password', testRoleId]
                );
                createdUserIds.push(userId);
                
                await client.query(
                  `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
                   VALUES (?, ?, ?, ?, ?, ?, ?)`,
                  [studentId, userId, `STU${i}`, `First${i}`, `Last${i}`, 'Computer Science', 1]
                );
                createdStudentIds.push(studentId);
              }
              
              // Create courses
              for (let i = 0; i < testData.courseCount; i++) {
                const courseId = db.generateId();
                
                await client.query(
                  `INSERT INTO courses (id, code, name, department, credits) 
                   VALUES (?, ?, ?, ?, ?)`,
                  [courseId, `COURSE${i}`, `Course ${i}`, 'Computer Science', 3]
                );
                createdCourseIds.push(courseId);
              }
              
              // Create enrollments (each student in each course)
              for (const studentId of createdStudentIds) {
                for (const courseId of createdCourseIds) {
                  const enrollmentId = db.generateId();
                  
                  await client.query(
                    `INSERT INTO course_enrollments (id, student_id, course_id, status) 
                     VALUES (?, ?, ?, ?)`,
                    [enrollmentId, studentId, courseId, 'active']
                  );
                  createdEnrollmentIds.push(enrollmentId);
                }
              }
            });
            
            // Verify referential integrity across all records
            const integrityResult = await db.query(
              `SELECT COUNT(*) as total_enrollments,
                      COUNT(DISTINCT ce.student_id) as unique_students,
                      COUNT(DISTINCT ce.course_id) as unique_courses,
                      COUNT(DISTINCT s.user_id) as unique_users
               FROM course_enrollments ce
               JOIN students s ON ce.student_id = s.id
               JOIN users u ON s.user_id = u.id
               JOIN courses c ON ce.course_id = c.id
               WHERE ce.id IN (${createdEnrollmentIds.map(() => '?').join(',')})`,
              createdEnrollmentIds
            );
            
            // Property: Referential integrity must be maintained
            const result = integrityResult.rows[0];
            expect(result.total_enrollments).toBe(testData.studentCount * testData.courseCount);
            expect(result.unique_students).toBe(testData.studentCount);
            expect(result.unique_courses).toBe(testData.courseCount);
            expect(result.unique_users).toBe(testData.studentCount);
            
          } finally {
            // Clean up created data in reverse order
            for (const enrollmentId of createdEnrollmentIds) {
              await db.query('DELETE FROM course_enrollments WHERE id = ?', [enrollmentId]);
            }
            for (const courseId of createdCourseIds) {
              await db.query('DELETE FROM courses WHERE id = ?', [courseId]);
            }
            for (const studentId of createdStudentIds) {
              await db.query('DELETE FROM students WHERE id = ?', [studentId]);
            }
            for (const userId of createdUserIds) {
              await db.query('DELETE FROM users WHERE id = ?', [userId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 9: Data consistency maintenance - Update operation consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          initialEmail: fc.emailAddress(),
          updatedEmail: fc.emailAddress(),
          initialDepartment: fc.constantFrom('Computer Science', 'Mathematics'),
          updatedDepartment: fc.constantFrom('Physics', 'Engineering'),
          initialYear: fc.integer({ min: 1, max: 2 }),
          updatedYear: fc.integer({ min: 3, max: 4 })
        }),
        async (updateData) => {
          let createdUserId = null;
          let createdStudentId = null;
          
          try {
            // Create initial consistent data
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, updateData.initialEmail, 'password', testRoleId]
            );
            
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, 'STU123', 'Test', 'Student', 
               updateData.initialDepartment, updateData.initialYear]
            );
            
            // Perform consistent updates
            await db.transaction(async (client) => {
              await client.query(
                'UPDATE users SET email = ? WHERE id = ?',
                [updateData.updatedEmail, createdUserId]
              );
              
              await client.query(
                'UPDATE students SET department = ?, year = ? WHERE id = ?',
                [updateData.updatedDepartment, updateData.updatedYear, createdStudentId]
              );
            });
            
            // Verify consistency after updates
            const consistencyResult = await db.query(
              `SELECT u.email, s.department, s.year, s.user_id
               FROM users u
               JOIN students s ON u.id = s.user_id
               WHERE u.id = ?`,
              [createdUserId]
            );
            
            // Property: Updates must maintain consistency across related records
            expect(consistencyResult.rows).toHaveLength(1);
            const record = consistencyResult.rows[0];
            
            expect(record.email).toBe(updateData.updatedEmail);
            expect(record.department).toBe(updateData.updatedDepartment);
            expect(record.year).toBe(updateData.updatedYear);
            expect(record.user_id).toBe(createdUserId); // Relationship preserved
            
          } finally {
            // Clean up created data
            if (createdStudentId) {
              await db.query('DELETE FROM students WHERE id = ?', [createdStudentId]);
            }
            if (createdUserId) {
              await db.query('DELETE FROM users WHERE id = ?', [createdUserId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});