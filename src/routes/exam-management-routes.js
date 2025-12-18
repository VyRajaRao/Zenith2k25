const express = require('express');
const ExamManagementService = require('../services/exam-management-service');
const { authenticateToken, requirePermission, requireAnyPermission } = require('../middleware/auth-middleware');

const router = express.Router();
const examManagementService = new ExamManagementService();

/**
 * Exam Management API Routes
 * 
 * Provides RESTful endpoints for exam scheduling, exam enrollments,
 * and exam-student relationship management.
 */

// Exam Management Routes

/**
 * POST /api/exams
 * Create new exam
 */
router.post('/',
  authenticateToken,
  requirePermission('manage_exams'),
  async (req, res) => {
    try {
      const result = await examManagementService.createExam(req.body);
      
      if (result.success) {
        res.status(201).json({
          success: true,
          message: 'Exam created successfully',
          data: result.exam
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Create exam route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams
 * Get all exams with optional filters
 */
router.get('/',
  authenticateToken,
  requireAnyPermission(['view_exams', 'manage_exams']),
  async (req, res) => {
    try {
      const filters = {
        course_id: req.query.course_id,
        exam_type: req.query.exam_type,
        status: req.query.status,
        exam_date_from: req.query.exam_date_from,
        exam_date_to: req.query.exam_date_to,
        department: req.query.department
      };

      // Remove undefined filters
      Object.keys(filters).forEach(key => {
        if (filters[key] === undefined) {
          delete filters[key];
        }
      });

      const result = await examManagementService.getExams(filters);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.exams,
          count: result.exams.length
        });
      } else {
        res.status(500).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get exams route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams/:id
 * Get exam by ID
 */
router.get('/:id',
  authenticateToken,
  requireAnyPermission(['view_exams', 'manage_exams']),
  async (req, res) => {
    try {
      const result = await examManagementService.getExam(req.params.id);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.exam
        });
      } else {
        res.status(404).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get exam route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * PUT /api/exams/:id
 * Update exam
 */
router.put('/:id',
  authenticateToken,
  requirePermission('manage_exams'),
  async (req, res) => {
    try {
      const result = await examManagementService.updateExam(req.params.id, req.body);
      
      if (result.success) {
        res.json({
          success: true,
          message: 'Exam updated successfully',
          data: result.exam
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Update exam route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * DELETE /api/exams/:id
 * Delete exam
 */
router.delete('/:id',
  authenticateToken,
  requirePermission('manage_exams'),
  async (req, res) => {
    try {
      const result = await examManagementService.deleteExam(req.params.id);
      
      if (result.success) {
        res.json({
          success: true,
          message: result.message,
          data: result.deletedExam
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Delete exam route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

// Exam Enrollment Routes

/**
 * POST /api/exams/:examId/enroll
 * Enroll student in exam
 */
router.post('/:examId/enroll',
  authenticateToken,
  requireAnyPermission(['take_exams', 'manage_exams']),
  async (req, res) => {
    try {
      const { studentId } = req.body;
      
      if (!studentId) {
        return res.status(400).json({
          success: false,
          error: 'Student ID is required'
        });
      }

      const result = await examManagementService.enrollStudentInExam(studentId, req.params.examId);
      
      if (result.success) {
        res.status(201).json({
          success: true,
          message: 'Student enrolled in exam successfully',
          data: result.enrollment
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Enroll student in exam route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * POST /api/exams/:examId/auto-enroll
 * Auto-enroll all course students in exam
 */
router.post('/:examId/auto-enroll',
  authenticateToken,
  requirePermission('manage_exams'),
  async (req, res) => {
    try {
      const result = await examManagementService.autoEnrollCourseStudents(req.params.examId);
      
      if (result.success) {
        res.json({
          success: true,
          message: result.message,
          enrolledCount: result.enrolledCount
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Auto-enroll course students route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams/students/:studentId/enrollments
 * Get student exam enrollments
 */
router.get('/students/:studentId/enrollments',
  authenticateToken,
  requireAnyPermission(['view_exams', 'manage_exams', 'take_exams']),
  async (req, res) => {
    try {
      const result = await examManagementService.getStudentExamEnrollments(req.params.studentId);
      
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
      console.error('Get student exam enrollments route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams/:examId/enrollments
 * Get exam enrollments
 */
router.get('/:examId/enrollments',
  authenticateToken,
  requireAnyPermission(['view_exams', 'manage_exams']),
  async (req, res) => {
    try {
      const result = await examManagementService.getExamEnrollments(req.params.examId);
      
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
      console.error('Get exam enrollments route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams/:examId/statistics
 * Get exam statistics
 */
router.get('/:examId/statistics',
  authenticateToken,
  requireAnyPermission(['view_exams', 'manage_exams']),
  async (req, res) => {
    try {
      const result = await examManagementService.getExamStatistics(req.params.examId);
      
      if (result.success) {
        res.json({
          success: true,
          data: result.statistics
        });
      } else {
        res.status(404).json({
          success: false,
          error: result.error
        });
      }
    } catch (error) {
      console.error('Get exam statistics route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams/types
 * Get available exam types
 */
router.get('/meta/types',
  authenticateToken,
  async (req, res) => {
    try {
      const result = examManagementService.getExamTypes();
      res.json(result);
    } catch (error) {
      console.error('Get exam types route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

/**
 * GET /api/exams/statuses
 * Get available exam statuses
 */
router.get('/meta/statuses',
  authenticateToken,
  async (req, res) => {
    try {
      const result = examManagementService.getExamStatuses();
      res.json(result);
    } catch (error) {
      console.error('Get exam statuses route error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error'
      });
    }
  }
);

module.exports = router;