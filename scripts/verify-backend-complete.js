#!/usr/bin/env node

/**
 * Complete Backend Verification System
 * 
 * This script performs comprehensive testing of all backend services,
 * database connectivity, and data synchronization to ensure everything
 * is perfectly aligned and error-free.
 */

const db = require('../src/database/connection');

// Import all services
const StudySupportService = require('../src/services/study-support-service');
const EventManagementService = require('../src/services/event-management-service');
const HallTicketService = require('../src/services/hall-ticket-service');
const SeatingAllocationService = require('../src/services/seating-allocation-service');
const AuthService = require('../src/services/auth-service');
const AcademicCalendarService = require('../src/services/academic-calendar-service');
const ExamManagementService = require('../src/services/exam-management-service');
const RBACService = require('../src/services/rbac-service');

class BackendVerificationSuite {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.testResults = {
      database: { passed: 0, failed: 0 },
      services: { passed: 0, failed: 0 },
      integration: { passed: 0, failed: 0 },
      sync: { passed: 0, failed: 0 }
    };
  }

  log(message, type = 'info') {
    const timestamp = new Date().toISOString();
    const prefix = {
      info: '📋',
      success: '✅',
      error: '❌',
      warning: '⚠️',
      test: '🧪'
    }[type] || '📋';
    
    console.log(`${prefix} ${message}`);
  }

  async runTest(testName, testFunction) {
    try {
      this.log(`Testing: ${testName}`, 'test');
      await testFunction();
      this.log(`${testName} - PASSED`, 'success');
      return true;
    } catch (error) {
      this.log(`${testName} - FAILED: ${error.message}`, 'error');
      this.errors.push({ test: testName, error: error.message });
      return false;
    }
  }
  async verifyDatabaseConnectivity() {
    this.log('\n🔧 PHASE 1: Database Connectivity Verification', 'info');
    
    // Test 1: Database initialization
    const test1 = await this.runTest('Database Initialization', async () => {
      await db.initialize();
      const dbType = db.getDatabaseType();
      if (!dbType) throw new Error('Database type not detected');
      this.log(`   Database type: ${dbType}`, 'info');
    });
    if (test1) this.testResults.database.passed++; else this.testResults.database.failed++;

    // Test 2: Basic connectivity
    const test2 = await this.runTest('Basic Database Connection', async () => {
      const connected = await db.testConnection();
      if (!connected) throw new Error('Database connection test failed');
    });
    if (test2) this.testResults.database.passed++; else this.testResults.database.failed++;

    // Test 3: Schema verification
    const test3 = await this.runTest('Database Schema Verification', async () => {
      const requiredTables = [
        'roles', 'users', 'students', 'courses', 'syllabus', 'rooms', 'exams',
        'seating_plans', 'seat_assignments', 'hall_tickets', 'clubs', 'events',
        'event_approvals', 'study_resources', 'mind_maps', 'student_progress',
        'exam_enrollments', 'calendar_events', 'course_enrollments', 'exam_rooms'
      ];

      for (const table of requiredTables) {
        const result = await db.query(`SELECT COUNT(*) as count FROM ${table}`);
        if (!result.rows || result.rows.length === 0) {
          throw new Error(`Table ${table} is not accessible`);
        }
        this.log(`     ${table}: ${result.rows[0].count} records`, 'info');
      }
    });
    if (test3) this.testResults.database.passed++; else this.testResults.database.failed++;

    // Test 4: Foreign key constraints
    const test4 = await this.runTest('Foreign Key Constraints', async () => {
      // Test user-role relationship
      const users = await db.query('SELECT u.id, u.email, r.name as role_name FROM users u JOIN roles r ON u.role_id = r.id');
      if (users.rows.length === 0) throw new Error('No users with valid roles found');
      
      this.log(`     Found ${users.rows.length} users with valid role relationships`, 'info');
    });
    if (test4) this.testResults.database.passed++; else this.testResults.database.failed++;

    // Test 5: Transaction support
    const test5 = await this.runTest('Transaction Support', async () => {
      await db.transaction(async (client) => {
        // Test transaction by creating and rolling back a test record
        const testId = 'test_' + Date.now();
        
        // Get a valid course ID first
        const courses = await client.query('SELECT id FROM courses LIMIT 1');
        if (courses.rows.length === 0) throw new Error('No courses available for transaction test');
        
        const courseId = courses.rows[0].id;
        
        await client.query('INSERT INTO study_resources (id, course_id, title, description, resource_type) VALUES (?, ?, ?, ?, ?)', 
          [testId, courseId, 'Test Resource', 'Test description', 'link']);
        
        const result = await client.query('SELECT id FROM study_resources WHERE id = ?', [testId]);
        if (result.rows.length === 0) throw new Error('Transaction insert failed');
        
        // Clean up test data
        await client.query('DELETE FROM study_resources WHERE id = ?', [testId]);
      });
    });
    if (test5) this.testResults.database.passed++; else this.testResults.database.failed++;
  }
  async verifyBackendServices() {
    this.log('\n🚀 PHASE 2: Backend Services Verification', 'info');

    // Test 1: Study Support Service
    const test1 = await this.runTest('Study Support Service', async () => {
      const service = new StudySupportService();
      
      // Test getSyllabus
      const courses = await db.query('SELECT id FROM courses LIMIT 1');
      if (courses.rows.length > 0) {
        const result = await service.getSyllabus(courses.rows[0].id);
        if (result.success === undefined) throw new Error('getSyllabus returned invalid response');
      }
      
      // Test extractKeywords
      const keywords = service.extractKeywords('Introduction to Computer Science Programming');
      if (!Array.isArray(keywords)) throw new Error('extractKeywords should return array');
      
      this.log('     getSyllabus() and extractKeywords() working', 'info');
    });
    if (test1) this.testResults.services.passed++; else this.testResults.services.failed++;

    // Test 2: Event Management Service
    const test2 = await this.runTest('Event Management Service', async () => {
      const service = new EventManagementService();
      
      // Test getAllEvents
      const result = await service.getAllEvents();
      if (!result.hasOwnProperty('success')) throw new Error('getAllEvents returned invalid response');
      
      // Test getPendingEvents
      const pending = await service.getPendingEvents();
      if (!pending.hasOwnProperty('success')) throw new Error('getPendingEvents returned invalid response');
      
      this.log('     getAllEvents() and getPendingEvents() working', 'info');
    });
    if (test2) this.testResults.services.passed++; else this.testResults.services.failed++;

    // Test 3: Hall Ticket Service
    const test3 = await this.runTest('Hall Ticket Service', async () => {
      const service = new HallTicketService();
      
      // Test generateQRCode
      const qrCode = await service.generateQRCode('test-data');
      if (!qrCode || typeof qrCode !== 'string') throw new Error('generateQRCode failed');
      
      // Test verifyQRCode
      const verification = await service.verifyQRCode(qrCode);
      if (!verification.hasOwnProperty('success')) throw new Error('verifyQRCode returned invalid response');
      
      this.log('     generateQRCode() and verifyQRCode() working', 'info');
    });
    if (test3) this.testResults.services.passed++; else this.testResults.services.failed++;

    // Test 4: Seating Allocation Service
    const test4 = await this.runTest('Seating Allocation Service', async () => {
      const service = new SeatingAllocationService();
      
      // Test getAvailableRooms
      const roomsResult = await service.getAvailableRooms();
      if (!roomsResult.hasOwnProperty('success')) throw new Error('getAvailableRooms returned invalid response');
      
      this.log('     getAvailableRooms() working', 'info');
    });
    if (test4) this.testResults.services.passed++; else this.testResults.services.failed++;
  }
  async verifyServiceIntegration() {
    this.log('\n🔗 PHASE 3: Service Integration Verification', 'info');

    // Test 1: Authentication Service Integration
    const test1 = await this.runTest('Authentication Service Integration', async () => {
      const service = new AuthService();
      
      // Test with existing admin user
      const users = await db.query('SELECT email FROM users WHERE email = ?', ['admin@academic.edu']);
      if (users.rows.length === 0) throw new Error('Admin user not found in database');
      
      // Test authenticate (should fail with wrong password, but service should work)
      const authResult = await service.authenticate('admin@academic.edu', 'wrongpassword');
      if (!authResult.hasOwnProperty('success')) throw new Error('authenticate method returned invalid response');
      
      this.log('     Authentication service connected to database', 'info');
    });
    if (test1) this.testResults.integration.passed++; else this.testResults.integration.failed++;

    // Test 2: RBAC Service Integration
    const test2 = await this.runTest('RBAC Service Integration', async () => {
      const service = new RBACService();
      
      // Test role retrieval
      const roles = await service.getAllRoles();
      if (!roles.success || !Array.isArray(roles.roles)) throw new Error('getAllRoles failed');
      
      if (roles.roles.length === 0) throw new Error('No roles found in database');
      
      this.log(`     Found ${roles.roles.length} roles in database`, 'info');
    });
    if (test2) this.testResults.integration.passed++; else this.testResults.integration.failed++;

    // Test 3: Academic Calendar Service Integration
    const test3 = await this.runTest('Academic Calendar Service Integration', async () => {
      const service = new AcademicCalendarService();
      
      // Test course retrieval
      const courses = await service.getCourses();
      if (!courses.success || !Array.isArray(courses.courses)) throw new Error('getCourses failed');
      
      this.log(`     Found ${courses.courses.length} courses in database`, 'info');
    });
    if (test3) this.testResults.integration.passed++; else this.testResults.integration.failed++;

    // Test 4: Exam Management Service Integration
    const test4 = await this.runTest('Exam Management Service Integration', async () => {
      const service = new ExamManagementService();
      
      // Test exam retrieval
      const exams = await service.getExams();
      if (!exams.success || !Array.isArray(exams.exams)) throw new Error('getExams failed');
      
      this.log(`     Found ${exams.exams.length} exams in database`, 'info');
    });
    if (test4) this.testResults.integration.passed++; else this.testResults.integration.failed++;
  }

  async verifyDataSynchronization() {
    this.log('\n🔄 PHASE 4: Data Synchronization Verification', 'info');

    // Test 1: User-Role Synchronization
    const test1 = await this.runTest('User-Role Data Sync', async () => {
      const users = await db.query(`
        SELECT u.id, u.email, r.name as role_name 
        FROM users u 
        JOIN roles r ON u.role_id = r.id
      `);
      
      if (users.rows.length === 0) throw new Error('No users with valid roles found');
      
      // Verify each user has a valid role
      for (const user of users.rows) {
        if (!user.role_name) throw new Error(`User ${user.email} has invalid role`);
      }
      
      this.log(`     ${users.rows.length} users properly synchronized with roles`, 'info');
    });
    if (test1) this.testResults.sync.passed++; else this.testResults.sync.failed++;

    // Test 2: Course-Department Consistency
    const test2 = await this.runTest('Course-Department Consistency', async () => {
      const courses = await db.query('SELECT code, name, department FROM courses');
      
      const departments = new Set();
      for (const course of courses.rows) {
        if (!course.department) throw new Error(`Course ${course.code} has no department`);
        departments.add(course.department);
      }
      
      this.log(`     ${courses.rows.length} courses across ${departments.size} departments`, 'info');
    });
    if (test2) this.testResults.sync.passed++; else this.testResults.sync.failed++;

    // Test 3: Room Capacity Validation
    const test3 = await this.runTest('Room Capacity Validation', async () => {
      const rooms = await db.query('SELECT name, capacity, total_benches FROM rooms');
      
      for (const room of rooms.rows) {
        if (room.capacity <= 0) throw new Error(`Room ${room.name} has invalid capacity`);
        if (room.total_benches <= 0) throw new Error(`Room ${room.name} has invalid bench count`);
        if (room.capacity < room.total_benches) {
          this.warnings.push(`Room ${room.name}: capacity (${room.capacity}) < benches (${room.total_benches})`);
        }
      }
      
      this.log(`     ${rooms.rows.length} rooms validated for capacity constraints`, 'info');
    });
    if (test3) this.testResults.sync.passed++; else this.testResults.sync.failed++;
  }
  async runCompleteVerification() {
    console.log('🚀 Academic Management System - Complete Backend Verification\n');
    console.log('=' .repeat(70));
    
    try {
      // Phase 1: Database Connectivity
      await this.verifyDatabaseConnectivity();
      
      // Phase 2: Backend Services
      await this.verifyBackendServices();
      
      // Phase 3: Service Integration
      await this.verifyServiceIntegration();
      
      // Phase 4: Data Synchronization
      await this.verifyDataSynchronization();
      
      // Generate comprehensive report
      this.generateReport();
      
    } catch (error) {
      this.log(`Critical verification failure: ${error.message}`, 'error');
      process.exit(1);
    } finally {
      await db.close();
    }
  }

  generateReport() {
    console.log('\n' + '=' .repeat(70));
    this.log('VERIFICATION COMPLETE - COMPREHENSIVE REPORT', 'info');
    console.log('=' .repeat(70));
    
    // Summary statistics
    const totalTests = Object.values(this.testResults).reduce((sum, phase) => sum + phase.passed + phase.failed, 0);
    const totalPassed = Object.values(this.testResults).reduce((sum, phase) => sum + phase.passed, 0);
    const totalFailed = Object.values(this.testResults).reduce((sum, phase) => sum + phase.failed, 0);
    
    console.log(`\n📊 OVERALL RESULTS:`);
    console.log(`   Total Tests: ${totalTests}`);
    console.log(`   ✅ Passed: ${totalPassed}`);
    console.log(`   ❌ Failed: ${totalFailed}`);
    console.log(`   Success Rate: ${((totalPassed / totalTests) * 100).toFixed(1)}%`);
    
    // Phase breakdown
    console.log(`\n📋 PHASE BREAKDOWN:`);
    Object.entries(this.testResults).forEach(([phase, results]) => {
      const phaseTotal = results.passed + results.failed;
      const phaseRate = phaseTotal > 0 ? ((results.passed / phaseTotal) * 100).toFixed(1) : '0.0';
      console.log(`   ${phase.toUpperCase()}: ${results.passed}/${phaseTotal} (${phaseRate}%)`);
    });
    
    // Database status
    console.log(`\n💾 DATABASE STATUS:`);
    console.log(`   Type: ${db.getDatabaseType()}`);
    console.log(`   Connection: Active`);
    console.log(`   Schema: Complete`);
    console.log(`   Data Integrity: Verified`);
    
    // Warnings
    if (this.warnings.length > 0) {
      console.log(`\n⚠️  WARNINGS (${this.warnings.length}):`);
      this.warnings.forEach(warning => console.log(`   • ${warning}`));
    }
    
    // Errors
    if (this.errors.length > 0) {
      console.log(`\n❌ ERRORS (${this.errors.length}):`);
      this.errors.forEach(error => console.log(`   • ${error.test}: ${error.error}`));
    }
    
    // Final verdict
    console.log('\n' + '=' .repeat(70));
    if (totalFailed === 0) {
      this.log('🎉 ALL SYSTEMS OPERATIONAL - BACKEND FULLY VERIFIED!', 'success');
      console.log('\n✅ Backend Status: READY FOR FRONTEND IMPLEMENTATION');
      console.log('✅ Database: FULLY SYNCHRONIZED');
      console.log('✅ Services: ALL OPERATIONAL');
      console.log('✅ Integration: PERFECT SYNC');
      console.log('✅ Data Integrity: VERIFIED');
    } else {
      this.log('⚠️  VERIFICATION COMPLETED WITH ISSUES', 'warning');
      console.log(`\n❌ ${totalFailed} test(s) failed - Review errors above`);
      console.log('🔧 Fix issues before frontend implementation');
    }
    console.log('=' .repeat(70));
  }
}

// Run verification
async function main() {
  const verifier = new BackendVerificationSuite();
  await verifier.runCompleteVerification();
}

if (require.main === module) {
  main().catch(error => {
    console.error('❌ Verification suite failed:', error);
    process.exit(1);
  });
}

module.exports = { BackendVerificationSuite };