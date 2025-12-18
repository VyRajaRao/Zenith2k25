# Design Document

## Overview

The Integrated Academic & Examination Management System follows a database-first architecture approach, building a comprehensive full-stack platform around a stable PostgreSQL foundation. The system centralizes academic operations through specialized role-based dashboards with Kurzgesagt-inspired visual design, ensuring all functionality is driven by real data from integrated Kaggle datasets.

The architecture prioritizes data persistence, role-based security, and agentic validation to deliver a production-ready educational management platform with zero placeholder logic. The system serves four distinct user roles (Student, Admin, Seating Manager, Club Coordinator) through modern, educational-friendly interfaces that emphasize visual clarity and smooth interactions.

## Architecture

### Database-First Foundation
The system architecture is built around a central PostgreSQL database that serves as the single source of truth. All system components are designed to interact exclusively with this database, eliminating temporary storage and ensuring data consistency across all operations.

```mermaid
graph TB
    subgraph "Database Layer (Foundation)"
        DB[(PostgreSQL Database)]
        DB --> Users[Users & Roles]
        DB --> Students[Students & Courses]
        DB --> Exams[Exams & Seating]
        DB --> Events[Events & Approvals]
        DB --> Study[Study Resources]
    end
    
    subgraph "Backend Services"
        Auth[Authentication Service]
        Academic[Academic Service]
        Exam[Exam Service]
        Seating[Seating Service]
        Event[Event Service]
        StudyEngine[Study Engine]
    end
    
    subgraph "Frontend Dashboards"
        StudentUI[Student Dashboard]
        AdminUI[Admin Dashboard]
        SeatingUI[Seating Manager Dashboard]
        ClubUI[Club Coordinator Dashboard]
    end
    
    subgraph "External Integration"
        Kaggle[Kaggle Dataset]
    end
    
    DB --> Auth
    DB --> Academic
    DB --> Exam
    DB --> Seating
    DB --> Event
    DB --> StudyEngine
    
    Auth --> StudentUI
    Auth --> AdminUI
    Auth --> SeatingUI
    Auth --> ClubUI
    
    Academic --> StudentUI
    Academic --> AdminUI
    
    Exam --> SeatingUI
    Seating --> SeatingUI
    
    Event --> ClubUI
    Event --> AdminUI
    
    StudyEngine --> StudentUI
    
    Kaggle --> DB
```

### Service Layer Architecture
The backend implements a modular service architecture with strict separation of concerns, where each service is responsible for a specific domain while maintaining database-first principles.

### Frontend Architecture
The frontend implements role-based dashboards with a shared design system inspired by Kurzgesagt's visual style, emphasizing clean hierarchy, soft gradients, and illustration-style components.

## Components and Interfaces

### Database Schema Components

**Core Tables:**
- `users` - User authentication and profile information
- `roles` - Role definitions and permissions
- `students` - Student profiles imported from Kaggle dataset
- `courses` - Course catalog and syllabus information
- `exams` - Examination schedules and details
- `seating_plans` - Generated seating arrangements
- `hall_tickets` - Generated hall tickets with QR codes
- `clubs` - Club information and coordinators
- `events` - Event proposals and details
- `event_approvals` - Approval workflow tracking
- `study_resources` - Study materials and references
- `mind_maps` - Generated mind map structures

### Backend Service Interfaces

**Authentication Service:**
```typescript
interface AuthenticationService {
  authenticate(credentials: LoginCredentials): Promise<JWTToken>
  validateToken(token: string): Promise<UserSession>
  enforceRBAC(userId: string, resource: string, action: string): Promise<boolean>
}
```

**Academic Service:**
```typescript
interface AcademicService {
  getCourses(studentId: string): Promise<Course[]>
  getSyllabus(courseId: string): Promise<Syllabus>
  getAcademicCalendar(userId: string, role: UserRole): Promise<CalendarEvent[]>
}
```

**Seating Allocation Service:**
```typescript
interface SeatingService {
  generateSeatingPlan(examId: string, roomIds: string[]): Promise<SeatingPlan>
  exportSeatingChart(planId: string, format: 'PDF' | 'CSV'): Promise<Buffer>
  validateSeatingConstraints(plan: SeatingPlan): Promise<ValidationResult>
}
```

**Hall Ticket Service:**
```typescript
interface HallTicketService {
  generateHallTicket(studentId: string, examId: string): Promise<HallTicket>
  generateQRCode(ticketId: string): Promise<string>
  verifyQRCode(qrData: string): Promise<VerificationResult>
}
```

### Frontend Component Interfaces

