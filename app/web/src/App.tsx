import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/modules/auth/AuthContext';
import { ForgotPasswordPage } from '@/modules/auth/pages/ForgotPasswordPage';
import { LoginPage } from '@/modules/auth/pages/LoginPage';
import { RegisterPage } from '@/modules/auth/pages/RegisterPage';
import { ResetPasswordPage } from '@/modules/auth/pages/ResetPasswordPage';
import { CampaignsPage } from '@/modules/campaigns/pages/CampaignsPage';
import { EmailSenderPage } from '@/modules/email/pages/EmailSenderPage';
import { HomePage } from '@/modules/home/pages/HomePage';
import { LandingPage } from '@/modules/home/pages/LandingPage';
import { FaqPage } from '@/modules/info/pages/FaqPage';
import { PrivacyPage } from '@/modules/info/pages/PrivacyPage';
import { TermsPage } from '@/modules/info/pages/TermsPage';
import { LeadFinderPage } from '@/modules/lead-finder/pages/LeadFinderPage';
import { LeadsPage } from '@/modules/leads/pages/LeadsPage';
import { LinkedInPage } from '@/modules/linkedin/pages/LinkedInPage';
import { OnboardingPage } from '@/modules/onboarding/pages/OnboardingPage';
import { TrackingPage } from '@/modules/tracking/pages/TrackingPage';
import { Layout } from '@/shared/components/Layout';
import { ProtectedRoute } from '@/shared/components/ProtectedRoute';

function AdminRegisterRoute() {
  const { user } = useAuth();
  if (user?.email?.toLowerCase() !== 'jigar.shah@mettlebyte.com') {
    return <Navigate to="/home" replace />;
  }
  return <RegisterPage />;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/landing" element={<LandingPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />

          {/* Auth Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Protected Workspace Routes */}
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/home" element={<HomePage />} />
              <Route path="/email" element={<EmailSenderPage />} />
              <Route path="/tracking" element={<TrackingPage />} />
              <Route path="/campaigns" element={<CampaignsPage />} />
              <Route path="/linkedin" element={<LinkedInPage />} />
              <Route path="/leads" element={<LeadsPage />} />
              <Route path="/lead-finder" element={<LeadFinderPage />} />
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/signup" element={<AdminRegisterRoute />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
