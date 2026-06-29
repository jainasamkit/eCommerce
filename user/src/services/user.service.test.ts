import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import crypto from 'crypto';
import type { UserDocument } from '../types/user.types.ts';

const mockFn = () => jest.fn<(...args: any[]) => any>();

const repositoryMock = {
  createUser: mockFn(),
  findUser: mockFn(),
  findUserByEmailWithSensitiveFields: mockFn(),
  findUserByIdWithPassword: mockFn(),
  findUserForLogin: mockFn(),
  findUserForRefreshToken: mockFn(),
  findUserByResetToken: mockFn(),
  resetUserPasswordById: mockFn(),
  updateUserById: mockFn(),
  updateUserPasswordById: mockFn(),
  updateUserPasswordResetToken: mockFn(),
  updateUserRefreshToken: mockFn(),
};

const bcryptMock = {
  compare: mockFn(),
  hash: mockFn(),
};

const tokenMock = {
  generateAccessToken: mockFn(),
  generateRefreshToken: mockFn(),
  verifyRefreshToken: mockFn(),
};

const mailMock = {
  sendPasswordResetEmail: mockFn(),
};

const envMock = {
  RESET_PASSWORD_URL_BASE: 'https://shop.example/reset-password',
};

jest.unstable_mockModule('../repository/user.repository.ts', () => repositoryMock);
jest.unstable_mockModule('bcrypt', () => ({ default: bcryptMock }));
jest.unstable_mockModule('./token.service.ts', () => tokenMock);
jest.unstable_mockModule('./mail.service.ts', () => mailMock);
jest.unstable_mockModule('../config/env.ts', () => ({
  env: envMock,
}));

const {
  changePassword,
  forgotPassword,
  getProfile,
  loginUser,
  logoutUser,
  refreshAccessToken,
  registerUser,
  resetPassword,
  updateProfile,
} = await import('./user.service.ts');

const makeUser = (overrides: Partial<UserDocument> = {}): UserDocument =>
  ({
    _id: 'user-1',
    name: 'Test User',
    email: 'test@example.com',
    role: 'user',
    password: 'hashed-password',
    profilePic: null,
    refreshToken: 'refresh-token',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  }) as unknown as UserDocument;

