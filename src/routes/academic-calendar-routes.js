const express = require('express');
const AcademicCalendarService = require('../services/academic-calendar-service');
const { authenticateToken, requirePermission, requireAnyPermission } = require('../middleware/auth-middleware');

const router = express.Router();
const academicCalendarService = new AcademicCalendarService();

/**
 * Academic Calendar API Routes
 * 
 * Provides RESTful endpoints for course management, syllabus management,
 * academic calendar events, and course enrollments.
 */

// Course Management Routes

/**
 * POST /api/academic/courses
 * Create new course
 */
router.post('/courses', 
  authenticateToken, 
  requirePermission('manage_courses'),
  async (req, res) => {
    try {
      const result = await academicCalendarService.createCourse(req.body);
      
      if (result.success) {
        res.status(201).json({
          success: true,
          message: 'Course created successfully',
          data: result.course
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Create course route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/courses
 * Get all courses with optional filters
 */
router.get('/courses',
  authenticateToken,
  requireAnyPermission(['view_courses', 'manage_courses']),
  async (req, res) => {
    try {
      const filters = {
        department: req.query.department,
        semester: req.query.semester,
        academic_year: req.query.academic_year,
        instructor_id: req.query.instructor_id
      };

      // Remove undefined filters
      Object.keys(filters).forEach(key => {
        if (filters[key] === undefined) {
          delete filters[key];
        }
      });

      const result = await academicCalendarService.getCourses(filters);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.courses,
          count: result.courses.length
        });
      } else {
        res.status(500).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get courses route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/courses/:id
 * Get course by ID
 */
router.get('/courses/:id',
  authenticateToken,
  requireAnyPermission(['view_courses', 'manage_courses']),
  async (req, res) => {
    try {
      const result = await academicCalendarService.getCourse(req.params.id);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.course
        });
      } else {
        res.status(404).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get course route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * PUT /api/academic/courses/:id
 * Update course
 */
router.put('/courses/:id',
  authenticateToken,
  requirePermission('manage_courses'),
  async (req, res) => {
    try {
      const result = await academicCalendarService.updateCourse(req.params.id, req.body);
      
      if (result.success) {
        res.json({
          success: true,
          message: 'Course updated successfully',
          data: result.course
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Update course route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * DELETE /api/academic/courses/:id
 * Delete course
 */
router.delete('/courses/:id',
  authenticateToken,
  requirePermission('manage_courses'),
  async (req, res) => {
    try {
      const result = await academicCalendarService.deleteCourse(req.params.id);
      
      if (result.success) {
        res.json({
          success: true,
          message: result.message,
          data: result.deletedCourse
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Delete course route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

// Course Enrollment Routes

/**
 * POST /api/academic/courses/:courseId/enroll
 * Enroll student in course
 */
router.post('/courses/:courseId/enroll',
  authenticateToken,
  requireAnyPermission(['enroll_courses', 'manage_courses']),
  async (req, res) => {
    try {
      const { studentId } = req.body;
      
      if (!studentId) {
        return res.status(400).json({
          success: false,
          error: 'Student ID is required'
        });
      }

      const result = await academicCalendarService.enrollStudent(studentId, req.params.courseId);
      
      if (result.success) {
        res.status(201).json({
          success: true,
          message: 'Student enrolled successfully',
          data: result.enrollment
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Enroll student route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/students/:studentId/enrollments
 * Get student enrollments
 */
router.get('/students/:studentId/enrollments',
  authenticateToken,
  requireAnyPermission(['view_courses', 'manage_courses']),
  async (req, res) => {
    try {
      const result = await academicCalendarService.getStudentEnrollments(req.params.studentId);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.enrollments,
          count: result.enrollments.length
        });
      } else {
        res.status(500).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get student enrollments route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/courses/:courseId/enrollments
 * Get course enrollments
 */
router.get('/courses/:courseId/enrollments',
  authenticateToken,
  requireAnyPermission(['view_courses', 'manage_courses']),
  async (req, res) => {
    try {
      const result = await academicCalendarService.getCourseEnrollments(req.params.courseId);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.enrollments,
          count: result.enrollments.length
        });
      } else {
        res.status(500).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get course enrollments route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

// Syllabus Management Routes

/**
 * POST /api/academic/syllabus
 * Create syllabus for course
 */
router.post('/syllabus',
  authenticateToken,
  requirePermission('manage_courses'),
  async (req, res) => {
    try {
      const result = await academicCalendarService.createSyllabus(req.body);
      
      if (result.success) {
        res.status(201).json({
          success: true,
          message: 'Syllabus created successfully',
          data: result.syllabus
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Create syllabus route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/courses/:courseId/syllabus
 * Get syllabus by course ID
 */
router.get('/courses/:courseId/syllabus',
  authenticateToken,
  requireAnyPermission(['view_courses', 'manage_courses', 'access_study_materials']),
  async (req, res) => {
    try {
      const result = await academicCalendarService.getCourseSyllabus(req.params.courseId);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.syllabus
        });
      } else {
        res.status(404).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get course syllabus route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

// Academic Calendar Events Routes

/**
 * POST /api/academic/calendar/events
 * Create calendar event
 */
router.post('/calendar/events',
  authenticateToken,
  requirePermission('manage_calendar'),
  async (req, res) => {
    try {
      const result = await academicCalendarService.createCalendarEvent(req.body);
      
      if (result.success) {
        res.status(201).json({
          success: true,
          message: 'Calendar event created successfully',
          data: result.event
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Create calendar event route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/calendar/events
 * Get calendar events with optional filters
 */
router.get('/calendar/events',
  authenticateToken,
  requirePermission('view_calendar'),
  async (req, res) => {
    try {
      const filters = {
        start_date: req.query.start_date,
        end_date: req.query.end_date,
        event_type: req.query.event_type,
        course_id: req.query.course_id
      };

      // Remove undefined filters
      Object.keys(filters).forEach(key => {
        if (filters[key] === undefined) {
          delete filters[key];
        }
      });

      const result = await academicCalendarService.getCalendarEvents(filters);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.events,
          count: result.events.length
        });
      } else {
        res.status(500).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get calendar events route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/academic/calendar/event-types
 * Get available event types
 */
router.get('/calendar/event-types',
  authenticateToken,
  async (req, res) => {
    try {
      const result = academicCalendarService.getEventTypes();
      res.json(result);
    } catch (error) {
      console.error('Get event types route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

module.exports = router;