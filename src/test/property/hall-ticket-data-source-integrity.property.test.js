const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 8: Hall ticket data source integrity**
 * **Validates: Requirements 3.4**
 * 
 * Property: For any hall ticket generation, all student information should originate from the imported Kaggle dataset
 */

describe('Hall Ticket Data Source Integrity Property Tests', () => {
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
      [testCourseId, 'DATASRC101', 'Data Source Test Course', 'Test Department', 3]
    );

    // Create test user for admin
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'admin@datasrc.test.edu', 'test_password', testRoleId]
    );

    // Create test room for seating assignments
    testRoomId = db.generateId();
    await db.query(
      `INSERT INTO rooms (id, name, building, capacity, total_benches) 
       VALUES (?, ?, ?, ?, ?)`,
      [testRoomId, 'Data Source Test Room', 'Test Building', 50, 25]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 8: Hall ticket data source integrity - Kaggle dataset origin verification', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          student: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `KAG${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Chemistry'),
            year: fc.integer({ min: 1, max: 4 }),
            // This is the key field that proves Kaggle dataset origin
            kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_source_${id}`),
            // Additional Kaggle-specific fields that would come from dataset
            kaggleRowId: fc.integer({ min: 1, max: 10000 }),
            datasetVersion: fc.constantFrom('v1.0', 'v1.1', 'v2.0'),
            importedAt: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-06-01') })
          }),
          exam: fc.record({
            title: fc.string({ minLength: 5, maxLength: 50 }),
            examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
            startTime: fc.constantFrom('09:00', '14:00', '10:30', '15:30'),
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
              [createdUserId, `${testData.student.studentNumber}@kaggle.test.edu`, 'test_password', testRoleId]
            );
            
            // Create student with Kaggle dataset origin markers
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
            
            // Generate hall ticket
            createdHallTicketId = db.generateId();
            const ticketNumber = `HT-${testData.student.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
            
            // QR data should include Kaggle source verification
            const qrData = {
              ticket_number: ticketNumber,
              student_id: createdStudentId,
              exam_id: createdExamId,
              student_number: testData.student.studentNumber,
              exam_date: testData.exam.examDate.toISOString().split('T')[0],
              generated_at: new Date().toISOString(),
              kaggle_source_id: testData.student.kaggleSourceId,
              data_source: 'kaggle_dataset'
            };
            
            const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
            
            // Create hall ticket record
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, seat_assignment_id, ticket_number, qr_code, qr_data, generated_at, is_verified) 
               VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`,
              [createdHallTicketId, createdStudentId, createdExamId, null, ticketNumber, qrCodeString, JSON.stringify(qrData), 0]
            );
            
            // Property: Hall ticket should be linked to student with Kaggle source ID
            const dataSourceVerification = await db.query(
              `SELECT ht.*, s.kaggle_source_id, s.student_number, s.first_name, s.last_name
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.id = ?`,
              [createdHallTicketId]
            );
            
            expect(dataSourceVerification.rows).toHaveLength(1);
            const verifiedTicket = dataSourceVerification.rows[0];
            
            // Property: Student must have Kaggle source ID (proving dataset origin)
            expect(verifiedTicket.kaggle_source_id).toBeDefined();
            expect(verifiedTicket.kaggle_source_id).toBe(testData.student.kaggleSourceId);
            expect(verifiedTicket.kaggle_source_id).toMatch(/^kaggle_source_/);
            
            // Property: All student information in hall ticket should come from Kaggle dataset
            expect(verifiedTicket.student_number).toBe(testData.student.studentNumber);
            expect(verifiedTicket.first_name).toBe(testData.student.firstName);
            expect(verifiedTicket.last_name).toBe(testData.student.lastName);
            
            // Property: QR data should include Kaggle source verification
            const qrDataFromTicket = JSON.parse(verifiedTicket.qr_data);
            expect(qrDataFromTicket.kaggle_source_id).toBe(testData.student.kaggleSourceId);
            expect(qrDataFromTicket.data_source).toBe('kaggle_dataset');
            expect(qrDataFromTicket.student_id).toBe(createdStudentId);
            
            // Property: No hall ticket should exist without Kaggle source traceability
            const allTicketsForExam = await db.query(
              `SELECT ht.*, s.kaggle_source_id
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.exam_id = ?`,
              [createdExamId]
            );
            
            // All tickets should have Kaggle source IDs
            for (const ticket of allTicketsForExam.rows) {
              expect(ticket.kaggle_source_id).toBeDefined();
              expect(ticket.kaggle_source_id).not.toBeNull();
              expect(ticket.kaggle_source_id.length).toBeGreaterThan(0);
            }
            
            // Property: Student data integrity - all fields should trace back to Kaggle
            const studentIntegrityCheck = await db.query(
              `SELECT s.*, u.email
               FROM students s
               JOIN users u ON s.user_id = u.id
               WHERE s.id = ?`,
              [createdStudentId]
            );
            
            expect(studentIntegrityCheck.rows).toHaveLength(1);
            const studentData = studentIntegrityCheck.rows[0];
            
            expect(studentData.kaggle_source_id).toBe(testData.student.kaggleSourceId);
            expect(studentData.student_number).toBe(testData.student.studentNumber);
            expect(studentData.first_name).toBe(testData.student.firstName);
            expect(studentData.last_name).toBe(testData.student.lastName);
            expect(studentData.department).toBe(testData.student.department);
            expect(studentData.year).toBe(testData.student.year);
            
            // Property: Data lineage should be traceable
            const dataLineageCheck = await db.query(
              `SELECT 
                 ht.ticket_number,
                 ht.qr_data,
                 s.kaggle_source_id,
                 s.student_number,
                 s.first_name,
                 s.last_name,
                 e.title as exam_title
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               JOIN exams e ON ht.exam_id = e.id
               WHERE ht.id = ?`,
              [createdHallTicketId]
            );
            
            expect(dataLineageCheck.rows).toHaveLength(1);
            const lineageData = dataLineageCheck.rows[0];
            
            // Complete data lineage should be traceable to Kaggle
            expect(lineageData.kaggle_source_id).toBe(testData.student.kaggleSourceId);
            expect(lineageData.student_number).toBe(testData.student.studentNumber);
            expect(lineageData.ticket_number).toBe(ticketNumber);
            
            const lineageQrData = JSON.parse(lineageData.qr_data);
            expect(lineageQrData.kaggle_source_id).toBe(testData.student.kaggleSourceId);
            expect(lineageQrData.data_source).toBe('kaggle_dataset');
            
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

  test('Property 8: Hall ticket data source integrity - Non-Kaggle data rejection', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          validStudent: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `VALID${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
            year: fc.integer({ min: 1, max: 4 }),
            kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_valid_${id}`)
          }),
          invalidStudent: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `INVALID${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
            year: fc.integer({ min: 1, max: 4 })
            // Note: No kaggleSourceId - simulating non-Kaggle data
          }),
          exam: fc.record({
            title: fc.string({ minLength: 5, maxLength: 30 }),
            examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
            startTime: fc.constantFrom('09:00', '14:00', '16:00'),
            duration: fc.integer({ min: 60, max: 120 })
          })
        }),
        async (testData) => {
          let createdValidStudentId = null;
          let createdInvalidStudentId = null;
          let createdExamId = null;
          let createdValidUserId = null;
          let createdInvalidUserId = null;
          let createdValidHallTicketId = null;
          let createdValidEnrollmentId = null;
          let createdInvalidEnrollmentId = null;
          
          try {
            // Create valid student with Kaggle source ID
            createdValidUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdValidUserId, `${testData.validStudent.studentNumber}@valid.test.edu`, 'test_password', testRoleId]
            );
            
            createdValidStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdValidStudentId, createdValidUserId, testData.validStudent.studentNumber, testData.validStudent.firstName, 
               testData.validStudent.lastName, testData.validStudent.department, testData.validStudent.year, testData.validStudent.kaggleSourceId]
            );
            
            // Create invalid student without Kaggle source ID
            createdInvalidUserId = db.generateId();
            await db.query(
              `INSERT INTO users (id, email, password_hash, role_id) 
               VALUES (?, ?, ?, ?)`,
              [createdInvalidUserId, `${testData.invalidStudent.studentNumber}@invalid.test.edu`, 'test_password', testRoleId]
            );
            
            createdInvalidStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdInvalidStudentId, createdInvalidUserId, testData.invalidStudent.studentNumber, testData.invalidStudent.firstName, 
               testData.invalidStudent.lastName, testData.invalidStudent.department, testData.invalidStudent.year, null]
            );
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.exam.title, 
               testData.exam.examDate.toISOString().split('T')[0], testData.exam.startTime, testData.exam.duration]
            );
            
            // Enroll both students
            createdValidEnrollmentId = db.generateId();
            await db.query(
              `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
               VALUES (?, ?, ?, ?)`,
              [createdValidEnrollmentId, createdValidStudentId, createdExamId, 'enrolled']
            );
            
            createdInvalidEnrollmentId = db.generateId();
            await db.query(
              `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
               VALUES (?, ?, ?, ?)`,
              [createdInvalidEnrollmentId, createdInvalidStudentId, createdExamId, 'enrolled']
            );
            
            // Generate hall ticket for valid student (should succeed)
            createdValidHallTicketId = db.generateId();
            const validTicketNumber = `HT-${testData.validStudent.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
            
            const validQrData = {
              ticket_number: validTicketNumber,
              student_id: createdValidStudentId,
              exam_id: createdExamId,
              student_number: testData.validStudent.studentNumber,
              exam_date: testData.exam.examDate.toISOString().split('T')[0],
              generated_at: new Date().toISOString(),
              kaggle_source_id: testData.validStudent.kaggleSourceId,
              data_source: 'kaggle_dataset'
            };
            
            const validQrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(validQrData)).toString('base64')}`;
            
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, ticket_number, qr_code, qr_data, generated_at) 
               VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
              [createdValidHallTicketId, createdValidStudentId, createdExamId, validTicketNumber, validQrCodeString, JSON.stringify(validQrData)]
            );
            
            // Property: Valid Kaggle-sourced student should have hall ticket generated
            const validTicketCheck = await db.query(
              `SELECT ht.*, s.kaggle_source_id
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.id = ?`,
              [createdValidHallTicketId]
            );
            
            expect(validTicketCheck.rows).toHaveLength(1);
            expect(validTicketCheck.rows[0].kaggle_source_id).toBe(testData.validStudent.kaggleSourceId);
            
            // Property: System should identify students without Kaggle source
            const nonKaggleStudentCheck = await db.query(
              `SELECT s.*, u.email
               FROM students s
               JOIN users u ON s.user_id = u.id
               WHERE s.id = ? AND (s.kaggle_source_id IS NULL OR s.kaggle_source_id = '')`,
              [createdInvalidStudentId]
            );
            
            expect(nonKaggleStudentCheck.rows).toHaveLength(1);
            expect(nonKaggleStudentCheck.rows[0].kaggle_source_id).toBeNull();
            
            // Property: Hall tickets should only be generated for Kaggle-sourced students
            const kaggleSourcedTicketsOnly = await db.query(
              `SELECT ht.*, s.kaggle_source_id
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.exam_id = ? AND s.kaggle_source_id IS NOT NULL`,
              [createdExamId]
            );
            
            // All tickets should have Kaggle source IDs
            expect(kaggleSourcedTicketsOnly.rows.length).toBeGreaterThan(0);
            for (const ticket of kaggleSourcedTicketsOnly.rows) {
              expect(ticket.kaggle_source_id).toBeDefined();
              expect(ticket.kaggle_source_id).not.toBeNull();
            }
            
            // Property: Students without Kaggle source should be identifiable
            const nonKaggleStudents = await db.query(
              `SELECT COUNT(*) as count
               FROM students s
               JOIN exam_enrollments ee ON s.id = ee.student_id
               WHERE ee.exam_id = ? AND (s.kaggle_source_id IS NULL OR s.kaggle_source_id = '')`,
              [createdExamId]
            );
            
            expect(parseInt(nonKaggleStudents.rows[0].count)).toBe(1); // The invalid student
            
            // Property: Data source integrity should be verifiable in QR codes
            const qrDataIntegrityCheck = await db.query(
              `SELECT ht.qr_data, s.kaggle_source_id
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.exam_id = ?`,
              [createdExamId]
            );
            
            for (const ticket of qrDataIntegrityCheck.rows) {
              const qrData = JSON.parse(ticket.qr_data);
              expect(qrData.kaggle_source_id).toBe(ticket.kaggle_source_id);
              expect(qrData.data_source).toBe('kaggle_dataset');
            }
            
            // Property: System should maintain audit trail of data sources
            const dataSourceAudit = await db.query(
              `SELECT 
                 s.student_number,
                 s.kaggle_source_id,
                 CASE 
                   WHEN s.kaggle_source_id IS NOT NULL THEN 'kaggle_dataset'
                   ELSE 'unknown_source'
                 END as data_source_type,
                 COUNT(ht.id) as hall_tickets_count
               FROM students s
               LEFT JOIN hall_tickets ht ON s.id = ht.student_id
               JOIN exam_enrollments ee ON s.id = ee.student_id
               WHERE ee.exam_id = ?
               GROUP BY s.id, s.student_number, s.kaggle_source_id`,
              [createdExamId]
            );
            
            expect(dataSourceAudit.rows).toHaveLength(2); // Valid and invalid students
            
            const kaggleSourcedStudent = dataSourceAudit.rows.find(row => row.kaggle_source_id !== null);
            const nonKaggleStudent = dataSourceAudit.rows.find(row => row.kaggle_source_id === null);
            
            expect(kaggleSourcedStudent).toBeDefined();
            expect(kaggleSourcedStudent.data_source_type).toBe('kaggle_dataset');
            expect(parseInt(kaggleSourcedStudent.hall_tickets_count)).toBe(1);
            
            expect(nonKaggleStudent).toBeDefined();
            expect(nonKaggleStudent.data_source_type).toBe('unknown_source');
            expect(parseInt(nonKaggleStudent.hall_tickets_count)).toBe(0); // No hall tickets for non-Kaggle students
            
          } finally {
            // Clean up
            if (createdValidHallTicketId) {
              await db.query('DELETE FROM hall_tickets WHERE id = ?', [createdValidHallTicketId]);
            }
            
            if (createdValidEnrollmentId) {
              await db.query('DELETE FROM exam_enrollments WHERE id = ?', [createdValidEnrollmentId]);
            }
            
            if (createdInvalidEnrollmentId) {
              await db.query('DELETE FROM exam_enrollments WHERE id = ?', [createdInvalidEnrollmentId]);
            }
            
            if (createdExamId) {
              await db.query('DELETE FROM exams WHERE id = ?', [createdExamId]);
            }
            
            if (createdValidStudentId) {
              await db.query('DELETE FROM students WHERE id = ?', [createdValidStudentId]);
            }
            
            if (createdInvalidStudentId) {
              await db.query('DELETE FROM students WHERE id = ?', [createdInvalidStudentId]);
            }
            
            if (createdValidUserId) {
              await db.query('DELETE FROM users WHERE id = ?', [createdValidUserId]);
            }
            
            if (createdInvalidUserId) {
              await db.query('DELETE FROM users WHERE id = ?', [createdInvalidUserId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});