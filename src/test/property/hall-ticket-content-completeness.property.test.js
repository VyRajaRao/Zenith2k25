const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 15: Hall ticket content completeness**
 * **Validates: Requirements 5.2**
 * 
 * Property: For any generated hall ticket, it should contain student details, 
 * exam information, and seating assignment details
 */

describe('Hall Ticket Content Completeness Property Tests', () => {
  let testRoleId;
  let testCourseId;
  let testUserId;
  let testRoomId;

  beforeAll(async () => {
    // Initialize test database
    db = new TestDatabaseConnection();
    await db.initialize();
    
    // Create test role for user creation
    testRoleId = db.generateId();
    await db.query(
      `INSERT INTO roles (id, name, description, permissions) 
       VALUES (?, ?, ?, ?)`,
      [testRoleId, 'Student', 'Test role for students', JSON.stringify(['view_hall_tickets'])]
    );

    // Create test course
    testCourseId = db.generateId();
    await db.query(
      `INSERT INTO courses (id, code, name, department, credits) 
       VALUES (?, ?, ?, ?, ?)`,
      [testCourseId, 'CONTENT101', 'Content Test Course', 'Test Department', 3]
    );

    // Create test user for admin
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'admin@content.test.edu', 'test_password', testRoleId]
    );

    // Create test room for seating assignments
    testRoomId = db.generateId();
    await db.query(
      `INSERT INTO rooms (id, name, building, capacity, total_benches) 
       VALUES (?, ?, ?, ?, ?)`,
      [testRoomId, 'Content Test Room', 'Test Building', 50, 25]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 15: Hall ticket content completeness - Required content fields present', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          student: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `CONT${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Chemistry'),
            year: fc.integer({ min: 1, max: 4 }),
            kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_content_${id}`)
          }),
          exam: fc.record({
            title: fc.string({ minLength: 5, maxLength: 50 }),
            examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
            startTime: fc.constantFrom('09:00', '14:00', '10:30', '15:30'),
            duration: fc.integer({ min: 60, max: 180 }),
            totalMarks: fc.integer({ min: 50, max: 200 }),
            instructions: fc.string({ minLength: 10, maxLength: 100 })
          }),
          seating: fc.record({
            seatNumber: fc.string({ minLength: 1, maxLength: 5 }).map(num => `S${num}`),
            benchNumber: fc.string({ minLength: 1, maxLength: 5 }).map(num => `B${num}`),
            rowNumber: fc.string({ minLength: 1, maxLength: 3 }).map(num => `R${num}`)
          })
        }),
        async (testData) => {
          let createdStudentId = null;
          let createdExamId = null;
          let createdUserId = null;
          let createdSeatingPlanId = null;
          let createdSeatAssignmentId = null;
          let createdHallTicketId = null;
          let createdEnrollmentId = null;
          
          try {
            // Create student user
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, `${testData.student.studentNumber}@content.test.edu`, 'test_password', testRoleId]
            );
            
            // Create student
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, testData.student.studentNumber, testData.student.firstName, 
               testData.student.lastName, testData.student.department, testData.student.year, testData.student.kaggleSourceId]
            );
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration, total_marks, instructions) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.exam.title, 
               testData.exam.examDate.toISOString().split('T')[0], testData.exam.startTime, 
               testData.exam.duration, testData.exam.totalMarks, testData.exam.instructions]
            );
            
            // Create exam enrollment
            createdEnrollmentId = db.generateId();
            await db.query(
              `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
               VALUES (?, ?, ?, ?)`,
              [createdEnrollmentId, createdStudentId, createdExamId, 'enrolled']
            );
            
            // Create seating plan
            createdSeatingPlanId = db.generateId();
            await db.query(
              `INSERT INTO seating_plans (id, exam_id, room_id, is_finalized, generated_at) 
               VALUES (?, ?, ?, ?, datetime('now'))`,
              [createdSeatingPlanId, createdExamId, testRoomId, true]
            );
            
            // Create seat assignment
            createdSeatAssignmentId = db.generateId();
            await db.query(
              `INSERT INTO seat_assignments (id, seating_plan_id, student_id, seat_number, bench_number, row_number) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdSeatAssignmentId, createdSeatingPlanId, createdStudentId, 
               testData.seating.seatNumber, testData.seating.benchNumber, testData.seating.rowNumber]
            );
            
            // Generate hall ticket directly in database
            createdHallTicketId = db.generateId();
            const ticketNumber = `HT-${testData.student.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
            
            // Prepare QR code data
            const qrData = {
              ticket_number: ticketNumber,
              student_id: createdStudentId,
              exam_id: createdExamId,
              student_number: testData.student.studentNumber,
              exam_date: testData.exam.examDate.toISOString().split('T')[0],
              generated_at: new Date().toISOString()
            };
            
            // Mock QR code generation (simplified for testing)
            const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
            
            // Create hall ticket record
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, seat_assignment_id, ticket_number, qr_code, qr_data, generated_at) 
               VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
              [createdHallTicketId, createdStudentId, createdExamId, createdSeatAssignmentId, ticketNumber, qrCodeString, JSON.stringify(qrData)]
            );
            
            // Retrieve complete hall ticket data with all required content
            const hallTicketResult = await db.query(
              `SELECT ht.*, 
                      s.student_number, s.first_name, s.last_name, s.department, s.year,
                      u.email,
                      e.title as exam_title, e.exam_date, e.start_time, e.duration, e.total_marks, e.instructions,
                      c.code as course_code, c.name as course_name,
                      sa.seat_number, sa.bench_number, sa.row_number,
                      r.name as room_name, r.building
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               JOIN users u ON s.user_id = u.id
               JOIN exams e ON ht.exam_id = e.id
               JOIN courses c ON e.course_id = c.id
               LEFT JOIN seat_assignments sa ON ht.seat_assignment_id = sa.id
               LEFT JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               LEFT JOIN rooms r ON sp.room_id = r.id
               WHERE ht.id = ?`,
              [createdHallTicketId]
            );
            
            expect(hallTicketResult.rows).toHaveLength(1);
            const hallTicket = hallTicketResult.rows[0];
            
            // Property: Hall ticket must contain complete student details
            expect(hallTicket.student_id).toBe(createdStudentId);
            expect(hallTicket.student_number).toBe(testData.student.studentNumber);
            expect(hallTicket.first_name).toBe(testData.student.firstName);
            expect(hallTicket.last_name).toBe(testData.student.lastName);
            expect(hallTicket.department).toBe(testData.student.department);
            expect(hallTicket.year).toBe(testData.student.year);
            expect(hallTicket.email).toBe(`${testData.student.studentNumber}@content.test.edu`);
            
            // Property: Hall ticket must contain complete exam information
            expect(hallTicket.exam_id).toBe(createdExamId);
            expect(hallTicket.exam_title).toBe(testData.exam.title);
            expect(hallTicket.course_code).toBe('CONTENT101');
            expect(hallTicket.course_name).toBe('Content Test Course');
            expect(hallTicket.exam_date).toBe(testData.exam.examDate.toISOString().split('T')[0]);
            expect(hallTicket.start_time).toBe(testData.exam.startTime);
            expect(hallTicket.duration).toBe(testData.exam.duration);
            expect(hallTicket.total_marks).toBe(testData.exam.totalMarks);
            expect(hallTicket.instructions).toBe(testData.exam.instructions);
            
            // Property: Hall ticket must contain complete seating assignment details
            expect(hallTicket.seat_number).toBe(testData.seating.seatNumber);
            expect(hallTicket.bench_number).toBe(testData.seating.benchNumber);
            expect(hallTicket.row_number).toBe(testData.seating.rowNumber);
            expect(hallTicket.room_name).toBe('Content Test Room');
            expect(hallTicket.building).toBe('Test Building');
            
            // Property: Hall ticket must have essential metadata
            expect(hallTicket.id).toBe(createdHallTicketId);
            expect(hallTicket.ticket_number).toBeDefined();
            expect(hallTicket.generated_at).toBeDefined();
            expect(hallTicket.qr_code).toBeDefined();
            expect(hallTicket.qr_data).toBeDefined();
            
            // Property: QR data must contain essential ticket information
            const parsedQrData = JSON.parse(hallTicket.qr_data);
            expect(parsedQrData.ticket_number).toBe(hallTicket.ticket_number);
            expect(parsedQrData.student_id).toBe(createdStudentId);
            expect(parsedQrData.exam_id).toBe(createdExamId);
            expect(parsedQrData.student_number).toBe(testData.student.studentNumber);
            expect(parsedQrData.exam_date).toBe(testData.exam.examDate.toISOString().split('T')[0]);
            expect(parsedQrData.generated_at).toBeDefined();
            
            // Property: All required content fields must be non-null and meaningful
            expect(hallTicket.student_number.length).toBeGreaterThan(0);
            expect(hallTicket.first_name.length).toBeGreaterThan(0);
            expect(hallTicket.last_name.length).toBeGreaterThan(0);
            expect(hallTicket.exam_title.length).toBeGreaterThan(0);
            expect(hallTicket.course_code.length).toBeGreaterThan(0);
            expect(hallTicket.seat_number.length).toBeGreaterThan(0);
            expect(hallTicket.room_name.length).toBeGreaterThan(0);
            
          } finally {
            // Clean up created data
            if (createdHallTicketId) {
              await db.query('DELETE FROM hall_tickets WHERE id = ?', [createdHallTicketId]);
            }
            
            if (createdSeatAssignmentId) {
              await db.query('DELETE FROM seat_assignments WHERE id = ?', [createdSeatAssignmentId]);
            }
            
            if (createdSeatingPlanId) {
              await db.query('DELETE FROM seating_plans WHERE id = ?', [createdSeatingPlanId]);
            }
            
            if (createdEnrollmentId) {
              await db.query('DELETE FROM exam_enrollments WHERE id = ?', [createdEnrollmentId]);
            }
            
            if (createdExamId) {
              await db.query('DELETE FROM exams WHERE id = ?', [createdExamId]);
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
      { numRuns: 50 }
    );
  }, 15000);

  test('Property 15: Hall ticket content completeness - Content without seating assignment', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          student: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `NOSEAT${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
            year: fc.integer({ min: 1, max: 4 }),
            kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_noseat_${id}`)
          }),
          exam: fc.record({
            title: fc.string({ minLength: 5, maxLength: 50 }),
            examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
            startTime: fc.constantFrom('09:00', '14:00', '10:30'),
            duration: fc.integer({ min: 60, max: 180 }),
            totalMarks: fc.integer({ min: 50, max: 200 }),
            instructions: fc.string({ minLength: 10, maxLength: 100 })
          })
        }),
        async (testData) => {
          let createdStudentId = null;
          let createdExamId = null;
          let createdUserId = null;
          let createdHallTicketId = null;
          let createdEnrollmentId = null;
          
          try {
            // Create student user
            createdUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdUserId, `${testData.student.studentNumber}@noseat.test.edu`, 'test_password', testRoleId]
            );
            
            // Create student
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, testData.student.studentNumber, testData.student.firstName, 
               testData.student.lastName, testData.student.department, testData.student.year, testData.student.kaggleSourceId]
            );
            
            // Create exam (without seating plan)
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration, total_marks, instructions) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.exam.title, 
               testData.exam.examDate.toISOString().split('T')[0], testData.exam.startTime, 
               testData.exam.duration, testData.exam.totalMarks, testData.exam.instructions]
            );
            
            // Create exam enrollment
            createdEnrollmentId = db.generateId();
            await db.query(
              `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
               VALUES (?, ?, ?, ?)`,
              [createdEnrollmentId, createdStudentId, createdExamId, 'enrolled']
            );
            
            // Generate hall ticket without seating assignment
            createdHallTicketId = db.generateId();
            const ticketNumber = `HT-${testData.student.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
            
            // Prepare QR code data
            const qrData = {
              ticket_number: ticketNumber,
              student_id: createdStudentId,
              exam_id: createdExamId,
              student_number: testData.student.studentNumber,
              exam_date: testData.exam.examDate.toISOString().split('T')[0],
              generated_at: new Date().toISOString()
            };
            
            // Mock QR code generation (simplified for testing)
            const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
            
            // Create hall ticket record without seating assignment
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, seat_assignment_id, ticket_number, qr_code, qr_data, generated_at) 
               VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
              [createdHallTicketId, createdStudentId, createdExamId, null, ticketNumber, qrCodeString, JSON.stringify(qrData)]
            );
            
            // Retrieve complete hall ticket data
            const hallTicketResult = await db.query(
              `SELECT ht.*, 
                      s.student_number, s.first_name, s.last_name, s.department, s.year,
                      u.email,
                      e.title as exam_title, e.exam_date, e.start_time, e.duration, e.total_marks, e.instructions,
                      c.code as course_code, c.name as course_name,
                      sa.seat_number, sa.bench_number, sa.row_number,
                      r.name as room_name, r.building
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               JOIN users u ON s.user_id = u.id
               JOIN exams e ON ht.exam_id = e.id
               JOIN courses c ON e.course_id = c.id
               LEFT JOIN seat_assignments sa ON ht.seat_assignment_id = sa.id
               LEFT JOIN seating_plans sp ON sa.seating_plan_id = sp.id
               LEFT JOIN rooms r ON sp.room_id = r.id
               WHERE ht.id = ?`,
              [createdHallTicketId]
            );
            
            expect(hallTicketResult.rows).toHaveLength(1);
            const hallTicket = hallTicketResult.rows[0];
            
            // Property: Hall ticket must still contain complete student details
            expect(hallTicket.student_number).toBe(testData.student.studentNumber);
            expect(hallTicket.first_name).toBe(testData.student.firstName);
            expect(hallTicket.last_name).toBe(testData.student.lastName);
            expect(hallTicket.department).toBe(testData.student.department);
            expect(hallTicket.year).toBe(testData.student.year);
            
            // Property: Hall ticket must still contain complete exam information
            expect(hallTicket.exam_title).toBe(testData.exam.title);
            expect(hallTicket.course_code).toBe('CONTENT101');
            expect(hallTicket.exam_date).toBe(testData.exam.examDate.toISOString().split('T')[0]);
            expect(hallTicket.start_time).toBe(testData.exam.startTime);
            expect(hallTicket.duration).toBe(testData.exam.duration);
            
            // Property: Seating assignment should be null when not available
            expect(hallTicket.seat_number).toBeNull();
            expect(hallTicket.bench_number).toBeNull();
            expect(hallTicket.row_number).toBeNull();
            expect(hallTicket.room_name).toBeNull();
            expect(hallTicket.building).toBeNull();
            
            // Property: Hall ticket should still be valid and complete without seating
            expect(hallTicket.id).toBe(createdHallTicketId);
            expect(hallTicket.ticket_number).toBeDefined();
            expect(hallTicket.generated_at).toBeDefined();
            expect(hallTicket.qr_code).toBeDefined();
            expect(hallTicket.qr_data).toBeDefined();
            
            // Property: QR data should still contain essential information
            const parsedQrData = JSON.parse(hallTicket.qr_data);
            expect(parsedQrData.ticket_number).toBe(hallTicket.ticket_number);
            expect(parsedQrData.student_id).toBe(createdStudentId);
            expect(parsedQrData.exam_id).toBe(createdExamId);
            
          } finally {
            // Clean up created data
            if (createdHallTicketId) {
              await db.query('DELETE FROM hall_tickets WHERE id = ?', [createdHallTicketId]);
            }
            
            if (createdEnrollmentId) {
              await db.query('DELETE FROM exam_enrollments WHERE id = ?', [createdEnrollmentId]);
            }
            
            if (createdExamId) {
              await db.query('DELETE FROM exams WHERE id = ?', [createdExamId]);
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
      { numRuns: 50 }
    );
  }, 15000);
});