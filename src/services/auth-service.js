const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('../database/connection');

/**
 * JWT-based Authentication Service
 * 
 * Provides user authentication with JWT token generation, password hashing,
 * token validation, and refresh mechanisms.
 */

class AuthenticationService {
  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'fallback-secret-key';
    this.jwtExpiresIn = process.env.JWT_EXPIRES_IN || '24h';
    this.refreshTokenExpiresIn = '7d';
  }

  /**
   * Authenticate user with email and password
   * @param {string} email - User email
   * @param {string} password - Plain text password
   * @returns {Object} Authentication result with tokens and user info
   */
  async authenticate(email, password) {
    try {
      // Find user by email with role information
      const userResult = await db.query(
        `SELECT u.id, u.email, u.password_hash, u.is_active, u.role_id,
                r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.email = $1`,
        [email]
      );

      if (userResult.rows.length === 0) {
        throw new Error('Invalid credentials');
      }

      const user = userResult.rows[0];

      // Check if user is active
      if (!user.is_active) {
        throw new Error('Account is deactivated');
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(password, user.password_hash);
      if (!isPasswordValid) {
        throw new Error('Invalid credentials');
      }

      // Generate tokens
      const accessToken = this.generateAccessToken(user);
      const refreshToken = this.generateRefreshToken(user);

      // Update last login timestamp
      await db.query(
        'UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = $1',
        [user.id]
      );

      // Return authentication result
      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          role: user.role_name,
          permissions: JSON.parse(user.permissions || '[]')
        },
        tokens: {
          accessToken,
          refreshToken,
          expiresIn: this.jwtExpiresIn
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
   * Generate JWT access token
   * @param {Object} user - User object with id, email, role info
   * @returns {string} JWT access token
   */
  generateAccessToken(user) {
    const payload = {
      userId: user.id,
      email: user.email,
      role: user.role_name,
      permissions: JSON.parse(user.permissions || '[]'),
      type: 'access'
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.jwtExpiresIn,
      issuer: 'academic-management-system',
      audience: 'academic-users'
    });
  }

  /**
   * Generate JWT refresh token
   * @param {Object} user - User object with id and email
   * @returns {string} JWT refresh token
   */
  generateRefreshToken(user) {
    const payload = {
      userId: user.id,
      email: user.email,
      type: 'refresh'
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.refreshTokenExpiresIn,
      issuer: 'academic-management-system',
      audience: 'academic-users'
    });
  }

  /**
   * Validate JWT token
   * @param {string} token - JWT token to validate
   * @returns {Object} Validation result with decoded payload or error
   */
  async validateToken(token) {
    try {
      const decoded = jwt.verify(token, this.jwtSecret, {
        issuer: 'academic-management-system',
        audience: 'academic-users'
      });

      // Check if user still exists and is active
      const userResult = await db.query(
        `SELECT u.id, u.email, u.is_active, r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [decoded.userId]
      );

      if (userResult.rows.length === 0) {
        throw new Error('User not found');
      }

      const user = userResult.rows[0];
      if (!user.is_active) {
        throw new Error('User account is deactivated');
      }

      return {
        valid: true,
        user: {
          id: user.id,
          email: user.email,
          role: user.role_name,
          permissions: JSON.parse(user.permissions || '[]')
        },
        decoded
      };

    } catch (error) {
      return {
        valid: false,
        error: error.message
      };
    }
  }

  /**
   * Refresh access token using refresh token
   * @param {string} refreshToken - Valid refresh token
   * @returns {Object} New access token or error
   */
  async refreshAccessToken(refreshToken) {
    try {
      const decoded = jwt.verify(refreshToken, this.jwtSecret);

      if (decoded.type !== 'refresh') {
        throw new Error('Invalid token type');
      }

      // Get current user data
      const userResult = await db.query(
        `SELECT u.id, u.email, u.is_active, u.role_id,
                r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [decoded.userId]
      );

      if (userResult.rows.length === 0 || !userResult.rows[0].is_active) {
        throw new Error('User not found or inactive');
      }

      const user = userResult.rows[0];
      const newAccessToken = this.generateAccessToken(user);

      return {
        success: true,
        accessToken: newAccessToken,
        expiresIn: this.jwtExpiresIn
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Hash password for storage
   * @param {string} password - Plain text password
   * @returns {string} Hashed password
   */
  async hashPassword(password) {
    const saltRounds = 12;
    return await bcrypt.hash(password, saltRounds);
  }

  /**
   * Verify password against hash
   * @param {string} password - Plain text password
   * @param {string} hash - Stored password hash
   * @returns {boolean} Password validity
   */
  async verifyPassword(password, hash) {
    return await bcrypt.compare(password, hash);
  }

  /**
   * Create new user account
   * @param {Object} userData - User registration data
   * @returns {Object} Created user info or error
   */
  async createUser(userData) {
    try {
      const { email, password, roleId } = userData;

      // Check if user already exists
      const existingUser = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [email]
      );

      if (existingUser.rows.length > 0) {
        throw new Error('User already exists');
      }

      // Hash password
      const passwordHash = await this.hashPassword(password);

      // Create user
      const userResult = await db.query(
        `INSERT INTO users (email, password_hash, role_id)
         VALUES ($1, $2, $3)
         RETURNING id, email, created_at`,
        [email, passwordHash, roleId]
      );

      return {
        success: true,
        user: userResult.rows[0]
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Change user password
   * @param {string} userId - User ID
   * @param {string} currentPassword - Current password
   * @param {string} newPassword - New password
   * @returns {Object} Success status or error
   */
  async changePassword(userId, currentPassword, newPassword) {
    try {
      // Get current user
      const userResult = await db.query(
        'SELECT password_hash FROM users WHERE id = $1',
        [userId]
      );

      if (userResult.rows.length === 0) {
        throw new Error('User not found');
      }

      // Verify current password
      const isCurrentPasswordValid = await this.verifyPassword(
        currentPassword,
        userResult.rows[0].password_hash
      );

      if (!isCurrentPasswordValid) {
        throw new Error('Current password is incorrect');
      }

      // Hash new password
      const newPasswordHash = await this.hashPassword(newPassword);

      // Update password
      await db.query(
        'UPDATE users SET password_hash = $1 WHERE id = $2',
        [newPasswordHash, userId]
      );

      return {
        success: true,
        message: 'Password changed successfully'
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Deactivate user account
   * @param {string} userId - User ID to deactivate
   * @returns {Object} Success status or error
   */
  async deactivateUser(userId) {
    try {
      await db.query(
        'UPDATE users SET is_active = false WHERE id = $1',
        [userId]
      );

      return {
        success: true,
        message: 'User deactivated successfully'
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get user session information
   * @param {string} userId - User ID
   * @returns {Object} User session data
   */
  async getUserSession(userId) {
    try {
      const userResult = await db.query(
        `SELECT u.id, u.email, u.is_active, u.last_login,
                r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [userId]
      );

      if (userResult.rows.length === 0) {
        throw new Error('User not found');
      }

      const user = userResult.rows[0];

      return {
        success: true,
        session: {
          id: user.id,
          email: user.email,
          role: user.role_name,
          permissions: JSON.parse(user.permissions || '[]'),
          isActive: user.is_active,
          lastLogin: user.last_login
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = AuthenticationService;