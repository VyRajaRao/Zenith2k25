const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 5: Database operation persistence**
 * **Validates: Requirements 2.4**
 * 
 * Property: For any system operation that modifies data, the changes should be 
 * immediately persisted to the PostgreSQL database with no temporary storage
 */

describe('Database Persistence Property Tests', () => {
  let testRoleId;
  let testCourseId;
  let testUserId;
  let testStudentId;

  beforeAll(async () => {
    // Initialize test database
    db = new TestDatabaseConnection();
    await db.initialize();
    // Create test role for user creation
    testRoleId = db.generateId();
    await db.query(
      `INSERT INTO roles (id, name, description, permissions) 
       VALUES (?, ?, ?, ?)`,
      [testRoleId, 'TestRole', 'Test role for property testing', JSON.stringify(['test_permission'])]
    );

    // Create test course for various tests
    testCourseId = db.generateId();
    await db.query(
      `INSERT INTO courses (id, code, name, department, credits) 
       VALUES (?, ?, ?, ?, ?)`,
      [testCourseId, 'TEST101', 'Test Course', 'Test Department', 3]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 5: Database operation persistence - User creation and retrieval', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress().map(email => `test_${Date.now()}_${email}`),
          password: fc.string({ minLength: 8, maxLength: 50 }),
          isActive: fc.boolean()
        }),
        async (userData) => {
          let createdUserId = null;
          
          try {
            // Create user - this should persist to database immediately
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id, is_active) 
               VALUES (?, ?, ?, ?, ?)`,
              [createdUserId, userData.email, userData.password, testRoleId, userData.isActive ? 1 : 0]
            );
            
            // Immediately query the database to verify persistence
            const selectResult = await db.query(
              'SELECT email, is_active, role_id FROM users WHERE id = ?',
              [createdUserId]
            );
            
            // Property: Data should be immediately available after insert
            expect(selectResult.rows).toHaveLength(1);
            expect(selectResult.rows[0].email).toBe(userData.email);
            expect(selectResult.rows[0].is_active).toBe(userData.isActive ? 1 : 0);
            expect(selectResult.rows[0].role_id).toBe(testRoleId);
            
            // Update operation should also persist immediately
            const newActiveStatus = userData.isActive ? 0 : 1;
            await db.query(
              'UPDATE users SET is_active = ? WHERE id = ?',
              [newActiveStatus, createdUserId]
            );
            
            // Verify update persistence
            const updatedResult = await db.query(
              'SELECT is_active FROM users WHERE id = ?',
              [createdUserId]
            );
            
            expect(updatedResult.rows[0].is_active).toBe(newActiveStatus);
            
          } finally {
            // Clean up created user
            if (createdUserId) {
              await db.query('DELETE FROM users WHERE id = ?', [createdUserId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 5: Database operation persistence - Student profile creation and updates', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress().map(email => `test_student_${Date.now()}_${email}`),
          studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `TEST${num}`),
          firstName: fc.string({ minLength: 2, maxLength: 50 }),
          lastName: fc.string({ minLength: 2, maxLength: 50 }),
          department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Engineering'),
          year: fc.integer({ min: 1, max: 4 }),
          kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `test_${id}`)
        }),
        async (studentData) => {
          let createdUserId = null;
          let createdStudentId = null;
          
          try {
            // Create user first
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, studentData.email, 'test_password', testRoleId]
            );
            
            // Create student profile - should persist immediately
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, studentData.studentNumber, studentData.firstName, 
               studentData.lastName, studentData.department, studentData.year, studentData.kaggleSourceId]
            );
            
            // Immediately verify persistence
            const selectResult = await db.query(
              `SELECT s.student_number, s.first_name, s.last_name, s.department, s.year, s.kaggle_source_id, u.email
               FROM students s 
               JOIN users u ON s.user_id = u.id 
               WHERE s.id = ?`,
              [createdStudentId]
            );
            
            // Property: All student data should be immediately available
            expect(selectResult.rows).toHaveLength(1);
            const retrievedStudent = selectResult.rows[0];
            expect(retrievedStudent.student_number).toBe(studentData.studentNumber);
            expect(retrievedStudent.first_name).toBe(studentData.firstName);
            expect(retrievedStudent.last_name).toBe(studentData.lastName);
            expect(retrievedStudent.department).toBe(studentData.department);
            expect(retrievedStudent.year).toBe(studentData.year);
            expect(retrievedStudent.kaggle_source_id).toBe(studentData.kaggleSourceId);
            expect(retrievedStudent.email).toBe(studentData.email);
            
            // Test update persistence
            const newYear = studentData.year === 4 ? 3 : studentData.year + 1;
            await db.query(
              'UPDATE students SET year = ? WHERE id = ?',
              [newYear, createdStudentId]
            );
            
            // Verify update persistence
            const updatedResult = await db.query(
              'SELECT year FROM students WHERE id = ?',
              [createdStudentId]
            );
            
            expect(updatedResult.rows[0].year).toBe(newYear);
            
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

  test('Property 5: Database operation persistence - Course enrollment transactions', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress().map(email => `test_enroll_${Date.now()}_${email}`),
          studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `ENROLL${num}`),
          firstName: fc.string({ minLength: 2, maxLength: 50 }),
          lastName: fc.string({ minLength: 2, maxLength: 50 }),
          department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
          year: fc.integer({ min: 1, max: 4 }),
          enrollmentStatus: fc.constantFrom('active', 'dropped', 'completed')
        }),
        async (enrollmentData) => {
          let createdUserId = null;
          let createdStudentId = null;
          let enrollmentId = null;
          
          try {
            // Create user and student in transaction
            const result = await db.transaction(async (client) => {
              const userId = db.generateId();
              await client.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, enrollmentData.email, 'test_password', testRoleId]
              );
              
              const studentId = db.generateId();
              await client.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, enrollmentData.studentNumber, enrollmentData.firstName, 
                 enrollmentData.lastName, enrollmentData.department, enrollmentData.year]
              );
              
              const enrollmentId = db.generateId();
              await client.query(
                `INSERT INTO course_enrollments (id, student_id, course_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, testCourseId, enrollmentData.enrollmentStatus]
              );
              
              return {
                userId,
                studentId,
                enrollmentId
              };
            });
            
            createdUserId = result.userId;
            createdStudentId = result.studentId;
            enrollmentId = result.enrollmentId;
            
            // Immediately verify all data persisted correctly
            const verificationResult = await db.query(
              `SELECT u.email, s.student_number, s.first_name, s.last_name, 
                      s.department, s.year, ce.status, c.code
               FROM users u
               JOIN students s ON u.id = s.user_id
               JOIN course_enrollments ce ON s.id = ce.student_id
               JOIN courses c ON ce.course_id = c.id
               WHERE ce.id = ?`,
              [enrollmentId]
            );
            
            // Property: All related data should be immediately available after transaction
            expect(verificationResult.rows).toHaveLength(1);
            const data = verificationResult.rows[0];
            expect(data.email).toBe(enrollmentData.email);
            expect(data.student_number).toBe(enrollmentData.studentNumber);
            expect(data.first_name).toBe(enrollmentData.firstName);
            expect(data.last_name).toBe(enrollmentData.lastName);
            expect(data.department).toBe(enrollmentData.department);
            expect(data.year).toBe(enrollmentData.year);
            expect(data.status).toBe(enrollmentData.enrollmentStatus);
            expect(data.code).toBe('TEST101');
            
          } finally {
            // Clean up created data
            if (enrollmentId) {
              await db.query('DELETE FROM course_enrollments WHERE id = ?', [enrollmentId]);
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

  test('Property 5: Database operation persistence - Data modification persistence', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          name: fc.string({ minLength: 3, maxLength: 100 }).map(name => `Test Room ${name}`),
          building: fc.string({ minLength: 3, maxLength: 50 }),
          capacity: fc.integer({ min: 10, max: 200 }),
          benchesPerRow: fc.integer({ min: 5, max: 20 }),
          totalBenches: fc.integer({ min: 5, max: 100 })
        }),
        async (roomData) => {
          let createdRoomId = null;
          
          try {
            // Create room - data should persist immediately
            createdRoomId = db.generateId();
            await db.query(
              `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdRoomId, roomData.name, roomData.building, roomData.capacity, 
               roomData.benchesPerRow, roomData.totalBenches]
            );
            
            // Immediately verify data persistence
            const createResult = await db.query(
              'SELECT name, building, capacity, benches_per_row, total_benches FROM rooms WHERE id = ?',
              [createdRoomId]
            );
            
            // Property: All inserted data should be immediately available
            expect(createResult.rows).toHaveLength(1);
            const insertedRoom = createResult.rows[0];
            expect(insertedRoom.name).toBe(roomData.name);
            expect(insertedRoom.building).toBe(roomData.building);
            expect(insertedRoom.capacity).toBe(roomData.capacity);
            expect(insertedRoom.benches_per_row).toBe(roomData.benchesPerRow);
            expect(insertedRoom.total_benches).toBe(roomData.totalBenches);
            
            // Update data - changes should persist immediately
            const newCapacity = roomData.capacity + 10;
            const newBuilding = roomData.building + ' Updated';
            await db.query(
              'UPDATE rooms SET capacity = ?, building = ? WHERE id = ?',
              [newCapacity, newBuilding, createdRoomId]
            );
            
            // Verify update persistence
            const updateResult = await db.query(
              'SELECT capacity, building FROM rooms WHERE id = ?',
              [createdRoomId]
            );
            
            // Property: All updated data should be immediately available
            expect(updateResult.rows).toHaveLength(1);
            expect(updateResult.rows[0].capacity).toBe(newCapacity);
            expect(updateResult.rows[0].building).toBe(newBuilding);
            
          } finally {
            // Clean up created room
            if (createdRoomId) {
              await db.query('DELETE FROM rooms WHERE id = ?', [createdRoomId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});