const fc = require('fast-check');
const AuthenticationService = require('../../services/auth-service');

let authService;

/**
 * **Feature: academic-management-system, Property 1: Authentication token generation**
 * **Validates: Requirements 1.1**
 * 
 * Property: For any valid user credentials, authentication should generate a valid JWT token 
 * with appropriate role permissions assigned
 */

describe('Authentication Token Generation Property Tests', () => {
  beforeAll(async () => {
    // Initialize auth service
    authService = new AuthenticationService();
  });

  test('Property 1: Authentication token generation - Valid credentials produce valid tokens', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.string({ minLength: 10, maxLength: 20 }),
          roleName: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permissions: fc.array(fc.constantFrom('view_courses', 'manage_users', 'generate_seating_plans'), { minLength: 1, maxLength: 3 })
        }),
        async (userData) => {
          // Simulate user data without database
          const mockUser = {
            id: userData.userId,
            email: userData.email,
            role_name: userData.roleName,
            permissions: JSON.stringify(userData.permissions)
          };
          
          // Generate access token
          const accessToken = authService.generateAccessToken(mockUser);
          
          // Property: Valid credentials should produce a valid JWT token
          expect(accessToken).toBeDefined();
          expect(typeof accessToken).toBe('string');
          expect(accessToken.split('.')).toHaveLength(3); // JWT has 3 parts
          
          // Decode token to verify structure (without database validation)
          const jwt = require('jsonwebtoken');
          const decoded = jwt.decode(accessToken);
          
          // Property: Generated token should contain correct user info
          expect(decoded.userId).toBe(userData.userId);
          expect(decoded.email).toBe(userData.email);
          expect(decoded.role).toBe(userData.roleName);
          expect(decoded.permissions).toEqual(userData.permissions);
          expect(decoded.type).toBe('access');
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 1: Authentication token generation - Token contains required claims', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          roleName: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permissions: fc.array(fc.constantFrom('view_courses', 'manage_users', 'generate_seating_plans'), { minLength: 1, maxLength: 5 })
        }),
        async (tokenData) => {
          const mockUser = {
            id: `user_${Math.random().toString(36).substr(2, 9)}`,
            email: tokenData.email,
            role_name: tokenData.roleName,
            permissions: JSON.stringify(tokenData.permissions)
          };
          
          // Generate tokens
          const accessToken = authService.generateAccessToken(mockUser);
          const refreshToken = authService.generateRefreshToken(mockUser);
          
          // Property: Access token should contain all required claims
          expect(accessToken).toBeDefined();
          expect(refreshToken).toBeDefined();
          
          // Decode tokens to verify claims (without validation to avoid DB lookup)
          const jwt = require('jsonwebtoken');
          const accessDecoded = jwt.decode(accessToken);
          const refreshDecoded = jwt.decode(refreshToken);
          
          // Property: Access token claims should match user data
          expect(accessDecoded.userId).toBe(mockUser.id);
          expect(accessDecoded.email).toBe(tokenData.email);
          expect(accessDecoded.role).toBe(tokenData.roleName);
          expect(accessDecoded.permissions).toEqual(tokenData.permissions);
          expect(accessDecoded.type).toBe('access');
          expect(accessDecoded.iss).toBe('academic-management-system');
          expect(accessDecoded.aud).toBe('academic-users');
          
          // Property: Refresh token should have minimal claims
          expect(refreshDecoded.userId).toBe(mockUser.id);
          expect(refreshDecoded.email).toBe(tokenData.email);
          expect(refreshDecoded.type).toBe('refresh');
          expect(refreshDecoded.iss).toBe('academic-management-system');
          expect(refreshDecoded.aud).toBe('academic-users');
          
          // Property: Refresh token should not contain sensitive data
          expect(refreshDecoded.permissions).toBeUndefined();
          expect(refreshDecoded.role).toBeUndefined();
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 1: Authentication token generation - Token expiration consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.string({ minLength: 10, maxLength: 20 })
        }),
        async (userData) => {
          const mockUser = {
            id: userData.userId,
            email: userData.email,
            role_name: 'Student',
            permissions: JSON.stringify(['view_courses'])
          };
          
          // Generate multiple tokens for the same user with slight delay
          const token1 = authService.generateAccessToken(mockUser);
          await new Promise(resolve => setTimeout(resolve, 100)); // Larger delay to ensure different timestamps
          const token2 = authService.generateAccessToken(mockUser);
          
          // Property: Different tokens for same user should have consistent structure
          expect(token1).toBeDefined();
          expect(token2).toBeDefined();
          
          // Only check if tokens are different if they were generated at different times
          const jwt = require('jsonwebtoken');
          const decoded1 = jwt.decode(token1);
          const decoded2 = jwt.decode(token2);
          
          if (decoded1.iat !== decoded2.iat) {
            expect(token1).not.toBe(token2); // Should be different due to timestamps
          }

          
          // Property: Core claims should be identical
          expect(decoded1.userId).toBe(decoded2.userId);
          expect(decoded1.email).toBe(decoded2.email);
          expect(decoded1.role).toBe(decoded2.role);
          expect(decoded1.permissions).toEqual(decoded2.permissions);
          expect(decoded1.type).toBe(decoded2.type);
          
          // Property: Expiration times should be consistent (within reasonable range)
          const timeDiff = Math.abs(decoded1.exp - decoded2.exp);
          expect(timeDiff).toBeLessThan(5); // Within 5 seconds
        }
      ),
      { numRuns: 20 } // Reduced runs for performance
    );
  }, 10000); // 10 second timeout

  test('Property 1: Authentication token generation - Password hashing consistency', async () => {
    // Simple test with a few examples instead of property-based testing for performance
    const testPassword = 'testPassword123';
    const wrongPassword = 'wrongPassword456';
    
    // Hash the correct password
    const hashedPassword = await authService.hashPassword(testPassword);
    
    // Property: Correct password should verify successfully
    const correctVerification = await authService.verifyPassword(testPassword, hashedPassword);
    expect(correctVerification).toBe(true);
    
    // Property: Wrong password should fail verification
    const wrongVerification = await authService.verifyPassword(wrongPassword, hashedPassword);
    expect(wrongVerification).toBe(false);
    
    // Property: Hash should be different from original password
    expect(hashedPassword).not.toBe(testPassword);
    expect(hashedPassword.length).toBeGreaterThan(testPassword.length);
  });

  test('Property 1: Authentication token generation - Refresh token structure', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          email: fc.emailAddress(),
          userId: fc.string({ minLength: 10, maxLength: 20 })
        }),
        async (userData) => {
          const mockUser = {
            id: userData.userId,
            email: userData.email,
            role_name: 'Student',
            permissions: JSON.stringify(['view_courses'])
          };
          
          // Generate refresh token
          const refreshToken = authService.generateRefreshToken(mockUser);
          
          // Property: Refresh token should be valid JWT
          expect(refreshToken).toBeDefined();
          expect(typeof refreshToken).toBe('string');
          expect(refreshToken.split('.')).toHaveLength(3); // JWT has 3 parts
          
          // Decode refresh token to verify structure
          const jwt = require('jsonwebtoken');
          const decoded = jwt.decode(refreshToken);
          
          // Property: Refresh token should have minimal claims
          expect(decoded.userId).toBe(userData.userId);
          expect(decoded.email).toBe(userData.email);
          expect(decoded.type).toBe('refresh');
          expect(decoded.iss).toBe('academic-management-system');
          expect(decoded.aud).toBe('academic-users');
          
          // Property: Refresh token should not contain sensitive data
          expect(decoded.permissions).toBeUndefined();
          expect(decoded.role).toBeUndefined();
        }
      ),
      { numRuns: 100 }
    );
  });
});