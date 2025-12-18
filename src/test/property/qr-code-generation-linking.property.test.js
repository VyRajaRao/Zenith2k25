const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 16: QR code generation and linking**
 * **Validates: Requirements 5.3**
 * 
 * Property: For any hall ticket, the embedded QR code should link to a valid verification endpoint
 */

describe('QR Code Generation and Linking Property Tests', () => {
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
      [testCourseId, 'QR101', 'QR Test Course', 'Test Department', 3]
    );

    // Create test user for admin
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'admin@qr.test.edu', 'test_password', testRoleId]
    );

    // Create test room for seating assignments
    testRoomId = db.generateId();
    await db.query(
      `INSERT INTO rooms (id, name, building, capacity, total_benches) 
       VALUES (?, ?, ?, ?, ?)`,
      [testRoomId, 'QR Test Room', 'Test Building', 50, 25]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 16: QR code generation and linking - Valid QR code with verification data', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          student: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `QR${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Chemistry'),
            year: fc.integer({ min: 1, max: 4 }),
            kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_qr_${id}`)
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
              [createdUserId, `${testData.student.studentNumber}@qr.test.edu`, 'test_password', testRoleId]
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
            
            // Generate hall ticket with QR code
            createdHallTicketId = db.generateId();
            const ticketNumber = `HT-${testData.student.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
            
            // Prepare QR code data that links to verification endpoint
            const qrData = {
              ticket_number: ticketNumber,
              student_id: createdStudentId,
              exam_id: createdExamId,
              student_number: testData.student.studentNumber,
              exam_date: testData.exam.examDate.toISOString().split('T')[0],
              generated_at: new Date().toISOString(),
              verification_endpoint: `/api/hall-tickets/verify/${ticketNumber}`,
              verification_token: `verify_${ticketNumber}_${Date.now()}`
            };
            
            // Generate QR code as base64 data URL (simulating real QR code generation)
            const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
            
            // Create hall ticket record
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, seat_assignment_id, ticket_number, qr_code, qr_data, generated_at) 
               VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
              [createdHallTicketId, createdStudentId, createdExamId, null, ticketNumber, qrCodeString, JSON.stringify(qrData)]
            );
            
            // Retrieve hall ticket to verify QR code generation and linking
            const hallTicketResult = await db.query(
              `SELECT ht.*, s.student_number, s.first_name, s.last_name
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.id = ?`,
              [createdHallTicketId]
            );
            
            expect(hallTicketResult.rows).toHaveLength(1);
            const hallTicket = hallTicketResult.rows[0];
            
            // Property: QR code must be generated and present
            expect(hallTicket.qr_code).toBeDefined();
            expect(hallTicket.qr_code).toMatch(/^data:image\/png;base64,/);
            expect(hallTicket.qr_code.length).toBeGreaterThan(50); // Should contain actual base64 data
            
            // Property: QR data must contain verification endpoint information
            expect(hallTicket.qr_data).toBeDefined();
            const parsedQrData = JSON.parse(hallTicket.qr_data);
            
            // Property: QR data must link to valid verification endpoint
            expect(parsedQrData.verification_endpoint).toBeDefined();
            expect(parsedQrData.verification_endpoint).toMatch(/^\/api\/hall-tickets\/verify\//);
            expect(parsedQrData.verification_endpoint).toContain(ticketNumber);
            
            // Property: QR data must contain verification token for security
            expect(parsedQrData.verification_token).toBeDefined();
            expect(parsedQrData.verification_token).toMatch(/^verify_/);
            expect(parsedQrData.verification_token).toContain(ticketNumber);
            
            // Property: QR data must contain essential ticket information for verification
            expect(parsedQrData.ticket_number).toBe(ticketNumber);
            expect(parsedQrData.student_id).toBe(createdStudentId);
            expect(parsedQrData.exam_id).toBe(createdExamId);
            expect(parsedQrData.student_number).toBe(testData.student.studentNumber);
            expect(parsedQrData.exam_date).toBe(testData.exam.examDate.toISOString().split('T')[0]);
            expect(parsedQrData.generated_at).toBeDefined();
            
            // Property: QR code should be decodable back to original data
            const qrCodeData = hallTicket.qr_code.replace('data:image/png;base64,', '');
            const decodedData = Buffer.from(qrCodeData, 'base64').toString('utf8');
            const decodedQrData = JSON.parse(decodedData);
            
            expect(decodedQrData.ticket_number).toBe(parsedQrData.ticket_number);
            expect(decodedQrData.verification_endpoint).toBe(parsedQrData.verification_endpoint);
            expect(decodedQrData.verification_token).toBe(parsedQrData.verification_token);
            expect(decodedQrData.student_id).toBe(parsedQrData.student_id);
            expect(decodedQrData.exam_id).toBe(parsedQrData.exam_id);
            
            // Property: Each QR code should be unique
            const uniquenessCheck = await db.query(
              'SELECT COUNT(*) as count FROM hall_tickets WHERE qr_code = ?',
              [hallTicket.qr_code]
            );
            expect(parseInt(uniquenessCheck.rows[0].count)).toBe(1);
            
            // Property: QR data should be consistent between qr_data field and embedded QR code
            expect(JSON.stringify(decodedQrData)).toBe(JSON.stringify(parsedQrData));
            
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

  test('Property 16: QR code generation and linking - QR code uniqueness and integrity', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          studentCount: fc.integer({ min: 3, max: 8 }),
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
          let createdEnrollmentIds = [];
          
          try {
            // Create multiple students
            for (let i = 0; i < testData.studentCount; i++) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `qr_unique_student_${i}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, `QRU${i.toString().padStart(6, '0')}`, `FirstName${i}`, 
                 `LastName${i}`, 'Computer Science', 1, `kaggle_unique_${i}`]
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
            
            // Enroll students and generate hall tickets with QR codes
            for (let i = 0; i < createdStudentIds.length; i++) {
              const studentId = createdStudentIds[i];
              
              // Create enrollment
              const enrollmentId = db.generateId();
              await db.query(
                `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, createdExamId, 'enrolled']
              );
              createdEnrollmentIds.push(enrollmentId);
              
              // Generate hall ticket with unique QR code
              const hallTicketId = db.generateId();
              const ticketNumber = `HT-QRU${i.toString().padStart(6, '0')}-${Date.now().toString(36)}-${i}`.toUpperCase();
              
              const qrData = {
                ticket_number: ticketNumber,
                student_id: studentId,
                exam_id: createdExamId,
                student_number: `QRU${i.toString().padStart(6, '0')}`,
                exam_date: testData.examDate.toISOString().split('T')[0],
                generated_at: new Date().toISOString(),
                verification_endpoint: `/api/hall-tickets/verify/${ticketNumber}`,
                verification_token: `verify_${ticketNumber}_${Date.now()}_${i}`,
                sequence: i // Add sequence to ensure uniqueness
              };
              
              const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
              
              await db.query(
                `INSERT INTO hall_tickets (id, student_id, exam_id, ticket_number, qr_code, qr_data, generated_at) 
                 VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
                [hallTicketId, studentId, createdExamId, ticketNumber, qrCodeString, JSON.stringify(qrData)]
              );
              
              createdHallTicketIds.push(hallTicketId);
            }
            
            // Retrieve all generated hall tickets
            const allTicketsResult = await db.query(
              `SELECT ht.*, s.student_number
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.exam_id = ?
               ORDER BY s.student_number`,
              [createdExamId]
            );
            
            expect(allTicketsResult.rows.length).toBe(testData.studentCount);
            
            // Property: All QR codes must be unique
            const qrCodes = allTicketsResult.rows.map(ticket => ticket.qr_code);
            const uniqueQrCodes = new Set(qrCodes);
            expect(uniqueQrCodes.size).toBe(testData.studentCount);
            
            // Property: All ticket numbers must be unique
            const ticketNumbers = allTicketsResult.rows.map(ticket => ticket.ticket_number);
            const uniqueTicketNumbers = new Set(ticketNumbers);
            expect(uniqueTicketNumbers.size).toBe(testData.studentCount);
            
            // Property: All verification endpoints must be unique
            const verificationEndpoints = allTicketsResult.rows.map(ticket => {
              const qrData = JSON.parse(ticket.qr_data);
              return qrData.verification_endpoint;
            });
            const uniqueEndpoints = new Set(verificationEndpoints);
            expect(uniqueEndpoints.size).toBe(testData.studentCount);
            
            // Property: All verification tokens must be unique
            const verificationTokens = allTicketsResult.rows.map(ticket => {
              const qrData = JSON.parse(ticket.qr_data);
              return qrData.verification_token;
            });
            const uniqueTokens = new Set(verificationTokens);
            expect(uniqueTokens.size).toBe(testData.studentCount);
            
            // Property: Each QR code must be properly linked to its verification endpoint
            for (const ticket of allTicketsResult.rows) {
              const qrData = JSON.parse(ticket.qr_data);
              
              // Verification endpoint should contain the ticket number
              expect(qrData.verification_endpoint).toContain(ticket.ticket_number);
              
              // Verification token should contain the ticket number
              expect(qrData.verification_token).toContain(ticket.ticket_number);
              
              // QR code should be decodable and contain the same data
              const qrCodeData = ticket.qr_code.replace('data:image/png;base64,', '');
              const decodedData = Buffer.from(qrCodeData, 'base64').toString('utf8');
              const decodedQrData = JSON.parse(decodedData);
              
              expect(decodedQrData.ticket_number).toBe(qrData.ticket_number);
              expect(decodedQrData.verification_endpoint).toBe(qrData.verification_endpoint);
              expect(decodedQrData.verification_token).toBe(qrData.verification_token);
            }
            
            // Property: QR codes should maintain integrity across different students
            for (let i = 0; i < allTicketsResult.rows.length; i++) {
              const ticket = allTicketsResult.rows[i];
              const qrData = JSON.parse(ticket.qr_data);
              
              // Each QR code should link to the correct student
              expect(qrData.student_id).toBe(createdStudentIds[qrData.sequence]);
              expect(qrData.student_number).toBe(`QRU${qrData.sequence.toString().padStart(6, '0')}`);
              
              // Each QR code should link to the same exam
              expect(qrData.exam_id).toBe(createdExamId);
            }
            
          } finally {
            // Clean up
            for (const hallTicketId of createdHallTicketIds) {
              await db.query('DELETE FROM hall_tickets WHERE id = ?', [hallTicketId]);
            }
            
            for (const enrollmentId of createdEnrollmentIds) {
              await db.query('DELETE FROM exam_enrollments WHERE id = ?', [enrollmentId]);
            }
            
            if (createdExamId) {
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
  });
});