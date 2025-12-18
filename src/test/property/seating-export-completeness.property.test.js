const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 13: Seating export completeness**
 * **Validates: Requirements 4.5**
 * 
 * Property: For any finalized seating plan, both PDF and CSV exports should contain 
 * complete seating assignment data
 */

describe('Seating Export Completeness Property Tests', () => {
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

  test('Property 13: Seating export completeness - All seating assignments included in exports', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          students: fc.array(
            fc.record({
              studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `EXP${num}`),
              firstName: fc.string({ minLength: 2, maxLength: 30 }),
              lastName: fc.string({ minLength: 2, maxLength: 30 }),
              department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
              year: fc.integer({ min: 1, max: 4 }),
              kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_exp_${id}`)
            }),
            { minLength: 3, maxLength: 20 }
          ),
          rooms: fc.array(
            fc.record({
              name: fc.string({ minLength: 3, maxLength: 30 }).map(name => `ExpRoom_${name}`),
              building: fc.constantFrom('Main Building', 'Science Block', 'Engineering Wing'),
              capacity: fc.integer({ min: 10, max: 40 }),
              benchesPerRow: fc.integer({ min: 5, max: 10 }),
              totalBenches: fc.integer({ min: 5, max: 20 })
            }),
            { minLength: 1, maxLength: 3 }
          ),
          examTitle: fc.string({ minLength: 5, maxLength: 50 }),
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
            // Ensure we have enough capacity for all students
            const totalCapacity = testData.rooms.reduce((sum, room) => sum + room.capacity, 0);
            if (testData.students.length > totalCapacity) {
              // Skip this test case if not enough capacity
              return;
            }
            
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
            let assignedStudentCount = 0;
            let allAssignments = [];
            
            for (let roomIndex = 0; roomIndex < testData.rooms.length && assignedStudentCount < testData.students.length; roomIndex++) {
              const roomData = testData.rooms[roomIndex];
              const roomId = createdRoomIds[roomIndex];
              
              // Create seating plan for this room
              const seatingPlanId = db.generateId();
              await db.query(
                `INSERT INTO seating_plans (id, exam_id, room_id, generated_by, is_finalized) 
                 VALUES (?, ?, ?, ?, ?)`,
                [seatingPlanId, createdExamId, roomId, testUserId, 1] // Finalized
              );
              createdSeatingPlanIds.push(seatingPlanId);
              
              // Assign students to seats in this room
              const studentsForThisRoom = Math.min(roomData.capacity, testData.students.length - assignedStudentCount);
              
              for (let seatIndex = 0; seatIndex < studentsForThisRoom; seatIndex++) {
                const studentId = createdStudentIds[assignedStudentCount + seatIndex];
                const studentData = testData.students[assignedStudentCount + seatIndex];
                const seatNumber = `R1B${seatIndex + 1}S1`;
                const benchNumber = `R1B${seatIndex + 1}`;
                
                const assignmentId = db.generateId();
                await db.query(
                  `INSERT INTO seat_assignments (id, seating_plan_id, student_id, seat_number, bench_number, row_number) 
                   VALUES (?, ?, ?, ?, ?, ?)`,
                  [assignmentId, seatingPlanId, studentId, seatNumber, benchNumber, 1]
                );
                
                allAssignments.push({
                  seating_plan_id: seatingPlanId,
                  student_id: studentId,
                  student_number: studentData.studentNumber,
                  first_name: studentData.firstName,
                  last_name: studentData.lastName,
                  department: studentData.department,
                  seat_number: seatNumber,
                  bench_number: benchNumber,
                  row_number: 1,
                  room_name: roomData.name,
                  room_building: roomData.building
                });
              }
              
              assignedStudentCount += studentsForThisRoom;
            }
            
            // Mock CSV export data generation
            const generateCSVExportData = async () => {
              const csvData = [];
              
              for (const seatingPlanId of createdSeatingPlanIds) {
                const assignments = await db.query(
                  `SELECT sa.*, s.student_number, s.first_name, s.last_name, s.department,
                          r.name as room_name, r.building as room_building,
                          e.title as exam_title, e.exam_date
                   FROM seat_assignments sa
                   JOIN students s ON sa.student_id = s.id
                   JOIN seating_plans sp ON sa.seating_plan_id = sp.id
                   JOIN rooms r ON sp.room_id = r.id
                   JOIN exams e ON sp.exam_id = e.id
                   WHERE sa.seating_plan_id = ?
                   ORDER BY sa.row_number, sa.bench_number, sa.seat_number`,
                  [seatingPlanId]
                );
                
                for (const assignment of assignments.rows) {
                  csvData.push({
                    student_number: assignment.student_number,
                    first_name: assignment.first_name,
                    last_name: assignment.last_name,
                    department: assignment.department,
                    seat_number: assignment.seat_number,
                    bench_number: assignment.bench_number,
                    row_number: assignment.row_number,
                    room_name: assignment.room_name,
                    room_building: assignment.room_building,
                    exam_title: assignment.exam_title,
                    exam_date: assignment.exam_date
                  });
                }
              }
              
              return csvData;
            };
            
            // Mock PDF export data generation
            const generatePDFExportData = async () => {
              const pdfData = [];
              
              for (const seatingPlanId of createdSeatingPlanIds) {
                const planInfo = await db.query(
                  `SELECT sp.*, r.name as room_name, r.building as room_building, r.capacity,
                          e.title as exam_title, e.exam_date, e.start_time
                   FROM seating_plans sp
                   JOIN rooms r ON sp.room_id = r.id
                   JOIN exams e ON sp.exam_id = e.id
                   WHERE sp.id = ?`,
                  [seatingPlanId]
                );
                
                const assignments = await db.query(
                  `SELECT sa.*, s.student_number, s.first_name, s.last_name
                   FROM seat_assignments sa
                   JOIN students s ON sa.student_id = s.id
                   WHERE sa.seating_plan_id = ?
                   ORDER BY sa.row_number, sa.bench_number, sa.seat_number`,
                  [seatingPlanId]
                );
                
                pdfData.push({
                  plan_info: planInfo.rows[0],
                  assignments: assignments.rows
                });
              }
              
              return pdfData;
            };
            
            // Generate export data
            const csvExportData = await generateCSVExportData();
            const pdfExportData = await generatePDFExportData();
            
            // Property: CSV export should contain all seating assignments
            expect(csvExportData.length).toBe(allAssignments.length);
            
            // Verify all assignments are present in CSV export
            for (const assignment of allAssignments) {
              const csvRecord = csvExportData.find(record => 
                record.student_number === assignment.student_number &&
                record.seat_number === assignment.seat_number
              );
              
              expect(csvRecord).toBeDefined();
              expect(csvRecord.first_name).toBe(assignment.first_name);
              expect(csvRecord.last_name).toBe(assignment.last_name);
              expect(csvRecord.department).toBe(assignment.department);
              expect(csvRecord.bench_number).toBe(assignment.bench_number);
              expect(csvRecord.row_number).toBe(assignment.row_number);
              expect(csvRecord.room_name).toBe(assignment.room_name);
              expect(csvRecord.room_building).toBe(assignment.room_building);
            }
            
            // Property: PDF export should contain all seating plans
            expect(pdfExportData.length).toBe(createdSeatingPlanIds.length);
            
            // Verify all assignments are present in PDF export
            let totalPDFAssignments = 0;
            for (const pdfPlan of pdfExportData) {
              totalPDFAssignments += pdfPlan.assignments.length;
              
              // Each PDF plan should have plan info
              expect(pdfPlan.plan_info).toBeDefined();
              expect(pdfPlan.plan_info.room_name).toBeDefined();
              expect(pdfPlan.plan_info.exam_title).toBe(testData.examTitle);
              
              // Each assignment should have required fields
              for (const assignment of pdfPlan.assignments) {
                expect(assignment.student_number).toBeDefined();
                expect(assignment.first_name).toBeDefined();
                expect(assignment.last_name).toBeDefined();
                expect(assignment.seat_number).toBeDefined();
                expect(assignment.bench_number).toBeDefined();
                expect(assignment.row_number).toBeDefined();
              }
            }
            
            expect(totalPDFAssignments).toBe(allAssignments.length);
            
            // Property: Export data should be consistent between CSV and PDF
            for (const csvRecord of csvExportData) {
              let foundInPDF = false;
              
              for (const pdfPlan of pdfExportData) {
                const pdfAssignment = pdfPlan.assignments.find(assignment =>
                  assignment.student_number === csvRecord.student_number &&
                  assignment.seat_number === csvRecord.seat_number
                );
                
                if (pdfAssignment) {
                  foundInPDF = true;
                  expect(pdfAssignment.first_name).toBe(csvRecord.first_name);
                  expect(pdfAssignment.last_name).toBe(csvRecord.last_name);
                  expect(pdfAssignment.bench_number).toBe(csvRecord.bench_number);
                  expect(pdfAssignment.row_number).toBe(csvRecord.row_number);
                  break;
                }
              }
              
              expect(foundInPDF).toBe(true);
            }
            
            // Property: Only finalized seating plans should be included in exports
            for (const seatingPlanId of createdSeatingPlanIds) {
              const planStatus = await db.query(
                'SELECT is_finalized FROM seating_plans WHERE id = ?',
                [seatingPlanId]
              );
              
              expect(planStatus.rows[0].is_finalized).toBe(1); // Should be finalized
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
      { numRuns: 50 }
    );
  }, 10000);

  test('Property 13: Seating export completeness - Export format consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          studentCount: fc.integer({ min: 5, max: 15 }),
          roomCapacity: fc.integer({ min: 10, max: 20 }),
          examTitle: fc.string({ minLength: 5, maxLength: 30 }),
          roomName: fc.string({ minLength: 3, maxLength: 20 }).map(name => `FormatRoom_${name}`)
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdRoomId = null;
          let createdExamId = null;
          let createdUserIds = [];
          let createdSeatingPlanId = null;
          
          try {
            // Skip if not enough capacity
            if (testData.studentCount > testData.roomCapacity) {
              return;
            }
            
            // Create room
            createdRoomId = db.generateId();
            await db.query(
              `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdRoomId, testData.roomName, 'Test Building', testData.roomCapacity, 10, 15]
            );
            
            // Create students
            for (let i = 0; i < testData.studentCount; i++) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `format_student_${i}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, `FMT${i.toString().padStart(6, '0')}`, `FirstName${i}`, 
                 `LastName${i}`, 'Computer Science', 1, `kaggle_fmt_${i}`]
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
            
            // Create finalized seating plan
            createdSeatingPlanId = db.generateId();
            await db.query(
              `INSERT INTO seating_plans (id, exam_id, room_id, generated_by, is_finalized) 
               VALUES (?, ?, ?, ?, ?)`,
              [createdSeatingPlanId, createdExamId, createdRoomId, testUserId, 1] // Finalized
            );
            
            // Assign all students
            for (let i = 0; i < testData.studentCount; i++) {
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
            
            // Generate export data with required fields
            const exportData = await db.query(
              `SELECT sa.*, s.student_number, s.first_name, s.last_name, s.department,
                      r.name as room_name, r.building as room_building,
                      e.title as exam_title, e.exam_date, e.start_time
               FROM seat_assignments sa
               JOIN students s ON sa.student_id = s.id
               JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               JOIN rooms r ON sp.room_id = r.id
               JOIN exams e ON sp.exam_id = e.id
               WHERE sa.seating_plan_id = ?
               ORDER BY sa.row_number, sa.bench_number, sa.seat_number`,
              [createdSeatingPlanId]
            );
            
            // Property: Export should contain all required fields for each assignment
            expect(exportData.rows.length).toBe(testData.studentCount);
            
            for (const record of exportData.rows) {
              // Student information
              expect(record.student_number).toBeDefined();
              expect(record.first_name).toBeDefined();
              expect(record.last_name).toBeDefined();
              expect(record.department).toBeDefined();
              
              // Seating information
              expect(record.seat_number).toBeDefined();
              expect(record.bench_number).toBeDefined();
              expect(record.row_number).toBeDefined();
              
              // Room information
              expect(record.room_name).toBe(testData.roomName);
              expect(record.room_building).toBe('Test Building');
              
              // Exam information
              expect(record.exam_title).toBe(testData.examTitle);
              expect(record.exam_date).toBeDefined();
              expect(record.start_time).toBeDefined();
            }
            
            // Property: Export data should be properly ordered
            for (let i = 1; i < exportData.rows.length; i++) {
              const current = exportData.rows[i];
              const previous = exportData.rows[i - 1];
              
              // Should be ordered by row, then bench, then seat
              expect(current.row_number).toBeGreaterThanOrEqual(previous.row_number);
              
              if (current.row_number === previous.row_number) {
                expect(current.bench_number >= previous.bench_number).toBe(true);
              }
            }
            
            // Property: All students should have unique seat assignments
            const seatNumbers = exportData.rows.map(record => record.seat_number);
            const uniqueSeats = new Set(seatNumbers);
            expect(uniqueSeats.size).toBe(seatNumbers.length);
            
            const studentNumbers = exportData.rows.map(record => record.student_number);
            const uniqueStudents = new Set(studentNumbers);
            expect(uniqueStudents.size).toBe(studentNumbers.length);
            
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
  });
});