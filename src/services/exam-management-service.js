const db = require('../database/connection');

/**
 * Exam Management Service
 * 
 * Manages exam scheduling, exam enrollments, and exam-student relationships.
 * Provides comprehensive API coverage for examination operations.
 */

class ExamManagementService {
  constructor() {
    this.examTypes = {
      'midterm': 'Mid-term Examination',
      'final': 'Final Examination',
      'quiz': 'Quiz',
      'assignment': 'Assignment Submission',
      'practical': 'Practical Examination',
      'viva': 'Viva Voce',
      'project': 'Project Presentation'
    };

    this.examStatuses = {
      'scheduled': 'Scheduled',
      'ongoing': 'Ongoing',
      'completed': 'Completed',
      'cancelled': 'Cancelled',
      'postponed': 'Postponed'
    };
  }

  /**
   * Create new exam
   * @param {Object} examData - Exam information
   * @returns {Object} Created exam or error
   */
  async createExam(examData) {
    try {
      const {
        course_id,
        title,
        description,
        exam_type,
        exam_date,
        start_time,
        end_time,
        duration_minutes,
        total_marks,
        passing_marks,
        instructions,
        room_id
      } = examData;

      // Validate required fields
      if (!course_id || !title || !exam_type || !exam_date || !start_time || !duration_minutes) {
        return {
          success: false,
          error: 'Missing required fields: course_id, title, exam_type, exam_date, start_time, duration_minutes'
        };
      }

      // Validate exam type
      if (!Object.keys(this.examTypes).includes(exam_type)) {
        return {
          success: false,
          error: `Invalid exam type. Valid types: ${Object.keys(this.examTypes).join(', ')}`
        };
      }

      // Check if course exists
      const courseResult = await db.query(
        'SELECT id, code, name FROM courses WHERE id = $1',
        [course_id]
      );

      if (courseResult.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      // Calculate end time if not provided
      let calculatedEndTime = end_time;
      if (!end_time && start_time && duration_minutes) {
        const startDateTime = new Date(`${exam_date} ${start_time}`);
        const endDateTime = new Date(startDateTime.getTime() + (duration_minutes * 60000));
        calculatedEndTime = endDateTime.toTimeString().slice(0, 8);
      }

      // Create exam
      const examResult = await db.query(
        `INSERT INTO exams (course_id, title, description, exam_type, exam_date, start_time, 
                           end_time, duration_minutes, total_marks, passing_marks, instructions, 
                           room_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'scheduled')
         RETURNING id, course_id, title, description, exam_type, exam_date, start_time, 
                   end_time, duration_minutes, total_marks, passing_marks, instructions, 
                   room_id, status, created_at`,
        [course_id, title, description, exam_type, exam_date, start_time, calculatedEndTime,
         duration_minutes, total_marks, passing_marks, instructions, room_id]
      );

      return {
        success: true,
        exam: examResult.rows[0]
      };

    } catch (error) {
      console.error('Create exam error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get exam by ID
   * @param {string} examId - Exam ID
   * @returns {Object} Exam information or error
   */
  async getExam(examId) {
    try {
      const examResult = await db.query(
        `SELECT e.*, c.code as course_code, c.name as course_name, c.department,
                COUNT(ee.student_id) as enrolled_students
         FROM exams e
         JOIN courses c ON e.course_id = c.id
         LEFT JOIN exam_enrollments ee ON e.id = ee.exam_id
         WHERE e.id = $1
         GROUP BY e.id, c.code, c.name, c.department`,
        [examId]
      );

      if (examResult.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      const exam = examResult.rows[0];
      exam.enrolled_students = parseInt(exam.enrolled_students);

      return {
        success: true,
        exam
      };

    } catch (error) {
      console.error('Get exam error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all exams with optional filters
   * @param {Object} filters - Filter criteria
   * @returns {Object} Exams list or error
   */
  async getExams(filters = {}) {
    try {
      let query = `
        SELECT e.*, c.code as course_code, c.name as course_name, c.department,
               COUNT(ee.student_id) as enrolled_students
        FROM exams e
        JOIN courses c ON e.course_id = c.id
        LEFT JOIN exam_enrollments ee ON e.id = ee.exam_id
      `;
      
      const conditions = [];
      const params = [];
      let paramCount = 0;

      // Apply filters
      if (filters.course_id) {
        paramCount++;
        conditions.push(`e.course_id = $${paramCount}`);
        params.push(filters.course_id);
      }

      if (filters.exam_type) {
        paramCount++;
        conditions.push(`e.exam_type = $${paramCount}`);
        params.push(filters.exam_type);
      }

      if (filters.status) {
        paramCount++;
        conditions.push(`e.status = $${paramCount}`);
        params.push(filters.status);
      }

      if (filters.exam_date_from && filters.exam_date_to) {
        paramCount += 2;
        conditions.push(`e.exam_date >= $${paramCount - 1} AND e.exam_date <= $${paramCount}`);
        params.push(filters.exam_date_from, filters.exam_date_to);
      }

      if (filters.department) {
        paramCount++;
        conditions.push(`c.department = $${paramCount}`);
        params.push(filters.department);
      }

      if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
      }

      query += ' GROUP BY e.id, c.code, c.name, c.department ORDER BY e.exam_date ASC, e.start_time ASC';

      const examsResult = await db.query(query, params);

      // Convert enrolled_students to integer
      const exams = examsResult.rows.map(exam => ({
        ...exam,
        enrolled_students: parseInt(exam.enrolled_students)
      }));

      return {
        success: true,
        exams
      };

    } catch (error) {
      console.error('Get exams error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update exam
   * @param {string} examId - Exam ID
   * @param {Object} updateData - Updated exam data
   * @returns {Object} Update result
   */
  async updateExam(examId, updateData) {
    try {
      const allowedFields = [
        'title', 'description', 'exam_type', 'exam_date', 'start_time', 'end_time',
        'duration_minutes', 'total_marks', 'passing_marks', 'instructions', 'room_id', 'status'
      ];

      const updates = [];
      const params = [];
      let paramCount = 0;

      // Build update query
      for (const [field, value] of Object.entries(updateData)) {
        if (allowedFields.includes(field) && value !== undefined) {
          paramCount++;
          updates.push(`${field} = $${paramCount}`);
          params.push(value);
        }
      }

      if (updates.length === 0) {
        return {
          success: false,
          error: 'No valid fields to update'
        };
      }

      // Validate exam type if being updated
      if (updateData.exam_type && !Object.keys(this.examTypes).includes(updateData.exam_type)) {
        return {
          success: false,
          error: `Invalid exam type. Valid types: ${Object.keys(this.examTypes).join(', ')}`
        };
      }

      // Validate status if being updated
      if (updateData.status && !Object.keys(this.examStatuses).includes(updateData.status)) {
        return {
          success: false,
          error: `Invalid status. Valid statuses: ${Object.keys(this.examStatuses).join(', ')}`
        };
      }

      paramCount++;
      params.push(examId);

      const query = `
        UPDATE exams 
        SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $${paramCount}
        RETURNING id, course_id, title, description, exam_type, exam_date, start_time, 
                  end_time, duration_minutes, total_marks, passing_marks, instructions, 
                  room_id, status, updated_at
      `;

      const result = await db.query(query, params);

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      return {
        success: true,
        exam: result.rows[0]
      };

    } catch (error) {
      console.error('Update exam error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Delete exam
   * @param {string} examId - Exam ID
   * @returns {Object} Delete result
   */
  async deleteExam(examId) {
    try {
      // Check if exam has enrollments
      const enrollmentCheck = await db.query(
        'SELECT COUNT(*) as count FROM exam_enrollments WHERE exam_id = $1',
        [examId]
      );

      if (parseInt(enrollmentCheck.rows[0].count) > 0) {
        return {
          success: false,
          error: 'Cannot delete exam with existing enrollments'
        };
      }

      const result = await db.query(
        'DELETE FROM exams WHERE id = $1 RETURNING id, title, exam_date',
        [examId]
      );

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      return {
        success: true,
        message: 'Exam deleted successfully',
        deletedExam: result.rows[0]
      };

    } catch (error) {
      console.error('Delete exam error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Enroll student in exam
   * @param {string} studentId - Student ID
   * @param {string} examId - Exam ID
   * @returns {Object} Enrollment result
   */
  async enrollStudentInExam(studentId, examId) {
    try {
      // Check if exam exists
      const examResult = await db.query(
        'SELECT id, course_id, status, exam_date FROM exams WHERE id = $1',
        [examId]
      );

      if (examResult.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      const exam = examResult.rows[0];

      // Check if exam is in valid status for enrollment
      if (exam.status !== 'scheduled') {
        return {
          success: false,
          error: 'Cannot enroll in exam that is not scheduled'
        };
      }

      // Check if student exists
      const studentResult = await db.query(
        'SELECT id FROM students WHERE id = $1',
        [studentId]
      );

      if (studentResult.rows.length === 0) {
        return {
          success: false,
          error: 'Student not found'
        };
      }

      // Check if student is enrolled in the course
      const courseEnrollmentResult = await db.query(
        'SELECT id FROM course_enrollments WHERE student_id = $1 AND course_id = $2',
        [studentId, exam.course_id]
      );

      if (courseEnrollmentResult.rows.length === 0) {
        return {
          success: false,
          error: 'Student must be enrolled in the course to take the exam'
        };
      }

      // Check if already enrolled in exam
      const existingEnrollment = await db.query(
        'SELECT id FROM exam_enrollments WHERE student_id = $1 AND exam_id = $2',
        [studentId, examId]
      );

      if (existingEnrollment.rows.length > 0) {
        return {
          success: false,
          error: 'Student already enrolled in this exam'
        };
      }

      // Create exam enrollment
      const enrollmentResult = await db.query(
        `INSERT INTO exam_enrollments (student_id, exam_id, enrollment_date, status)
         VALUES ($1, $2, CURRENT_TIMESTAMP, 'enrolled')
         RETURNING id, student_id, exam_id, enrollment_date, status`,
        [studentId, examId]
      );

      return {
        success: true,
        enrollment: enrollmentResult.rows[0]
      };

    } catch (error) {
      console.error('Enroll student in exam error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get student exam enrollments
   * @param {string} studentId - Student ID
   * @returns {Object} Student exam enrollments or error
   */
  async getStudentExamEnrollments(studentId) {
    try {
      const enrollmentsResult = await db.query(
        `SELECT ee.*, e.title, e.exam_type, e.exam_date, e.start_time, e.end_time,
                e.duration_minutes, e.total_marks, e.status as exam_status,
                c.code as course_code, c.name as course_name
         FROM exam_enrollments ee
         JOIN exams e ON ee.exam_id = e.id
         JOIN courses c ON e.course_id = c.id
         WHERE ee.student_id = $1
         ORDER BY e.exam_date ASC, e.start_time ASC`,
        [studentId]
      );

      return {
        success: true,
        enrollments: enrollmentsResult.rows
      };

    } catch (error) {
      console.error('Get student exam enrollments error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get exam enrollments
   * @param {string} examId - Exam ID
   * @returns {Object} Exam enrollments or error
   */
  async getExamEnrollments(examId) {
    try {
      const enrollmentsResult = await db.query(
        `SELECT ee.*, s.student_id, s.first_name, s.last_name, s.email, 
                s.department as student_department
         FROM exam_enrollments ee
         JOIN students s ON ee.student_id = s.id
         WHERE ee.exam_id = $1
         ORDER BY s.last_name, s.first_name`,
        [examId]
      );

      return {
        success: true,
        enrollments: enrollmentsResult.rows
      };

    } catch (error) {
      console.error('Get exam enrollments error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Auto-enroll course students in exam
   * @param {string} examId - Exam ID
   * @returns {Object} Auto-enrollment result
   */
  async autoEnrollCourseStudents(examId) {
    try {
      // Get exam and course info
      const examResult = await db.query(
        'SELECT id, course_id, title FROM exams WHERE id = $1',
        [examId]
      );

      if (examResult.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      const exam = examResult.rows[0];

      // Get all students enrolled in the course who are not already enrolled in the exam
      const studentsResult = await db.query(
        `SELECT ce.student_id
         FROM course_enrollments ce
         WHERE ce.course_id = $1
         AND ce.student_id NOT IN (
           SELECT ee.student_id 
           FROM exam_enrollments ee 
           WHERE ee.exam_id = $2
         )`,
        [exam.course_id, examId]
      );

      if (studentsResult.rows.length === 0) {
        return {
          success: true,
          message: 'No new students to enroll',
          enrolledCount: 0
        };
      }

      // Enroll all eligible students
      const enrollmentPromises = studentsResult.rows.map(student => 
        db.query(
          `INSERT INTO exam_enrollments (student_id, exam_id, enrollment_date, status)
           VALUES ($1, $2, CURRENT_TIMESTAMP, 'enrolled')`,
          [student.student_id, examId]
        )
      );

      await Promise.all(enrollmentPromises);

      return {
        success: true,
        message: `Successfully enrolled ${studentsResult.rows.length} students in exam`,
        enrolledCount: studentsResult.rows.length
      };

    } catch (error) {
      console.error('Auto-enroll course students error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get exam statistics
   * @param {string} examId - Exam ID
   * @returns {Object} Exam statistics or error
   */
  async getExamStatistics(examId) {
    try {
      // Get basic exam info
      const examResult = await db.query(
        `SELECT e.*, c.code as course_code, c.name as course_name
         FROM exams e
         JOIN courses c ON e.course_id = c.id
         WHERE e.id = $1`,
        [examId]
      );

      if (examResult.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      const exam = examResult.rows[0];

      // Get enrollment statistics
      const statsResult = await db.query(
        `SELECT 
           COUNT(*) as total_enrolled,
           COUNT(CASE WHEN status = 'enrolled' THEN 1 END) as active_enrollments,
           COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed,
           COUNT(CASE WHEN status = 'absent' THEN 1 END) as absent
         FROM exam_enrollments 
         WHERE exam_id = $1`,
        [examId]
      );

      // Get course enrollment count for comparison
      const courseStatsResult = await db.query(
        'SELECT COUNT(*) as course_enrolled FROM course_enrollments WHERE course_id = $1',
        [exam.course_id]
      );

      const stats = statsResult.rows[0];
      const courseStats = courseStatsResult.rows[0];

      return {
        success: true,
        statistics: {
          exam: {
            id: exam.id,
            title: exam.title,
            exam_date: exam.exam_date,
            status: exam.status
          },
          enrollments: {
            total_enrolled: parseInt(stats.total_enrolled),
            active_enrollments: parseInt(stats.active_enrollments),
            completed: parseInt(stats.completed),
            absent: parseInt(stats.absent),
            course_total: parseInt(courseStats.course_enrolled),
            enrollment_percentage: courseStats.course_enrolled > 0 
              ? Math.round((stats.total_enrolled / courseStats.course_enrolled) * 100)
              : 0
          }
        }
      };

    } catch (error) {
      console.error('Get exam statistics error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get available exam types
   * @returns {Object} Exam types
   */
  getExamTypes() {
    return {
      success: true,
      examTypes: this.examTypes
    };
  }

  /**
   * Get available exam statuses
   * @returns {Object} Exam statuses
   */
  getExamStatuses() {
    return {
      success: true,
      examStatuses: this.examStatuses
    };
  }
}

module.exports = ExamManagementService;