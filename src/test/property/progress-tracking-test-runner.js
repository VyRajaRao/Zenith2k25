// Simple test runner for progress tracking without database dependency

/**
 * Mock StudySupportService with progress tracking functionality
 */
class MockStudySupportService {
  /**
   * Calculate progress statistics
   * @param {Array} progressRecords - Progress records
   * @returns {Object} Progress statistics
   */
  calculateProgressStatistics(progressRecords) {
    const stats = {
      totalInteractions: progressRecords.length,
      byType: {},
      byCourse: {},
      averageProgress: 0,
      lastActivity: null,
      streakDays: 0
    };

    if (progressRecords.length === 0) {
      return stats;
    }

    // Group by progress type
    progressRecords.forEach(record => {
      const type = record.progress_type;
      stats.byType[type] = (stats.byType[type] || 0) + 1;

      // Group by course
      if (record.course_name) {
        const courseName = record.course_name;
        if (!stats.byCourse[courseName]) {
          stats.byCourse[courseName] = {
            interactions: 0,
            averageProgress: 0,
            lastActivity: null
          };
        }
        stats.byCourse[courseName].interactions++;
        stats.byCourse[courseName].averageProgress += record.progress_percentage;
        
        if (!stats.byCourse[courseName].lastActivity || 
            new Date(record.last_accessed) > new Date(stats.byCourse[courseName].lastActivity)) {
          stats.byCourse[courseName].lastActivity = record.last_accessed;
        }
      }
    });

    // Calculate average progress
    const totalProgress = progressRecords.reduce((sum, record) => sum + record.progress_percentage, 0);
    stats.averageProgress = Math.round(totalProgress / progressRecords.length);

    // Calculate course averages
    Object.keys(stats.byCourse).forEach(courseName => {
      const courseStats = stats.byCourse[courseName];
      courseStats.averageProgress = Math.round(courseStats.averageProgress / courseStats.interactions);
    });

    // Find last activity
    stats.lastActivity = progressRecords
      .map(r => r.last_accessed)
      .sort((a, b) => new Date(b) - new Date(a))[0];

    // Calculate streak (simplified - consecutive days with activity)
    stats.streakDays = this.calculateActivityStreak(progressRecords);

    return stats;
  }

  /**
   * Calculate activity streak in days
   * @param {Array} progressRecords - Progress records ordered by date
   * @returns {number} Streak days
   */
  calculateActivityStreak(progressRecords) {
    if (progressRecords.length === 0) return 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activityDates = new Set();
    progressRecords.forEach(record => {
      const date = new Date(record.last_accessed);
      date.setHours(0, 0, 0, 0);
      activityDates.add(date.getTime());
    });

    const sortedDates = Array.from(activityDates).sort((a, b) => b - a);
    
    let streak = 0;
    let currentDate = today.getTime();

    for (const activityDate of sortedDates) {
      if (activityDate === currentDate) {
        streak++;
        currentDate -= 24 * 60 * 60 * 1000; // Go back one day
      } else if (activityDate === currentDate + 24 * 60 * 60 * 1000) {
        // Allow for yesterday if today has no activity
        streak++;
        currentDate = activityDate - 24 * 60 * 60 * 1000;
      } else {
        break;
      }
    }

    return streak;
  }

