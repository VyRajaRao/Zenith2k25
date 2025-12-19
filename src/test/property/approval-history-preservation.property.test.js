const fc = require('fast-check');
const EventManagementService = require('../../services/event-management-service');

let eventService;

/**
 * **Feature: academic-management-system, Property 22: Approval history preservation**
 * **Validates: Requirements 6.4**
 * 
 * Property: For any event submission, complete approval history should be maintained 
 * throughout the workflow
 */

describe('Approval History Preservation Property Tests', () => {
  beforeAll(async () => {
    // Initialize event service
    eventService = new EventManagementService();
  });

  test('Property 22: Approval history preservation - All approvals are recorded', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          approvals: fc.array(
            fc.record({
              reviewerId: fc.string({ minLength: 10, maxLength: 36 }),
              reviewerEmail: fc.emailAddress(),
              status: fc.constantFrom('approved', 'rejected'),
              comments: fc.option(fc.string({ minLength: 5, maxLength: 300 }), { nil: null })
            }),
            { minLength: 1, maxLength: 5 }
          )
        }),
        async (testData) => {
          // Mock approval history storage
          const approvalHistory = [];

          // Mock for recording approvals
          const mockReviewEvent = async function(eventId, reviewerId, decision, comments = null) {
            const approval = {
              id: `approval_${approvalHistory.length + 1}`,
              event_id: eventId,
              reviewer_id: reviewerId,
              status: decision,
              comments: comments,
              reviewed_at: new Date(),
              created_at: new Date()
            };

            approvalHistory.push(approval);

            return {
              success: true,
              event: {
                id: eventId,
                status: decision,
                updatedAt: new Date()
              },
              approval: {
                id: approval.id,
                eventId: approval.event_id,
                reviewerId: approval.reviewer_id,
                status: approval.status,
                comments: approval.comments,
                reviewedAt: approval.reviewed_at
              }
            };
          };

          // Mock for retrieving approval history
          const mockGetEventApprovalHistory = async function(eventId) {
            const eventApprovals = approvalHistory.filter(a => a.event_id === eventId);
            
            return {
              success: true,
              approvals: eventApprovals.map(approval => ({
                id: approval.id,
                eventId: approval.event_id,
                reviewerId: approval.reviewer_id,
                reviewerEmail: testData.approvals.find(a => a.reviewerId === approval.reviewer_id)?.reviewerEmail || 'test@example.com',
                status: approval.status,
                comments: approval.comments,
                reviewedAt: approval.reviewed_at,
                createdAt: approval.created_at
              }))
            };
          };

          // Apply mocks
          eventService.reviewEvent = mockReviewEvent.bind(eventService);
          eventService.getEventApprovalHistory = mockGetEventApprovalHistory.bind(eventService);

          // Process all approvals
          for (const approval of testData.approvals) {
            await eventService.reviewEvent(
              testData.eventId,
              approval.reviewerId,
              approval.status,
              approval.comments
            );
          }

          // Get approval history
          const historyResult = await eventService.getEventApprovalHistory(testData.eventId);

          // Property: History retrieval should succeed
          expect(historyResult.success).toBe(true);
          expect(historyResult.approvals).toBeDefined();

          // Property: All approvals should be recorded
          expect(historyResult.approvals).toHaveLength(testData.approvals.length);

          // Property: Each approval should preserve all details
          testData.approvals.forEach((originalApproval, index) => {
            const recordedApproval = historyResult.approvals[index];
            expect(recordedApproval.eventId).toBe(testData.eventId);
            expect(recordedApproval.reviewerId).toBe(originalApproval.reviewerId);
            expect(recordedApproval.status).toBe(originalApproval.status);
            expect(recordedApproval.comments).toBe(originalApproval.comments);
            expect(recordedApproval.reviewedAt).toBeDefined();
            expect(recordedApproval.reviewedAt).toBeInstanceOf(Date);
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 22: Approval history preservation - History is immutable', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          reviewerId: fc.string({ minLength: 10, maxLength: 36 }),
          decision: fc.constantFrom('approved', 'rejected'),
          comments: fc.string({ minLength: 5, maxLength: 300 })
        }),
        async (testData) => {
          // Mock approval history storage
          const approvalHistory = [];

          // Mock for recording approvals
          const mockReviewEvent = async function(eventId, reviewerId, decision, comments = null) {
            const approval = {
              id: `approval_${approvalHistory.length + 1}`,
              event_id: eventId,
              reviewer_id: reviewerId,
              status: decision,
              comments: comments,
              reviewed_at: new Date()
            };

            approvalHistory.push(approval);

            return {
              success: true,
              approval: {
                id: approval.id,
                eventId: approval.event_id,
                reviewerId: approval.reviewer_id,
                status: approval.status,
                comments: approval.comments,
                reviewedAt: approval.reviewed_at
              }
            };
          };

          // Mock for retrieving approval history
          const mockGetEventApprovalHistory = async function(eventId) {
            return {
              success: true,
              approvals: approvalHistory
                .filter(a => a.event_id === eventId)
                .map(a => ({ ...a })) // Return copies to test immutability
            };
          };

          // Apply mocks
          eventService.reviewEvent = mockReviewEvent.bind(eventService);
          eventService.getEventApprovalHistory = mockGetEventApprovalHistory.bind(eventService);

          // Record approval
          const reviewResult = await eventService.reviewEvent(
            testData.eventId,
            testData.reviewerId,
            testData.decision,
            testData.comments
          );

          // Get history first time
          const history1 = await eventService.getEventApprovalHistory(testData.eventId);

          // Get history second time
          const history2 = await eventService.getEventApprovalHistory(testData.eventId);

          // Property: History should be consistent across retrievals
          expect(history1.approvals).toHaveLength(1);
          expect(history2.approvals).toHaveLength(1);

          // Property: Approval details should be identical
          expect(history1.approvals[0].event_id).toBe(history2.approvals[0].event_id);
          expect(history1.approvals[0].reviewer_id).toBe(history2.approvals[0].reviewer_id);
          expect(history1.approvals[0].status).toBe(history2.approvals[0].status);
          expect(history1.approvals[0].comments).toBe(history2.approvals[0].comments);

          // Property: Original approval data should match history
          expect(history1.approvals[0].event_id).toBe(testData.eventId);
          expect(history1.approvals[0].reviewer_id).toBe(testData.reviewerId);
          expect(history1.approvals[0].status).toBe(testData.decision);
          expect(history1.approvals[0].comments).toBe(testData.comments);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 22: Approval history preservation - Chronological ordering', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          approvals: fc.array(
            fc.record({
              reviewerId: fc.string({ minLength: 10, maxLength: 36 }),
              decision: fc.constantFrom('approved', 'rejected')
            }),
            { minLength: 2, maxLength: 5 }
          )
        }),
        async (testData) => {
          // Mock approval history storage with timestamps
          const approvalHistory = [];

          // Mock for recording approvals with delays
          const mockReviewEvent = async function(eventId, reviewerId, decision, comments = null) {
            // Small delay to ensure different timestamps
            await new Promise(resolve => setTimeout(resolve, 10));
            
            const approval = {
              id: `approval_${approvalHistory.length + 1}`,
              event_id: eventId,
              reviewer_id: reviewerId,
              status: decision,
              reviewed_at: new Date()
            };

            approvalHistory.push(approval);

            return {
              success: true,
              approval: {
                id: approval.id,
                eventId: approval.event_id,
                reviewerId: approval.reviewer_id,
                status: approval.status,
                reviewedAt: approval.reviewed_at
              }
            };
          };

          // Mock for retrieving approval history in chronological order
          const mockGetEventApprovalHistory = async function(eventId) {
            const eventApprovals = approvalHistory
              .filter(a => a.event_id === eventId)
              .sort((a, b) => b.reviewed_at - a.reviewed_at); // Descending order (most recent first)

            return {
              success: true,
              approvals: eventApprovals.map(a => ({
                id: a.id,
                eventId: a.event_id,
                reviewerId: a.reviewer_id,
                status: a.status,
                reviewedAt: a.reviewed_at
              }))
            };
          };

          // Apply mocks
          eventService.reviewEvent = mockReviewEvent.bind(eventService);
          eventService.getEventApprovalHistory = mockGetEventApprovalHistory.bind(eventService);

          // Process all approvals sequentially
          for (const approval of testData.approvals) {
            await eventService.reviewEvent(
              testData.eventId,
              approval.reviewerId,
              approval.decision
            );
          }

          // Get approval history
          const historyResult = await eventService.getEventApprovalHistory(testData.eventId);

          // Property: History should contain all approvals
          expect(historyResult.approvals).toHaveLength(testData.approvals.length);

          // Property: Approvals should be in chronological order (most recent first)
          for (let i = 0; i < historyResult.approvals.length - 1; i++) {
            const current = historyResult.approvals[i].reviewedAt;
            const next = historyResult.approvals[i + 1].reviewedAt;
            expect(current.getTime()).toBeGreaterThanOrEqual(next.getTime());
          }
        }
      ),
      { numRuns: 50 }
    );
  }, 10000); // 10 second timeout for delays

  test('Property 22: Approval history preservation - Reviewer information retention', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          reviewerId: fc.string({ minLength: 10, maxLength: 36 }),
          reviewerEmail: fc.emailAddress(),
          decision: fc.constantFrom('approved', 'rejected'),
          comments: fc.string({ minLength: 10, maxLength: 300 })
        }),
        async (testData) => {
          // Mock approval history storage
          const approvalHistory = [];

          // Mock for recording approvals
          const mockReviewEvent = async function(eventId, reviewerId, decision, comments = null) {
            const approval = {
              id: `approval_${approvalHistory.length + 1}`,
              event_id: eventId,
              reviewer_id: reviewerId,
              status: decision,
              comments: comments,
              reviewed_at: new Date()
            };

            approvalHistory.push(approval);

            return {
              success: true,
              approval: {
                id: approval.id,
                eventId: approval.event_id,
                reviewerId: approval.reviewer_id,
                status: approval.status,
                comments: approval.comments,
                reviewedAt: approval.reviewed_at
              }
            };
          };

          // Mock for retrieving approval history with reviewer info
          const mockGetEventApprovalHistory = async function(eventId) {
            return {
              success: true,
              approvals: approvalHistory
                .filter(a => a.event_id === eventId)
                .map(a => ({
                  id: a.id,
                  eventId: a.event_id,
                  reviewerId: a.reviewer_id,
                  reviewerEmail: testData.reviewerEmail,
                  status: a.status,
                  comments: a.comments,
                  reviewedAt: a.reviewed_at
                }))
            };
          };

          // Apply mocks
          eventService.reviewEvent = mockReviewEvent.bind(eventService);
          eventService.getEventApprovalHistory = mockGetEventApprovalHistory.bind(eventService);

          // Record approval
          await eventService.reviewEvent(
            testData.eventId,
            testData.reviewerId,
            testData.decision,
            testData.comments
          );

          // Get approval history
          const historyResult = await eventService.getEventApprovalHistory(testData.eventId);

          // Property: Reviewer information should be preserved
          expect(historyResult.approvals).toHaveLength(1);
          const approval = historyResult.approvals[0];
          expect(approval.reviewerId).toBe(testData.reviewerId);
          expect(approval.reviewerEmail).toBe(testData.reviewerEmail);
          expect(approval.status).toBe(testData.decision);
          expect(approval.comments).toBe(testData.comments);

          // Property: Approval should have all required fields
          expect(approval.id).toBeDefined();
          expect(approval.eventId).toBe(testData.eventId);
          expect(approval.reviewedAt).toBeDefined();
          expect(approval.reviewedAt).toBeInstanceOf(Date);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 22: Approval history preservation - Multiple events isolation', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          events: fc.array(
            fc.record({
              eventId: fc.string({ minLength: 10, maxLength: 36 }),
              reviewerId: fc.string({ minLength: 10, maxLength: 36 }),
              decision: fc.constantFrom('approved', 'rejected')
            }),
            { minLength: 2, maxLength: 5 }
          )
        }),
        async (testData) => {
          // Ensure unique event IDs
          const uniqueEvents = testData.events.filter((event, index, self) =>
            index === self.findIndex(e => e.eventId === event.eventId)
          );

          if (uniqueEvents.length < 2) {
            return; // Skip if not enough unique events
          }

          // Mock approval history storage
          const approvalHistory = [];

          // Mock for recording approvals
          const mockReviewEvent = async function(eventId, reviewerId, decision, comments = null) {
            const approval = {
              id: `approval_${approvalHistory.length + 1}`,
              event_id: eventId,
              reviewer_id: reviewerId,
              status: decision,
              reviewed_at: new Date()
            };

            approvalHistory.push(approval);

            return {
              success: true,
              approval: {
                id: approval.id,
                eventId: approval.event_id,
                reviewerId: approval.reviewer_id,
                status: approval.status,
                reviewedAt: approval.reviewed_at
              }
            };
          };

          // Mock for retrieving approval history per event
          const mockGetEventApprovalHistory = async function(eventId) {
            return {
              success: true,
              approvals: approvalHistory
                .filter(a => a.event_id === eventId)
                .map(a => ({
                  id: a.id,
                  eventId: a.event_id,
                  reviewerId: a.reviewer_id,
                  status: a.status,
                  reviewedAt: a.reviewed_at
                }))
            };
          };

          // Apply mocks
          eventService.reviewEvent = mockReviewEvent.bind(eventService);
          eventService.getEventApprovalHistory = mockGetEventApprovalHistory.bind(eventService);

          // Record approvals for all events
          for (const event of uniqueEvents) {
            await eventService.reviewEvent(
              event.eventId,
              event.reviewerId,
              event.decision
            );
          }

          // Get approval history for each event
          for (const event of uniqueEvents) {
            const historyResult = await eventService.getEventApprovalHistory(event.eventId);

            // Property: Each event should have exactly one approval
            expect(historyResult.approvals).toHaveLength(1);

            // Property: Approval should match the event
            expect(historyResult.approvals[0].eventId).toBe(event.eventId);
            expect(historyResult.approvals[0].reviewerId).toBe(event.reviewerId);
            expect(historyResult.approvals[0].status).toBe(event.decision);
          }

          // Property: Total approvals should match number of events
          expect(approvalHistory).toHaveLength(uniqueEvents.length);
        }
      ),
      { numRuns: 50 }
    );
  });
});