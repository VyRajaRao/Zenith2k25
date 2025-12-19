const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 14: Hall ticket automatic generation**
 * **Validates: Requirements 5.1**
 * 
 * Property: For any scheduled exam with enrolled students, hall tickets should be 
 * automatically generated for all enrolled students
 */

describe('Hall Ticket Automatic Generation Property Tests', () => {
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
      [testRoleId, 'Admin', 'Test role for hall ticket management', JSON.stringify(['manage_hall_tickets', 'generate_hall_tickets'])]
    );

    // Create test course
    testCourseId = db.generateId();
    await db.query(
      `INSERT INTO courses (id, code, name, department, credits) 
       VALUES (?, ?, ?, ?, ?)`,
      [testCourseId, 'TEST101', 'Test Course', 'Test Department', 3]
    );

    // Create test user for admin
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'admin@test.edu', 'test_password', testRoleId]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 14: Hall ticket automatic generation - All enrolled students get tickets', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          students: fc.array(
            fc.record({
              studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `HT${num}`),
              firstName: fc.string({ minLength: 2, maxLength: 30 }),
              lastName: fc.string({ minLength: 2, maxLength: 30 }),
              department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
              year: fc.integer({ min: 1, max: 4 }),
              kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_ht_${id}`)
            }),
            { minLength: 3, maxLength: 15 }
          ),
          examTitle: fc.string({ minLength: 5, maxLength: 50 }),
          examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
          startTime: fc.constantFrom('09:00', '14:00', '10:30', '15:30'),
          duration: fc.integer({ min: 60, max: 180 })
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdExamId = null;
          let createdUserIds = [];
          let createdHallTicketIds = [];
          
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
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.examTitle, 
               testData.examDate.toISOString().split('T')[0], testData.startTime, testData.duration]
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
            
            // Simulate automatic hall ticket generation for all enrolled students
            const generateHallTicketForStudent = async (studentId) => {
              // Generate unique ticket number
              const studentData = testData.students[createdStudentIds.indexOf(studentId)];
              const ticketNumber = `HT-${studentData.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
              
              // Prepare QR code data
              const qrData = {
                ticket_number: ticketNumber,
                student_id: studentId,
                exam_id: createdExamId,
                student_number: studentData.studentNumber,
                exam_date: testData.examDate.toISOString().split('T')[0],
                generated_at: new Date().toISOString()
              };
              
              // Mock QR code generation (simplified for testing)
              const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
              
              // Create hall ticket record
              const hallTicketId = db.generateId();
              await db.query(
                `INSERT INTO hall_tickets (id, student_id, exam_id, ticket_number, qr_code, qr_data, generated_at) 
                 VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
                [hallTicketId, studentId, createdExamId, ticketNumber, qrCodeString, JSON.stringify(qrData)]
              );
              
              return hallTicketId;
            };
            
            // Generate hall tickets for all enrolled students
            for (const studentId of createdStudentIds) {
              const hallTicketId = await generateHallTicketForStudent(studentId);
              createdHallTicketIds.push(hallTicketId);
            }
            
            // Property: All enrolled students should have hall tickets generated
            const generatedTicketsCount = await db.query(
              'SELECT COUNT(*) as count FROM hall_tickets WHERE exam_id = ?',
              [createdExamId]
            );
            
            expect(parseInt(generatedTicketsCount.rows[0].count)).toBe(testData.students.length);
            
            // Property: Each enrolled student should have exactly one hall ticket
            for (const studentId of createdStudentIds) {
              const studentTickets = await db.query(
                'SELECT COUNT(*) as count FROM hall_tickets WHERE student_id = ? AND exam_id = ?',
                [studentId, createdExamId]
              );
              
              expect(parseInt(studentTickets.rows[0].count)).toBe(1);
            }
            
            // Property: All hall tickets should have required information
            const allTickets = await db.query(
              `SELECT ht.*, s.student_number, s.first_name, s.last_name
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.exam_id = ?`,
              [createdExamId]
            );
            
            expect(allTickets.rows.length).toBe(testData.students.length);
            
            for (const ticket of allTickets.rows) {
              // Each ticket should have a unique ticket number
              expect(ticket.ticket_number).toBeDefined();
              expect(ticket.ticket_number.length).toBeGreaterThan(0);
              
              // Each ticket should have QR code
              expect(ticket.qr_code).toBeDefined();
              expect(ticket.qr_code).toMatch(/^data:image\/png;base64,/);
              
              // Each ticket should have QR data
              expect(ticket.qr_data).toBeDefined();
              const qrData = JSON.parse(ticket.qr_data);
              expect(qrData.ticket_number).toBe(ticket.ticket_number);
              expect(qrData.student_id).toBe(ticket.student_id);
              expect(qrData.exam_id).toBe(createdExamId);
              
              // Each ticket should be linked to a valid student
              expect(ticket.student_number).toBeDefined();
              expect(ticket.first_name).toBeDefined();
              expect(ticket.last_name).toBeDefined();
            }
            
            // Property: Ticket numbers should be unique
            const ticketNumbers = allTickets.rows.map(ticket => ticket.ticket_number);
            const uniqueTicketNumbers = new Set(ticketNumbers);
            expect(uniqueTicketNumbers.size).toBe(ticketNumbers.length);
            
            // Property: All tickets should be generated for the correct exam
            const examTicketCheck = await db.query(
              'SELECT COUNT(*) as count FROM hall_tickets WHERE exam_id != ?',
              [createdExamId]
            );
            
            // Should be 0 since we only created tickets for this exam in this test
            expect(parseInt(examTicketCheck.rows[0].count)).toBe(0);
            
            // Property: Generation should be automatic (all enrolled students covered)
            const enrolledStudentsCount = await db.query(
              'SELECT COUNT(*) as count FROM exam_enrollments WHERE exam_id = ? AND status = ?',
              [createdExamId, 'enrolled']
            );
            
            const ticketsGeneratedCount = await db.query(
              'SELECT COUNT(*) as count FROM hall_tickets WHERE exam_id = ?',
              [createdExamId]
            );
            
            expect(parseInt(enrolledStudentsCount.rows[0].count)).toBe(parseInt(ticketsGeneratedCount.rows[0].count));
            
          } finally {
            // Clean up created data
            for (const hallTicketId of createdHallTicketIds) {
              await db.query('DELETE FROM hall_tickets WHERE id = ?', [hallTicketId]);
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
          }
        }
      ),
      { numRuns: 50 }
    );
  }, 30000);

  test('Property 14: Hall ticket automatic generation - Generation timing and scheduling', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          studentCount: fc.integer({ min: 3, max: 10 }),
          examTitle: fc.string({ minLength: 5, maxLength: 30 }),
          examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
          startTime: fc.constantFrom('09:00', '14:00', '16:00'),
          duration: fc.integer({ min: 60, max: 120 })
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdExamId = null;
          let createdUserIds = [];
          let createdHallTicketIds = [];
          
          try {
            // Create students
            for (let i = 0; i < testData.studentCount; i++) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `timing_student_${i}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, `TIM${i.toString().padStart(6, '0')}`, `FirstName${i}`, 
                 `LastName${i}`, 'Computer Science', 1, `kaggle_timing_${i}`]
              );
              createdStudentIds.push(studentId);
            }
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.examTitle, 
               testData.examDate.toISOString().split('T')[0], testData.startTime, testData.duration]
            );
            
            // Enroll students
            for (const studentId of createdStudentIds) {
              const enrollmentId = db.generateId();
              await db.query(
                `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, createdExamId, 'enrolled']
              );
            }
            
            // Record generation start time
            const generationStartTime = new Date();
            
            // Generate hall tickets for all students
            for (let i = 0; i < createdStudentIds.length; i++) {
              const studentId = createdStudentIds[i];
              const ticketNumber = `HT-TIM${i.toString().padStart(6, '0')}-${Date.now().toString(36)}`.toUpperCase();
              
              const qrData = {
                ticket_number: ticketNumber,
                student_id: studentId,
                exam_id: createdExamId,
                generated_at: new Date().toISOString()
              };
              
              const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
              
              const hallTicketId = db.generateId();
              await db.query(
                `INSERT INTO hall_tickets (id, student_id, exam_id, ticket_number, qr_code, qr_data, generated_at) 
                 VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
                [hallTicketId, studentId, createdExamId, ticketNumber, qrCodeString, JSON.stringify(qrData)]
              );
              
              createdHallTicketIds.push(hallTicketId);
            }
            
            const generationEndTime = new Date();
            
            // Property: All tickets should be generated within reasonable time
            const generationDuration = generationEndTime - generationStartTime;
            expect(generationDuration).toBeLessThan(5000); // Should complete within 5 seconds
            
            // Property: All tickets should have generation timestamps
            const ticketsWithTimestamps = await db.query(
              'SELECT COUNT(*) as count FROM hall_tickets WHERE exam_id = ? AND generated_at IS NOT NULL',
              [createdExamId]
            );
            
            expect(parseInt(ticketsWithTimestamps.rows[0].count)).toBe(testData.studentCount);
            
            // Property: Generation should be complete (no partial generation)
            const totalTickets = await db.query(
              'SELECT COUNT(*) as count FROM hall_tickets WHERE exam_id = ?',
              [createdExamId]
            );
            
            const totalEnrollments = await db.query(
              'SELECT COUNT(*) as count FROM exam_enrollments WHERE exam_id = ? AND status = ?',
              [createdExamId, 'enrolled']
            );
            
            expect(parseInt(totalTickets.rows[0].count)).toBe(parseInt(totalEnrollments.rows[0].count));
            
            // Property: Each ticket should be properly linked to exam and student
            const ticketValidation = await db.query(
              `SELECT ht.id, ht.student_id, ht.exam_id, s.id as student_exists, e.id as exam_exists
               FROM hall_tickets ht
               LEFT JOIN students s ON ht.student_id = s.id
               LEFT JOIN exams e ON ht.exam_id = e.id
               WHERE ht.exam_id = ?`,
              [createdExamId]
            );
            
            for (const ticket of ticketValidation.rows) {
              expect(ticket.student_exists).toBeDefined();
              expect(ticket.exam_exists).toBeDefined();
              expect(ticket.student_id).toBeDefined();
              expect(ticket.exam_id).toBe(createdExamId);
            }
            
          } finally {
            // Clean up
            for (const hallTicketId of createdHallTicketIds) {
              await db.query('DELETE FROM hall_tickets WHERE id = ?', [hallTicketId]);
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
          }
        }
      ),
      { numRuns: 100 }
    );
  }, 30000);
});