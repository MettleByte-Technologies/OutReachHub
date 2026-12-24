import type {
  AuthUser,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  LoginResponse,
  MeResponse,
  MessageResponse,
  ResetPasswordRequest,
} from '@outreach-hub/shared';
import { apiClient } from '@/shared/api/client';

export type { AuthUser, LoginResponse, MeResponse, MessageResponse };

export const authApi = {
  getMe: () => apiClient.get<MeResponse>('/api/auth/me', { skipAuthHandler: true }),
  login: (payload: LoginRequest) =>
    apiClient.post<LoginResponse>('/api/auth/login', payload, { skipAuthHandler: true }),
  logout: () => apiClient.post<MessageResponse>('/api/auth/logout', {}),
  forgotPassword: (payload: ForgotPasswordRequest) =>
    apiClient.post<MessageResponse>('/api/auth/forgot-password', payload, {
      skipAuthHandler: true,
    }),
  resetPassword: (payload: ResetPasswordRequest) =>
    apiClient.post<MessageResponse>('/api/auth/reset-password', payload, {
      skipAuthHandler: true,
    }),
  changePassword: (payload: ChangePasswordRequest) =>
    apiClient.post<MessageResponse>('/api/auth/change-password', payload),
};
