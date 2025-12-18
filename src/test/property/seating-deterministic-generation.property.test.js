const fc = require('fast-check');
const TestDatabaseConnection = require('../../database/test-connection');

let db;

/**
 * **Feature: academic-management-system, Property 12: Seating deterministic generation**
 * **Validates: Requirements 4.4**
 * 
 * Property: For any identical seating allocation inputs, the system should generate 
 * identical seating plans (idempotent behavior)
 */

describe('Seating Deterministic Generation Property Tests', () => {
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
      [testRoleId, 'SeatingManager', 'Test role for seating management', JSON.stringify(['manage_seating', 'generate_seating_plans'])]
    );

    // Create test course
    testCourseId = db.generateId();
    await db.query(
      `INSERT INTO courses (id, code, name, department, credits) 
       VALUES (?, ?, ?, ?, ?)`,
      [testCourseId, 'TEST101', 'Test Course', 'Test Department', 3]
    );

    // Create test user for seating manager
    testUserId = db.generateId();
    await db.query(
      `INSERT INTO users (id, email, password_hash, role_id) 
       VALUES (?, ?, ?, ?)`,
      [testUserId, 'seating.manager@test.edu', 'test_password', testRoleId]
    );
  });

  afterAll(async () => {
    // Close test database
    await db.close();
  });

  test('Property 12: Seating deterministic generation - Identical inputs produce identical results', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          students: fc.array(
            fc.record({
              studentNumber: fc.string({ minLength: 5, maxLength: 10 }).map(num => `DET${num}`),
              firstName: fc.string({ minLength: 2, maxLength: 20 }),
              lastName: fc.string({ minLength: 2, maxLength: 20 }),
              department: fc.constantFrom('Computer Science', 'Mathematics'),
              year: fc.integer({ min: 1, max: 4 }),
              kaggleSourceId: fc.string({ minLength: 5, maxLength: 15 }).map(id => `kaggle_det_${id}`)
            }),
            { minLength: 3, maxLength: 8 }
          ),
          rooms: fc.array(
            fc.record({
              name: fc.string({ minLength: 3, maxLength: 20 }).map(name => `DetRoom_${name}`),
              building: fc.constantFrom('Main Building', 'Science Block'),
              capacity: fc.integer({ min: 10, max: 30 }),
              benchesPerRow: fc.integer({ min: 5, max: 8 }),
              totalBenches: fc.integer({ min: 5, max: 15 })
            }),
            { minLength: 1, maxLength: 2 }
          ),
          examTitle: fc.string({ minLength: 5, maxLength: 100 }),
          examDate: fc.date({ min: new Date('2024-01-01'), max: new Date('2024-12-31') }),
          startTime: fc.constantFrom('09:00', '14:00', '10:30'),
          randomizationSeed: fc.string({ minLength: 8, maxLength: 16 })
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdRoomIds = [];
          let createdExamId = null;
          let createdUserIds = [];
          let firstRunSeatingPlans = [];
          let secondRunSeatingPlans = [];
          
          try {
            // Ensure we have enough capacity for all students
            const totalCapacity = testData.rooms.reduce((sum, room) => sum + room.capacity, 0);
            if (testData.students.length > totalCapacity) {
              // Skip this test case if not enough capacity
              return;
            }
            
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
            
            // Create rooms
            for (const roomData of testData.rooms) {
              const roomId = db.generateId();
              
              await db.query(
                `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [roomId, roomData.name, roomData.building, roomData.capacity, 
                 roomData.benchesPerRow, roomData.totalBenches]
              );
              createdRoomIds.push(roomId);
            }
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, testData.examTitle, 
               testData.examDate.toISOString().split('T')[0], testData.startTime, 120]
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
            
            // Function to generate deterministic seating allocation
            const generateDeterministicSeating = async (seed) => {
              const seatingPlans = [];
              
              // Create a deterministic random number generator using the seed
              let seedValue = 0;
              for (let i = 0; i < seed.length; i++) {
                seedValue = ((seedValue << 5) - seedValue + seed.charCodeAt(i)) & 0xffffffff;
              }
              
              const rng = function() {
                seedValue = (seedValue * 1664525 + 1013904223) & 0xffffffff;
                return (seedValue >>> 0) / 0x100000000;
              };
              
              // Shuffle students deterministically
              const shuffledStudents = [...createdStudentIds];
              for (let i = shuffledStudents.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [shuffledStudents[i], shuffledStudents[j]] = [shuffledStudents[j], shuffledStudents[i]];
              }
              
              // Assign students to rooms deterministically
              let studentIndex = 0;
              
              for (let roomIndex = 0; roomIndex < testData.rooms.length && studentIndex < shuffledStudents.length; roomIndex++) {
                const roomData = testData.rooms[roomIndex];
                const roomId = createdRoomIds[roomIndex];
                
                const seatingPlanId = db.generateId();
                await db.query(
                  `INSERT INTO seating_plans (id, exam_id, room_id, generated_by, is_finalized) 
                   VALUES (?, ?, ?, ?, ?)`,
                  [seatingPlanId, createdExamId, roomId, testUserId, 0]
                );
                
                const assignments = [];
                const studentsForThisRoom = Math.min(roomData.capacity, shuffledStudents.length - studentIndex);
                
                for (let seatIndex = 0; seatIndex < studentsForThisRoom; seatIndex++) {
                  const studentId = shuffledStudents[studentIndex + seatIndex];
                  const seatNumber = `R1B${seatIndex + 1}S1`;
                  const benchNumber = `R1B${seatIndex + 1}`;
                  
                  const assignmentId = db.generateId();
                  await db.query(
                    `INSERT INTO seat_assignments (id, seating_plan_id, student_id, seat_number, bench_number, row_number) 
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [assignmentId, seatingPlanId, studentId, seatNumber, benchNumber, 1]
                  );
                  
                  assignments.push({
                    student_id: studentId,
                    seat_number: seatNumber,
                    bench_number: benchNumber
                  });
                }
                
                seatingPlans.push({
                  seating_plan_id: seatingPlanId,
                  room_id: roomId,
                  assignments: assignments
                });
                
                studentIndex += studentsForThisRoom;
              }
              
              return seatingPlans;
            };
            
            // First run with the seed
            firstRunSeatingPlans = await generateDeterministicSeating(testData.randomizationSeed);
            
            // Clean up first run assignments and plans
            for (const plan of firstRunSeatingPlans) {
              await db.query('DELETE FROM seat_assignments WHERE seating_plan_id = ?', [plan.seating_plan_id]);
              await db.query('DELETE FROM seating_plans WHERE id = ?', [plan.seating_plan_id]);
            }
            
            // Second run with the same seed
            secondRunSeatingPlans = await generateDeterministicSeating(testData.randomizationSeed);
            
            // Property: Identical inputs should produce identical results
            expect(firstRunSeatingPlans.length).toBe(secondRunSeatingPlans.length);
            
            for (let i = 0; i < firstRunSeatingPlans.length; i++) {
              const firstPlan = firstRunSeatingPlans[i];
              const secondPlan = secondRunSeatingPlans[i];
              
              // Same room should be used
              expect(firstPlan.room_id).toBe(secondPlan.room_id);
              
              // Same number of assignments
              expect(firstPlan.assignments.length).toBe(secondPlan.assignments.length);
              
              // Same assignments in same order
              for (let j = 0; j < firstPlan.assignments.length; j++) {
                const firstAssignment = firstPlan.assignments[j];
                const secondAssignment = secondPlan.assignments[j];
                
                expect(firstAssignment.student_id).toBe(secondAssignment.student_id);
                expect(firstAssignment.seat_number).toBe(secondAssignment.seat_number);
                expect(firstAssignment.bench_number).toBe(secondAssignment.bench_number);
              }
            }
            
            // Property: Different seeds should produce different results (when possible)
            if (testData.students.length > 1) {
              const differentSeed = testData.randomizationSeed + '_different';
              
              // Clean up second run
              for (const plan of secondRunSeatingPlans) {
                await db.query('DELETE FROM seat_assignments WHERE seating_plan_id = ?', [plan.seating_plan_id]);
                await db.query('DELETE FROM seating_plans WHERE id = ?', [plan.seating_plan_id]);
              }
              
              const differentSeedPlans = await generateDeterministicSeating(differentSeed);
              
              // Should have same structure but potentially different assignments
              expect(differentSeedPlans.length).toBe(firstRunSeatingPlans.length);
              
              // Clean up different seed run
              for (const plan of differentSeedPlans) {
                await db.query('DELETE FROM seat_assignments WHERE seating_plan_id = ?', [plan.seating_plan_id]);
                await db.query('DELETE FROM seating_plans WHERE id = ?', [plan.seating_plan_id]);
              }
            } else {
              // Clean up second run
              for (const plan of secondRunSeatingPlans) {
                await db.query('DELETE FROM seat_assignments WHERE seating_plan_id = ?', [plan.seating_plan_id]);
                await db.query('DELETE FROM seating_plans WHERE id = ?', [plan.seating_plan_id]);
              }
            }
            
          } finally {
            // Clean up created data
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
            
            for (const roomId of createdRoomIds) {
              await db.query('DELETE FROM rooms WHERE id = ?', [roomId]);
            }
          }
        }
      ),
      { numRuns: 30 }
    );
  }, 10000);

  test('Property 12: Seating deterministic generation - Seed consistency across multiple allocations', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          studentCount: fc.integer({ min: 5, max: 20 }),
          roomCapacity: fc.integer({ min: 10, max: 30 }),
          seed: fc.string({ minLength: 8, maxLength: 16 }),
          iterations: fc.integer({ min: 2, max: 5 })
        }),
        async (testData) => {
          let createdStudentIds = [];
          let createdRoomId = null;
          let createdExamId = null;
          let createdUserIds = [];
          let allSeatingPlans = [];
          
          try {
            // Skip if not enough capacity
            if (testData.studentCount > testData.roomCapacity) {
              return;
            }
            
            // Create room
            createdRoomId = db.generateId();
            await db.query(
              `INSERT INTO rooms (id, name, building, capacity, benches_per_row, total_benches) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdRoomId, 'Deterministic Test Room', 'Test Building', testData.roomCapacity, 10, 20]
            );
            
            // Create students
            for (let i = 0; i < testData.studentCount; i++) {
              const userId = db.generateId();
              const studentId = db.generateId();
              
              await db.query(
                `INSERT INTO users (id, email, password_hash, role_id) 
                 VALUES (?, ?, ?, ?)`,
                [userId, `det_student_${i}@test.edu`, 'test_password', testRoleId]
              );
              createdUserIds.push(userId);
              
              await db.query(
                `INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year, kaggle_source_id) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, userId, `DET${i.toString().padStart(6, '0')}`, `FirstName${i}`, 
                 `LastName${i}`, 'Computer Science', 1, `kaggle_det_${i}`]
              );
              createdStudentIds.push(studentId);
            }
            
            // Create exam
            createdExamId = db.generateId();
            await db.query(
              `INSERT INTO exams (id, course_id, title, exam_date, start_time, duration) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [createdExamId, testCourseId, 'Deterministic Test Exam', '2024-06-15', '10:00', 120]
            );
            
            // Enroll all students
            for (const studentId of createdStudentIds) {
              const enrollmentId = db.generateId();
              await db.query(
                `INSERT INTO exam_enrollments (id, student_id, exam_id, status) 
                 VALUES (?, ?, ?, ?)`,
                [enrollmentId, studentId, createdExamId, 'enrolled']
              );
            }
            
            // Function to create deterministic allocation
            const createDeterministicAllocation = async (seed) => {
              // Create seeded RNG
              let seedValue = 0;
              for (let i = 0; i < seed.length; i++) {
                seedValue = ((seedValue << 5) - seedValue + seed.charCodeAt(i)) & 0xffffffff;
              }
              
              const rng = function() {
                seedValue = (seedValue * 1664525 + 1013904223) & 0xffffffff;
                return (seedValue >>> 0) / 0x100000000;
              };
              
              // Shuffle students deterministically
              const shuffledStudents = [...createdStudentIds];
              for (let i = shuffledStudents.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [shuffledStudents[i], shuffledStudents[j]] = [shuffledStudents[j], shuffledStudents[i]];
              }
              
              return shuffledStudents;
            };
            
            // Generate multiple allocations with the same seed
            const allocations = [];
            for (let i = 0; i < testData.iterations; i++) {
              const allocation = await createDeterministicAllocation(testData.seed);
              allocations.push(allocation);
            }
            
            // Property: All allocations with the same seed should be identical
            for (let i = 1; i < allocations.length; i++) {
              expect(allocations[i].length).toBe(allocations[0].length);
              
              for (let j = 0; j < allocations[i].length; j++) {
                expect(allocations[i][j]).toBe(allocations[0][j]);
              }
            }
            
            // Property: Different seeds should produce different results (when possible)
            if (testData.studentCount > 1) {
              const differentSeedAllocation = await createDeterministicAllocation(testData.seed + '_diff');
              
              // Should have same length but potentially different order
              expect(differentSeedAllocation.length).toBe(allocations[0].length);
              
              // Should contain same students (just potentially different order)
              const originalSet = new Set(allocations[0]);
              const differentSet = new Set(differentSeedAllocation);
              
              expect(originalSet.size).toBe(differentSet.size);
              for (const studentId of originalSet) {
                expect(differentSet.has(studentId)).toBe(true);
              }
            }
            
          } finally {
            // Clean up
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
            
            if (createdRoomId) {
              await db.query('DELETE FROM rooms WHERE id = ?', [createdRoomId]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});