describe('user service', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    envMock.RESET_PASSWORD_URL_BASE = 'https://shop.example/reset-password';
    tokenMock.generateAccessToken.mockReturnValue('access-token');
    tokenMock.generateRefreshToken.mockReturnValue('new-refresh-token');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('registerUser', () => {
    it('creates and returns a public user response', async () => {
      const user = makeUser({ profilePic: 'https://cdn.example/avatar.png' });
      repositoryMock.findUser.mockResolvedValue(null);
      repositoryMock.createUser.mockResolvedValue(user);

      const result = await registerUser({
        name: 'Test User',
        email: 'test@example.com',
        password: 'plain-password',
        profilePic: 'https://cdn.example/avatar.png',
      });

      expect(repositoryMock.findUser).toHaveBeenCalledWith({ email: 'test@example.com' });
      expect(repositoryMock.createUser).toHaveBeenCalledWith({
        name: 'Test User',
        email: 'test@example.com',
        password: 'plain-password',
        profilePic: 'https://cdn.example/avatar.png',
      });
      expect(result).toEqual({
        id: 'user-1',
        name: user.name,
        email: user.email,
        role: user.role,
        profilePic: user.profilePic,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      });
    });

    it('omits profilePic from the create payload when it is not provided', async () => {
      const user = makeUser({ profilePic: null });
      repositoryMock.findUser.mockResolvedValue(null);
      repositoryMock.createUser.mockResolvedValue(user);

      await registerUser({
        name: 'Test User',
        email: 'test@example.com',
        password: 'plain-password',
      });

      expect(repositoryMock.createUser).toHaveBeenCalledWith({
        name: 'Test User',
        email: 'test@example.com',
        password: 'plain-password',
      });
    });

    it('normalizes missing profilePic in the response to null', async () => {
      const user = makeUser({ profilePic: undefined });
      repositoryMock.findUser.mockResolvedValue(null);
      repositoryMock.createUser.mockResolvedValue(user);

      const result = await registerUser({
        name: 'Test User',
        email: 'test@example.com',
        password: 'plain-password',
      });

      expect(result.profilePic).toBeNull();
    });

    it('rejects duplicate emails', async () => {
      repositoryMock.findUser.mockResolvedValue(makeUser());

      await expect(
        registerUser({
          name: 'Test User',
          email: 'test@example.com',
          password: 'plain-password',
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'User already exists with this email',
      });
      expect(repositoryMock.createUser).not.toHaveBeenCalled();
    });

    it('propagates repository lookup failures', async () => {
      repositoryMock.findUser.mockRejectedValue(new Error('lookup failed'));

      await expect(
        registerUser({
          name: 'Test User',
          email: 'test@example.com',
          password: 'plain-password',
        }),
      ).rejects.toThrow('lookup failed');
      expect(repositoryMock.createUser).not.toHaveBeenCalled();
    });

    it('propagates user creation failures', async () => {
      repositoryMock.findUser.mockResolvedValue(null);
      repositoryMock.createUser.mockRejectedValue(new Error('create failed'));

      await expect(
        registerUser({
          name: 'Test User',
          email: 'test@example.com',
          password: 'plain-password',
        }),
      ).rejects.toThrow('create failed');
    });
  });

  describe('loginUser', () => {
    it('logs in with valid credentials and stores the refresh token', async () => {
      const user = makeUser({ refreshToken: null });
      repositoryMock.findUserForLogin.mockResolvedValue(user);
      bcryptMock.compare.mockResolvedValue(true);

      const result = await loginUser({
        email: 'test@example.com',
        password: 'plain-password',
      });

      expect(bcryptMock.compare).toHaveBeenCalledWith('plain-password', user.password);
      expect(tokenMock.generateAccessToken).toHaveBeenCalledWith('user-1', user.role);
      expect(tokenMock.generateRefreshToken).toHaveBeenCalledWith('user-1', user.role);
      expect(repositoryMock.updateUserRefreshToken).toHaveBeenCalledWith(
        'user-1',
        'new-refresh-token',
      );
      expect(result).toMatchObject({
        accessToken: 'access-token',
        refreshToken: 'new-refresh-token',
        user: {
          id: 'user-1',
          email: 'test@example.com',
        },
      });
    });

    it('normalizes missing profilePic in the login response to null', async () => {
      repositoryMock.findUserForLogin.mockResolvedValue(makeUser({ profilePic: undefined }));
      bcryptMock.compare.mockResolvedValue(true);

      const result = await loginUser({
        email: 'test@example.com',
        password: 'plain-password',
      });

      expect(result.user.profilePic).toBeNull();
    });

    it('rejects an unknown email', async () => {
      repositoryMock.findUserForLogin.mockResolvedValue(null);

      await expect(
        loginUser({ email: 'missing@example.com', password: 'plain-password' }),
      ).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid email or password',
      });
      expect(bcryptMock.compare).not.toHaveBeenCalled();
      expect(tokenMock.generateAccessToken).not.toHaveBeenCalled();
      expect(tokenMock.generateRefreshToken).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects an incorrect password', async () => {
      repositoryMock.findUserForLogin.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(false);

      await expect(
        loginUser({ email: 'test@example.com', password: 'wrong-password' }),
      ).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid email or password',
      });
      expect(tokenMock.generateAccessToken).not.toHaveBeenCalled();
      expect(tokenMock.generateRefreshToken).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('propagates password comparison failures', async () => {
      repositoryMock.findUserForLogin.mockResolvedValue(makeUser());
      bcryptMock.compare.mockRejectedValue(new Error('bcrypt failed'));

      await expect(
        loginUser({ email: 'test@example.com', password: 'plain-password' }),
      ).rejects.toThrow('bcrypt failed');
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('propagates token generation failures before storing a refresh token', async () => {
      repositoryMock.findUserForLogin.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(true);
      tokenMock.generateAccessToken.mockImplementation(() => {
        throw new Error('access token failed');
      });

      await expect(
        loginUser({ email: 'test@example.com', password: 'plain-password' }),
      ).rejects.toThrow('access token failed');
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('propagates refresh token persistence failures', async () => {
      repositoryMock.findUserForLogin.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(true);
      repositoryMock.updateUserRefreshToken.mockRejectedValue(new Error('save token failed'));

      await expect(
        loginUser({ email: 'test@example.com', password: 'plain-password' }),
      ).rejects.toThrow('save token failed');
    });
  });

  describe('refreshAccessToken', () => {
    it('rotates refresh tokens for a valid stored refresh token', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 'user-1' });
      repositoryMock.findUserForRefreshToken.mockResolvedValue(
        makeUser({ refreshToken: 'old-refresh-token' }),
      );

      const result = await refreshAccessToken({ refreshToken: 'old-refresh-token' });

      expect(tokenMock.verifyRefreshToken).toHaveBeenCalledWith('old-refresh-token');
      expect(repositoryMock.updateUserRefreshToken).toHaveBeenCalledWith(
        'user-1',
        'new-refresh-token',
      );
      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'new-refresh-token',
      });
    });

    it('rejects expired or malformed refresh tokens', async () => {
      tokenMock.verifyRefreshToken.mockImplementation(() => {
        throw new Error('bad token');
      });

      await expect(refreshAccessToken({ refreshToken: 'bad-token' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid or expired refresh token',
      });
      expect(repositoryMock.findUserForRefreshToken).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects decoded tokens without a string user id', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 123 });

      await expect(refreshAccessToken({ refreshToken: 'bad-token' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid refresh token',
      });
      expect(repositoryMock.findUserForRefreshToken).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects decoded tokens with an empty user id', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: '' });

      await expect(refreshAccessToken({ refreshToken: 'bad-token' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid refresh token',
      });
      expect(repositoryMock.findUserForRefreshToken).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects when the decoded user no longer exists', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 'missing-user' });
      repositoryMock.findUserForRefreshToken.mockResolvedValue(null);

      await expect(refreshAccessToken({ refreshToken: 'sent-token' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid refresh token',
      });
      expect(repositoryMock.findUserForRefreshToken).toHaveBeenCalledWith('missing-user');
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects refresh tokens that do not match the stored token', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 'user-1' });
      repositoryMock.findUserForRefreshToken.mockResolvedValue(
        makeUser({ refreshToken: 'stored-token' }),
      );

      await expect(refreshAccessToken({ refreshToken: 'sent-token' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid refresh token',
      });
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects when the stored refresh token is null', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 'user-1' });
      repositoryMock.findUserForRefreshToken.mockResolvedValue(makeUser({ refreshToken: null }));

      await expect(refreshAccessToken({ refreshToken: 'sent-token' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'Invalid refresh token',
      });
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('propagates refresh token lookup failures', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 'user-1' });
      repositoryMock.findUserForRefreshToken.mockRejectedValue(new Error('lookup failed'));

      await expect(refreshAccessToken({ refreshToken: 'stored-token' })).rejects.toThrow(
        'lookup failed',
      );
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('propagates token rotation persistence failures', async () => {
      tokenMock.verifyRefreshToken.mockReturnValue({ id: 'user-1' });
      repositoryMock.findUserForRefreshToken.mockResolvedValue(
        makeUser({ refreshToken: 'stored-token' }),
      );
      repositoryMock.updateUserRefreshToken.mockRejectedValue(new Error('rotation failed'));

      await expect(refreshAccessToken({ refreshToken: 'stored-token' })).rejects.toThrow(
        'rotation failed',
      );
    });
  });

  describe('logoutUser', () => {
    it('clears the stored refresh token', async () => {
      await logoutUser('user-1');

      expect(repositoryMock.updateUserRefreshToken).toHaveBeenCalledWith('user-1', null);
    });

    it('propagates logout persistence failures', async () => {
      repositoryMock.updateUserRefreshToken.mockRejectedValue(new Error('logout failed'));

      await expect(logoutUser('user-1')).rejects.toThrow('logout failed');
    });
  });

  describe('forgotPassword', () => {
    it('returns a neutral response when the email does not exist', async () => {
      repositoryMock.findUserByEmailWithSensitiveFields.mockResolvedValue(null);

      await expect(forgotPassword({ email: 'missing@example.com' })).resolves.toEqual({
        resetUrl: null,
      });
      expect(repositoryMock.updateUserPasswordResetToken).not.toHaveBeenCalled();
      expect(mailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('propagates user lookup failures', async () => {
      repositoryMock.findUserByEmailWithSensitiveFields.mockRejectedValue(
        new Error('lookup failed'),
      );

      await expect(forgotPassword({ email: 'test@example.com' })).rejects.toThrow(
        'lookup failed',
      );
      expect(repositoryMock.updateUserPasswordResetToken).not.toHaveBeenCalled();
      expect(mailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('stores a hashed reset token and sends a reset email', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-06-17T10:00:00.000Z').getTime());
      (jest.spyOn(crypto, 'randomBytes') as unknown as jest.Mock).mockReturnValue(
        Buffer.from('reset-token-seed'),
      );
      repositoryMock.findUserByEmailWithSensitiveFields.mockResolvedValue(makeUser());

      await expect(forgotPassword({ email: 'test@example.com' })).resolves.toEqual({
        resetUrl: null,
      });

      const rawToken = Buffer.from('reset-token-seed').toString('hex');
      const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
      expect(repositoryMock.updateUserPasswordResetToken).toHaveBeenCalledWith(
        'user-1',
        hashedToken,
        new Date('2026-06-17T10:15:00.000Z'),
      );
      expect(mailMock.sendPasswordResetEmail).toHaveBeenCalledWith(
        'test@example.com',
        `https://shop.example/reset-password?token=${encodeURIComponent(rawToken)}`,
      );
    });

    it('appends reset tokens with ampersand when the reset URL already has query params', async () => {
      envMock.RESET_PASSWORD_URL_BASE = 'https://shop.example/reset-password?source=email';
      jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-06-17T10:00:00.000Z').getTime());
      (jest.spyOn(crypto, 'randomBytes') as unknown as jest.Mock).mockReturnValue(
        Buffer.from('query-token-seed'),
      );
      repositoryMock.findUserByEmailWithSensitiveFields.mockResolvedValue(makeUser());

      await forgotPassword({ email: 'test@example.com' });

      const rawToken = Buffer.from('query-token-seed').toString('hex');
      expect(mailMock.sendPasswordResetEmail).toHaveBeenCalledWith(
        'test@example.com',
        `https://shop.example/reset-password?source=email&token=${encodeURIComponent(rawToken)}`,
      );
    });

    it('propagates email sending failures after storing the reset token', async () => {
      repositoryMock.findUserByEmailWithSensitiveFields.mockResolvedValue(makeUser());
      mailMock.sendPasswordResetEmail.mockRejectedValue(new Error('email provider failed'));

      await expect(forgotPassword({ email: 'test@example.com' })).rejects.toThrow(
        'email provider failed',
      );
      expect(repositoryMock.updateUserPasswordResetToken).toHaveBeenCalledTimes(1);
    });

    it('does not send an email when storing the reset token fails', async () => {
      repositoryMock.findUserByEmailWithSensitiveFields.mockResolvedValue(makeUser());
      repositoryMock.updateUserPasswordResetToken.mockRejectedValue(new Error('store failed'));

      await expect(forgotPassword({ email: 'test@example.com' })).rejects.toThrow('store failed');
      expect(mailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('rejects invalid reset tokens', async () => {
      repositoryMock.findUserByResetToken.mockResolvedValue(null);

      await expect(
        resetPassword({ token: 'bad-token', newPassword: 'NewPassword123' }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid or expired reset token',
      });
      expect(bcryptMock.compare).not.toHaveBeenCalled();
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.resetUserPasswordById).not.toHaveBeenCalled();
    });

    it('rejects reusing the current password', async () => {
      repositoryMock.findUserByResetToken.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(true);

      await expect(
        resetPassword({ token: 'good-token', newPassword: 'same-password' }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'New password must be different from current password',
      });
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.resetUserPasswordById).not.toHaveBeenCalled();
    });

    it('hashes and stores a new password', async () => {
      repositoryMock.findUserByResetToken.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(false);
      bcryptMock.hash.mockResolvedValue('new-hashed-password');

      await resetPassword({ token: 'good-token', newPassword: 'NewPassword123' });

      const expectedTokenHash = crypto.createHash('sha256').update('good-token').digest('hex');
      expect(repositoryMock.findUserByResetToken).toHaveBeenCalledWith(expectedTokenHash);
      expect(bcryptMock.hash).toHaveBeenCalledWith('NewPassword123', 10);
      expect(repositoryMock.resetUserPasswordById).toHaveBeenCalledWith(
        'user-1',
        'new-hashed-password',
      );
    });

    it('propagates reset-token lookup failures', async () => {
      repositoryMock.findUserByResetToken.mockRejectedValue(new Error('lookup failed'));

      await expect(
        resetPassword({ token: 'good-token', newPassword: 'NewPassword123' }),
      ).rejects.toThrow('lookup failed');
      expect(bcryptMock.compare).not.toHaveBeenCalled();
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.resetUserPasswordById).not.toHaveBeenCalled();
    });

    it('propagates password comparison failures', async () => {
      repositoryMock.findUserByResetToken.mockResolvedValue(makeUser());
      bcryptMock.compare.mockRejectedValue(new Error('compare failed'));

      await expect(
        resetPassword({ token: 'good-token', newPassword: 'NewPassword123' }),
      ).rejects.toThrow('compare failed');
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.resetUserPasswordById).not.toHaveBeenCalled();
    });

    it('propagates password hash failures', async () => {
      repositoryMock.findUserByResetToken.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(false);
      bcryptMock.hash.mockRejectedValue(new Error('hash failed'));

      await expect(
        resetPassword({ token: 'good-token', newPassword: 'NewPassword123' }),
      ).rejects.toThrow('hash failed');
      expect(repositoryMock.resetUserPasswordById).not.toHaveBeenCalled();
    });

    it('propagates password persistence failures', async () => {
      repositoryMock.findUserByResetToken.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValue(false);
      bcryptMock.hash.mockResolvedValue('new-hashed-password');
      repositoryMock.resetUserPasswordById.mockRejectedValue(new Error('save failed'));

      await expect(
        resetPassword({ token: 'good-token', newPassword: 'NewPassword123' }),
      ).rejects.toThrow('save failed');
    });
  });

  describe('getProfile', () => {
    it('returns the user profile', async () => {
      const user = makeUser();
      repositoryMock.findUser.mockResolvedValue(user);

      await expect(getProfile('user-1')).resolves.toBe(user);
      expect(repositoryMock.findUser).toHaveBeenCalledWith({ _id: 'user-1' });
    });

    it('rejects when the user is missing', async () => {
      repositoryMock.findUser.mockResolvedValue(null);

      await expect(getProfile('missing-user')).rejects.toMatchObject({
        statusCode: 404,
        message: 'User not found',
      });
    });

    it('propagates profile lookup failures', async () => {
      repositoryMock.findUser.mockRejectedValue(new Error('profile lookup failed'));

      await expect(getProfile('user-1')).rejects.toThrow('profile lookup failed');
    });
  });

  describe('updateProfile', () => {
    it('updates only provided profile fields', async () => {
      const updatedUser = makeUser({
        name: 'Updated User',
        profilePic: 'https://cdn.example/updated.png',
      });
      repositoryMock.updateUserById.mockResolvedValue(updatedUser);

      await expect(
        updateProfile('user-1', {
          name: 'Updated User',
          profilePic: 'https://cdn.example/updated.png',
        }),
      ).resolves.toBe(updatedUser);
      expect(repositoryMock.updateUserById).toHaveBeenCalledWith('user-1', {
        name: 'Updated User',
        profilePic: 'https://cdn.example/updated.png',
      });
    });

    it('can update only the name', async () => {
      const updatedUser = makeUser({ name: 'Name Only' });
      repositoryMock.updateUserById.mockResolvedValue(updatedUser);

      await expect(updateProfile('user-1', { name: 'Name Only' })).resolves.toBe(updatedUser);
      expect(repositoryMock.updateUserById).toHaveBeenCalledWith('user-1', {
        name: 'Name Only',
      });
    });

    it('can update only the profile picture', async () => {
      const updatedUser = makeUser({ profilePic: 'https://cdn.example/pic.png' });
      repositoryMock.updateUserById.mockResolvedValue(updatedUser);

      await expect(
        updateProfile('user-1', { profilePic: 'https://cdn.example/pic.png' }),
      ).resolves.toBe(updatedUser);
      expect(repositoryMock.updateUserById).toHaveBeenCalledWith('user-1', {
        profilePic: 'https://cdn.example/pic.png',
      });
    });

    it('rejects empty profile updates instead of writing an empty payload', async () => {
      await expect(updateProfile('user-1', {})).rejects.toMatchObject({
        statusCode: 400,
        message: 'No profile fields provided',
      });
      expect(repositoryMock.updateUserById).not.toHaveBeenCalled();
    });

    it('passes explicit null profilePic values through for profile picture removal', async () => {
      const updatedUser = makeUser({ profilePic: null });
      repositoryMock.updateUserById.mockResolvedValue(updatedUser);

      await expect(
        updateProfile('user-1', { profilePic: null } as unknown as { profilePic: string }),
      ).resolves.toBe(updatedUser);
      expect(repositoryMock.updateUserById).toHaveBeenCalledWith('user-1', {
        profilePic: null,
      });
    });

    it('rejects when the user cannot be updated', async () => {
      repositoryMock.updateUserById.mockResolvedValue(null);

      await expect(updateProfile('missing-user', { name: 'Updated User' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'User not found',
      });
    });

    it('propagates profile update failures', async () => {
      repositoryMock.updateUserById.mockRejectedValue(new Error('update failed'));

      await expect(updateProfile('user-1', { name: 'Updated User' })).rejects.toThrow(
        'update failed',
      );
    });
  });

  describe('desired hardening behavior', () => {
    it('returns a controlled ApiError when reset URL base is missing', async () => {
      envMock.RESET_PASSWORD_URL_BASE = undefined as unknown as string;
      repositoryMock.findUserByEmailWithSensitiveFields.mockResolvedValue(makeUser());

      await expect(forgotPassword({ email: 'test@example.com' })).rejects.toMatchObject({
        statusCode: 500,
        message: 'Reset password URL is not configured',
      });
      expect(mailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    it('rejects when the user is missing', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(null);

      await expect(
        changePassword('missing-user', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        message: 'User not found',
      });
      expect(bcryptMock.compare).not.toHaveBeenCalled();
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserPasswordById).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects an incorrect current password', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(false);

      await expect(
        changePassword('user-1', {
          currentPassword: 'WrongPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'Current password is incorrect',
      });
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserPasswordById).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('rejects when the new password matches the current password', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockResolvedValueOnce(true);

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'OldPassword123',
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: 'New password must be different from current password',
      });
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserPasswordById).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('updates the password and clears the refresh token', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      bcryptMock.hash.mockResolvedValue('new-hashed-password');

      await changePassword('user-1', {
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123',
      });

      expect(bcryptMock.hash).toHaveBeenCalledWith('NewPassword123', 10);
      expect(repositoryMock.updateUserPasswordById).toHaveBeenCalledWith(
        'user-1',
        'new-hashed-password',
      );
      expect(repositoryMock.updateUserRefreshToken).toHaveBeenCalledWith('user-1', null);
    });

    it('compares the current password before comparing the new password', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      bcryptMock.hash.mockResolvedValue('new-hashed-password');

      await changePassword('user-1', {
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123',
      });

      expect(bcryptMock.compare).toHaveBeenNthCalledWith(1, 'OldPassword123', 'hashed-password');
      expect(bcryptMock.compare).toHaveBeenNthCalledWith(2, 'NewPassword123', 'hashed-password');
    });

    it('propagates user lookup failures', async () => {
      repositoryMock.findUserByIdWithPassword.mockRejectedValue(new Error('lookup failed'));

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toThrow('lookup failed');
      expect(bcryptMock.compare).not.toHaveBeenCalled();
    });

    it('propagates current password comparison failures', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockRejectedValueOnce(new Error('compare failed'));

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toThrow('compare failed');
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserPasswordById).not.toHaveBeenCalled();
    });

    it('propagates new password comparison failures', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('compare failed'));

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toThrow('compare failed');
      expect(bcryptMock.hash).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserPasswordById).not.toHaveBeenCalled();
    });

    it('propagates password hash failures', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      bcryptMock.hash.mockRejectedValue(new Error('hash failed'));

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toThrow('hash failed');
      expect(repositoryMock.updateUserPasswordById).not.toHaveBeenCalled();
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('does not clear refresh tokens when password persistence fails', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      bcryptMock.hash.mockResolvedValue('new-hashed-password');
      repositoryMock.updateUserPasswordById.mockRejectedValue(new Error('password save failed'));

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toThrow('password save failed');
      expect(repositoryMock.updateUserRefreshToken).not.toHaveBeenCalled();
    });

    it('propagates refresh token clearing failures after updating the password', async () => {
      repositoryMock.findUserByIdWithPassword.mockResolvedValue(makeUser());
      bcryptMock.compare.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      bcryptMock.hash.mockResolvedValue('new-hashed-password');
      repositoryMock.updateUserRefreshToken.mockRejectedValue(new Error('token clear failed'));

      await expect(
        changePassword('user-1', {
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123',
        }),
      ).rejects.toThrow('token clear failed');
      expect(repositoryMock.updateUserPasswordById).toHaveBeenCalledWith(
        'user-1',
        'new-hashed-password',
      );
    });
  });
});
