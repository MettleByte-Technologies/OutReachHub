import { apiClient } from '@/shared/api/client';

export type OnboardingGuideName = 'email' | 'linkedin';

export interface GuideProgress {
  guide: OnboardingGuideName;
  steps: Record<string, boolean>;
  order: string[];
  completedCount: number;
  totalCount: number;
  isComplete: boolean;
  activeStep: number;
}

export interface OnboardingStatusResponse {
  user: {
    id: string;
    onboardingSeenAt?: string | null;
    onboardingDismissedAt?: string | null;
  };
  guides: {
    linkedin: GuideProgress;
    email: GuideProgress;
  };
  nav: {
    guide: OnboardingGuideName;
    completedCount: number;
    totalCount: number;
    isComplete: boolean;
    showChip: boolean;
    label: string;
  };
}

export function getOnboardingStatus(
  guide?: OnboardingGuideName
): Promise<OnboardingStatusResponse> {
  const qs = guide ? `?guide=${guide}` : '';
  return apiClient.get<OnboardingStatusResponse>(`/api/onboarding/status${qs}`);
}

export function completeOnboardingStep(
  guide: OnboardingGuideName,
  stepKey: string
): Promise<OnboardingStatusResponse> {
  return apiClient.post<OnboardingStatusResponse>('/api/onboarding/complete', {
    guide,
    stepKey,
  });
}

export function dismissOnboarding(): Promise<OnboardingStatusResponse & { message?: string }> {
  return apiClient.post('/api/onboarding/dismiss');
}

export function resetOnboardingGuide(
  guide: OnboardingGuideName
): Promise<OnboardingStatusResponse> {
  return apiClient.post<OnboardingStatusResponse>('/api/onboarding/reset', { guide });
}
