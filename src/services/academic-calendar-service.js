const db = require('../database/connection');

/**
 * Academic Calendar Service
 * 
 * Manages courses, syllabus, academic calendar events, and course enrollments.
 * Provides comprehensive API coverage for academic operations.
 */

class AcademicCalendarService {
  constructor() {
    this.eventTypes = {
      'course_start': 'Course Start Date',
      'course_end': 'Course End Date',
      'exam_date': 'Examination Date',
      'assignment_due': 'Assignment Due Date',
      'holiday': 'Academic Holiday',
      'semester_break': 'Semester Break',
      'registration_open': 'Course Registration Opens',
      'registration_close': 'Course Registration Closes'
    };
  }

  /**
   * Create new course
   * @param {Object} courseData - Course information
   * @returns {Object} Created course or error
   */
  async createCourse(courseData) {
    try {
      const { 
        code, 
        name, 
        description, 
        credits, 
        department, 
        semester, 
        academic_year,
        instructor_id,
        max_enrollment = 100
      } = courseData;

      // Validate required fields
      if (!code || !name || !credits || !department || !semester || !academic_year) {
        return {
          success: false,
          error: 'Missing required fields: code, name, credits, department, semester, academic_year'
        };
      }

      // Check if course code already exists for this academic year
      const existingCourse = await db.query(
        'SELECT id FROM courses WHERE code = $1 AND academic_year = $2',
        [code, academic_year]
      );

      if (existingCourse.rows.length > 0) {
        return {
          success: false,
          error: 'Course code already exists for this academic year'
        };
      }

      // Create course
      const courseResult = await db.query(
        `INSERT INTO courses (code, name, description, credits, department, semester, 
                             academic_year, instructor_id, max_enrollment)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, code, name, description, credits, department, semester, 
                   academic_year, instructor_id, max_enrollment, created_at`,
        [code, name, description, credits, department, semester, academic_year, instructor_id, max_enrollment]
      );

      return {
        success: true,
        course: courseResult.rows[0]
      };

    } catch (error) {
      console.error('Create course error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get course by ID
   * @param {string} courseId - Course ID
   * @returns {Object} Course information or error
   */
  async getCourse(courseId) {
    try {
      const courseResult = await db.query(
        `SELECT c.*, u.email as instructor_email, u.id as instructor_user_id
         FROM courses c
         LEFT JOIN users u ON c.instructor_id = u.id
         WHERE c.id = $1`,
        [courseId]
      );

      if (courseResult.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      const course = courseResult.rows[0];

      // Get enrollment count
      const enrollmentResult = await db.query(
        'SELECT COUNT(*) as enrollment_count FROM students WHERE id IN (SELECT student_id FROM course_enrollments WHERE course_id = $1)',
        [courseId]
      );

      course.current_enrollment = parseInt(enrollmentResult.rows[0].enrollment_count);

      return {
        success: true,
        course
      };

    } catch (error) {
      console.error('Get course error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all courses with optional filters
   * @param {Object} filters - Filter criteria
   * @returns {Object} Courses list or error
   */
  async getCourses(filters = {}) {
    try {
      let query = `
        SELECT c.*, u.email as instructor_email, u.id as instructor_user_id,
               COUNT(ce.student_id) as current_enrollment
        FROM courses c
        LEFT JOIN users u ON c.instructor_id = u.id
        LEFT JOIN course_enrollments ce ON c.id = ce.course_id
      `;
      
      const conditions = [];
      const params = [];
      let paramCount = 0;

      // Apply filters
      if (filters.department) {
        paramCount++;
        conditions.push(`c.department = $${paramCount}`);
        params.push(filters.department);
      }

      if (filters.semester) {
        paramCount++;
        conditions.push(`c.semester = $${paramCount}`);
        params.push(filters.semester);
      }

      if (filters.academic_year) {
        paramCount++;
        conditions.push(`c.academic_year = $${paramCount}`);
        params.push(filters.academic_year);
      }

      if (filters.instructor_id) {
        paramCount++;
        conditions.push(`c.instructor_id = $${paramCount}`);
        params.push(filters.instructor_id);
      }

      if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
      }

      query += ' GROUP BY c.id, u.email, u.id ORDER BY c.code';

      const coursesResult = await db.query(query, params);

      return {
        success: true,
        courses: coursesResult.rows
      };

    } catch (error) {
      console.error('Get courses error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update course
   * @param {string} courseId - Course ID
   * @param {Object} updateData - Updated course data
   * @returns {Object} Update result
   */
  async updateCourse(courseId, updateData) {
    try {
      const allowedFields = [
        'name', 'description', 'credits', 'department', 'semester',
        'academic_year', 'instructor_id', 'max_enrollment'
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

      paramCount++;
      params.push(courseId);

      const query = `
        UPDATE courses 
        SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $${paramCount}
        RETURNING id, code, name, description, credits, department, semester, 
                  academic_year, instructor_id, max_enrollment, updated_at
      `;

      const result = await db.query(query, params);

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      return {
        success: true,
        course: result.rows[0]
      };

    } catch (error) {
      console.error('Update course error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Delete course
   * @param {string} courseId - Course ID
   * @returns {Object} Delete result
   */
  async deleteCourse(courseId) {
    try {
      // Check if course has enrollments
      const enrollmentCheck = await db.query(
        'SELECT COUNT(*) as count FROM course_enrollments WHERE course_id = $1',
        [courseId]
      );

      if (parseInt(enrollmentCheck.rows[0].count) > 0) {
        return {
          success: false,
          error: 'Cannot delete course with existing enrollments'
        };
      }

      const result = await db.query(
        'DELETE FROM courses WHERE id = $1 RETURNING id, code, name',
        [courseId]
      );

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      return {
        success: true,
        message: 'Course deleted successfully',
        deletedCourse: result.rows[0]
      };

    } catch (error) {
      console.error('Delete course error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Enroll student in course
   * @param {string} studentId - Student ID
   * @param {string} courseId - Course ID
   * @returns {Object} Enrollment result
   */
  async enrollStudent(studentId, courseId) {
    try {
      // Check if course exists and get enrollment info
      const courseResult = await db.query(
        'SELECT id, max_enrollment FROM courses WHERE id = $1',
        [courseId]
      );

      if (courseResult.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      const course = courseResult.rows[0];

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

      // Check if already enrolled
      const existingEnrollment = await db.query(
        'SELECT id FROM course_enrollments WHERE student_id = $1 AND course_id = $2',
        [studentId, courseId]
      );

      if (existingEnrollment.rows.length > 0) {
        return {
          success: false,
          error: 'Student already enrolled in this course'
        };
      }

      // Check enrollment capacity
      const currentEnrollmentResult = await db.query(
        'SELECT COUNT(*) as count FROM course_enrollments WHERE course_id = $1',
        [courseId]
      );

      const currentEnrollment = parseInt(currentEnrollmentResult.rows[0].count);

      if (currentEnrollment >= course.max_enrollment) {
        return {
          success: false,
          error: 'Course enrollment is full'
        };
      }

      // Create enrollment
      const enrollmentResult = await db.query(
        `INSERT INTO course_enrollments (student_id, course_id, enrollment_date, status)
         VALUES ($1, $2, CURRENT_TIMESTAMP, 'enrolled')
         RETURNING id, student_id, course_id, enrollment_date, status`,
        [studentId, courseId]
      );

      return {
        success: true,
        enrollment: enrollmentResult.rows[0]
      };

    } catch (error) {
      console.error('Enroll student error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get student enrollments
   * @param {string} studentId - Student ID
   * @returns {Object} Student enrollments or error
   */
  async getStudentEnrollments(studentId) {
    try {
      const enrollmentsResult = await db.query(
        `SELECT ce.*, c.code, c.name, c.credits, c.department, c.semester, c.academic_year,
                u.email as instructor_email
         FROM course_enrollments ce
         JOIN courses c ON ce.course_id = c.id
         LEFT JOIN users u ON c.instructor_id = u.id
         WHERE ce.student_id = $1
         ORDER BY c.academic_year DESC, c.semester, c.code`,
        [studentId]
      );

      return {
        success: true,
        enrollments: enrollmentsResult.rows
      };

    } catch (error) {
      console.error('Get student enrollments error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get course enrollments
   * @param {string} courseId - Course ID
   * @returns {Object} Course enrollments or error
   */
  async getCourseEnrollments(courseId) {
    try {
      const enrollmentsResult = await db.query(
        `SELECT ce.*, s.student_id, s.first_name, s.last_name, s.email, s.department as student_department
         FROM course_enrollments ce
         JOIN students s ON ce.student_id = s.id
         WHERE ce.course_id = $1
         ORDER BY s.last_name, s.first_name`,
        [courseId]
      );

      return {
        success: true,
        enrollments: enrollmentsResult.rows
      };

    } catch (error) {
      console.error('Get course enrollments error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create syllabus for course
   * @param {Object} syllabusData - Syllabus information
   * @returns {Object} Created syllabus or error
   */
  async createSyllabus(syllabusData) {
    try {
      const { course_id, title, description, content, pdf_url, topics } = syllabusData;

      // Validate required fields
      if (!course_id || !title || !content) {
        return {
          success: false,
          error: 'Missing required fields: course_id, title, content'
        };
      }

      // Check if course exists
      const courseResult = await db.query(
        'SELECT id FROM courses WHERE id = $1',
        [course_id]
      );

      if (courseResult.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      // Create syllabus
      const syllabusResult = await db.query(
        `INSERT INTO syllabus (course_id, title, description, content, pdf_url, topics)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, course_id, title, description, content, pdf_url, topics, created_at`,
        [course_id, title, description, content, pdf_url, JSON.stringify(topics || [])]
      );

      return {
        success: true,
        syllabus: {
          ...syllabusResult.rows[0],
          topics: JSON.parse(syllabusResult.rows[0].topics || '[]')
        }
      };

    } catch (error) {
      console.error('Create syllabus error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get syllabus by course ID
   * @param {string} courseId - Course ID
   * @returns {Object} Syllabus information or error
   */
  async getCourseSyllabus(courseId) {
    try {
      const syllabusResult = await db.query(
        `SELECT s.*, c.code, c.name as course_name
         FROM syllabus s
         JOIN courses c ON s.course_id = c.id
         WHERE s.course_id = $1`,
        [courseId]
      );

      if (syllabusResult.rows.length === 0) {
        return {
          success: false,
          error: 'Syllabus not found for this course'
        };
      }

      const syllabus = {
        ...syllabusResult.rows[0],
        topics: JSON.parse(syllabusResult.rows[0].topics || '[]')
      };

      return {
        success: true,
        syllabus
      };

    } catch (error) {
      console.error('Get course syllabus error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create academic calendar event
   * @param {Object} eventData - Event information
   * @returns {Object} Created event or error
   */
  async createCalendarEvent(eventData) {
    try {
      const { 
        title, 
        description, 
        event_type, 
        start_date, 
        end_date, 
        course_id, 
        is_recurring = false,
        recurrence_pattern 
      } = eventData;

      // Validate required fields
      if (!title || !event_type || !start_date) {
        return {
          success: false,
          error: 'Missing required fields: title, event_type, start_date'
        };
      }

      // Validate event type
      if (!Object.keys(this.eventTypes).includes(event_type)) {
        return {
          success: false,
          error: `Invalid event type. Valid types: ${Object.keys(this.eventTypes).join(', ')}`
        };
      }

      // Create calendar event
      const eventResult = await db.query(
        `INSERT INTO calendar_events (title, description, event_type, start_date, end_date, 
                                     course_id, is_recurring, recurrence_pattern)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, title, description, event_type, start_date, end_date, 
                   course_id, is_recurring, recurrence_pattern, created_at`,
        [title, description, event_type, start_date, end_date, course_id, is_recurring, recurrence_pattern]
      );

      return {
        success: true,
        event: eventResult.rows[0]
      };

    } catch (error) {
      console.error('Create calendar event error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get calendar events with optional filters
   * @param {Object} filters - Filter criteria
   * @returns {Object} Events list or error
   */
  async getCalendarEvents(filters = {}) {
    try {
      let query = `
        SELECT ce.*, c.code as course_code, c.name as course_name
        FROM calendar_events ce
        LEFT JOIN courses c ON ce.course_id = c.id
      `;
      
      const conditions = [];
      const params = [];
      let paramCount = 0;

      // Apply filters
      if (filters.start_date && filters.end_date) {
        paramCount += 2;
        conditions.push(`ce.start_date >= $${paramCount - 1} AND ce.start_date <= $${paramCount}`);
        params.push(filters.start_date, filters.end_date);
      }

      if (filters.event_type) {
        paramCount++;
        conditions.push(`ce.event_type = $${paramCount}`);
        params.push(filters.event_type);
      }

      if (filters.course_id) {
        paramCount++;
        conditions.push(`ce.course_id = $${paramCount}`);
        params.push(filters.course_id);
      }

      if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
      }

      query += ' ORDER BY ce.start_date ASC';

      const eventsResult = await db.query(query, params);

      return {
        success: true,
        events: eventsResult.rows
      };

    } catch (error) {
      console.error('Get calendar events error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get available event types
   * @returns {Object} Event types
   */
  getEventTypes() {
    return {
      success: true,
      eventTypes: this.eventTypes
    };
  }
}

module.exports = AcademicCalendarService;