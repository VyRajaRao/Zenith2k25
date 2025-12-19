const db = require('../database/connection');

/**
 * Event Management Service
 * 
 * Provides club event submission, administrative approval workflow,
 * calendar integration, and stakeholder notification functionality.
 */

class EventManagementService {
  constructor() {
    this.validEventStatuses = ['pending', 'approved', 'rejected', 'cancelled'];
    this.validApprovalStatuses = ['approved', 'rejected'];
  }

  /**
   * Submit a new club event proposal
   * @param {Object} eventData - Event proposal data
   * @param {string} submittedBy - User ID of the submitter
   * @returns {Object} Created event or error
   */
  async submitEvent(eventData, submittedBy) {
    try {
      const {
        clubId,
        title,
        description,
        proposedDate,
        startTime,
        endTime,
        venue,
        expectedParticipants,
        budget
      } = eventData;

      // Validate required fields
      if (!clubId || !title || !proposedDate || !submittedBy) {
        throw new Error('Missing required fields: clubId, title, proposedDate, submittedBy');
      }

      // Validate club exists and user has permission
      const clubResult = await db.query(
        `SELECT c.id, c.name, c.coordinator_id, c.is_active,
                u.role_id, r.name as role_name
         FROM clubs c
         LEFT JOIN users u ON u.id = $2
         LEFT JOIN roles r ON r.id = u.role_id
         WHERE c.id = $1`,
        [clubId, submittedBy]
      );

      if (clubResult.rows.length === 0) {
        throw new Error('Club not found');
      }

      const club = clubResult.rows[0];
      
      if (!club.is_active) {
        throw new Error('Club is not active');
      }

      // Check if user is club coordinator or admin
      const isCoordinator = club.coordinator_id === submittedBy;
      const isAdmin = club.role_name === 'Admin';
      
      if (!isCoordinator && !isAdmin) {
        throw new Error('Only club coordinators or admins can submit events');
      }

      // Validate proposed date is in the future
      const proposedDateTime = new Date(proposedDate);
      if (proposedDateTime <= new Date()) {
        throw new Error('Proposed date must be in the future');
      }

      // Create event
      const eventResult = await db.query(
        `INSERT INTO events (
          club_id, title, description, proposed_date, start_time, end_time,
          venue, expected_participants, budget, submitted_by, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
        RETURNING *`,
        [
          clubId, title, description, proposedDate, startTime, endTime,
          venue, expectedParticipants, budget, submittedBy
        ]
      );

      const event = eventResult.rows[0];

      return {
        success: true,
        event: {
          id: event.id,
          clubId: event.club_id,
          title: event.title,
          description: event.description,
          proposedDate: event.proposed_date,
          startTime: event.start_time,
          endTime: event.end_time,
          venue: event.venue,
          expectedParticipants: event.expected_participants,
          budget: event.budget,
          status: event.status,
          submittedBy: event.submitted_by,
          createdAt: event.created_at
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get events for a specific club
   * @param {string} clubId - Club ID
   * @param {string} status - Optional status filter
   * @returns {Object} List of events or error
   */
  async getClubEvents(clubId, status = null) {
    try {
      let query = `
        SELECT e.*, c.name as club_name, u.email as submitted_by_email
        FROM events e
        JOIN clubs c ON e.club_id = c.id
        JOIN users u ON e.submitted_by = u.id
        WHERE e.club_id = $1
      `;
      const params = [clubId];

      if (status && this.validEventStatuses.includes(status)) {
        query += ' AND e.status = $2';
        params.push(status);
      }

      query += ' ORDER BY e.created_at DESC';

      const result = await db.query(query, params);

      return {
        success: true,
        events: result.rows.map(event => ({
          id: event.id,
          clubId: event.club_id,
          clubName: event.club_name,
          title: event.title,
          description: event.description,
          proposedDate: event.proposed_date,
          startTime: event.start_time,
          endTime: event.end_time,
          venue: event.venue,
          expectedParticipants: event.expected_participants,
          budget: event.budget,
          status: event.status,
          submittedBy: event.submitted_by,
          submittedByEmail: event.submitted_by_email,
          createdAt: event.created_at,
          updatedAt: event.updated_at
        }))
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all events for administrative review
   * @param {string} status - Optional status filter
   * @returns {Object} List of events or error
   */
  async getAllEvents(status = null) {
    try {
      let query = `
        SELECT e.*, c.name as club_name, u.email as submitted_by_email
        FROM events e
        JOIN clubs c ON e.club_id = c.id
        JOIN users u ON e.submitted_by = u.id
      `;
      const params = [];

      if (status && this.validEventStatuses.includes(status)) {
        query += ' WHERE e.status = $1';
        params.push(status);
      }

      query += ' ORDER BY e.created_at DESC';

      const result = await db.query(query, params);

      return {
        success: true,
        events: result.rows.map(event => ({
          id: event.id,
          clubId: event.club_id,
          clubName: event.club_name,
          title: event.title,
          description: event.description,
          proposedDate: event.proposed_date,
          startTime: event.start_time,
          endTime: event.end_time,
          venue: event.venue,
          expectedParticipants: event.expected_participants,
          budget: event.budget,
          status: event.status,
          submittedBy: event.submitted_by,
          submittedByEmail: event.submitted_by_email,
          createdAt: event.created_at,
          updatedAt: event.updated_at
        }))
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get a specific event by ID
   * @param {string} eventId - Event ID
   * @returns {Object} Event details or error
   */
  async getEventById(eventId) {
    try {
      const result = await db.query(
        `SELECT e.*, c.name as club_name, u.email as submitted_by_email
         FROM events e
         JOIN clubs c ON e.club_id = c.id
         JOIN users u ON e.submitted_by = u.id
         WHERE e.id = $1`,
        [eventId]
      );

      if (result.rows.length === 0) {
        throw new Error('Event not found');
      }

      const event = result.rows[0];

      return {
        success: true,
        event: {
          id: event.id,
          clubId: event.club_id,
          clubName: event.club_name,
          title: event.title,
          description: event.description,
          proposedDate: event.proposed_date,
          startTime: event.start_time,
          endTime: event.end_time,
          venue: event.venue,
          expectedParticipants: event.expected_participants,
          budget: event.budget,
          status: event.status,
          submittedBy: event.submitted_by,
          submittedByEmail: event.submitted_by_email,
          createdAt: event.created_at,
          updatedAt: event.updated_at
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update an existing event
   * @param {string} eventId - Event ID
   * @param {Object} updateData - Fields to update
   * @param {string} updatedBy - User ID making the update
   * @returns {Object} Updated event or error
   */
  async updateEvent(eventId, updateData, updatedBy) {
    try {
      // Get current event
      const currentEvent = await this.getEventById(eventId);
      if (!currentEvent.success) {
        throw new Error('Event not found');
      }

      // Check permissions - only submitter, club coordinator, or admin can update
      const permissionResult = await db.query(
        `SELECT u.role_id, r.name as role_name, c.coordinator_id
         FROM users u
         JOIN roles r ON u.role_id = r.id
         LEFT JOIN clubs c ON c.id = $2
         WHERE u.id = $1`,
        [updatedBy, currentEvent.event.clubId]
      );

      if (permissionResult.rows.length === 0) {
        throw new Error('User not found');
      }

      const user = permissionResult.rows[0];
      const isSubmitter = currentEvent.event.submittedBy === updatedBy;
      const isCoordinator = user.coordinator_id === updatedBy;
      const isAdmin = user.role_name === 'Admin';

      if (!isSubmitter && !isCoordinator && !isAdmin) {
        throw new Error('Insufficient permissions to update event');
      }

      // Build update query dynamically
      const allowedFields = [
        'title', 'description', 'proposed_date', 'start_time', 'end_time',
        'venue', 'expected_participants', 'budget'
      ];

      const updateFields = [];
      const updateValues = [];
      let paramCount = 1;

      for (const [key, value] of Object.entries(updateData)) {
        if (allowedFields.includes(key) && value !== undefined) {
          updateFields.push(`${key} = $${paramCount}`);
          updateValues.push(value);
          paramCount++;
        }
      }

      if (updateFields.length === 0) {
        throw new Error('No valid fields to update');
      }

      updateValues.push(eventId);
      const query = `
        UPDATE events 
        SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $${paramCount}
        RETURNING *
      `;

      const result = await db.query(query, updateValues);
      const event = result.rows[0];

      return {
        success: true,
        event: {
          id: event.id,
          clubId: event.club_id,
          title: event.title,
          description: event.description,
          proposedDate: event.proposed_date,
          startTime: event.start_time,
          endTime: event.end_time,
          venue: event.venue,
          expectedParticipants: event.expected_participants,
          budget: event.budget,
          status: event.status,
          submittedBy: event.submitted_by,
          createdAt: event.created_at,
          updatedAt: event.updated_at
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Review and approve/reject an event (Admin only)
   * @param {string} eventId - Event ID to review
   * @param {string} reviewerId - Admin user ID
   * @param {string} decision - 'approved' or 'rejected'
   * @param {string} comments - Optional review comments
   * @returns {Object} Approval result or error
   */
  async reviewEvent(eventId, reviewerId, decision, comments = null) {
    try {
      // Validate decision
      if (!this.validApprovalStatuses.includes(decision)) {
        throw new Error('Invalid decision. Must be "approved" or "rejected"');
      }

      // Verify reviewer is admin
      const reviewerResult = await db.query(
        `SELECT u.id, r.name as role_name
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [reviewerId]
      );

      if (reviewerResult.rows.length === 0) {
        throw new Error('Reviewer not found');
      }

      const reviewer = reviewerResult.rows[0];
      if (reviewer.role_name !== 'Admin') {
        throw new Error('Only administrators can review events');
      }

      // Get current event
      const eventResult = await this.getEventById(eventId);
      if (!eventResult.success) {
        throw new Error('Event not found');
      }

      const event = eventResult.event;

      // Check if event is in pending status
      if (event.status !== 'pending') {
        throw new Error('Only pending events can be reviewed');
      }

      // Use transaction to ensure data consistency
      const result = await db.transaction(async (client) => {
        // Update event status
        const updateEventResult = await client.query(
          `UPDATE events 
           SET status = $1, updated_at = CURRENT_TIMESTAMP
           WHERE id = $2
           RETURNING *`,
          [decision, eventId]
        );

        // Record approval history
        const approvalResult = await client.query(
          `INSERT INTO event_approvals (event_id, reviewer_id, status, comments)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [eventId, reviewerId, decision, comments]
        );

        return {
          event: updateEventResult.rows[0],
          approval: approvalResult.rows[0]
        };
      });

      return {
        success: true,
        event: {
          id: result.event.id,
          clubId: result.event.club_id,
          title: result.event.title,
          description: result.event.description,
          proposedDate: result.event.proposed_date,
          startTime: result.event.start_time,
          endTime: result.event.end_time,
          venue: result.event.venue,
          expectedParticipants: result.event.expected_participants,
          budget: result.event.budget,
          status: result.event.status,
          submittedBy: result.event.submitted_by,
          createdAt: result.event.created_at,
          updatedAt: result.event.updated_at
        },
        approval: {
          id: result.approval.id,
          eventId: result.approval.event_id,
          reviewerId: result.approval.reviewer_id,
          status: result.approval.status,
          comments: result.approval.comments,
          reviewedAt: result.approval.reviewed_at
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get approval history for an event
   * @param {string} eventId - Event ID
   * @returns {Object} Approval history or error
   */
  async getEventApprovalHistory(eventId) {
    try {
      const result = await db.query(
        `SELECT ea.*, u.email as reviewer_email
         FROM event_approvals ea
         JOIN users u ON ea.reviewer_id = u.id
         WHERE ea.event_id = $1
         ORDER BY ea.reviewed_at DESC`,
        [eventId]
      );

      return {
        success: true,
        approvals: result.rows.map(approval => ({
          id: approval.id,
          eventId: approval.event_id,
          reviewerId: approval.reviewer_id,
          reviewerEmail: approval.reviewer_email,
          status: approval.status,
          comments: approval.comments,
          reviewedAt: approval.reviewed_at,
          createdAt: approval.created_at
        }))
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get events pending approval
   * @returns {Object} List of pending events or error
   */
  async getPendingEvents() {
    try {
      const result = await db.query(
        `SELECT e.*, c.name as club_name, u.email as submitted_by_email
         FROM events e
         JOIN clubs c ON e.club_id = c.id
         JOIN users u ON e.submitted_by = u.id
         WHERE e.status = 'pending'
         ORDER BY e.created_at ASC`
      );

      return {
        success: true,
        events: result.rows.map(event => ({
          id: event.id,
          clubId: event.club_id,
          clubName: event.club_name,
          title: event.title,
          description: event.description,
          proposedDate: event.proposed_date,
          startTime: event.start_time,
          endTime: event.end_time,
          venue: event.venue,
          expectedParticipants: event.expected_participants,
          budget: event.budget,
          status: event.status,
          submittedBy: event.submitted_by,
          submittedByEmail: event.submitted_by_email,
          createdAt: event.created_at,
          updatedAt: event.updated_at
        }))
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get events by status with approval history
   * @param {string} status - Event status to filter by
   * @returns {Object} List of events with approval history or error
   */
  async getEventsByStatusWithHistory(status) {
    try {
      if (!this.validEventStatuses.includes(status)) {
        throw new Error('Invalid status');
      }

      const result = await db.query(
        `SELECT e.*, c.name as club_name, u.email as submitted_by_email,
                ea.reviewer_id, ea.status as approval_status, ea.comments as approval_comments,
                ea.reviewed_at, ru.email as reviewer_email
         FROM events e
         JOIN clubs c ON e.club_id = c.id
         JOIN users u ON e.submitted_by = u.id
         LEFT JOIN event_approvals ea ON e.id = ea.event_id
         LEFT JOIN users ru ON ea.reviewer_id = ru.id
         WHERE e.status = $1
         ORDER BY e.created_at DESC, ea.reviewed_at DESC`,
        [status]
      );

      // Group approvals by event
      const eventsMap = new Map();
      
      result.rows.forEach(row => {
        if (!eventsMap.has(row.id)) {
          eventsMap.set(row.id, {
            id: row.id,
            clubId: row.club_id,
            clubName: row.club_name,
            title: row.title,
            description: row.description,
            proposedDate: row.proposed_date,
            startTime: row.start_time,
            endTime: row.end_time,
            venue: row.venue,
            expectedParticipants: row.expected_participants,
            budget: row.budget,
            status: row.status,
            submittedBy: row.submitted_by,
            submittedByEmail: row.submitted_by_email,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            approvals: []
          });
        }

        if (row.reviewer_id) {
          eventsMap.get(row.id).approvals.push({
            reviewerId: row.reviewer_id,
            reviewerEmail: row.reviewer_email,
            status: row.approval_status,
            comments: row.approval_comments,
            reviewedAt: row.reviewed_at
          });
        }
      });

      return {
        success: true,
        events: Array.from(eventsMap.values())
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Add approved event to academic calendar
   * @param {string} eventId - Event ID to add to calendar
   * @returns {Object} Calendar entry result or error
   */
  async addEventToCalendar(eventId) {
    try {
      // Get event details
      const eventResult = await this.getEventById(eventId);
      if (!eventResult.success) {
        throw new Error('Event not found');
      }

      const event = eventResult.event;

      // Check if event is approved
      if (event.status !== 'approved') {
        throw new Error('Only approved events can be added to calendar');
      }

      // Check if calendar entry already exists
      const existingEntry = await db.query(
        `SELECT id FROM calendar_events 
         WHERE title = $1 AND start_date = $2 AND event_type = 'club_event'`,
        [`${event.clubName}: ${event.title}`, event.proposedDate]
      );

      if (existingEntry.rows.length > 0) {
        return {
          success: true,
          message: 'Event already exists in calendar',
          calendarEventId: existingEntry.rows[0].id
        };
      }

      // Add to calendar
      const calendarResult = await db.query(
        `INSERT INTO calendar_events (
          title, description, event_type, start_date, end_date
        ) VALUES ($1, $2, 'club_event', $3, $3)
        RETURNING *`,
        [
          `${event.clubName}: ${event.title}`,
          `${event.description}\nVenue: ${event.venue || 'TBD'}\nExpected Participants: ${event.expectedParticipants || 'N/A'}`,
          event.proposedDate
        ]
      );

      return {
        success: true,
        calendarEvent: {
          id: calendarResult.rows[0].id,
          title: calendarResult.rows[0].title,
          description: calendarResult.rows[0].description,
          eventType: calendarResult.rows[0].event_type,
          startDate: calendarResult.rows[0].start_date,
          endDate: calendarResult.rows[0].end_date,
          createdAt: calendarResult.rows[0].created_at
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Remove event from academic calendar
   * @param {string} eventId - Event ID to remove from calendar
   * @returns {Object} Removal result or error
   */
  async removeEventFromCalendar(eventId) {
    try {
      // Get event details
      const eventResult = await this.getEventById(eventId);
      if (!eventResult.success) {
        throw new Error('Event not found');
      }

      const event = eventResult.event;

      // Remove from calendar
      const result = await db.query(
        `DELETE FROM calendar_events 
         WHERE title = $1 AND start_date = $2 AND event_type = 'club_event'
         RETURNING id`,
        [`${event.clubName}: ${event.title}`, event.proposedDate]
      );

      return {
        success: true,
        message: 'Event removed from calendar',
        removedCount: result.rowCount
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Send notification to stakeholders about event status change
   * @param {string} eventId - Event ID
   * @param {string} newStatus - New event status
   * @param {string} reviewerEmail - Email of the reviewer (for approval/rejection)
   * @param {string} comments - Optional comments
   * @returns {Object} Notification result or error
   */
  async notifyStakeholders(eventId, newStatus, reviewerEmail = null, comments = null) {
    try {
      // Get event details with stakeholder information
      const eventResult = await db.query(
        `SELECT e.*, c.name as club_name, c.coordinator_id,
                u.email as submitted_by_email, cu.email as coordinator_email
         FROM events e
         JOIN clubs c ON e.club_id = c.id
         JOIN users u ON e.submitted_by = u.id
         LEFT JOIN users cu ON c.coordinator_id = cu.id
         WHERE e.id = $1`,
        [eventId]
      );

      if (eventResult.rows.length === 0) {
        throw new Error('Event not found');
      }

      const event = eventResult.rows[0];

      // Prepare notification data
      const notification = {
        eventId: event.id,
        eventTitle: event.title,
        clubName: event.club_name,
        proposedDate: event.proposed_date,
        venue: event.venue,
        status: newStatus,
        submittedByEmail: event.submitted_by_email,
        coordinatorEmail: event.coordinator_email,
        reviewerEmail: reviewerEmail,
        comments: comments,
        timestamp: new Date().toISOString()
      };

      // In a real implementation, this would integrate with an email service
      // For now, we'll log the notification and return the data
      console.log('Event Status Notification:', {
        to: [notification.submittedByEmail, notification.coordinatorEmail].filter(Boolean),
        subject: `Event ${newStatus.toUpperCase()}: ${notification.eventTitle}`,
        eventDetails: notification
      });

      // Store notification record (you could add a notifications table for this)
      // For now, we'll return the notification data
      return {
        success: true,
        notification: notification,
        recipients: [notification.submittedByEmail, notification.coordinatorEmail].filter(Boolean),
        message: `Notification sent for event status change to ${newStatus}`
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Complete event approval workflow with calendar integration and notifications
   * @param {string} eventId - Event ID to review
   * @param {string} reviewerId - Admin user ID
   * @param {string} decision - 'approved' or 'rejected'
   * @param {string} comments - Optional review comments
   * @returns {Object} Complete workflow result or error
   */
  async completeEventReview(eventId, reviewerId, decision, comments = null) {
    try {
      // Perform the review
      const reviewResult = await this.reviewEvent(eventId, reviewerId, decision, comments);
      if (!reviewResult.success) {
        throw new Error(reviewResult.error);
      }

      let calendarResult = null;
      let notificationResult = null;

      // If approved, add to calendar
      if (decision === 'approved') {
        calendarResult = await this.addEventToCalendar(eventId);
        if (!calendarResult.success) {
          console.warn('Failed to add event to calendar:', calendarResult.error);
        }
      }

      // Send notifications to stakeholders
      const reviewerResult = await db.query(
        'SELECT email FROM users WHERE id = $1',
        [reviewerId]
      );
      
      const reviewerEmail = reviewerResult.rows[0]?.email;
      notificationResult = await this.notifyStakeholders(
        eventId, 
        decision, 
        reviewerEmail, 
        comments
      );

      return {
        success: true,
        review: reviewResult,
        calendar: calendarResult,
        notification: notificationResult,
        message: `Event ${decision} successfully with calendar integration and notifications`
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get calendar events for a date range
   * @param {Date} startDate - Start date
   * @param {Date} endDate - End date
   * @param {string} eventType - Optional event type filter
   * @returns {Object} Calendar events or error
   */
  async getCalendarEvents(startDate, endDate, eventType = null) {
    try {
      let query = `
        SELECT * FROM calendar_events 
        WHERE start_date >= $1 AND start_date <= $2
      `;
      const params = [startDate, endDate];

      if (eventType) {
        query += ' AND event_type = $3';
        params.push(eventType);
      }

      query += ' ORDER BY start_date ASC';

      const result = await db.query(query, params);

      return {
        success: true,
        events: result.rows.map(event => ({
          id: event.id,
          title: event.title,
          description: event.description,
          eventType: event.event_type,
          startDate: event.start_date,
          endDate: event.end_date,
          courseId: event.course_id,
          isRecurring: event.is_recurring,
          recurrencePattern: event.recurrence_pattern,
          createdAt: event.created_at,
          updatedAt: event.updated_at
        }))
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = EventManagementService;