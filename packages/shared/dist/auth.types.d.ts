export interface User {
    id: string;
    email: string;
    name?: string | null;
    role?: string;
    createdAt?: string;
    updatedAt?: string;
}
export interface Session {
    id: string;
    userId: string;
    expiresAt: string;
}
export interface LoginRequest {
    email: string;
    password: string;
}
export interface RegisterRequest {
    email: string;
    password: string;
    name?: string;
}
export interface ChangePasswordRequest {
    currentPassword: string;
    newPassword: string;
}
export interface ForgotPasswordRequest {
    email: string;
}
export interface ResetPasswordRequest {
    token: string;
    newPassword: string;
}
export interface AuthUser extends User {
    onboardingSeenAt?: string | null;
    onboardingDismissedAt?: string | null;
}
export interface LoginResponse {
    message?: string;
    firstLoginOnboarding?: boolean;
    user: AuthUser;
    token?: string;
}
export interface MeResponse {
    user: AuthUser;
}
export interface MessageResponse {
    message: string;
}
