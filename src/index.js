const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const db = require('./database/connection');
const authRoutes = require('./routes/auth-routes');
const rbacRoutes = require('./routes/rbac-routes');
const academicCalendarRoutes = require('./routes/academic-calendar-routes');
const examManagementRoutes = require('./routes/exam-management-routes');
const seatingAllocationRoutes = require('./routes/seating-allocation-routes');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/rbac', rbacRoutes);
app.use('/api/academic', academicCalendarRoutes);
app.use('/api/exams', examManagementRoutes);
app.use('/api/seating', seatingAllocationRoutes);

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    const dbStatus = await db.testConnection();
    const poolStatus = db.getPoolStatus();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: dbStatus ? 'connected' : 'disconnected',
      pool: poolStatus
    });
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Basic API info
app.get('/', (req, res) => {
  res.json({
    name: 'Academic Management System API',
    version: '1.0.0',
    description: 'Integrated Academic & Examination Management System',
    endpoints: {
      health: '/health',
      auth: '/api/auth',
      rbac: '/api/rbac',
      academic: '/api/academic',
      exams: '/api/exams',
      seating: '/api/seating',
      api: '/api'
    }
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    message: `Route ${req.method} ${req.path} not found`
  });
});

// Start server
async function startServer() {
  try {
    // Test database connection
    const connected = await db.testConnection();
    if (!connected) {
      console.error('Failed to connect to database. Server not started.');
      process.exit(1);
    }
    
    app.listen(PORT, () => {
      console.log(`🚀 Academic Management System API running on port ${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/health`);
      console.log(`🗄️  Database: Connected`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down gracefully...');
  await db.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down gracefully...');
  await db.close();
  process.exit(0);
});

if (require.main === module) {
  startServer();
}

module.exports = app;