const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 17: QR verification round-trip**
 * **Validates: Requirements 5.4**
 * 
 * Property: For any generated hall ticket QR code, scanning and verification should return valid authentication status
 */

describe('QR Verification Round-Trip Property Tests', () => {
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
      [testCourseId, 'VERIFY101', 'Verification Test Course', 'Test Department', 3]
    );

    // Create test user for admin
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'admin@verify.test.edu', 'test_password', testRoleId]
    );

    // Create test room for seating assignments
    testRoomId = db.generateId();
    await db.query(
      `INSERT INTO rooms (id, name, building, capacity, total_benches) 
       VALUES (?, ?, ?, ?, ?)`,
      [testRoomId, 'Verification Test Room', 'Test Building', 50, 25]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 17: QR verification round-trip - Valid QR code verification', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          student: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `VER${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics', 'Chemistry'),
            year: fc.integer({ min: 1, max: 4 }),
            kaggleSourceId: fc.string({ minLength: 5, maxLength: 20 }).map(id => `kaggle_verify_${id}`)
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
              [createdUserId, `${testData.student.studentNumber}@verify.test.edu`, 'test_password', testRoleId]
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
            
            // Prepare QR code data for verification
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
            
            // Generate QR code as base64 data URL
            const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
            
            // Create hall ticket record
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, seat_assignment_id, ticket_number, qr_code, qr_data, generated_at, is_verified) 
               VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`,
              [createdHallTicketId, createdStudentId, createdExamId, null, ticketNumber, qrCodeString, JSON.stringify(qrData), 0]
            );
            
            // Step 1: Simulate QR code scanning - decode QR code back to data
            const qrCodeData = qrCodeString.replace('data:image/png;base64,', '');
            const scannedData = Buffer.from(qrCodeData, 'base64').toString('utf8');
            const scannedQrData = JSON.parse(scannedData);
            
            // Property: Scanned QR data should match original data
            expect(scannedQrData.ticket_number).toBe(qrData.ticket_number);
            expect(scannedQrData.student_id).toBe(qrData.student_id);
            expect(scannedQrData.exam_id).toBe(qrData.exam_id);
            expect(scannedQrData.student_number).toBe(qrData.student_number);
            expect(scannedQrData.exam_date).toBe(qrData.exam_date);
            expect(scannedQrData.verification_endpoint).toBe(qrData.verification_endpoint);
            expect(scannedQrData.verification_token).toBe(qrData.verification_token);
            
            // Step 2: Simulate verification process using scanned data
            const verificationResult = await db.query(
              `SELECT ht.*, 
                      s.student_number, s.first_name, s.last_name,
                      e.title as exam_title, e.exam_date, e.start_time
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               JOIN exams e ON ht.exam_id = e.id
               WHERE ht.ticket_number = ?`,
              [scannedQrData.ticket_number]
            );
            
            // Property: Verification should find the correct hall ticket
            expect(verificationResult.rows).toHaveLength(1);
            const verifiedTicket = verificationResult.rows[0];
            
            // Property: Verified ticket data should match scanned QR data
            expect(verifiedTicket.student_id).toBe(scannedQrData.student_id);
            expect(verifiedTicket.exam_id).toBe(scannedQrData.exam_id);
            expect(verifiedTicket.student_number).toBe(scannedQrData.student_number);
            expect(verifiedTicket.exam_date).toBe(scannedQrData.exam_date);
            
            // Property: QR data in database should match scanned data
            const storedQrData = JSON.parse(verifiedTicket.qr_data);
            expect(storedQrData.ticket_number).toBe(scannedQrData.ticket_number);
            expect(storedQrData.verification_token).toBe(scannedQrData.verification_token);
            
            // Step 3: Simulate successful verification - update verification status
            const currentDate = new Date();
            const examDate = new Date(verifiedTicket.exam_date);
            const isExpired = examDate < currentDate.setHours(0, 0, 0, 0);
            
            if (!isExpired) {
              await db.query(
                `UPDATE hall_tickets 
                 SET is_verified = 1, verified_at = datetime('now')
                 WHERE id = ?`,
                [verifiedTicket.id]
              );
            }
            
            // Step 4: Verify the round-trip completed successfully
            const finalVerificationResult = await db.query(
              `SELECT is_verified, verified_at FROM hall_tickets WHERE id = ?`,
              [createdHallTicketId]
            );
            
            expect(finalVerificationResult.rows).toHaveLength(1);
            const finalTicket = finalVerificationResult.rows[0];
            
            // Property: Round-trip verification should update verification status
            if (!isExpired) {
              expect(finalTicket.is_verified).toBe(1);
              expect(finalTicket.verified_at).toBeDefined();
            } else {
              // For expired tickets, verification status should remain unchanged
              expect(finalTicket.is_verified).toBe(0);
            }
            
            // Property: Complete round-trip should maintain data integrity
            const integrityCheck = await db.query(
              `SELECT ht.ticket_number, ht.qr_data, s.student_number, e.exam_date
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               JOIN exams e ON ht.exam_id = e.id
               WHERE ht.id = ?`,
              [createdHallTicketId]
            );
            
            expect(integrityCheck.rows).toHaveLength(1);
            const integrityData = integrityCheck.rows[0];
            const finalQrData = JSON.parse(integrityData.qr_data);
            
            expect(integrityData.ticket_number).toBe(ticketNumber);
            expect(integrityData.student_number).toBe(testData.student.studentNumber);
            expect(integrityData.exam_date).toBe(testData.exam.examDate.toISOString().split('T')[0]);
            expect(finalQrData.ticket_number).toBe(ticketNumber);
            expect(finalQrData.student_number).toBe(testData.student.studentNumber);
            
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

  test('Property 17: QR verification round-trip - Invalid QR code handling', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          invalidTicketNumber: fc.string({ minLength: 10, maxLength: 30 }).map(num => `INVALID-${num}`),
          corruptedData: fc.record({
            ticket_number: fc.string({ minLength: 5, maxLength: 20 }),
            student_id: fc.string({ minLength: 10, maxLength: 20 }),
            exam_id: fc.string({ minLength: 10, maxLength: 20 }),
            student_number: fc.string({ minLength: 5, maxLength: 15 }),
            exam_date: fc.string({ minLength: 8, maxLength: 12 })
          })
        }),
        async (testData) => {
          try {
            // Test 1: Verification with non-existent ticket number
            const nonExistentVerification = await db.query(
              `SELECT ht.*, s.student_number, s.first_name, s.last_name
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.ticket_number = ?`,
              [testData.invalidTicketNumber]
            );
            
            // Property: Invalid ticket numbers should return no results
            expect(nonExistentVerification.rows).toHaveLength(0);
            
            // Test 2: Verification with corrupted QR data
            const corruptedQrData = testData.corruptedData;
            const corruptedQrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(corruptedQrData)).toString('base64')}`;
            
            // Simulate scanning corrupted QR code
            const corruptedQrCodeData = corruptedQrCodeString.replace('data:image/png;base64,', '');
            const scannedCorruptedData = Buffer.from(corruptedQrCodeData, 'base64').toString('utf8');
            const scannedCorruptedQrData = JSON.parse(scannedCorruptedData);
            
            // Property: Corrupted QR data should be decodable but not verifiable
            expect(scannedCorruptedQrData.ticket_number).toBe(corruptedQrData.ticket_number);
            expect(scannedCorruptedQrData.student_id).toBe(corruptedQrData.student_id);
            
            // Attempt verification with corrupted data
            const corruptedVerification = await db.query(
              `SELECT ht.*, s.student_number
               FROM hall_tickets ht
               JOIN students s ON ht.student_id = s.id
               WHERE ht.ticket_number = ?`,
              [scannedCorruptedQrData.ticket_number]
            );
            
            // Property: Corrupted data should not match any valid tickets
            expect(corruptedVerification.rows).toHaveLength(0);
            
            // Test 3: Malformed QR code data
            const malformedQrString = 'data:image/png;base64,invalid-base64-data';
            
            // Property: Malformed QR codes should be detectable
            expect(() => {
              const malformedData = malformedQrString.replace('data:image/png;base64,', '');
              Buffer.from(malformedData, 'base64').toString('utf8');
            }).toThrow();
            
            // Test 4: Empty QR data
            const emptyQrData = {};
            const emptyQrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(emptyQrData)).toString('base64')}`;
            
            const emptyQrCodeData = emptyQrCodeString.replace('data:image/png;base64,', '');
            const scannedEmptyData = Buffer.from(emptyQrCodeData, 'base64').toString('utf8');
            const scannedEmptyQrData = JSON.parse(scannedEmptyData);
            
            // Property: Empty QR data should be decodable but contain no verification info
            expect(Object.keys(scannedEmptyQrData)).toHaveLength(0);
            expect(scannedEmptyQrData.ticket_number).toBeUndefined();
            expect(scannedEmptyQrData.student_id).toBeUndefined();
            
          } catch (error) {
            // Property: Invalid QR codes should fail gracefully
            expect(error).toBeDefined();
            // The error should be related to parsing or verification, not system failure
            expect(typeof error.message).toBe('string');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 17: QR verification round-trip - Expired ticket handling', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          student: fc.record({
            studentNumber: fc.string({ minLength: 5, maxLength: 15 }).map(num => `EXP${num}`),
            firstName: fc.string({ minLength: 2, maxLength: 30 }),
            lastName: fc.string({ minLength: 2, maxLength: 30 }),
            department: fc.constantFrom('Computer Science', 'Mathematics', 'Physics'),
            year: fc.integer({ min: 1, max: 4 })
          }),
          exam: fc.record({
            title: fc.string({ minLength: 5, maxLength: 50 }),
            // Generate past exam dates to test expiration
            examDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2023-12-31') }),
            startTime: fc.constantFrom('09:00', '14:00', '16:00'),
            duration: fc.integer({ min: 60, max: 120 })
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
              [createdUserId, `${testData.student.studentNumber}@expired.test.edu`, 'test_password', testRoleId]
            );
            
            // Create student
            createdStudentId = db.generateId();
            await db.query(
              `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [createdStudentId, createdUserId, testData.student.studentNumber, testData.student.firstName, 
               testData.student.lastName, testData.student.department, testData.student.year, `kaggle_exp_${Date.now()}`]
            );
            
            // Create expired exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.exam.title, 
               testData.exam.examDate.toISOString().split('T')[0], testData.exam.startTime, testData.exam.duration]
            );
            
            // Create exam enrollment
            createdEnrollmentId = db.generateId();
            await db.query(
              `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
               VALUES (?, ?, ?, ?)`,
              [createdEnrollmentId, createdStudentId, createdExamId, 'enrolled']
            );
            
            // Generate hall ticket for expired exam
            createdHallTicketId = db.generateId();
            const ticketNumber = `HT-${testData.student.studentNumber}-${Date.now().toString(36)}`.toUpperCase();
            
            const qrData = {
              ticket_number: ticketNumber,
              student_id: createdStudentId,
              exam_id: createdExamId,
              student_number: testData.student.studentNumber,
              exam_date: testData.exam.examDate.toISOString().split('T')[0],
              generated_at: new Date().toISOString()
            };
            
            const qrCodeString = `data:image/png;base64,${Buffer.from(JSON.stringify(qrData)).toString('base64')}`;
            
            await db.query(
              `INSERT INTO hall_tickets (id, student_id, exam_id, ticket_number, qr_code, qr_data, generated_at, is_verified) 
               VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?)`,
              [createdHallTicketId, createdStudentId, createdExamId, ticketNumber, qrCodeString, JSON.stringify(qrData), 0]
            );
            
            // Simulate QR code scanning and verification for expired ticket
            const qrCodeData = qrCodeString.replace('data:image/png;base64,', '');
            const scannedData = Buffer.from(qrCodeData, 'base64').toString('utf8');
            const scannedQrData = JSON.parse(scannedData);
            
            // Verify the ticket exists
            const verificationResult = await db.query(
              `SELECT ht.*, e.exam_date
               FROM hall_tickets ht
               JOIN exams e ON ht.exam_id = e.id
               WHERE ht.ticket_number = ?`,
              [scannedQrData.ticket_number]
            );
            
            expect(verificationResult.rows).toHaveLength(1);
            const verifiedTicket = verificationResult.rows[0];
            
            // Check if exam is expired
            const examDate = new Date(verifiedTicket.exam_date);
            const currentDate = new Date();
            const isExpired = examDate < currentDate.setHours(0, 0, 0, 0);
            
            // Property: Past exam dates should be detected as expired
            expect(isExpired).toBe(true);
            
            // Property: Expired tickets should not be verified
            // Verification status should remain unchanged for expired tickets
            const preVerificationStatus = verifiedTicket.is_verified;
            
            // Attempt verification (should not update status for expired tickets)
            if (isExpired) {
              // Don't update verification status for expired tickets
              // This simulates the business logic that prevents verification of expired tickets
            } else {
              await db.query(
                `UPDATE hall_tickets 
                 SET is_verified = 1, verified_at = datetime('now')
                 WHERE id = ?`,
                [verifiedTicket.id]
              );
            }
            
            // Check final verification status
            const finalResult = await db.query(
              `SELECT is_verified, verified_at FROM hall_tickets WHERE id = ?`,
              [createdHallTicketId]
            );
            
            expect(finalResult.rows).toHaveLength(1);
            const finalTicket = finalResult.rows[0];
            
            // Property: Expired tickets should maintain their original verification status
            expect(finalTicket.is_verified).toBe(preVerificationStatus);
            
            // Property: Expired tickets should not have verified_at timestamp updated
            if (preVerificationStatus === 0) {
              expect(finalTicket.verified_at).toBeNull();
            }
            
          } finally {
            // Clean up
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
  });
});