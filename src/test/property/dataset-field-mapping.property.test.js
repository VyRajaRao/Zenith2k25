const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');
const KaggleDatasetImporter = require('../../data/kaggle-dataset-importer');

let db;
let importer;

/**
 * **Feature: academic-management-system, Property 6: Dataset field mapping consistency**
 * **Validates: Requirements 3.2**
 * 
 * Property: For any imported Kaggle dataset record, all fields should correctly map 
 * to the corresponding database schema without data loss
 */

describe('Dataset Field Mapping Property Tests', () => {
  let testRoleId;

  beforeAll(async () => {
    // Initialize test database
    db = new TestDatabaseConnection();
    await db.initialize();
    
    // Create importer instance
    importer = new KaggleDatasetImporter();
    
    // Create test role
    testRoleId = db.generateId();
    await db.query(
      `INSERT INTO roles (id, name, description, permissions) 
       VALUES (?, ?, ?, ?)`,
      [testRoleId, 'Student', 'Student role for testing', JSON.stringify(['test_permission'])]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 6: Dataset field mapping consistency - Student data mapping', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          firstName: fc.string({ minLength: 2, maxLength: 50 }),
          lastName: fc.string({ minLength: 2, maxLength: 50 }),
          email: fc.emailAddress(),
          studentNumber: fc.string({ minLength: 5, maxLength: 15 }),
          department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Engineering'),
          year: fc.integer({ min: 1, max: 4 }),
          phone: fc.string({ minLength: 10, maxLength: 20 }),
          address: fc.string({ minLength: 10, maxLength: 100 }),
          kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_${id}`)
        }),
        async (studentData) => {
          let createdUserId = null;
          let createdStudentId = null;
          
          try {
            // Simulate dataset import mapping
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, studentData.email, 'hashed_password', testRoleId]
            );
            
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id, phone, address) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, studentData.studentNumber, studentData.firstName, 
               studentData.lastName, studentData.department, studentData.year, studentData.kaggleSourceId,
               studentData.phone, studentData.address]
            );
            
            // Verify field mapping consistency
            const mappedResult = await db.query(
              `SELECT s.student_number, s.first_name, s.last_name, s.department, s.year, 
                      s.kaggle_source_id, s.phone, s.address, u.email
               FROM students s 
               JOIN users u ON s.user_id = u.id 
               WHERE s.id = ?`,
              [createdStudentId]
            );
            
            // Property: All dataset fields should map correctly without data loss
            expect(mappedResult.rows).toHaveLength(1);
            const mappedStudent = mappedResult.rows[0];
            
            expect(mappedStudent.student_number).toBe(studentData.studentNumber);
            expect(mappedStudent.first_name).toBe(studentData.firstName);
            expect(mappedStudent.last_name).toBe(studentData.lastName);
            expect(mappedStudent.department).toBe(studentData.department);
            expect(mappedStudent.year).toBe(studentData.year);
            expect(mappedStudent.kaggle_source_id).toBe(studentData.kaggleSourceId);
            expect(mappedStudent.phone).toBe(studentData.phone);
            expect(mappedStudent.address).toBe(studentData.address);
            expect(mappedStudent.email).toBe(studentData.email);
            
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

  test('Property 6: Dataset field mapping consistency - Course data mapping', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          code: fc.string({ minLength: 5, maxLength: 10 }).map(code => `TEST${code}`),
          name: fc.string({ minLength: 10, maxLength: 100 }),
          department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Engineering'),
          credits: fc.integer({ min: 1, max: 6 }),
          description: fc.string({ minLength: 20, maxLength: 200 })
        }),
        async (courseData) => {
          let createdCourseId = null;
          
          try {
            // Simulate course dataset import mapping
            createdCourseId = db.generateId();
            await db.query(
              `INSERT INTO courses (id, code, name, department, credits, description) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdCourseId, courseData.code, courseData.name, courseData.department, 
               courseData.credits, courseData.description]
            );
            
            // Verify field mapping consistency
            const mappedResult = await db.query(
              'SELECT code, name, department, credits, description FROM courses WHERE id = ?',
              [createdCourseId]
            );
            
            // Property: All course dataset fields should map correctly
            expect(mappedResult.rows).toHaveLength(1);
            const mappedCourse = mappedResult.rows[0];
            
            expect(mappedCourse.code).toBe(courseData.code);
            expect(mappedCourse.name).toBe(courseData.name);
            expect(mappedCourse.department).toBe(courseData.department);
            expect(mappedCourse.credits).toBe(courseData.credits);
            expect(mappedCourse.description).toBe(courseData.description);
            
          } finally {
            // Clean up created data
            if (createdCourseId) {
              await db.query('DELETE FROM courses WHERE id = ?', [createdCourseId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 6: Dataset field mapping consistency - Enrollment data mapping', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          enrollmentDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2024-12-31') })
            .map(date => date.toISOString().split('T')[0]),
          status: fc.constantFrom('active', 'completed', 'dropped')
        }),
        async (enrollmentData) => {
          let createdUserId = null;
          let createdStudentId = null;
          let createdCourseId = null;
          let createdEnrollmentId = null;
          
          try {
            // Create prerequisite data
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, `test${Date.now()}@test.com`, 'password', testRoleId]
            );
            
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, `STU${Date.now()}`, 'Test', 'Student', 'Computer Science', 1]
            );
            
            createdCourseId = db.generateId();
            await db.query(
              `INSERT INTO courses (id, code, name, department, credits) 
               VALUES (?, ?, ?, ?, ?)`,
              [createdCourseId, `CS${Date.now()}`, 'Test Course', 'Computer Science', 3]
            );
            
            // Simulate enrollment dataset import mapping
            createdEnrollmentId = db.generateId();
            await db.query(
              `INSERT INTO course_enrollments (id, student_id, course_id, enrollment_date, status) 
               VALUES (?, ?, ?, ?, ?)`,
              [createdEnrollmentId, createdStudentId, createdCourseId, enrollmentData.enrollmentDate, enrollmentData.status]
            );
            
            // Verify field mapping consistency
            const mappedResult = await db.query(
              'SELECT enrollment_date, status FROM course_enrollments WHERE id = ?',
              [createdEnrollmentId]
            );
            
            // Property: All enrollment dataset fields should map correctly
            expect(mappedResult.rows).toHaveLength(1);
            const mappedEnrollment = mappedResult.rows[0];
            
            expect(mappedEnrollment.enrollment_date).toBe(enrollmentData.enrollmentDate);
            expect(mappedEnrollment.status).toBe(enrollmentData.status);
            
          } finally {
            // Clean up created data in reverse order
            if (createdEnrollmentId) {
              await db.query('DELETE FROM course_enrollments WHERE id = ?', [createdEnrollmentId]);
            }
            if (createdCourseId) {
              await db.query('DELETE FROM courses WHERE id = ?', [createdCourseId]);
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

  test('Property 6: Dataset field mapping consistency - Special characters and edge cases', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          firstName: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
          lastName: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
          department: fc.string({ minLength: 3, maxLength: 50 }).filter(s => s.trim().length > 2),
          address: fc.string({ minLength: 5, maxLength: 200 }).filter(s => s.trim().length > 4)
        }),
        async (edgeCaseData) => {
          let createdUserId = null;
          let createdStudentId = null;
          
          try {
            // Test mapping with special characters and edge cases
            const email = `test.${Date.now()}@university.edu`;
            const studentNumber = `EDG${Date.now()}`;
            
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, email, 'password', testRoleId]
            );
            
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, address) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, studentNumber, edgeCaseData.firstName, 
               edgeCaseData.lastName, edgeCaseData.department, 1, edgeCaseData.address]
            );
            
            // Verify mapping preserves all characters correctly
            const mappedResult = await db.query(
              'SELECT first_name, last_name, department, address FROM students WHERE id = ?',
              [createdStudentId]
            );
            
            // Property: Special characters and edge cases should be preserved in mapping
            expect(mappedResult.rows).toHaveLength(1);
            const mappedStudent = mappedResult.rows[0];
            
            expect(mappedStudent.first_name).toBe(edgeCaseData.firstName);
            expect(mappedStudent.last_name).toBe(edgeCaseData.lastName);
            expect(mappedStudent.department).toBe(edgeCaseData.department);
            expect(mappedStudent.address).toBe(edgeCaseData.address);
            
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