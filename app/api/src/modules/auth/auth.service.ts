import crypto from 'crypto';
import type { Request } from 'express';
import { Resend } from 'resend';
import type {
  AuthUser,
  LoginResponse,
  MessageResponse,
  Session,
} from '@outreach-hub/shared';
import { extractToken, getBetterAuth } from '../../config/auth.js';
import { env } from '../../config/env.js';
import type { HttpError } from '../../middlewares/errorHandler.js';
import { AuthStore } from './auth.store.js';

function createHttpError(status: number, message: string): HttpError {
  const err = new Error(message) as HttpError;
  err.status = status;
  return err;
}

export interface AuthenticatedContext {
  user: AuthUser;
  session?: Session;
}

export class AuthService {
  constructor(private readonly authStore: AuthStore) {}

  async authenticateRequest(req: Request): Promise<AuthenticatedContext | null> {
    const betterAuth = getBetterAuth();
    if (betterAuth) {
      try {
        const headers = new Headers();
        for (const [key, val] of Object.entries(req.headers)) {
          if (typeof val === 'string') headers.set(key, val);
          else if (Array.isArray(val)) headers.set(key, val.join(', '));
        }
        const sessionData = await betterAuth.api.getSession({ headers });
        if (sessionData?.user) {
          return {
            user: {
              id: String(sessionData.user.id),
              email: sessionData.user.email,
              name: sessionData.user.name,
            },
            session: sessionData.session
              ? {
                  id: String(sessionData.session.id),
                  userId: String(sessionData.session.userId),
                  expiresAt: new Date(sessionData.session.expiresAt).toISOString(),
                }
              : undefined,
          };
        }
      } catch {
        // Fall through to token-based session check
      }
    }

    const token = extractToken(req);
    if (!token) return null;

    const user = await this.authStore.validateSession(token);
    if (!user) return null;

    return { user };
  }

  registerDisabled(): never {
    throw createHttpError(
      403,
      'Public sign up is disabled. Please log in with an administrator-provisioned account.'
    );
  }

  async login(email?: string, password?: string): Promise<LoginResponse & { token: string }> {
    if (!email || !password) {
      throw createHttpError(400, 'Email and password are required');
    }

    const user = await this.authStore.findByEmail(email);
    if (!user || !this.authStore.verifyPassword(password, user.passwordHash)) {
      throw createHttpError(401, 'Invalid email or password');
    }

    const firstLoginOnboarding = !user.onboardingSeenAt;
    let activeUser: AuthUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      onboardingSeenAt: user.onboardingSeenAt,
      onboardingDismissedAt: user.onboardingDismissedAt,
    };

    if (firstLoginOnboarding) {
      const updated = await this.authStore.markOnboardingSeen(user.id);
      if (updated) activeUser = updated;
    }

    const session = await this.authStore.createSession(user.id);

    return {
      message: 'Logged in successfully',
      firstLoginOnboarding,
      user: {
        id: activeUser.id,
        name: activeUser.name,
        email: activeUser.email,
        onboardingSeenAt: activeUser.onboardingSeenAt || null,
        onboardingDismissedAt: activeUser.onboardingDismissedAt || null,
      },
      token: session.token,
    };
  }

  async logout(token?: string): Promise<MessageResponse> {
    if (token) {
      await this.authStore.destroySession(token);
    }
    return { message: 'Logged out successfully' };
  }

  async changePassword(
    userId: string,
    email: string,
    currentPassword?: string,
    newPassword?: string
  ): Promise<MessageResponse> {
    if (!currentPassword || !newPassword) {
      throw createHttpError(400, 'Current password and new password are required.');
    }
    if (newPassword.length < 6) {
      throw createHttpError(400, 'New password must be at least 6 characters.');
    }

    const fullUser = await this.authStore.findByEmail(email);
    if (!fullUser || !this.authStore.verifyPassword(currentPassword, fullUser.passwordHash)) {
      throw createHttpError(401, 'Current password is incorrect.');
    }

    await this.authStore.updatePassword(userId, newPassword);
    return { message: 'Password changed successfully.' };
  }

  async forgotPassword(email?: string): Promise<MessageResponse> {
    if (!email || !email.includes('@')) {
      throw createHttpError(400, 'Valid email address is required');
    }

    const genericMessage: MessageResponse = {
      message: 'If that email exists, a reset link has been sent.',
    };

    const user = await this.authStore.findByEmail(email);
    if (!user) {
      return genericMessage;
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await this.authStore.saveResetToken(email, token, expiresAt);

    const resetLink = `${env.APP_URL}/reset-password?token=${token}`;
    if (env.RESEND_API_KEY) {
      try {
        const resend = new Resend(env.RESEND_API_KEY);
        await resend.emails.send({
          from: env.RESEND_FROM_EMAIL,
          to: user.email,
          subject: 'Reset your Outreach Hub password',
          html: `<p>Click <a href="${resetLink}">here</a> to reset your Outreach Hub password. This link expires in 1 hour.</p>`,
        });
      } catch {
        // Do not leak email send failure
      }
    }

    return genericMessage;
  }

  async resetPassword(token?: string, newPassword?: string): Promise<MessageResponse> {
    if (!token) {
      throw createHttpError(400, 'Reset token is required');
    }
    if (!newPassword || newPassword.length < 6) {
      throw createHttpError(400, 'Password must be at least 6 characters');
    }

    const email = await this.authStore.consumeResetToken(token);
    if (!email) {
      throw createHttpError(400, 'Reset link is invalid or has expired.');
    }

    const user = await this.authStore.findByEmail(email);
    if (!user) {
      throw createHttpError(400, 'User not found.');
    }

    await this.authStore.updatePassword(user.id, newPassword);
    await this.authStore.destroyAllSessionsForUser(user.id);

    return { message: 'Password reset successfully. You can now log in.' };
  }
}
