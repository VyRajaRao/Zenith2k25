# Academic Management System

A comprehensive full-stack platform for managing academic operations, examination workflows, seating allocation, hall ticket generation, event management, and study support.

## Database Foundation

This system follows a **database-first architecture** approach, where all functionality is built around a stable PostgreSQL database foundation.

### Database Schema

The system includes the following core tables:

- **users** - User authentication and profile information
- **roles** - Role definitions and permissions (Student, Admin, SeatingManager, ClubCoordinator)
- **students** - Student profiles imported from Kaggle dataset
- **courses** - Course catalog and syllabus information
- **syllabus** - Course syllabus and content
- **exams** - Examination schedules and details
- **seating_plans** - Generated seating arrangements
- **hall_tickets** - Generated hall tickets with QR codes
- **clubs** - Student clubs and organizations
- **events** - Club events and activities
- **event_approvals** - Approval workflow tracking
- **study_resources** - Study materials and references
- **mind_maps** - Generated mind map structures
- **student_progress** - Student interaction tracking

### Key Features

- **Foreign Key Constraints** - Ensures data integrity across all relationships
- **Indexing** - Optimized queries on frequently accessed columns
- **Audit Fields** - Automatic `created_at` and `updated_at` timestamps
- **Triggers** - Automatic timestamp updates on record modifications

## Quick Start

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- PostgreSQL (optional - auto-fallback to SQLite)

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```

3. **One-command setup** (automatic database setup):
   ```bash
   npm run setup
   ```

4. Start the development server:
   ```bash
   npm run dev
   ```

That's it! The system automatically:
- Detects if PostgreSQL is available
- Falls back to SQLite if PostgreSQL is not installed
- Creates all required tables and indexes
- Seeds with initial data and admin users

### Default Admin Users

After setup, you can log in with:
- **Admin**: `admin@academic.edu` / `admin123`
- **Seating Manager**: `seating@academic.edu` / `seating123`

### Database Commands

- **Complete Setup**: `npm run setup` (recommended)
- **Initialize Schema**: `npm run migrate`
- **Seed Data**: `npm run seed`
- **Reset Database**: `npm run seed reset`

### Automatic Database Setup

The system features intelligent database setup:

1. **PostgreSQL Detection**: Attempts to connect to PostgreSQL first
2. **SQLite Fallback**: Automatically sets up SQLite if PostgreSQL unavailable
3. **Schema Creation**: Creates all tables, indexes, and triggers
4. **Data Seeding**: Populates with roles, sample data, and admin users
5. **Verification**: Confirms all services can connect properly

### Testing

The system includes comprehensive property-based testing to ensure database persistence and data integrity:

```bash
# Run all tests
npm test

# Run property-based tests
npm run test:pbt

# Run tests in watch mode
npm run test:watch
```

### Property-Based Testing

The system uses **fast-check** for property-based testing to verify:

- **Database Operation Persistence** - All data modifications persist immediately
- **User Creation and Retrieval** - User data integrity across operations
- **Student Profile Management** - Student data consistency and updates
- **Transaction Integrity** - Multi-table operations maintain consistency
- **Data Modification Persistence** - All updates are immediately available

## Architecture

The system follows a modular architecture with:

- **Database Layer** - PostgreSQL with comprehensive schema
- **Connection Management** - Connection pooling and error handling
- **Migration System** - Version-controlled database changes
- **Seed System** - Initial data setup and testing data
- **Property Testing** - Automated correctness verification

## Development Principles

1. **Database-First** - All features built around stable database foundation
2. **Zero Placeholder Logic** - All functionality must be fully operational
3. **Role-Based Access** - Strict permission enforcement
4. **Data Integrity** - Foreign keys, constraints, and validation
5. **Property-Based Testing** - Automated verification of system properties

## Next Steps

With the database foundation established, the system is ready for:

1. Backend service implementation
2. Kaggle dataset integration
3. Authentication and authorization
4. API development
5. Frontend dashboard creation

The database schema supports all planned features and provides a solid foundation for the complete academic management system.