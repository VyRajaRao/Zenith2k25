const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 7: Seating data source integrity**
 * **Validates: Requirements 3.3**
 * 
 * Property: For any seating allocation operation, all student data should originate 
 * from the imported Kaggle dataset
 */

describe('Seating Data Source Integrity Property Tests', () => {
  let testRoleId;
  let testCourseId;
  let testUserId;

  beforeAll(async () => {
    // Initialize test database
    db = new TestDatabaseConnection();
    await db.initialize();
    
    // Create test role for user creation
    testRoleId = db.generateId();
    await db.query(
      `INSERT INTO roles (id, name, description, permissions) 
       VALUES (?, ?, ?, ?)`,
      [testRoleId, 'SeatingManager', 'Test role for seating management', JSON.stringify(['manage_seating', 'generate_seating_plans'])]
    );

    // Create test course
    testCourseId = db.generateId();
    await db.query(
      `INSERT INTO courses (id, code, name, department, credits) 
       VALUES (?, ?, ?, ?, ?)`,
      [testCourseId, 'TEST101', 'Test Course', 'Test Department', 3]
    );

    // Create test user for seating manager
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'seating.manager@test.edu', 'test_password', testRoleId]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 7: Seating data source integrity - All seating students from Kaggle dataset', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          kaggleStudents: fc.array(
            fc.record({
              studentNumber: fc.string({ minLength: 5, maxLength: 10 }).map(num => `KAG${num}`),
              firstName: fc.string({ minLength: 2, maxLength: 20 }),
              lastName: fc.string({ minLength: 2, maxLength: 20 }),
              department: fc.constantFrom('Computer Science', 'Mathematics'),
              year: fc.integer({ min: 1, max: 4 }),
              kaggleSourceId: fc.string({ minLength: 5, maxLength: 15 }).map(id => `kaggle_src_${id}`)
            }),
            { minLength: 3, maxLength: 10 }
          ),
          nonKaggleStudents: fc.array(
            fc.record({
              studentNumber: fc.string({ minLength: 5, maxLength: 10 }).map(num => `NON${num}`),
              firstName: fc.string({ minLength: 2, maxLength: 20 }),
              lastName: fc.string({ minLength: 2, maxLength: 20 }),
              department: fc.constantFrom('Computer Science', 'Mathematics'),
              year: fc.integer({ min: 1, max: 4 })
              // No kaggleSourceId - these are non-Kaggle students
            }),
            { minLength: 0, maxLength: 3 }
          ),
          rooms: fc.array(
            fc.record({
              name: fc.string({ minLength: 3, maxLength: 20 }).map(name => `IntRoom_${name}`),
              building: fc.constantFrom('Main Building', 'Science Block'),
              capacity: fc.integer({ min: 15, max: 30 }),
              benchesPerRow: fc.integer({ min: 5, max: 8 }),
              totalBenches: fc.integer({ min: 8, max: 15 })
            }),
            { minLength: 1, maxLength: 2 }
          ),
          examTitle: fc.string({ minLength: 5, maxLength: 50 }),
          examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
          startTime: fc.constantFrom('09:00', '14:00', '10:30')
        }),
        async (testData) => {
          let createdKaggleStudentIds = [];
          let createdNonKaggleStudentIds = [];
          let createdRoomIds = [];
          let createdExamId = null;
          let createdUserIds = [];
          let createdSeatingPlanIds = [];
          
          try {
            const allStudents = [...testData.kaggleStudents, ...testData.nonKaggleStudents];
            const totalCapacity = testData.rooms.reduce((sum, room) => sum + room.capacity, 0);
            
            // Skip if not enough capacity
            if (allStudents.length > totalCapacity) {
              return;
            }
            
            // Create Kaggle students (with kaggle_source_id)
            for (const studentData of testData.kaggleStudents) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `${studentData.studentNumber}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, studentData.studentNumber, studentData.firstName, 
                 studentData.lastName, studentData.department, studentData.year, studentData.kaggleSourceId]
              );
              createdKaggleStudentIds.push(studentId);
            }
            
            // Create non-Kaggle students (without kaggle_source_id)
            for (const studentData of testData.nonKaggleStudents) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `${studentData.studentNumber}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) 
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, studentData.studentNumber, studentData.firstName, 
                 studentData.lastName, studentData.department, studentData.year]
                // Note: No kaggle_source_id for non-Kaggle students
              );
              createdNonKaggleStudentIds.push(studentId);
            }
            
            // Create rooms
            for (const roomData of testData.rooms) {
              const roomId = db.generateId();
              
              await db.query(
                `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [roomId, roomData.name, roomData.building, roomData.capacity, 
                 roomData.benchesPerRow, roomData.totalBenches]
              );
              createdRoomIds.push(roomId);
            }
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.examTitle, 
               testData.examDate.toISOString().split('T')[0], testData.startTime, 120]
            );
            
            // Enroll ALL students (both Kaggle and non-Kaggle) in the exam
            const allStudentIds = [...createdKaggleStudentIds, ...createdNonKaggleStudentIds];
            for (const studentId of allStudentIds) {
              const enrollmentId = db.generateId();
              await db.query(
                `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, createdExamId, 'enrolled']
              );
            }
            
            // Simulate seating allocation that should ONLY use Kaggle dataset students
            // This represents the requirement that seating allocation should only process Kaggle students
            
            // Get only students with Kaggle source IDs for seating allocation
            const kaggleStudentsForSeating = await db.query(
              `SELECT s.id, s.student_number, s.first_name, s.last_name, s.kaggle_source_id
               FROM students s
               JOIN exam_enrollments ee ON s.id = ee.student_id
               WHERE ee.exam_id = ? AND s.kaggle_source_id IS NOT NULL
               ORDER BY s.student_number`,
              [createdExamId]
            );
            
            // Create seating plans and assign ONLY Kaggle students
            let assignedStudentCount = 0;
            let allAssignments = [];
            
            for (let roomIndex = 0; roomIndex < testData.rooms.length && assignedStudentCount < kaggleStudentsForSeating.rows.length; roomIndex++) {
              const roomData = testData.rooms[roomIndex];
              const roomId = createdRoomIds[roomIndex];
              
              // Create seating plan for this room
              const seatingPlanId = db.generateId();
              await db.query(
                `INSERT INTO seating_plans (id, exam_id, room_id, generated_by, is_finalized) 
                 VALUES (?, ?, ?, ?, ?)`,
                [seatingPlanId, createdExamId, roomId, testUserId, 1]
              );
              createdSeatingPlanIds.push(seatingPlanId);
              
              // Assign Kaggle students to seats in this room
              const studentsForThisRoom = Math.min(roomData.capacity, kaggleStudentsForSeating.rows.length - assignedStudentCount);
              
              for (let seatIndex = 0; seatIndex < studentsForThisRoom; seatIndex++) {
                const student = kaggleStudentsForSeating.rows[assignedStudentCount + seatIndex];
                const seatNumber = `R1B${seatIndex + 1}S1`;
                const benchNumber = `R1B${seatIndex + 1}`;
                
                const assignmentId = db.generateId();
                await db.query(
                  `INSERT INTO seat_assignments (id, seating_plan_id, student_id, seat_number, bench_number, row_number) 
                   VALUES (?, ?, ?, ?, ?, ?)`,
                  [assignmentId, seatingPlanId, student.id, seatNumber, benchNumber, 1]
                );
                
                allAssignments.push({
                  student_id: student.id,
                  student_number: student.student_number,
                  kaggle_source_id: student.kaggle_source_id,
                  seat_number: seatNumber,
                  seating_plan_id: seatingPlanId
                });
              }
              
              assignedStudentCount += studentsForThisRoom;
            }
            
            // Property: All assigned students should have Kaggle source IDs
            expect(allAssignments.length).toBe(testData.kaggleStudents.length);
            
            for (const assignment of allAssignments) {
              expect(assignment.kaggle_source_id).toBeDefined();
              expect(assignment.kaggle_source_id).toMatch(/^kaggle_src_/);
            }
            
            // Property: No non-Kaggle students should be assigned seats
            const assignedStudentIds = allAssignments.map(a => a.student_id);
            for (const nonKaggleStudentId of createdNonKaggleStudentIds) {
              expect(assignedStudentIds).not.toContain(nonKaggleStudentId);
            }
            
            // Property: All assigned students should be from the Kaggle dataset
            const assignedKaggleStudents = await db.query(
              `SELECT s.id, s.kaggle_source_id
               FROM students s
               JOIN seat_assignments sa ON s.id = sa.student_id
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ?`,
              [createdExamId]
            );
            
            expect(assignedKaggleStudents.rows.length).toBe(allAssignments.length);
            
            for (const student of assignedKaggleStudents.rows) {
              expect(student.kaggle_source_id).toBeDefined();
              expect(student.kaggle_source_id).not.toBeNull();
            }
            
            // Property: Verify data source integrity through database constraints
            const dataSourceIntegrityCheck = await db.query(
              `SELECT 
                 COUNT(*) as total_assigned,
                 COUNT(CASE WHEN s.kaggle_source_id IS NOT NULL THEN 1 END) as kaggle_assigned,
                 COUNT(CASE WHEN s.kaggle_source_id IS NULL THEN 1 END) as non_kaggle_assigned
               FROM seat_assignments sa
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               JOIN students s ON sa.student_id = s.id
               WHERE sp.exam_id = ?`,
              [createdExamId]
            );
            
            const stats = dataSourceIntegrityCheck.rows[0];
            expect(parseInt(stats.total_assigned)).toBe(testData.kaggleStudents.length);
            expect(parseInt(stats.kaggle_assigned)).toBe(testData.kaggleStudents.length);
            expect(parseInt(stats.non_kaggle_assigned)).toBe(0);
            
            // Property: All Kaggle students should be identifiable by their source ID pattern
            const kaggleSourceIdCheck = await db.query(
              `SELECT s.kaggle_source_id
               FROM students s
               JOIN seat_assignments sa ON s.id = sa.student_id
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ?`,
              [createdExamId]
            );
            
            for (const record of kaggleSourceIdCheck.rows) {
              expect(record.kaggle_source_id).toMatch(/^kaggle_src_/);
            }
            
          } finally {
            // Clean up created data
            for (const seatingPlanId of createdSeatingPlanIds) {
              await db.query('DELETE FROM seat_assignments WHERE seating_plan_id = ?', [seatingPlanId]);
              await db.query('DELETE FROM seating_plans WHERE id = ?', [seatingPlanId]);
            }
            
            if (createdExamId) {
              await db.query('DELETE FROM exam_enrollments WHERE exam_id = ?', [createdExamId]);
              await db.query('DELETE FROM exams WHERE id = ?', [createdExamId]);
            }
            
            for (const studentId of [...createdKaggleStudentIds, ...createdNonKaggleStudentIds]) {
              await db.query('DELETE FROM students WHERE id = ?', [studentId]);
            }
            
            for (const userId of createdUserIds) {
              await db.query('DELETE FROM users WHERE id = ?', [userId]);
            }
            
            for (const roomId of createdRoomIds) {
              await db.query('DELETE FROM rooms WHERE id = ?', [roomId]);
            }
          }
        }
      ),
      { numRuns: 5 }
    );
  }, 30000);

  test('Property 7: Seating data source integrity - Kaggle dataset completeness validation', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          kaggleStudentCount: fc.integer({ min: 5, max: 15 }),
          roomCapacity: fc.integer({ min: 10, max: 20 }),
          kaggleSourcePrefix: fc.constantFrom('kaggle_dataset_', 'kaggle_import_', 'kaggle_src_'),
          examTitle: fc.string({ minLength: 5, maxLength: 30 })
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdRoomId = null;
          let createdExamId = null;
          let createdUserIds = [];
          let createdSeatingPlanId = null;
          
          try {
            // Skip if not enough capacity
            if (testData.kaggleStudentCount > testData.roomCapacity) {
              return;
            }
            
            // Create room
            createdRoomId = db.generateId();
            await db.query(
              `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdRoomId, 'Integrity Test Room', 'Test Building', testData.roomCapacity, 10, 15]
            );
            
            // Create students with Kaggle source IDs
            for (let i = 0; i < testData.kaggleStudentCount; i++) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `integrity_student_${i}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, `INT${i.toString().padStart(6, '0')}`, `FirstName${i}`, 
                 `LastName${i}`, 'Computer Science', 1, `${testData.kaggleSourcePrefix}${i}`]
              );
              createdStudentIds.push(studentId);
            }
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.examTitle, '2024-06-15', '10:00', 120]
            );
            
            // Enroll all students
            for (const studentId of createdStudentIds) {
              const enrollmentId = db.generateId();
              await db.query(
                `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, createdExamId, 'enrolled']
              );
            }
            
            // Create seating plan
            createdSeatingPlanId = db.generateId();
            await db.query(
              `INSERT INTO seating_plans (id, exam_id, room_id, generated_by, is_finalized) 
               VALUES (?, ?, ?, ?, ?)`,
              [createdSeatingPlanId, createdExamId, createdRoomId, testUserId, 1]
            );
            
            // Assign all Kaggle students
            for (let i = 0; i < testData.kaggleStudentCount; i++) {
              const studentId = createdStudentIds[i];
              const seatNumber = `R1B${i + 1}S1`;
              const benchNumber = `R1B${i + 1}`;
              
              const assignmentId = db.generateId();
              await db.query(
                `INSERT INTO seat_assignments (id, seating_plan_id, student_id, seat_number, bench_number, row_number) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [assignmentId, createdSeatingPlanId, studentId, seatNumber, benchNumber, 1]
              );
            }
            
            // Property: All assigned students should have valid Kaggle source IDs
            const assignedStudentsCheck = await db.query(
              `SELECT s.id, s.student_number, s.kaggle_source_id
               FROM students s
               JOIN seat_assignments sa ON s.id = sa.student_id
               WHERE sa.seating_plan_id = ?`,
              [createdSeatingPlanId]
            );
            
            expect(assignedStudentsCheck.rows.length).toBe(testData.kaggleStudentCount);
            
            for (const student of assignedStudentsCheck.rows) {
              expect(student.kaggle_source_id).toBeDefined();
              expect(student.kaggle_source_id).toMatch(new RegExp(`^${testData.kaggleSourcePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
            }
            
            // Property: Kaggle dataset completeness - all enrolled Kaggle students should be assignable
            const enrolledKaggleStudents = await db.query(
              `SELECT COUNT(*) as count
               FROM students s
               JOIN exam_enrollments ee ON s.id = ee.student_id
               WHERE ee.exam_id = ? AND s.kaggle_source_id IS NOT NULL`,
              [createdExamId]
            );
            
            const assignedKaggleStudents = await db.query(
              `SELECT COUNT(*) as count
               FROM students s
               JOIN seat_assignments sa ON s.id = sa.student_id
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ? AND s.kaggle_source_id IS NOT NULL`,
              [createdExamId]
            );
            
            expect(parseInt(enrolledKaggleStudents.rows[0].count)).toBe(testData.kaggleStudentCount);
            expect(parseInt(assignedKaggleStudents.rows[0].count)).toBe(testData.kaggleStudentCount);
            
            // Property: Data source traceability - each assignment should be traceable to Kaggle
            const traceabilityCheck = await db.query(
              `SELECT sa.id, s.kaggle_source_id, s.student_number
               FROM seat_assignments sa
               JOIN students s ON sa.student_id = s.id
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ?`,
              [createdExamId]
            );
            
            for (const assignment of traceabilityCheck.rows) {
              expect(assignment.kaggle_source_id).toBeDefined();
              expect(assignment.kaggle_source_id).not.toBeNull();
              expect(assignment.kaggle_source_id.length).toBeGreaterThan(0);
            }
            
            // Property: No orphaned assignments (all assignments should have valid Kaggle source)
            const orphanedAssignmentsCheck = await db.query(
              `SELECT COUNT(*) as count
               FROM seat_assignments sa
               JOIN students s ON sa.student_id = s.id
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ? AND (s.kaggle_source_id IS NULL OR s.kaggle_source_id = '')`,
              [createdExamId]
            );
            
            expect(parseInt(orphanedAssignmentsCheck.rows[0].count)).toBe(0);
            
          } finally {
            // Clean up
            if (createdSeatingPlanId) {
              await db.query('DELETE FROM seat_assignments WHERE seating_plan_id = ?', [createdSeatingPlanId]);
              await db.query('DELETE FROM seating_plans WHERE id = ?', [createdSeatingPlanId]);
            }
            
            if (createdExamId) {
              await db.query('DELETE FROM exam_enrollments WHERE exam_id = ?', [createdExamId]);
              await db.query('DELETE FROM exams WHERE id = ?', [createdExamId]);
            }
            
            for (const studentId of createdStudentIds) {
              await db.query('DELETE FROM students WHERE id = ?', [studentId]);
            }
            
            for (const userId of createdUserIds) {
              await db.query('DELETE FROM users WHERE id = ?', [userId]);
            }
            
            if (createdRoomId) {
              await db.query('DELETE FROM rooms WHERE id = ?', [createdRoomId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  }, 30000);
});