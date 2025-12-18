const db = require('../database/connection');
const crypto = require('crypto');

/**
 * Seating Allocation Service
 * 
 * Manages automated seating allocation for examinations with capacity-aware
 * randomization algorithms, duplicate prevention, and deterministic results.
 */

class SeatingAllocationService {
  constructor() {
    this.allocationStatuses = {
      'draft': 'Draft - Not finalized',
      'finalized': 'Finalized - Ready for use',
      'published': 'Published - Visible to students',
      'archived': 'Archived - Historical record'
    };
  }

  /**
   * Generate seating allocation for an exam
   * @param {Object} allocationData - Allocation parameters
   * @returns {Object} Generated seating plan or error
   */
  async generateSeatingAllocation(allocationData) {
    try {
      const { 
        exam_id, 
        room_ids, 
        randomization_seed, 
        allocation_strategy = 'random',
        generated_by 
      } = allocationData;

      // Validate required fields
      if (!exam_id || !room_ids || !Array.isArray(room_ids) || room_ids.length === 0) {
        return {
          success: false,
          error: 'Missing required fields: exam_id, room_ids (array)'
        };
      }

      // Check if exam exists and get enrolled students
      const examResult = await db.query(
        `SELECT e.id, e.title, e.exam_date, e.start_time, c.code as course_code, c.name as course_name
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

      // Get enrolled students for this exam
      const studentsResult = await db.query(
        `SELECT ee.student_id, s.student_number, s.first_name, s.last_name, s.department
         FROM exam_enrollments ee
         JOIN students s ON ee.student_id = s.id
         WHERE ee.exam_id = $1 AND ee.status = 'enrolled'
         ORDER BY s.student_number`,
        [exam_id]
      );

      if (studentsResult.rows.length === 0) {
        return {
          success: false,
          error: 'No enrolled students found for this exam'
        };
      }

      const students = studentsResult.rows;

      // Get room information and calculate total capacity
      const roomsResult = await db.query(
        `SELECT id, name, building, capacity, benches_per_row, total_benches
         FROM rooms
         WHERE id = ANY($1)
         ORDER BY name`,
        [room_ids]
      );

      if (roomsResult.rows.length === 0) {
        return {
          success: false,
          error: 'No valid rooms found'
        };
      }

      const rooms = roomsResult.rows;
      const totalCapacity = rooms.reduce((sum, room) => sum + room.capacity, 0);

      if (students.length > totalCapacity) {
        return {
          success: false,
          error: `Insufficient capacity: ${students.length} students need seating but only ${totalCapacity} seats available`
        };
      }

      // Generate deterministic seed if not provided
      const seed = randomization_seed || this.generateDeterministicSeed(exam_id, room_ids);

      // Generate seating assignments
      const seatingAssignments = this.allocateSeats(students, rooms, seed, allocation_strategy);

      // Create seating plans in database
      const seatingPlans = [];
      
      for (const room of rooms) {
        const roomAssignments = seatingAssignments.filter(assignment => assignment.room_id === room.id);
        
        if (roomAssignments.length > 0) {
          // Create seating plan for this room
          const planResult = await db.query(
            `INSERT INTO seating_plans (exam_id, room_id, generated_by, is_finalized)
             VALUES ($1, $2, $3, false)
             RETURNING id, exam_id, room_id, generated_at, generated_by, is_finalized`,
            [exam_id, room.id, generated_by]
          );

          const seatingPlan = planResult.rows[0];

          // Create seat assignments for this room
          for (const assignment of roomAssignments) {
            await db.query(
              `INSERT INTO seat_assignments (seating_plan_id, student_id, seat_number, bench_number, row_number)
               VALUES ($1, $2, $3, $4, $5)`,
              [seatingPlan.id, assignment.student_id, assignment.seat_number, assignment.bench_number, assignment.row_number]
            );
          }

          seatingPlans.push({
            ...seatingPlan,
            room_name: room.name,
            room_building: room.building,
            assignments: roomAssignments
          });
        }
      }

      return {
        success: true,
        seatingPlans,
        summary: {
          exam_title: exam.title,
          exam_date: exam.exam_date,
          total_students: students.length,
          total_capacity: totalCapacity,
          rooms_used: seatingPlans.length,
          randomization_seed: seed
        }
      };

    } catch (error) {
      console.error('Generate seating allocation error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Allocate seats using specified strategy
   * @param {Array} students - List of students to seat
   * @param {Array} rooms - List of available rooms
   * @param {string} seed - Randomization seed
   * @param {string} strategy - Allocation strategy
   * @returns {Array} Seat assignments
   */
  allocateSeats(students, rooms, seed, strategy = 'random') {
    const assignments = [];
    let studentIndex = 0;

    // Create seeded random number generator for deterministic results
    const rng = this.createSeededRNG(seed);

    // Shuffle students for randomization while maintaining determinism
    const shuffledStudents = [...students];
    this.shuffleArray(shuffledStudents, rng);

    for (const room of rooms) {
      const roomAssignments = [];
      const { capacity, benches_per_row, total_benches } = room;
      
      // Calculate seats per bench (assuming 2 seats per bench typically)
      const seatsPerBench = Math.floor(capacity / total_benches) || 2;
      const rowsCount = Math.ceil(total_benches / benches_per_row);

      // Generate seat positions for this room
      const seatPositions = [];
      for (let row = 1; row <= rowsCount; row++) {
        for (let bench = 1; bench <= benches_per_row && seatPositions.length < capacity; bench++) {
          for (let seat = 1; seat <= seatsPerBench && seatPositions.length < capacity; seat++) {
            const benchNumber = `R${row}B${bench}`;
            const seatNumber = `${benchNumber}S${seat}`;
            seatPositions.push({
              seat_number: seatNumber,
              bench_number: benchNumber,
              row_number: row
            });
          }
        }
      }

      // Apply allocation strategy
      if (strategy === 'random') {
        this.shuffleArray(seatPositions, rng);
      } else if (strategy === 'alternate') {
        // Alternate seating to maintain social distancing
        seatPositions.sort((a, b) => {
          if (a.row_number !== b.row_number) return a.row_number - b.row_number;
          return a.bench_number.localeCompare(b.bench_number);
        });
        
        // Take every other seat for distancing
        const alternatePositions = [];
        for (let i = 0; i < seatPositions.length; i += 2) {
          alternatePositions.push(seatPositions[i]);
        }
        seatPositions.length = 0;
        seatPositions.push(...alternatePositions);
      }

      // Assign students to seats in this room
      let roomCapacityUsed = 0;
      while (studentIndex < shuffledStudents.length && roomCapacityUsed < seatPositions.length) {
        const student = shuffledStudents[studentIndex];
        const position = seatPositions[roomCapacityUsed];

        assignments.push({
          room_id: room.id,
          student_id: student.student_id,
          student_number: student.student_number,
          student_name: `${student.first_name} ${student.last_name}`,
          seat_number: position.seat_number,
          bench_number: position.bench_number,
          row_number: position.row_number
        });

        studentIndex++;
        roomCapacityUsed++;
      }

      // Break if all students are assigned
      if (studentIndex >= shuffledStudents.length) {
        break;
      }
    }

    return assignments;
  }

  /**
   * Generate deterministic seed for reproducible randomization
   * @param {string} examId - Exam ID
   * @param {Array} roomIds - Room IDs
   * @returns {string} Deterministic seed
   */
  generateDeterministicSeed(examId, roomIds) {
    const input = `${examId}-${roomIds.sort().join('-')}`;
    return crypto.createHash('sha256').update(input).digest('hex').substring(0, 16);
  }

  /**
   * Create seeded random number generator
   * @param {string} seed - Seed string
   * @returns {Function} Random number generator
   */
  createSeededRNG(seed) {
    let seedValue = 0;
    for (let i = 0; i < seed.length; i++) {
      seedValue = ((seedValue << 5) - seedValue + seed.charCodeAt(i)) & 0xffffffff;
    }
    
    return function() {
      seedValue = (seedValue * 1664525 + 1013904223) & 0xffffffff;
      return (seedValue >>> 0) / 0x100000000;
    };
  }

  /**
   * Shuffle array using seeded random number generator
   * @param {Array} array - Array to shuffle
   * @param {Function} rng - Random number generator
   */
  shuffleArray(array, rng) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
  }

  /**
   * Get seating plan by ID
   * @param {string} seatingPlanId - Seating plan ID
   * @returns {Object} Seating plan with assignments or error
   */
  async getSeatingPlan(seatingPlanId) {
    try {
      const planResult = await db.query(
        `SELECT sp.*, r.name as room_name, r.building, r.capacity,
                e.title as exam_title, e.exam_date, e.start_time,
                c.code as course_code, c.name as course_name
         FROM seating_plans sp
         JOIN rooms r ON sp.room_id = r.id
         JOIN exams e ON sp.exam_id = e.id
         JOIN courses c ON e.course_id = c.id
         WHERE sp.id = $1`,
        [seatingPlanId]
      );

      if (planResult.rows.length === 0) {
        return {
          success: false,
          error: 'Seating plan not found'
        };
      }

      const plan = planResult.rows[0];

      // Get seat assignments
      const assignmentsResult = await db.query(
        `SELECT sa.*, s.student_number, s.first_name, s.last_name, s.department
         FROM seat_assignments sa
         JOIN students s ON sa.student_id = s.id
         WHERE sa.seating_plan_id = $1
         ORDER BY sa.row_number, sa.bench_number, sa.seat_number`,
        [seatingPlanId]
      );

      return {
        success: true,
        seatingPlan: {
          ...plan,
          assignments: assignmentsResult.rows
        }
      };

    } catch (error) {
      console.error('Get seating plan error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all seating plans for an exam
   * @param {string} examId - Exam ID
   * @returns {Object} Seating plans or error
   */
  async getExamSeatingPlans(examId) {
    try {
      const plansResult = await db.query(
        `SELECT sp.*, r.name as room_name, r.building, r.capacity,
                COUNT(sa.id) as assigned_students
         FROM seating_plans sp
         JOIN rooms r ON sp.room_id = r.id
         LEFT JOIN seat_assignments sa ON sp.id = sa.seating_plan_id
         WHERE sp.exam_id = $1
         GROUP BY sp.id, r.name, r.building, r.capacity
         ORDER BY r.name`,
        [examId]
      );

      return {
        success: true,
        seatingPlans: plansResult.rows.map(plan => ({
          ...plan,
          assigned_students: parseInt(plan.assigned_students)
        }))
      };

    } catch (error) {
      console.error('Get exam seating plans error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Finalize seating plan
   * @param {string} seatingPlanId - Seating plan ID
   * @returns {Object} Finalization result
   */
  async finalizeSeatingPlan(seatingPlanId) {
    try {
      const result = await db.query(
        `UPDATE seating_plans 
         SET is_finalized = true, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND is_finalized = false
         RETURNING id, exam_id, room_id, is_finalized`,
        [seatingPlanId]
      );

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'Seating plan not found or already finalized'
        };
      }

      return {
        success: true,
        message: 'Seating plan finalized successfully',
        seatingPlan: result.rows[0]
      };

    } catch (error) {
      console.error('Finalize seating plan error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Delete seating plan
   * @param {string} seatingPlanId - Seating plan ID
   * @returns {Object} Delete result
   */
  async deleteSeatingPlan(seatingPlanId) {
    try {
      // Check if plan is finalized
      const planCheck = await db.query(
        'SELECT id, is_finalized FROM seating_plans WHERE id = $1',
        [seatingPlanId]
      );

      if (planCheck.rows.length === 0) {
        return {
          success: false,
          error: 'Seating plan not found'
        };
      }

      if (planCheck.rows[0].is_finalized) {
        return {
          success: false,
          error: 'Cannot delete finalized seating plan'
        };
      }

      // Delete seating plan (seat assignments will be deleted by cascade)
      const result = await db.query(
        'DELETE FROM seating_plans WHERE id = $1 RETURNING id',
        [seatingPlanId]
      );

      return {
        success: true,
        message: 'Seating plan deleted successfully',
        deletedPlanId: result.rows[0].id
      };

    } catch (error) {
      console.error('Delete seating plan error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get student seating assignment for exam
   * @param {string} studentId - Student ID
   * @param {string} examId - Exam ID
   * @returns {Object} Seating assignment or error
   */
  async getStudentSeatingAssignment(studentId, examId) {
    try {
      const assignmentResult = await db.query(
        `SELECT sa.*, sp.exam_id, sp.is_finalized,
                r.name as room_name, r.building,
                e.title as exam_title, e.exam_date, e.start_time
         FROM seat_assignments sa
         JOIN seating_plans sp ON sa.seating_plan_id = sp.id
         JOIN rooms r ON sp.room_id = r.id
         JOIN exams e ON sp.exam_id = e.id
         WHERE sa.student_id = $1 AND sp.exam_id = $2`,
        [studentId, examId]
      );

      if (assignmentResult.rows.length === 0) {
        return {
          success: false,
          error: 'No seating assignment found for this student and exam'
        };
      }

      return {
        success: true,
        assignment: assignmentResult.rows[0]
      };

    } catch (error) {
      console.error('Get student seating assignment error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get available rooms
   * @returns {Object} Available rooms or error
   */
  async getAvailableRooms() {
    try {
      const roomsResult = await db.query(
        `SELECT id, name, building, capacity, benches_per_row, total_benches,
                created_at, updated_at
         FROM rooms
         ORDER BY building, name`
      );

      return {
        success: true,
        rooms: roomsResult.rows
      };

    } catch (error) {
      console.error('Get available rooms error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get seating statistics for exam
   * @param {string} examId - Exam ID
   * @returns {Object} Seating statistics or error
   */
  async getSeatingStatistics(examId) {
    try {
      // Get exam info
      const examResult = await db.query(
        `SELECT e.id, e.title, e.exam_date, COUNT(ee.student_id) as enrolled_students
         FROM exams e
         LEFT JOIN exam_enrollments ee ON e.id = ee.exam_id
         WHERE e.id = $1
         GROUP BY e.id, e.title, e.exam_date`,
        [examId]
      );

      if (examResult.rows.length === 0) {
        return {
          success: false,
          error: 'Exam not found'
        };
      }

      const exam = examResult.rows[0];

      // Get seating plan statistics
      const seatingStatsResult = await db.query(
        `SELECT 
           COUNT(DISTINCT sp.id) as total_plans,
           COUNT(DISTINCT sp.room_id) as rooms_allocated,
           COUNT(sa.id) as seats_assigned,
           COUNT(CASE WHEN sp.is_finalized THEN 1 END) as finalized_plans
         FROM seating_plans sp
         LEFT JOIN seat_assignments sa ON sp.id = sa.seating_plan_id
         WHERE sp.exam_id = $1`,
        [examId]
      );

      const stats = seatingStatsResult.rows[0];

      return {
        success: true,
        statistics: {
          exam: {
            id: exam.id,
            title: exam.title,
            exam_date: exam.exam_date,
            enrolled_students: parseInt(exam.enrolled_students)
          },
          seating: {
            total_plans: parseInt(stats.total_plans),
            rooms_allocated: parseInt(stats.rooms_allocated),
            seats_assigned: parseInt(stats.seats_assigned),
            finalized_plans: parseInt(stats.finalized_plans),
            allocation_percentage: exam.enrolled_students > 0 
              ? Math.round((stats.seats_assigned / exam.enrolled_students) * 100)
              : 0
          }
        }
      };

    } catch (error) {
      console.error('Get seating statistics error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = SeatingAllocationService;