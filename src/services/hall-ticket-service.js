const db = require('../database/connection');
const QRCode = require('qrcode');
const crypto = require('crypto');

/**
 * Hall Ticket Service
 * 
 * Manages automatic hall ticket generation for scheduled exams with QR code verification,
 * student details, exam information, and seating assignments.
 */

class HallTicketService {
  constructor() {
    this.ticketStatuses = {
      'generated': 'Generated - Ready for download',
      'downloaded': 'Downloaded by student',
      'verified': 'Verified at exam venue',
      'expired': 'Expired - Past exam date'
    };
  }

  /**
   * Generate hall ticket for a student and exam
   * @param {Object} ticketData - Hall ticket generation parameters
   * @returns {Object} Generated hall ticket or error
   */
  async generateHallTicket(ticketData) {
    try {
      const { student_id, exam_id, generated_by } = ticketData;

      // Validate required fields
      if (!student_id || !exam_id) {
        return {
          success: false,
          error: 'Missing required fields: student_id, exam_id'
        };
      }

      // Check if student exists and get details
      const studentResult = await db.query(
        `SELECT s.*, u.email
         FROM students s
         JOIN users u ON s.user_id = u.id
         WHERE s.id = $1`,
        [student_id]
      );

      if (studentResult.rows.length === 0) {
        return {
          success: false,
          error: 'Student not found'
        };
      }

      const student = studentResult.rows[0];

      // Check if exam exists and get details
      const examResult = await db.query(
        `SELECT e.*, c.code as course_code, c.name as course_name
         FROM exams e
         JOIN courses c ON e.course_id = c.id
         WHERE e.id = $1`,
        [exam_id]
      );

      if (examResult.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      const exam = examResult.rows[0];

      // Check if student is enrolled in the exam
      const enrollmentResult = await db.query(
        `SELECT * FROM exam_enrollments 
         WHERE student_id = $1 AND exam_id = $2 AND status = 'enrolled'`,
        [student_id, exam_id]
      );

      if (enrollmentResult.rows.length === 0) {
        return {
          success: false,
          error: 'Student is not enrolled in this exam'
        };
      }

      // Check if hall ticket already exists
      const existingTicketResult = await db.query(
        `SELECT * FROM hall_tickets 
         WHERE student_id = $1 AND exam_id = $2`,
        [student_id, exam_id]
      );

      if (existingTicketResult.rows.length > 0) {
        return {
          success: false,
          error: 'Hall ticket already exists for this student and exam'
        };
      }

      // Get seating assignment if available
      const seatingResult = await db.query(
        `SELECT sa.*, sp.room_id, r.name as room_name, r.building
         FROM seat_assignments sa
         JOIN seating_plans sp ON sa.seating_plan_id = sp.id
         JOIN rooms r ON sp.room_id = r.id
         WHERE sa.student_id = $1 AND sp.exam_id = $2 AND sp.is_finalized = true`,
        [student_id, exam_id]
      );

      let seatAssignment = null;
      if (seatingResult.rows.length > 0) {
        seatAssignment = seatingResult.rows[0];
      }

      // Generate unique ticket number
      const ticketNumber = this.generateTicketNumber(student.student_number, exam.id);

      // Prepare QR code data
      const qrData = {
        ticket_number: ticketNumber,
        student_id: student_id,
        exam_id: exam_id,
        student_number: student.student_number,
        exam_date: exam.exam_date,
        generated_at: new Date().toISOString()
      };

      // Generate QR code
      const qrCodeString = await this.generateQRCode(qrData);

      // Create hall ticket record
      const hallTicketResult = await db.query(
        `INSERT INTO hall_tickets (
          student_id, exam_id, seat_assignment_id, ticket_number, 
          qr_code, qr_data, generated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
        RETURNING id, student_id, exam_id, ticket_number, generated_at`,
        [
          student_id,
          exam_id,
          seatAssignment ? seatAssignment.id : null,
          ticketNumber,
          qrCodeString,
          JSON.stringify(qrData)
        ]
      );

      const hallTicket = hallTicketResult.rows[0];

      // Prepare complete hall ticket data
      const completeHallTicket = {
        id: hallTicket.id,
        ticket_number: hallTicket.ticket_number,
        generated_at: hallTicket.generated_at,
        student: {
          id: student.id,
          student_number: student.student_number,
          first_name: student.first_name,
          last_name: student.last_name,
          department: student.department,
          year: student.year,
          email: student.email
        },
        exam: {
          id: exam.id,
          title: exam.title,
          course_code: exam.course_code,
          course_name: exam.course_name,
          exam_date: exam.exam_date,
          start_time: exam.start_time,
          duration: exam.duration,
          total_marks: exam.total_marks,
          instructions: exam.instructions
        },
        seating: seatAssignment ? {
          seat_number: seatAssignment.seat_number,
          bench_number: seatAssignment.bench_number,
          row_number: seatAssignment.row_number,
          room_name: seatAssignment.room_name,
          building: seatAssignment.building
        } : null,
        qr_code: qrCodeString,
        qr_data: qrData
      };

      return {
        success: true,
        hallTicket: completeHallTicket
      };

    } catch (error) {
      console.error('Generate hall ticket error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Generate hall tickets for all enrolled students in an exam
   * @param {Object} batchData - Batch generation parameters
   * @returns {Object} Batch generation results
   */
  async generateHallTicketsForExam(batchData) {
    try {
      const { exam_id, generated_by } = batchData;

      if (!exam_id) {
        return {
          success: false,
          error: 'Missing required field: exam_id'
        };
      }

      // Get all enrolled students for the exam
      const enrolledStudentsResult = await db.query(
        `SELECT ee.student_id, s.student_number, s.first_name, s.last_name
         FROM exam_enrollments ee
         JOIN students s ON ee.student_id = s.id
         WHERE ee.exam_id = $1 AND ee.status = 'enrolled'
         ORDER BY s.student_number`,
        [exam_id]
      );

      if (enrolledStudentsResult.rows.length === 0) {
        return {
          success: false,
          error: 'No enrolled students found for this exam'
        };
      }

      const enrolledStudents = enrolledStudentsResult.rows;
      const results = {
        total_students: enrolledStudents.length,
        generated: 0,
        skipped: 0,
        errors: 0,
        tickets: [],
        error_details: []
      };

      // Generate hall ticket for each enrolled student
      for (const student of enrolledStudents) {
        const ticketResult = await this.generateHallTicket({
          student_id: student.student_id,
          exam_id: exam_id,
          generated_by: generated_by
        });

        if (ticketResult.success) {
          results.generated++;
          results.tickets.push({
            student_number: student.student_number,
            student_name: `${student.first_name} ${student.last_name}`,
            ticket_number: ticketResult.hallTicket.ticket_number,
            status: 'generated'
          });
        } else {
          if (ticketResult.error.includes('already exists')) {
            results.skipped++;
            results.tickets.push({
              student_number: student.student_number,
              student_name: `${student.first_name} ${student.last_name}`,
              status: 'skipped',
              reason: 'Already exists'
            });
          } else {
            results.errors++;
            results.error_details.push({
              student_number: student.student_number,
              student_name: `${student.first_name} ${student.last_name}`,
              error: ticketResult.error
            });
          }
        }
      }

      return {
        success: true,
        results: results
      };

    } catch (error) {
      console.error('Batch generate hall tickets error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get hall ticket by ID
   * @param {string} hallTicketId - Hall ticket ID
   * @returns {Object} Hall ticket details or error
   */
  async getHallTicket(hallTicketId) {
    try {
      const ticketResult = await db.query(
        `SELECT ht.*, 
                s.student_number, s.first_name, s.last_name, s.department, s.year,
                u.email,
                e.title as exam_title, e.exam_date, e.start_time, e.duration,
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
         WHERE ht.id = $1`,
        [hallTicketId]
      );

      if (ticketResult.rows.length === 0) {
        return {
          success: false,
          error: 'Hall ticket not found'
        };
      }

      const ticket = ticketResult.rows[0];

      const hallTicket = {
        id: ticket.id,
        ticket_number: ticket.ticket_number,
        generated_at: ticket.generated_at,
        is_verified: ticket.is_verified,
        verified_at: ticket.verified_at,
        student: {
          id: ticket.student_id,
          student_number: ticket.student_number,
          first_name: ticket.first_name,
          last_name: ticket.last_name,
          department: ticket.department,
          year: ticket.year,
          email: ticket.email
        },
        exam: {
          id: ticket.exam_id,
          title: ticket.exam_title,
          course_code: ticket.course_code,
          course_name: ticket.course_name,
          exam_date: ticket.exam_date,
          start_time: ticket.start_time,
          duration: ticket.duration
        },
        seating: ticket.seat_number ? {
          seat_number: ticket.seat_number,
          bench_number: ticket.bench_number,
          row_number: ticket.row_number,
          room_name: ticket.room_name,
          building: ticket.building
        } : null,
        qr_code: ticket.qr_code,
        qr_data: JSON.parse(ticket.qr_data)
      };

      return {
        success: true,
        hallTicket: hallTicket
      };

    } catch (error) {
      console.error('Get hall ticket error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get hall ticket by student and exam
   * @param {string} studentId - Student ID
   * @param {string} examId - Exam ID
   * @returns {Object} Hall ticket details or error
   */
  async getStudentHallTicket(studentId, examId) {
    try {
      const ticketResult = await db.query(
        `SELECT id FROM hall_tickets 
         WHERE student_id = $1 AND exam_id = $2`,
        [studentId, examId]
      );

      if (ticketResult.rows.length === 0) {
        return {
          success: false,
          error: 'Hall ticket not found for this student and exam'
        };
      }

      return await this.getHallTicket(ticketResult.rows[0].id);

    } catch (error) {
      console.error('Get student hall ticket error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Verify QR code and return ticket information
   * @param {string} qrData - QR code data
   * @returns {Object} Verification result
   */
  async verifyQRCode(qrData) {
    try {
      let parsedData;
      
      try {
        parsedData = typeof qrData === 'string' ? JSON.parse(qrData) : qrData;
      } catch (parseError) {
        return {
          success: false,
          error: 'Invalid QR code format'
        };
      }

      if (!parsedData.ticket_number || !parsedData.student_id || !parsedData.exam_id) {
        return {
          success: false,
          error: 'Invalid QR code data - missing required fields'
        };
      }

      // Find hall ticket by ticket number
      const ticketResult = await db.query(
        `SELECT ht.*, 
                s.student_number, s.first_name, s.last_name,
                e.title as exam_title, e.exam_date, e.start_time
         FROM hall_tickets ht
         JOIN students s ON ht.student_id = s.id
         JOIN exams e ON ht.exam_id = e.id
         WHERE ht.ticket_number = $1`,
        [parsedData.ticket_number]
      );

      if (ticketResult.rows.length === 0) {
        return {
          success: false,
          error: 'Hall ticket not found'
        };
      }

      const ticket = ticketResult.rows[0];

      // Verify QR data matches ticket data
      if (ticket.student_id !== parsedData.student_id || ticket.exam_id !== parsedData.exam_id) {
        return {
          success: false,
          error: 'QR code data does not match hall ticket'
        };
      }

      // Check if exam date is valid
      const examDate = new Date(ticket.exam_date);
      const currentDate = new Date();
      const isExpired = examDate < currentDate.setHours(0, 0, 0, 0);

      // Update verification status if not already verified
      if (!ticket.is_verified && !isExpired) {
        await db.query(
          `UPDATE hall_tickets 
           SET is_verified = true, verified_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [ticket.id]
        );
      }

      return {
        success: true,
        verification: {
          ticket_number: ticket.ticket_number,
          student: {
            student_number: ticket.student_number,
            name: `${ticket.first_name} ${ticket.last_name}`
          },
          exam: {
            title: ticket.exam_title,
            date: ticket.exam_date,
            start_time: ticket.start_time
          },
          is_verified: !isExpired,
          is_expired: isExpired,
          verified_at: ticket.verified_at || (isExpired ? null : new Date().toISOString())
        }
      };

    } catch (error) {
      console.error('Verify QR code error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Generate unique ticket number
   * @param {string} studentNumber - Student number
   * @param {string} examId - Exam ID
   * @returns {string} Unique ticket number
   */
  generateTicketNumber(studentNumber, examId) {
    const timestamp = Date.now().toString(36);
    const examHash = crypto.createHash('md5').update(examId).digest('hex').substring(0, 6);
    return `HT-${studentNumber}-${examHash}-${timestamp}`.toUpperCase();
  }

  /**
   * Generate QR code from data
   * @param {Object} data - Data to encode in QR code
   * @returns {Promise<string>} QR code as base64 string
   */
  async generateQRCode(data) {
    try {
      const qrString = JSON.stringify(data);
      const qrCodeDataURL = await QRCode.toDataURL(qrString, {
        errorCorrectionLevel: 'M',
        type: 'image/png',
        quality: 0.92,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        }
      });
      
      return qrCodeDataURL;
    } catch (error) {
      throw new Error(`QR code generation failed: ${error.message}`);
    }
  }

  /**
   * Get hall tickets for an exam
   * @param {string} examId - Exam ID
   * @returns {Object} Hall tickets list or error
   */
  async getExamHallTickets(examId) {
    try {
      const ticketsResult = await db.query(
        `SELECT ht.id, ht.ticket_number, ht.generated_at, ht.is_verified,
                s.student_number, s.first_name, s.last_name,
                sa.seat_number, sa.bench_number, r.name as room_name
         FROM hall_tickets ht
         JOIN students s ON ht.student_id = s.id
         LEFT JOIN seat_assignments sa ON ht.seat_assignment_id = sa.id
         LEFT JOIN seating_plans sp ON sa.seating_plan_id = sp.id
         LEFT JOIN rooms r ON sp.room_id = r.id
         WHERE ht.exam_id = $1
         ORDER BY s.student_number`,
        [examId]
      );

      return {
        success: true,
        hallTickets: ticketsResult.rows.map(ticket => ({
          id: ticket.id,
          ticket_number: ticket.ticket_number,
          generated_at: ticket.generated_at,
          is_verified: ticket.is_verified,
          student: {
            student_number: ticket.student_number,
            name: `${ticket.first_name} ${ticket.last_name}`
          },
          seating: ticket.seat_number ? {
            seat_number: ticket.seat_number,
            bench_number: ticket.bench_number,
            room_name: ticket.room_name
          } : null
        }))
      };

    } catch (error) {
      console.error('Get exam hall tickets error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = HallTicketService;