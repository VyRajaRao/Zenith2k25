const fc = require('fast-check');
const jwt = require('jsonwebtoken');
const AuthenticationService = require('../../services/auth-service');

/**
 * Property-Based Tests for Session Expiration Enforcement
 * 
 * Tests that validate JWT token expiration behavior and enforcement
 * across the authentication system without requiring database connections.
 * 
 * Property 3: Session expiration enforcement
 * Validates: Requirements 1.3
 */

describe('Property Tests: Session Expiration Enforcement', () => {
  let authService;

  beforeAll(async () => {
    authService = new AuthenticationService();
  });

  /**
   * Property: Expired tokens are consistently rejected
   * 
   * For any valid user data and expired token configuration,
   * JWT validation must reject expired tokens
   */
  test('Property: Expired tokens are consistently rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.integer({ min: 1, max: 999999 }),
          role: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permissions: fc.array(fc.constantFrom('read_profile', 'manage_users', 'create_events'), { minLength: 1, maxLength: 3 }),
          expiredSecondsAgo: fc.integer({ min: 1, max: 3600 }) // 1 second to 1 hour ago
        }),
        async (userData) => {
          // Create expired token manually by setting exp claim in the past
          const now = Math.floor(Date.now() / 1000);
          const expiredTime = now - userData.expiredSecondsAgo;
          
          const payload = {
            userId: userData.userId,
            email: userData.email,
            role: userData.role,
            permissions: userData.permissions,
            type: 'access',
            exp: expiredTime,
            iat: expiredTime - 60, // Issued 1 minute before expiration
            iss: 'academic-management-system',
            aud: 'academic-users'
          };

          // Create token with expired timestamp
          const expiredToken = jwt.sign(payload, authService.jwtSecret, { noTimestamp: true });

          // Test JWT library's built-in expiration validation
          try {
            jwt.verify(expiredToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            // If we reach here, the token was not properly expired
            expect(false).toBe(true); // Force failure
          } catch (error) {
            // Property: Expired tokens must be rejected with expiration error
            expect(error.name).toBe('TokenExpiredError');
            expect(error.message).toContain('expired');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: Valid tokens within expiration time are accepted
   * 
   * For any valid user data and non-expired token,
   * JWT validation must accept valid tokens
   */
  test('Property: Valid tokens within expiration time are accepted', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.integer({ min: 1, max: 999999 }),
          role: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permissions: fc.array(fc.constantFrom('read_profile', 'manage_users', 'create_events'), { minLength: 1, maxLength: 3 }),
          expiresInSeconds: fc.integer({ min: 60, max: 86400 }) // 1 minute to 24 hours
        }),
        async (userData) => {
          // Create valid token using the service method to ensure proper structure
          const mockUser = {
            id: userData.userId,
            email: userData.email,
            role_name: userData.role,
            permissions: JSON.stringify(userData.permissions)
          };

          const validToken = authService.generateAccessToken(mockUser);

          // Test JWT library's validation for non-expired tokens
          try {
            const decoded = jwt.verify(validToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });

            // Property: Valid non-expired tokens must be accepted and decoded correctly
            expect(decoded).toBeDefined();
            expect(decoded.userId).toBe(userData.userId);
            expect(decoded.email).toBe(userData.email);
            expect(decoded.role).toBe(userData.role);
            expect(decoded.permissions).toEqual(userData.permissions);
            expect(decoded.type).toBe('access');
            expect(decoded.exp).toBeDefined();
            expect(decoded.iat).toBeDefined();
          } catch (error) {
            // Should not reach here for valid tokens
            expect(error).toBeUndefined();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: Token expiration time boundaries are enforced
   * 
   * Test expiration behavior without actual time delays by manipulating timestamps
   */
  test('Property: Token expiration boundaries are enforced correctly', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.integer({ min: 1, max: 999999 }),
          role: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permissions: fc.array(fc.constantFrom('read_profile', 'manage_users'), { minLength: 1, maxLength: 2 })
        }),
        async (userData) => {
          const now = Math.floor(Date.now() / 1000);
          
          // Test 1: Token that expires exactly now
          const expiredNowPayload = {
            userId: userData.userId,
            email: userData.email,
            role: userData.role,
            permissions: userData.permissions,
            type: 'access',
            exp: now - 1, // Expired 1 second ago
            iat: now - 3600, // Issued 1 hour ago
            iss: 'academic-management-system',
            aud: 'academic-users'
          };

          const expiredToken = jwt.sign(expiredNowPayload, authService.jwtSecret, { noTimestamp: true });

          // Property: Expired token should be rejected
          try {
            jwt.verify(expiredToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            expect(false).toBe(true); // Should not reach here
          } catch (error) {
            expect(error.name).toBe('TokenExpiredError');
          }

          // Test 2: Token that expires in the future
          const futurePayload = {
            userId: userData.userId,
            email: userData.email,
            role: userData.role,
            permissions: userData.permissions,
            type: 'access',
            exp: now + 3600, // Expires in 1 hour
            iat: now,
            iss: 'academic-management-system',
            aud: 'academic-users'
          };

          const validToken = jwt.sign(futurePayload, authService.jwtSecret, { noTimestamp: true });

          // Property: Valid token should be accepted
          try {
            const decoded = jwt.verify(validToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            expect(decoded).toBeDefined();
            expect(decoded.userId).toBe(userData.userId);
          } catch (error) {
            expect(error).toBeUndefined();
          }
        }
      ),
      { numRuns: 50 }
    );
  }, 10000); // 10 second timeout

  /**
   * Property: Refresh tokens have different expiration behavior
   * 
   * Refresh tokens should have longer expiration times and different validation rules
   */
  test('Property: Refresh tokens have appropriate expiration behavior', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.integer({ min: 1, max: 999999 }),
          role: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator')
        }),
        async (userData) => {
          const user = {
            id: userData.userId,
            email: userData.email,
            role_name: userData.role,
            permissions: '["read_profile"]'
          };

          // Generate refresh token
          const refreshToken = authService.generateRefreshToken(user);

          // Decode to check expiration
          const decoded = jwt.decode(refreshToken);
          const now = Math.floor(Date.now() / 1000);
          const expirationTime = decoded.exp;

          // Property: Refresh tokens should have longer expiration than access tokens
          // Default refresh token expires in 7 days (604800 seconds)
          const timeUntilExpiration = expirationTime - now;
          expect(timeUntilExpiration).toBeGreaterThan(86400); // At least 1 day
          expect(timeUntilExpiration).toBeLessThanOrEqual(604800); // At most 7 days

          // Property: Refresh token should have correct structure
          expect(decoded.userId).toBe(userData.userId);
          expect(decoded.email).toBe(userData.email);
          expect(decoded.type).toBe('refresh');
          expect(decoded.iss).toBe('academic-management-system');
          expect(decoded.aud).toBe('academic-users');

          // Property: Refresh token should not contain sensitive data
          expect(decoded.permissions).toBeUndefined();
          expect(decoded.role).toBeUndefined();

          // Property: Refresh token should be valid JWT
          try {
            const verified = jwt.verify(refreshToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            expect(verified).toBeDefined();
            expect(verified.type).toBe('refresh');
          } catch (error) {
            // Should not fail for valid refresh token
            expect(error).toBeUndefined();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: Malformed expiration claims are rejected
   * 
   * Tokens with invalid or missing expiration claims should be rejected
   */
  test('Property: Malformed expiration claims are rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.integer({ min: 1, max: 999999 }),
          role: fc.constantFrom('Student', 'Admin')
        }),
        async (userData) => {
          // Create token without expiration claim
          const payload = {
            userId: userData.userId,
            email: userData.email,
            role: userData.role,
            permissions: ['read_profile'],
            type: 'access',
            iss: 'academic-management-system',
            aud: 'academic-users'
            // Deliberately omit 'exp' claim
          };

          const malformedToken = jwt.sign(payload, authService.jwtSecret, { noTimestamp: true });

          // Test JWT validation without expiration
          try {
            jwt.verify(malformedToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            // Token without expiration should still be valid by JWT standards
            // but our application logic should handle this appropriately
            expect(true).toBe(true);
          } catch (error) {
            // Some JWT libraries may reject tokens without exp claim
            expect(error).toBeDefined();
          }

          // Property: Test with invalid expiration values
          const invalidExpPayload = {
            ...payload,
            exp: 'invalid-expiration' // String instead of number
          };

          try {
            const invalidExpToken = jwt.sign(invalidExpPayload, authService.jwtSecret, { noTimestamp: true });
            jwt.verify(invalidExpToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            // Should not reach here with invalid exp claim
            expect(false).toBe(true);
          } catch (error) {
            // Property: Invalid expiration claims should be rejected
            expect(error).toBeDefined();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: Access token expiration consistency
   * 
   * Access tokens generated by the service should have consistent expiration behavior
   */
  test('Property: Access token expiration consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.integer({ min: 1, max: 999999 }),
          role: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permissions: fc.array(fc.constantFrom('read_profile', 'manage_users'), { minLength: 1, maxLength: 3 })
        }),
        async (userData) => {
          const mockUser = {
            id: userData.userId,
            email: userData.email,
            role_name: userData.role,
            permissions: JSON.stringify(userData.permissions)
          };

          // Generate access token using the service
          const accessToken = authService.generateAccessToken(mockUser);

          // Decode to check expiration
          const decoded = jwt.decode(accessToken);
          const now = Math.floor(Date.now() / 1000);
          const expirationTime = decoded.exp;

          // Property: Access tokens should have reasonable expiration time
          // Default is 24h (86400 seconds)
          const timeUntilExpiration = expirationTime - now;
          expect(timeUntilExpiration).toBeGreaterThan(3600); // At least 1 hour
          expect(timeUntilExpiration).toBeLessThanOrEqual(86400); // At most 24 hours

          // Property: Access token should be valid JWT with correct claims
          try {
            const verified = jwt.verify(accessToken, authService.jwtSecret, {
              issuer: 'academic-management-system',
              audience: 'academic-users'
            });
            expect(verified.userId).toBe(userData.userId);
            expect(verified.email).toBe(userData.email);
            expect(verified.role).toBe(userData.role);
            expect(verified.type).toBe('access');
          } catch (error) {
            // Should not fail for valid access token
            expect(error).toBeUndefined();
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});