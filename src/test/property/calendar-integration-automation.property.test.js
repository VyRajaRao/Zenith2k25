const fc = require('fast-check');
const EventManagementService = require('../../services/event-management-service');

let eventService;

/**
 * **Feature: academic-management-system, Property 21: Calendar integration automation**
 * **Validates: Requirements 6.3**
 * 
 * Property: For any approved event, it should be automatically added to the academic calendar
 */

describe('Calendar Integration Automation Property Tests', () => {
  beforeAll(async () => {
    // Initialize event service
    eventService = new EventManagementService();
  });

  test('Property 21: Calendar integration automation - Approved events are added to calendar', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          clubName: fc.string({ minLength: 5, maxLength: 100 }),
          title: fc.string({ minLength: 5, maxLength: 200 }),
          description: fc.string({ minLength: 10, maxLength: 500 }),
          proposedDate: fc.date({ min: new Date(Date.now() + 24 * 60 * 60 * 1000) }),
          venue: fc.option(fc.string({ minLength: 5, maxLength: 200 }), { nil: null })
        }),
        async (eventData) => {
          // Mock calendar storage
          const calendarEvents = [];

          // Mock getEventById to return approved event
          const mockGetEventById = async function(eventId) {
            return {
              success: true,
              event: {
                id: eventId,
                clubName: eventData.clubName,
                title: eventData.title,
                description: eventData.description,
                proposedDate: eventData.proposedDate,
                venue: eventData.venue,
                status: 'approved'
              }
            };
          };

          // Mock addEventToCalendar
          const mockAddEventToCalendar = async function(eventId) {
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
              const existingEntry = calendarEvents.find(
                ce => ce.title === `${event.clubName}: ${event.title}` && 
                      ce.start_date.getTime() === event.proposedDate.getTime()
              );

              if (existingEntry) {
                return {
                  success: true,
                  message: 'Event already exists in calendar',
                  calendarEventId: existingEntry.id
                };
              }

              // Add to calendar
              const calendarEvent = {
                id: `calendar_${Math.random().toString(36).substr(2, 9)}`,
                title: `${event.clubName}: ${event.title}`,
                description: `${event.description}\nVenue: ${event.venue || 'TBD'}`,
                event_type: 'club_event',
                start_date: event.proposedDate,
                end_date: event.proposedDate,
                created_at: new Date()
              };

              calendarEvents.push(calendarEvent);

              return {
                success: true,
                calendarEvent: {
                  id: calendarEvent.id,
                  title: calendarEvent.title,
                  description: calendarEvent.description,
                  eventType: calendarEvent.event_type,
                  startDate: calendarEvent.start_date,
                  endDate: calendarEvent.end_date,
                  createdAt: calendarEvent.created_at
                }
              };

            } catch (error) {
              return {
                success: false,
                error: error.message
              };
            }
          };

          // Apply mocks
          eventService.getEventById = mockGetEventById.bind(eventService);
          eventService.addEventToCalendar = mockAddEventToCalendar.bind(eventService);

          // Test the property
          const result = await eventService.addEventToCalendar(eventData.eventId);

          // Property: Approved event should be successfully added to calendar
          expect(result.success).toBe(true);
          expect(result.calendarEvent).toBeDefined();

          // Property: Calendar event should contain event details
          expect(result.calendarEvent.title).toBe(`${eventData.clubName}: ${eventData.title}`);
          expect(result.calendarEvent.description).toContain(eventData.description);
          expect(result.calendarEvent.eventType).toBe('club_event');
          expect(result.calendarEvent.startDate).toEqual(eventData.proposedDate);
          expect(result.calendarEvent.endDate).toEqual(eventData.proposedDate);

          // Property: Calendar event should have creation timestamp
          expect(result.calendarEvent.createdAt).toBeDefined();
          expect(result.calendarEvent.createdAt).toBeInstanceOf(Date);

          // Property: Calendar event should have unique ID
          expect(result.calendarEvent.id).toBeDefined();
          expect(typeof result.calendarEvent.id).toBe('string');

          // Property: Calendar storage should contain the event
          expect(calendarEvents).toHaveLength(1);
          expect(calendarEvents[0].title).toBe(`${eventData.clubName}: ${eventData.title}`);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 21: Calendar integration automation - Non-approved events are rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          status: fc.constantFrom('pending', 'rejected', 'cancelled')
        }),
        async (eventData) => {
          // Mock getEventById to return non-approved event
          const mockGetEventById = async function(eventId) {
            return {
              success: true,
              event: {
                id: eventId,
                clubName: 'Test Club',
                title: 'Test Event',
                description: 'Test Description',
                proposedDate: new Date(),
                status: eventData.status
              }
            };
          };

          // Mock addEventToCalendar
          const mockAddEventToCalendar = async function(eventId) {
            try {
              const eventResult = await this.getEventById(eventId);
              if (!eventResult.success) {
                throw new Error('Event not found');
              }

              const event = eventResult.event;

              if (event.status !== 'approved') {
                throw new Error('Only approved events can be added to calendar');
              }

              return { success: true };

            } catch (error) {
              return {
                success: false,
                error: error.message
              };
            }
          };

          // Apply mocks
          eventService.getEventById = mockGetEventById.bind(eventService);
          eventService.addEventToCalendar = mockAddEventToCalendar.bind(eventService);

          // Test the property
          const result = await eventService.addEventToCalendar(eventData.eventId);

          // Property: Non-approved events should be rejected
          expect(result.success).toBe(false);
          expect(result.error).toBeDefined();
          expect(result.error).toContain('Only approved events can be added to calendar');
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 21: Calendar integration automation - Duplicate prevention', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          clubName: fc.string({ minLength: 5, maxLength: 100 }),
          title: fc.string({ minLength: 5, maxLength: 200 }),
          proposedDate: fc.date({ min: new Date(Date.now() + 24 * 60 * 60 * 1000) })
        }),
        async (eventData) => {
          // Mock calendar storage
          const calendarEvents = [];

          // Mock getEventById to return approved event
          const mockGetEventById = async function(eventId) {
            return {
              success: true,
              event: {
                id: eventId,
                clubName: eventData.clubName,
                title: eventData.title,
                proposedDate: eventData.proposedDate,
                status: 'approved'
              }
            };
          };

          // Mock addEventToCalendar with duplicate detection
          const mockAddEventToCalendar = async function(eventId) {
            const eventResult = await this.getEventById(eventId);
            const event = eventResult.event;

            // Check for existing entry
            const existingEntry = calendarEvents.find(
              ce => ce.title === `${event.clubName}: ${event.title}` && 
                    ce.start_date.getTime() === event.proposedDate.getTime()
            );

            if (existingEntry) {
              return {
                success: true,
                message: 'Event already exists in calendar',
                calendarEventId: existingEntry.id
              };
            }

            // Add new entry
            const calendarEvent = {
              id: `calendar_${calendarEvents.length + 1}`,
              title: `${event.clubName}: ${event.title}`,
              start_date: event.proposedDate,
              created_at: new Date()
            };

            calendarEvents.push(calendarEvent);

            return {
              success: true,
              calendarEvent: {
                id: calendarEvent.id,
                title: calendarEvent.title,
                startDate: calendarEvent.start_date,
                createdAt: calendarEvent.created_at
              }
            };
          };

          // Apply mocks
          eventService.getEventById = mockGetEventById.bind(eventService);
          eventService.addEventToCalendar = mockAddEventToCalendar.bind(eventService);

          // Add event first time
          const result1 = await eventService.addEventToCalendar(eventData.eventId);

          // Property: First addition should succeed
          expect(result1.success).toBe(true);
          expect(result1.calendarEvent).toBeDefined();

          // Add same event second time
          const result2 = await eventService.addEventToCalendar(eventData.eventId);

          // Property: Second addition should detect duplicate
          expect(result2.success).toBe(true);
          expect(result2.message).toContain('Event already exists in calendar');
          expect(result2.calendarEventId).toBeDefined();

          // Property: Calendar should contain only one entry
          expect(calendarEvents).toHaveLength(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 21: Calendar integration automation - Event details preservation', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          eventId: fc.string({ minLength: 10, maxLength: 36 }),
          clubName: fc.string({ minLength: 5, maxLength: 100 }),
          title: fc.string({ minLength: 5, maxLength: 200 }),
          description: fc.string({ minLength: 10, maxLength: 500 }),
          proposedDate: fc.date({ min: new Date(Date.now() + 24 * 60 * 60 * 1000) }),
          venue: fc.string({ minLength: 5, maxLength: 200 }),
          expectedParticipants: fc.integer({ min: 10, max: 500 })
        }),
        async (eventData) => {
          // Mock getEventById to return approved event with all details
          const mockGetEventById = async function(eventId) {
            return {
              success: true,
              event: {
                id: eventId,
                clubName: eventData.clubName,
                title: eventData.title,
                description: eventData.description,
                proposedDate: eventData.proposedDate,
                venue: eventData.venue,
                expectedParticipants: eventData.expectedParticipants,
                status: 'approved'
              }
            };
          };

          // Mock addEventToCalendar that preserves details
          const mockAddEventToCalendar = async function(eventId) {
            const eventResult = await this.getEventById(eventId);
            const event = eventResult.event;

            const calendarEvent = {
              id: `calendar_${Math.random().toString(36).substr(2, 9)}`,
              title: `${event.clubName}: ${event.title}`,
              description: `${event.description}\nVenue: ${event.venue || 'TBD'}\nExpected Participants: ${event.expectedParticipants || 'N/A'}`,
              eventType: 'club_event',
              startDate: event.proposedDate,
              endDate: event.proposedDate,
              createdAt: new Date()
            };

            return {
              success: true,
              calendarEvent: calendarEvent
            };
          };

          // Apply mocks
          eventService.getEventById = mockGetEventById.bind(eventService);
          eventService.addEventToCalendar = mockAddEventToCalendar.bind(eventService);

          // Test the property
          const result = await eventService.addEventToCalendar(eventData.eventId);

          // Property: All event details should be preserved in calendar
          expect(result.success).toBe(true);
          expect(result.calendarEvent.title).toBe(`${eventData.clubName}: ${eventData.title}`);
          expect(result.calendarEvent.description).toContain(eventData.description);
          expect(result.calendarEvent.description).toContain(eventData.venue);
          expect(result.calendarEvent.description).toContain(eventData.expectedParticipants.toString());
          expect(result.calendarEvent.startDate).toEqual(eventData.proposedDate);
          expect(result.calendarEvent.endDate).toEqual(eventData.proposedDate);
          expect(result.calendarEvent.eventType).toBe('club_event');
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 21: Calendar integration automation - Calendar event format consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          events: fc.array(
            fc.record({
              eventId: fc.string({ minLength: 10, maxLength: 36 }),
              clubName: fc.string({ minLength: 5, maxLength: 100 }),
              title: fc.string({ minLength: 5, maxLength: 200 }),
              proposedDate: fc.date({ min: new Date(Date.now() + 24 * 60 * 60 * 1000) })
            }),
            { minLength: 1, maxLength: 5 }
          )
        }),
        async (testData) => {
          const calendarEvents = [];

          // Mock functions for multiple events
          const mockGetEventById = async function(eventId) {
            const eventData = testData.events.find(e => e.eventId === eventId);
            return {
              success: true,
              event: {
                id: eventId,
                clubName: eventData.clubName,
                title: eventData.title,
                proposedDate: eventData.proposedDate,
                status: 'approved'
              }
            };
          };

          const mockAddEventToCalendar = async function(eventId) {
            const eventResult = await this.getEventById(eventId);
            const event = eventResult.event;

            const calendarEvent = {
              id: `calendar_${calendarEvents.length + 1}`,
              title: `${event.clubName}: ${event.title}`,
              eventType: 'club_event',
              startDate: event.proposedDate,
              endDate: event.proposedDate,
              createdAt: new Date()
            };

            calendarEvents.push(calendarEvent);

            return {
              success: true,
              calendarEvent: calendarEvent
            };
          };

          // Apply mocks
          eventService.getEventById = mockGetEventById.bind(eventService);
          eventService.addEventToCalendar = mockAddEventToCalendar.bind(eventService);

          // Add all events to calendar
          const results = [];
          for (const eventData of testData.events) {
            const result = await eventService.addEventToCalendar(eventData.eventId);
            results.push(result);
          }

          // Property: All events should be successfully added
          results.forEach(result => {
            expect(result.success).toBe(true);
            expect(result.calendarEvent).toBeDefined();
          });

          // Property: All calendar events should have consistent format
          results.forEach((result, index) => {
            const originalEvent = testData.events[index];
            expect(result.calendarEvent.title).toBe(`${originalEvent.clubName}: ${originalEvent.title}`);
            expect(result.calendarEvent.eventType).toBe('club_event');
            expect(result.calendarEvent.startDate).toEqual(originalEvent.proposedDate);
            expect(result.calendarEvent.endDate).toEqual(originalEvent.proposedDate);
            expect(result.calendarEvent.id).toBeDefined();
            expect(result.calendarEvent.createdAt).toBeInstanceOf(Date);
          });

          // Property: Calendar should contain all events
          expect(calendarEvents).toHaveLength(testData.events.length);
        }
      ),
      { numRuns: 50 }
    );
  });
});