const express = require('express');
const AuthenticationService = require('../services/auth-service');
const { authenticateToken, requireRole } = require('../middleware/auth-middleware');

const router = express.Router();
const authService = new AuthenticationService();

/**
 * Authentication Routes
 * 
 * Provides endpoints for user authentication, token management, and account operations
 */

/**
 * POST /auth/login
 * Authenticate user with email and password
 */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        error: 'Email and password are required',
        code: 'MISSING_CREDENTIALS'
      });
    }

    // Authenticate user
    const result = await authService.authenticate(email, password);

    if (!result.success) {
      return res.status(401).json({
        error: result.error,
        code: 'AUTHENTICATION_FAILED'
      });
    }

    res.json({
      success: true,
      message: 'Authentication successful',
      user: result.user,
      tokens: result.tokens
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /auth/refresh
 * Refresh access token using refresh token
 */
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        error: 'Refresh token is required',
        code: 'MISSING_REFRESH_TOKEN'
      });
    }

    const result = await authService.refreshAccessToken(refreshToken);

    if (!result.success) {
      return res.status(401).json({
        error: result.error,
        code: 'REFRESH_FAILED'
      });
    }

    res.json({
      success: true,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn
    });

  } catch (error) {
    console.error('Token refresh error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * GET /auth/me
 * Get current user session information
 */
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const result = await authService.getUserSession(req.user.id);

    if (!result.success) {
      return res.status(404).json({
        error: result.error,
        code: 'USER_NOT_FOUND'
      });
    }

    res.json({
      success: true,
      user: result.session
    });

  } catch (error) {
    console.error('Get user session error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /auth/change-password
 * Change user password
 */
router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        error: 'Current password and new password are required',
        code: 'MISSING_PASSWORDS'
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        error: 'New password must be at least 8 characters long',
        code: 'PASSWORD_TOO_SHORT'
      });
    }

    const result = await authService.changePassword(
      req.user.id,
      currentPassword,
      newPassword
    );

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        code: 'PASSWORD_CHANGE_FAILED'
      });
    }

    res.json({
      success: true,
      message: result.message
    });

  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /auth/register
 * Register new user (Admin only)
 */
router.post('/register', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const { email, password, roleId } = req.body;

    // Validate input
    if (!email || !password || !roleId) {
      return res.status(400).json({
        error: 'Email, password, and role ID are required',
        code: 'MISSING_REGISTRATION_DATA'
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters long',
        code: 'PASSWORD_TOO_SHORT'
      });
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        error: 'Invalid email format',
        code: 'INVALID_EMAIL'
      });
    }

    const result = await authService.createUser({ email, password, roleId });

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        code: 'REGISTRATION_FAILED'
      });
    }

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user: result.user
    });

  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /auth/deactivate/:userId
 * Deactivate user account (Admin only)
 */
router.post('/deactivate/:userId', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({
        error: 'User ID is required',
        code: 'MISSING_USER_ID'
      });
    }

    const result = await authService.deactivateUser(userId);

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        code: 'DEACTIVATION_FAILED'
      });
    }

    res.json({
      success: true,
      message: result.message
    });

  } catch (error) {
    console.error('Deactivation error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /auth/validate
 * Validate token (for testing purposes)
 */
router.post('/validate', async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        error: 'Token is required',
        code: 'MISSING_TOKEN'
      });
    }

    const result = await authService.validateToken(token);

    res.json({
      valid: result.valid,
      user: result.user || null,
      error: result.error || null
    });

  } catch (error) {
    console.error('Token validation error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

module.exports = router;