**Dashboard Components:**
- `RoleBasedDashboard` - Main dashboard container with role-specific content
- `AcademicCalendar` - Interactive calendar with event visualization
- `SeatingVisualization` - Visual seating chart display
- `StudyMapInterface` - Interactive mind map viewer
- `EventWorkflow` - Event submission and approval interface

## Data Models

### User and Authentication Models
```typescript
interface User {
  id: string
  email: string
  passwordHash: string
  roleId: string
  createdAt: Date
  updatedAt: Date
}

interface Role {
  id: string
  name: 'Student' | 'Admin' | 'SeatingManager' | 'ClubCoordinator'
  permissions: Permission[]
}
```

### Academic Models
```typescript
interface Student {
  id: string
  userId: string
  studentNumber: string
  firstName: string
  lastName: string
  department: string
  year: number
  // Additional fields from Kaggle dataset
  kaggleSourceId: string
}

interface Course {
  id: string
  code: string
  name: string
  department: string
  credits: number
  syllabusId: string
}

interface Exam {
  id: string
  courseId: string
  title: string
  date: Date
  duration: number
  roomIds: string[]
}
```

### Seating and Hall Ticket Models
```typescript
interface SeatingPlan {
  id: string
  examId: string
  roomId: string
  generatedAt: Date
  assignments: SeatAssignment[]
}

interface SeatAssignment {
  studentId: string
  roomId: string
  seatNumber: string
  benchNumber: string
}

interface HallTicket {
  id: string
  studentId: string
  examId: string
  seatAssignment: SeatAssignment
  qrCode: string
  generatedAt: Date
}
```

### Event and Study Models
```typescript
interface Event {
  id: string
  clubId: string
  title: string
  description: string
  proposedDate: Date
  status: 'Pending' | 'Approved' | 'Rejected'
  approvalHistory: EventApproval[]
}

interface MindMap {
  id: string
  courseId: string
  title: string
  nodes: MindMapNode[]
  resources: StudyResource[]
  studentProgress: StudentProgress[]
}
```
## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, the following properties have been identified as testable and will be implemented through property-based testing:

**Property 1: Authentication token generation**
*For any* valid user credentials, authentication should generate a valid JWT token with appropriate role permissions assigned
**Validates: Requirements 1.1**

**Property 2: RBAC enforcement consistency**
*For any* user-resource-action combination, access should be granted if and only if the user's role permissions allow that action on that resource
**Validates: Requirements 1.2**

**Property 3: Session expiration enforcement**
*For any* expired user session, all system access attempts should be denied until re-authentication occurs
**Validates: Requirements 1.3**

**Property 4: Permission propagation immediacy**
*For any* role permission modification, access control changes should be immediately effective across all system modules
**Validates: Requirements 1.5**

**Property 5: Database operation persistence**
*For any* system operation that modifies data, the changes should be immediately persisted to the PostgreSQL database with no temporary storage
**Validates: Requirements 2.4**

**Property 6: Dataset field mapping consistency**
*For any* imported Kaggle dataset record, all fields should correctly map to the corresponding database schema without data loss
**Validates: Requirements 3.2**

**Property 7: Seating data source integrity**
*For any* seating allocation operation, all student data should originate from the imported Kaggle dataset
**Validates: Requirements 3.3**

**Property 8: Hall ticket data source integrity**
*For any* hall ticket generation, all student information should originate from the imported Kaggle dataset
**Validates: Requirements 3.4**

**Property 9: Data consistency maintenance**
*For any* system operation involving both imported and generated data, consistency should be maintained across all related records
**Validates: Requirements 3.5**

**Property 10: Seating input processing**
*For any* valid seating allocation request with students, rooms, and capacity data, the system should process inputs from the Kaggle dataset
**Validates: Requirements 4.1**

**Property 11: Seating duplicate prevention**
*For any* seating allocation, no student should be assigned to multiple seats and room capacity should never be exceeded
**Validates: Requirements 4.2, 4.3**

**Property 12: Seating deterministic generation**
*For any* identical seating allocation inputs, the system should generate identical seating plans (idempotent behavior)
**Validates: Requirements 4.4**

**Property 13: Seating export completeness**
*For any* finalized seating plan, both PDF and CSV exports should contain complete seating assignment data
**Validates: Requirements 4.5**

**Property 14: Hall ticket automatic generation**
*For any* scheduled exam with enrolled students, hall tickets should be automatically generated for all enrolled students
**Validates: Requirements 5.1**

**Property 15: Hall ticket content completeness**
*For any* generated hall ticket, it should contain student details, exam information, and seating assignment details
**Validates: Requirements 5.2**

