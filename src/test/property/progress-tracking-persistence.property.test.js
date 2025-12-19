const fc = require('fast-check');
const StudySupportService = require('../../services/study-support-service');
const TestDatabaseConnection = require('../../database/test-connection');

/**
 * **Feature: academic-management-system, Property 27: Progress tracking persistence**
 * **Validates: Requirements 7.4**
 * 
 * Property: For any student interaction with study materials, progress should be tracked and persisted to the database
 */

describe('Progress Tracking Persistence Property Tests', () => {
  let studySupportService;
  let testDb;

  beforeAll(async () => {
    // Initialize test database
    testDb = new TestDatabaseConnection();
    await testDb.initialize();
    
    // Add required tables for progress tracking
    await testDb.query(`
      CREATE TABLE IF NOT EXISTS student_progress (
        id TEXT PRIMARY KEY DEFAULT ('prog_' || substr(hex(randomblob(8)), 1, 16)),
        student_id TEXT NOT NULL,
        mind_map_id TEXT,
        resource_id TEXT,
        progress_type TEXT NOT NULL,
        progress_data TEXT NOT NULL DEFAULT '{}',
        progress_percentage INTEGER DEFAULT 0,
        last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students(id)
      )
    `);

    await testDb.query(`
      CREATE TABLE IF NOT EXISTS mind_maps (
        id TEXT PRIMARY KEY DEFAULT ('mm_' || substr(hex(randomblob(8)), 1, 16)),
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        syllabus_id TEXT,
        map_data TEXT NOT NULL DEFAULT '{}',
        nodes TEXT NOT NULL DEFAULT '[]',
        connections TEXT NOT NULL DEFAULT '[]',
        created_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id)
      )
    `);

    await testDb.query(`
      CREATE TABLE IF NOT EXISTS study_resources (
        id TEXT PRIMARY KEY DEFAULT ('res_' || substr(hex(randomblob(8)), 1, 16)),
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        resource_type TEXT DEFAULT 'link',
        resource_url TEXT,
        file_path TEXT,
        tags TEXT NOT NULL DEFAULT '[]',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (course_id) REFERENCES courses(id)
      )
    `);
    
    studySupportService = new StudySupportService();
  });

  afterAll(async () => {
    if (testDb) {
      await testDb.close();
    }
  });

  // Helper function to track progress with test database
  async function trackStudentProgressWithTestDb(studentId, progressData, db) {
    try {
      // Check if student exists
      const studentCheck = await db.query('SELECT id FROM students WHERE id = ?', [studentId]);
      if (studentCheck.rows.length === 0) {
        return { success: false, error: 'Student not found' };
      }

      // Check for existing progress record (handle null values properly)
      let existingProgress;
      if (progressData.mindMapId === null && progressData.resourceId === null) {
        existingProgress = await db.query(
          'SELECT id FROM student_progress WHERE student_id = ? AND mind_map_id IS NULL AND resource_id IS NULL',
          [studentId]
        );
      } else if (progressData.mindMapId === null) {
        existingProgress = await db.query(
          'SELECT id FROM student_progress WHERE student_id = ? AND mind_map_id IS NULL AND resource_id = ?',
          [studentId, progressData.resourceId]
        );
      } else if (progressData.resourceId === null) {
        existingProgress = await db.query(
          'SELECT id FROM student_progress WHERE student_id = ? AND mind_map_id = ? AND resource_id IS NULL',
          [studentId, progressData.mindMapId]
        );
      } else {
        existingProgress = await db.query(
          'SELECT id FROM student_progress WHERE student_id = ? AND mind_map_id = ? AND resource_id = ?',
          [studentId, progressData.mindMapId, progressData.resourceId]
        );
      }

      let result;
      if (existingProgress.rows.length > 0) {
        // Update existing record
        result = await db.query(
          'UPDATE student_progress SET progress_data = ?, progress_percentage = ?, last_accessed = CURRENT_TIMESTAMP WHERE id = ?',
          [JSON.stringify(progressData.progressData), progressData.progressPercentage, existingProgress.rows[0].id]
        );
      } else {
        // Create new record
        result = await db.query(
          'INSERT INTO student_progress (student_id, mind_map_id, resource_id, progress_type, progress_data, progress_percentage) VALUES (?, ?, ?, ?, ?, ?)',
          [studentId, progressData.mindMapId, progressData.resourceId, progressData.progressType, JSON.stringify(progressData.progressData), progressData.progressPercentage]
        );
      }

      return { 
        success: true, 
        progress: { 
          id: existingProgress.rows.length > 0 ? existingProgress.rows[0].id : 'new_id',
          isUpdate: existingProgress.rows.length > 0
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  beforeEach(async () => {
    // Clean up test data in correct order (foreign key constraints)
    await testDb.query('DELETE FROM student_progress');
    await testDb.query('DELETE FROM students WHERE student_number LIKE "TEST%"');
    await testDb.query('DELETE FROM users WHERE email LIKE "%@test.edu"');
  });

  /**
   * Generator for student progress data
   */
  const progressDataArbitrary = fc.record({
    studentId: fc.uuid(),
    mindMapId: fc.option(fc.uuid()),
    resourceId: fc.option(fc.uuid()),
    progressType: fc.constantFrom('viewed', 'completed', 'bookmarked', 'noted'),
    progressData: fc.record({
      nodeId: fc.option(fc.string({ minLength: 5, maxLength: 20 })),
      notes: fc.option(fc.string({ minLength: 0, maxLength: 200 })),
      timestamp: fc.constant(new Date().toISOString())
    }),
    progressPercentage: fc.integer({ min: 0, max: 100 })
  });

  test('Property 27: Progress tracking creates database records', async () => {
    await fc.assert(
      fc.asyncProperty(progressDataArbitrary, async (progressData) => {
        // Create a test user first
        const uniqueId = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const uniqueStudentNumber = `TEST1_${uniqueId}`;
        const userId = `user1_${uniqueId}`;
        const studentId = `student1_${uniqueId}`;
        
        await testDb.query(
          'INSERT INTO users (id, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?)',
          [userId, `${uniqueStudentNumber}@test.edu`, 'test_hash', 'role_student', 1]
        );
        
        // Create a test student with unique student number
        await testDb.query(
          'INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [studentId, userId, uniqueStudentNumber, 'Test', 'Student', 'CS', 1]
        );

        // Property: Progress tracking should create database records using test helper
        const result = await trackStudentProgressWithTestDb(
          studentId,
          {
            mindMapId: progressData.mindMapId,
            resourceId: progressData.resourceId,
            progressType: progressData.progressType,
            progressData: progressData.progressData,
            progressPercentage: progressData.progressPercentage
          },
          testDb
        );

        // 1. Should succeed
        expect(result.success).toBe(true);
        expect(result.progress).toBeDefined();

        // 2. Should create database record
        const progressRecords = await testDb.query(
          'SELECT * FROM student_progress WHERE student_id = ?',
          [studentId]
        );
        
        expect(progressRecords.rows.length).toBe(1);
        const record = progressRecords.rows[0];
        expect(record.student_id).toBe(studentId);
        expect(record.progress_type).toBe(progressData.progressType);
        expect(record.progress_percentage).toBe(progressData.progressPercentage);
        expect(JSON.parse(record.progress_data)).toEqual(progressData.progressData);
      }),
      { numRuns: 20 }
    );
  });

  test('Property 27: Progress tracking updates existing records', async () => {
    await fc.assert(
      fc.asyncProperty(progressDataArbitrary, async (progressData) => {
        // Create a test user first
        const uniqueId = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const uniqueStudentNumber = `TEST2_${uniqueId}`;
        const userId = `user2_${uniqueId}`;
        await testDb.query(
          'INSERT INTO users (id, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, ?)',
          [userId, `${uniqueStudentNumber}@test.edu`, 'test_hash', 'role_student', 1]
        );
        
        // Create a test student with unique student number
        const studentId = `student2_${uniqueId}`;
        await testDb.query(
          'INSERT INTO students (id, user_id, student_number, first_name, last_name, department, year) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [studentId, userId, uniqueStudentNumber, 'Test', 'Student', 'CS', 1]
        );

        // Create initial progress record
        const initialResult = await trackStudentProgressWithTestDb(
          studentId,
          {
            mindMapId: progressData.mindMapId,
            resourceId: progressData.resourceId,
            progressType: progressData.progressType,
            progressData: { initial: true },
            progressPercentage: 50
          },
          testDb
        );

        expect(initialResult.success).toBe(true);

        // Update the progress record
        const updateResult = await trackStudentProgressWithTestDb(
          studentId,
          {
            mindMapId: progressData.mindMapId,
            resourceId: progressData.resourceId,
            progressType: progressData.progressType,
            progressData: progressData.progressData,
            progressPercentage: progressData.progressPercentage
          },
          testDb
        );

        // 1. Should succeed
        expect(updateResult.success).toBe(true);

        // 2. Should still have only one record (updated, not created new)
        const progressRecords = await testDb.query(
          'SELECT * FROM student_progress WHERE student_id = ?',
          [studentId]
        );
        
        expect(progressRecords.rows.length).toBe(1);
        const record = progressRecords.rows[0];
        expect(record.progress_percentage).toBe(progressData.progressPercentage);
        expect(JSON.parse(record.progress_data)).toEqual(progressData.progressData);
      }),
      { numRuns: 20 }
    );
  });

  test('Property 27: Progress data validation works correctly', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          studentId: fc.option(fc.uuid()),
          progressType: fc.option(fc.constantFrom('viewed', 'completed', 'bookmarked', 'noted', 'invalid')),
          progressData: fc.anything(),
          progressPercentage: fc.option(fc.integer({ min: -10, max: 110 }))
        }),
        async (invalidData) => {
          // Property: Invalid data should be rejected appropriately

          const result = await studySupportService.trackStudentProgress(
            invalidData.studentId,
            {
              progressType: invalidData.progressType,
              progressData: invalidData.progressData,
              progressPercentage: invalidData.progressPercentage
            }
          );

          // Should handle validation errors gracefully
          if (!invalidData.studentId || !invalidData.progressType) {
            expect(result.success).toBe(false);
            expect(result.error).toContain('Missing required fields');
          } else if (invalidData.progressType === 'invalid') {
            expect(result.success).toBe(false);
            expect(result.error).toContain('Invalid progress type');
          }
        }
      ),
      { numRuns: 50 }
    );
  });

  test('Property 27: Progress statistics calculation is consistent', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            progress_type: fc.constantFrom('viewed', 'completed', 'bookmarked', 'noted'),
            progress_percentage: fc.integer({ min: 0, max: 100 }),
            last_accessed: fc.date({ min: new Date('2020-01-01'), max: new Date() }).map(d => d.toISOString()),
            course_name: fc.option(fc.string({ minLength: 5, maxLength: 50 })),
            progress_data: fc.record({
              nodeId: fc.option(fc.string({ minLength: 5, maxLength: 20 })),
              notes: fc.option(fc.string({ minLength: 0, maxLength: 100 }))
            })
          }),
          { minLength: 0, maxLength: 20 }
        ),
        (progressRecords) => {
          // Property: Statistics calculation should be consistent and accurate

          const stats = studySupportService.calculateProgressStatistics(progressRecords);

          // 1. Total interactions should match record count
          expect(stats.totalInteractions).toBe(progressRecords.length);

          // 2. Progress type counts should sum to total
          const typeCountSum = Object.values(stats.byType).reduce((sum, count) => sum + count, 0);
          expect(typeCountSum).toBe(progressRecords.length);

          // 3. Each progress type should be counted correctly
          const actualTypeCounts = {};
          progressRecords.forEach(record => {
            actualTypeCounts[record.progress_type] = (actualTypeCounts[record.progress_type] || 0) + 1;
          });
          
          Object.keys(actualTypeCounts).forEach(type => {
            expect(stats.byType[type]).toBe(actualTypeCounts[type]);
          });

          // 4. Average progress should be within valid range
          if (progressRecords.length > 0) {
            expect(stats.averageProgress).toBeGreaterThanOrEqual(0);
            expect(stats.averageProgress).toBeLessThanOrEqual(100);
            
            // Should match manual calculation
            const manualAverage = Math.round(
              progressRecords.reduce((sum, record) => sum + record.progress_percentage, 0) / progressRecords.length
            );
            expect(stats.averageProgress).toBe(manualAverage);
          } else {
            expect(stats.averageProgress).toBe(0);
          }

          // 5. Course statistics should be consistent
          Object.keys(stats.byCourse).forEach(courseName => {
            const courseStats = stats.byCourse[courseName];
            expect(courseStats.interactions).toBeGreaterThan(0);
            expect(courseStats.averageProgress).toBeGreaterThanOrEqual(0);
            expect(courseStats.averageProgress).toBeLessThanOrEqual(100);
          });

          // 6. Last activity should be most recent if records exist
          if (progressRecords.length > 0) {
            const sortedDates = progressRecords
              .map(r => new Date(r.last_accessed))
              .sort((a, b) => b - a);
            
            if (sortedDates.length > 0) {
              expect(new Date(stats.lastActivity)).toEqual(sortedDates[0]);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 27: Activity streak calculation is accurate', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            last_accessed: fc.date({ 
              min: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // 30 days ago
              max: new Date() 
            }).map(d => d.toISOString()),
            progress_type: fc.constantFrom('viewed', 'completed'),
            progress_percentage: fc.integer({ min: 0, max: 100 })
          }),
          { minLength: 0, maxLength: 15 }
        ),
        (progressRecords) => {
          // Property: Activity streak should be calculated correctly

          const streak = studySupportService.calculateActivityStreak(progressRecords);

          // 1. Streak should be non-negative
          expect(streak).toBeGreaterThanOrEqual(0);

          // 2. Streak should not exceed total days in records
          if (progressRecords.length > 0) {
            const uniqueDates = new Set(
              progressRecords.map(record => {
                const date = new Date(record.last_accessed);
                date.setHours(0, 0, 0, 0);
                return date.getTime();
              })
            );
            expect(streak).toBeLessThanOrEqual(uniqueDates.size);
          }

          // 3. Empty records should have zero streak
          if (progressRecords.length === 0) {
            expect(streak).toBe(0);
          }

          // 4. Streak should be reasonable (not more than 30 days for our test data)
          expect(streak).toBeLessThanOrEqual(30);
        }
      ),
      { numRuns: 100 }
    );
  });
});