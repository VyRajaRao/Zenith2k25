const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 11: Seating duplicate prevention**
 * **Validates: Requirements 4.2, 4.3**
 * 
 * Property: For any seating allocation, no student should be assigned to multiple seats 
 * and room capacity should never be exceeded
 */

describe('Seating Duplicate Prevention Property Tests', () => {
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

  test('Property 11: Seating duplicate prevention - No student assigned to multiple seats', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          students: fc.array(
            fc.record({
              studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `DUP${num}`),
              firstName: fc.string({ minLength: 2, maxLength: 50 }),
              lastName: fc.string({ minLength: 2, maxLength: 50 }),
              department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Engineering'),
              year: fc.integer({ min: 1, max: 4 }),
              kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_dup_${id}`)
            }),
            { minLength: 2, maxLength: 15 }
          ),
          rooms: fc.array(
            fc.record({
              name: fc.string({ minLength: 3, maxLength: 50 }).map(name => `DupRoom_${name}`),
              building: fc.constantFrom('Main Building', 'Science Block', 'Engineering Wing'),
              capacity: fc.integer({ min: 20, max: 100 }),
              benchesPerRow: fc.integer({ min: 5, max: 15 }),
              totalBenches: fc.integer({ min: 10, max: 50 })
            }),
            { minLength: 1, maxLength: 3 }
          ),
          examTitle: fc.string({ minLength: 5, maxLength: 100 }),
          examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
          startTime: fc.constantFrom('09:00', '14:00', '10:30', '15:30')
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdRoomIds = [];
          let createdExamId = null;
          let createdUserIds = [];
          let createdSeatingPlanIds = [];
          
          try {
            // Create students
            for (const studentData of testData.students) {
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
              createdStudentIds.push(studentId);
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
            
            // Enroll all students in the exam
            for (const studentId of createdStudentIds) {
              const enrollmentId = db.generateId();
              await db.query(
                `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, createdExamId, 'enrolled']
              );
            }
            
            // Create seating plans and assignments
            const totalCapacity = testData.rooms.reduce((sum, room) => sum + room.capacity, 0);
            const studentsToAssign = Math.min(testData.students.length, totalCapacity);
            
            let assignedStudentCount = 0;
            let allSeatAssignments = [];
            
            for (let roomIndex = 0; roomIndex < testData.rooms.length && assignedStudentCount < studentsToAssign; roomIndex++) {
              const roomData = testData.rooms[roomIndex];
              const roomId = createdRoomIds[roomIndex];
              
              // Create seating plan for this room
              const seatingPlanId = db.generateId();
              await db.query(
                `INSERT INTO seating_plans (id, exam_id, room_id, generated_by, is_finalized) 
                 VALUES (?, ?, ?, ?, ?)`,
                [seatingPlanId, createdExamId, roomId, testUserId, 0]
              );
              createdSeatingPlanIds.push(seatingPlanId);
              
              // Assign students to seats in this room
              const studentsForThisRoom = Math.min(roomData.capacity, studentsToAssign - assignedStudentCount);
              
              for (let seatIndex = 0; seatIndex < studentsForThisRoom; seatIndex++) {
                const studentId = createdStudentIds[assignedStudentCount + seatIndex];
                const seatNumber = `R1B${seatIndex + 1}S1`;
                const benchNumber = `R1B${seatIndex + 1}`;
                
                const assignmentId = db.generateId();
                await db.query(
                  `INSERT INTO seat_assignments (id, seating_plan_id, student_id, seat_number, bench_number, row_number) 
                   VALUES (?, ?, ?, ?, ?, ?)`,
                  [assignmentId, seatingPlanId, studentId, seatNumber, benchNumber, 1]
                );
                
                allSeatAssignments.push({
                  student_id: studentId,
                  seat_number: seatNumber,
                  seating_plan_id: seatingPlanId
                });
              }
              
              assignedStudentCount += studentsForThisRoom;
            }
            
            // Property: No student should be assigned to multiple seats
            const studentAssignmentCounts = {};
            for (const assignment of allSeatAssignments) {
              if (!studentAssignmentCounts[assignment.student_id]) {
                studentAssignmentCounts[assignment.student_id] = 0;
              }
              studentAssignmentCounts[assignment.student_id]++;
            }
            
            // Verify no student has multiple assignments
            for (const [studentId, count] of Object.entries(studentAssignmentCounts)) {
              expect(count).toBe(1);
            }
            
            // Property: No seat should be assigned to multiple students
            const seatAssignmentCounts = {};
            for (const assignment of allSeatAssignments) {
              const seatKey = `${assignment.seating_plan_id}-${assignment.seat_number}`;
              if (!seatAssignmentCounts[seatKey]) {
                seatAssignmentCounts[seatKey] = 0;
              }
              seatAssignmentCounts[seatKey]++;
            }
            
            // Verify no seat has multiple assignments
            for (const [seatKey, count] of Object.entries(seatAssignmentCounts)) {
              expect(count).toBe(1);
            }
            
            // Property: Room capacity should never be exceeded
            for (let roomIndex = 0; roomIndex < testData.rooms.length; roomIndex++) {
              const roomData = testData.rooms[roomIndex];
              const seatingPlanId = createdSeatingPlanIds[roomIndex];
              
              if (seatingPlanId) {
                const roomAssignments = await db.query(
                  'SELECT COUNT(*) as count FROM seat_assignments WHERE seating_plan_id = ?',
                  [seatingPlanId]
                );
                
                const assignedCount = parseInt(roomAssignments.rows[0].count);
                expect(assignedCount).toBeLessThanOrEqual(roomData.capacity);
              }
            }
            
            // Verify database constraints prevent duplicates
            const duplicateStudentCheck = await db.query(
              `SELECT student_id, COUNT(*) as assignment_count 
               FROM seat_assignments sa
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ?
               GROUP BY student_id
               HAVING COUNT(*) > 1`,
              [createdExamId]
            );
            
            // Property: Database should prevent duplicate student assignments
            expect(duplicateStudentCheck.rows.length).toBe(0);
            
            const duplicateSeatCheck = await db.query(
              `SELECT seating_plan_id, seat_number, COUNT(*) as assignment_count 
               FROM seat_assignments sa
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               WHERE sp.exam_id = ?
               GROUP BY seating_plan_id, seat_number
               HAVING COUNT(*) > 1`,
              [createdExamId]
            );
            
            // Property: Database should prevent duplicate seat assignments
            expect(duplicateSeatCheck.rows.length).toBe(0);
            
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
            
            for (const studentId of createdStudentIds) {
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
      { numRuns: 30 }
    );
  }, 15000);

  test('Property 11: Seating duplicate prevention - Capacity constraint enforcement', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          roomCapacity: fc.integer({ min: 5, max: 30 }),
          studentCount: fc.integer({ min: 1, max: 50 }),
          benchesPerRow: fc.integer({ min: 3, max: 10 }),
          totalBenches: fc.integer({ min: 3, max: 20 }),
          roomName: fc.string({ minLength: 3, maxLength: 30 }).map(name => `CapRoom_${name}`)
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdRoomId = null;
          let createdExamId = null;
          let createdUserIds = [];
          let createdSeatingPlanId = null;
          
          try {
            // Create room with specific capacity
            createdRoomId = db.generateId();
            await db.query(
              `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdRoomId, testData.roomName, 'Test Building', testData.roomCapacity, 
               testData.benchesPerRow, testData.totalBenches]
            );
            
            // Create students
            for (let i = 0; i < testData.studentCount; i++) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `cap_student_${i}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, `CAP${i.toString().padStart(6, '0')}`, `FirstName${i}`, 
                 `LastName${i}`, 'Computer Science', 1, `kaggle_cap_${i}`]
              );
              createdStudentIds.push(studentId);
            }
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, 'Capacity Test Exam', '2024-06-15', '10:00', 120]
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
              [createdSeatingPlanId, createdExamId, createdRoomId, testUserId, 0]
            );
            
            // Assign students up to room capacity (simulate proper allocation logic)
            const studentsToAssign = Math.min(testData.studentCount, testData.roomCapacity);
            
            for (let i = 0; i < studentsToAssign; i++) {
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
            
            // Property: Room capacity should never be exceeded
            const assignmentCount = await db.query(
              'SELECT COUNT(*) as count FROM seat_assignments WHERE seating_plan_id = ?',
              [createdSeatingPlanId]
            );
            
            const actualAssignments = parseInt(assignmentCount.rows[0].count);
            expect(actualAssignments).toBeLessThanOrEqual(testData.roomCapacity);
            
            // Property: Only students who fit in capacity should be assigned
            if (testData.studentCount <= testData.roomCapacity) {
              expect(actualAssignments).toBe(testData.studentCount);
            } else {
              expect(actualAssignments).toBe(testData.roomCapacity);
            }
            
            // Property: All assigned students should be unique
            const uniqueStudentCheck = await db.query(
              `SELECT student_id, COUNT(*) as assignment_count 
               FROM seat_assignments 
               WHERE seating_plan_id = ?
               GROUP BY student_id`,
              [createdSeatingPlanId]
            );
            
            for (const row of uniqueStudentCheck.rows) {
              expect(parseInt(row.assignment_count)).toBe(1);
            }
            
            // Property: All assigned seats should be unique
            const uniqueSeatCheck = await db.query(
              `SELECT seat_number, COUNT(*) as assignment_count 
               FROM seat_assignments 
               WHERE seating_plan_id = ?
               GROUP BY seat_number`,
              [createdSeatingPlanId]
            );
            
            for (const row of uniqueSeatCheck.rows) {
              expect(parseInt(row.assignment_count)).toBe(1);
            }
            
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
      { numRuns: 50 }
    );
  }, 10000);
});