**Property 16: QR code generation and linking**
*For any* hall ticket, the embedded QR code should link to a valid verification endpoint
**Validates: Requirements 5.3**

**Property 17: QR verification round-trip**
*For any* generated hall ticket QR code, scanning and verification should return valid authentication status
**Validates: Requirements 5.4**

**Property 18: Hall ticket persistence**
*For any* generated hall ticket, it should be stored in the database with tamper-resistant properties
**Validates: Requirements 5.5**

**Property 19: Event submission and storage**
*For any* club event proposal submission, the event details should be captured and stored for administrative review
**Validates: Requirements 6.1**

**Property 20: Event approval workflow**
*For any* event under administrative review, approval or rejection actions should update status with proper tracking
**Validates: Requirements 6.2**

**Property 21: Calendar integration automation**
*For any* approved event, it should be automatically added to the academic calendar
**Validates: Requirements 6.3**

**Property 22: Approval history preservation**
*For any* event submission, complete approval history should be maintained throughout the workflow
**Validates: Requirements 6.4**

**Property 23: Event status notification**
*For any* event status change, relevant stakeholders should receive notifications of the updated status
**Validates: Requirements 6.5**

**Property 24: Syllabus parsing round-trip**
*For any* uploaded PDF syllabus, parsing and topic extraction should preserve the essential content structure
**Validates: Requirements 7.1**

**Property 25: Mind map generation consistency**
*For any* extracted syllabus topics, mind map generation should create visual representations with all topics included
**Validates: Requirements 7.2**

**Property 26: Resource linking completeness**
*For any* mind map node, links to relevant PDFs and online resources should be properly established
**Validates: Requirements 7.3**

**Property 27: Progress tracking persistence**
*For any* student interaction with study materials, progress should be tracked and persisted to the database
**Validates: Requirements 7.4**

**Property 28: Mind map storage completeness**
*For any* generated mind map, it should be stored in the database along with all associated resources
**Validates: Requirements 7.5**

## Error Handling

### Database Error Handling
- Connection failures: Implement connection pooling with automatic retry mechanisms
- Transaction failures: Use database transactions with rollback capabilities for data integrity
- Constraint violations: Provide meaningful error messages for foreign key and unique constraint violations
- Migration errors: Implement migration validation and rollback procedures

### Authentication and Authorization Errors
- Invalid credentials: Return standardized error responses without revealing system details
- Token expiration: Implement automatic token refresh mechanisms where appropriate
- Permission denied: Log security incidents and provide user-friendly access denied messages
- Session management: Handle concurrent session limits and session hijacking attempts

### Service Layer Error Handling
- API validation errors: Implement comprehensive input validation with detailed error responses
- External service failures: Implement circuit breaker patterns for external dependencies
- Resource not found: Provide consistent 404 responses with helpful error messages
- Rate limiting: Implement rate limiting with appropriate error responses and retry headers

### File Processing Errors
- PDF parsing failures: Handle corrupted or unsupported PDF formats gracefully
- Dataset import errors: Validate Kaggle dataset format and handle import failures
- Export generation errors: Handle PDF/CSV generation failures with fallback options
- QR code generation errors: Implement fallback mechanisms for QR code generation failures

## Testing Strategy

### Dual Testing Approach
The system implements both unit testing and property-based testing to ensure comprehensive coverage:

**Unit Testing:**
- Specific examples demonstrating correct behavior
- Integration points between components
- Edge cases and error conditions
- API endpoint functionality

**Property-Based Testing:**
- Universal properties that should hold across all inputs
- Uses **fast-check** library for TypeScript/JavaScript property-based testing
- Each property-based test runs a minimum of 100 iterations
- Each test is tagged with the format: **Feature: academic-management-system, Property {number}: {property_text}**

### Property-Based Testing Implementation
- **Library:** fast-check for TypeScript/JavaScript implementation
- **Test Configuration:** Minimum 100 iterations per property test
- **Test Tagging:** Each property test includes explicit reference to design document property
- **Coverage:** Each correctness property maps to exactly one property-based test

### Testing Framework Requirements
- **Unit Tests:** Jest for unit testing framework
- **Property Tests:** fast-check for property-based testing
- **Integration Tests:** Supertest for API integration testing
- **Database Tests:** Test database with proper setup/teardown procedures

### Test Data Management
- Use real Kaggle dataset for integration testing
- Implement test data factories for consistent test data generation
- Ensure test isolation with proper database cleanup between tests
- Mock external services while testing core business logic with real data flows