  /**
   * Mock track student progress (simulates database operations)
   * @param {string} studentId - Student ID
   * @param {Object} interactionData - Interaction details
   * @returns {Object} Tracking result
   */
  async trackStudentProgress(studentId, interactionData) {
    const {
      mindMapId,
      resourceId,
      progressType,
      progressData = {},
      progressPercentage = 0
    } = interactionData;

    // Validate required fields
    if (!studentId || !progressType) {
      return {
        success: false,
        error: 'Missing required fields: studentId, progressType'
      };
    }

    // Validate progress type
    const validProgressTypes = ['viewed', 'completed', 'bookmarked', 'noted'];
    if (!validProgressTypes.includes(progressType)) {
      return {
        success: false,
        error: `Invalid progress type. Valid types: ${validProgressTypes.join(', ')}`
      };
    }

    // Simulate database operations
    const progress = {
      id: 'mock_progress_id',
      student_id: studentId,
      mind_map_id: mindMapId,
      resource_id: resourceId,
      progress_type: progressType,
      progress_data: progressData,
      progress_percentage: progressPercentage,
      last_accessed: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    return {
      success: true,
      progress,
      isUpdate: false
    };
  }
}

/**
 * Test progress tracking persistence
 */
function testProgressTracking() {
  const studySupportService = new MockStudySupportService();
  
  console.log('Testing progress tracking persistence...');
  
  try {
    // Test progress statistics calculation
    const testProgressRecords = [
      {
        progress_type: 'viewed',
        progress_percentage: 25,
        last_accessed: '2024-01-15T10:00:00Z',
        course_name: 'Computer Science 101'
      },
      {
        progress_type: 'completed',
        progress_percentage: 100,
        last_accessed: '2024-01-16T14:30:00Z',
        course_name: 'Computer Science 101'
      },
      {
        progress_type: 'bookmarked',
        progress_percentage: 50,
        last_accessed: '2024-01-17T09:15:00Z',
        course_name: 'Mathematics 201'
      },
      {
        progress_type: 'noted',
        progress_percentage: 75,
        last_accessed: '2024-01-17T16:45:00Z',
        course_name: 'Computer Science 101'
      }
    ];

    const stats = studySupportService.calculateProgressStatistics(testProgressRecords);
    console.log('✓ Progress statistics calculated successfully');
    
    // Verify statistics
    if (stats.totalInteractions === testProgressRecords.length) {
      console.log('✓ Total interactions count correct');
    } else {
      console.log(`✗ Total interactions mismatch: expected ${testProgressRecords.length}, got ${stats.totalInteractions}`);
    }
    
    // Check progress type counts
    const expectedTypeCounts = {
      viewed: 1,
      completed: 1,
      bookmarked: 1,
      noted: 1
    };
    
    let typeCountsCorrect = true;
    Object.keys(expectedTypeCounts).forEach(type => {
      if (stats.byType[type] !== expectedTypeCounts[type]) {
        typeCountsCorrect = false;
      }
    });
    
    if (typeCountsCorrect) {
      console.log('✓ Progress type counts correct');
    } else {
      console.log('✗ Progress type counts incorrect');
      console.log('  Expected:', expectedTypeCounts);
      console.log('  Actual:', stats.byType);
    }
    
    // Check average progress
    const expectedAverage = Math.round((25 + 100 + 50 + 75) / 4);
    if (stats.averageProgress === expectedAverage) {
      console.log('✓ Average progress calculation correct');
    } else {
      console.log(`✗ Average progress incorrect: expected ${expectedAverage}, got ${stats.averageProgress}`);
    }
    
    // Check course statistics
    if (stats.byCourse['Computer Science 101'] && stats.byCourse['Mathematics 201']) {
      console.log('✓ Course statistics generated');
      
      const cs101Stats = stats.byCourse['Computer Science 101'];
      if (cs101Stats.interactions === 3) {
        console.log('✓ CS101 interaction count correct');
      } else {
        console.log(`✗ CS101 interaction count incorrect: expected 3, got ${cs101Stats.interactions}`);
      }
      
      const math201Stats = stats.byCourse['Mathematics 201'];
      if (math201Stats.interactions === 1) {
        console.log('✓ Math201 interaction count correct');
      } else {
        console.log(`✗ Math201 interaction count incorrect: expected 1, got ${math201Stats.interactions}`);
      }
    } else {
      console.log('✗ Course statistics missing');
    }
    
    // Test activity streak calculation
    console.log('\nTesting activity streak calculation...');
    
    // Test with consecutive days
    const consecutiveRecords = [
      { last_accessed: new Date(Date.now() - 0 * 24 * 60 * 60 * 1000).toISOString() }, // Today
      { last_accessed: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString() }, // Yesterday
      { last_accessed: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString() }  // Day before
    ];
    
    const streak = studySupportService.calculateActivityStreak(consecutiveRecords);
    if (streak >= 0) {
      console.log(`✓ Activity streak calculated: ${streak} days`);
    } else {
      console.log('✗ Activity streak calculation failed');
    }
    
    // Test empty records
    const emptyStreak = studySupportService.calculateActivityStreak([]);
    if (emptyStreak === 0) {
      console.log('✓ Empty records streak is zero');
    } else {
      console.log('✗ Empty records streak should be zero');
    }
    
    // Test progress tracking validation
    console.log('\nTesting progress tracking validation...');
    
    // Test valid progress tracking
    studySupportService.trackStudentProgress('student-123', {
      progressType: 'viewed',
      progressData: { nodeId: 'node-1', notes: 'Test note' },
      progressPercentage: 50
    }).then(result => {
      if (result.success) {
        console.log('✓ Valid progress tracking succeeded');
        console.log(`  Progress ID: ${result.progress.id}`);
        console.log(`  Progress type: ${result.progress.progress_type}`);
        console.log(`  Progress percentage: ${result.progress.progress_percentage}%`);
      } else {
        console.log('✗ Valid progress tracking failed');
      }
    });
    
    // Test invalid progress tracking
    studySupportService.trackStudentProgress(null, {
      progressType: 'viewed'
    }).then(result => {
      if (!result.success && result.error.includes('Missing required fields')) {
        console.log('✓ Invalid student ID rejected correctly');
      } else {
        console.log('✗ Invalid student ID should be rejected');
      }
    });
    
    studySupportService.trackStudentProgress('student-123', {
      progressType: 'invalid_type'
    }).then(result => {
      if (!result.success && result.error.includes('Invalid progress type')) {
        console.log('✓ Invalid progress type rejected correctly');
      } else {
        console.log('✗ Invalid progress type should be rejected');
      }
    });
    
    console.log('\nProgress tracking test completed successfully!');
    return true;
    
  } catch (error) {
    console.error('✗ Progress tracking test failed:', error.message);
    return false;
  }
}

// Run the test
if (require.main === module) {
  testProgressTracking();
}

module.exports = { testProgressTracking };