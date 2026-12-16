import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useAuthStore } from './stores/auth.store';
import Layout from './components/Layout';
import SuperAdminLayout from './components/SuperAdminLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import ContactsPage from './pages/ContactsPage';
import ListsPage from './pages/ListsPage';
import CampaignsPage from './pages/CampaignsPage';
import TemplatesPage from './pages/TemplatesPage';
import TemplateEditorPage from './pages/TemplateEditorPage';
import AutomationsPage from './pages/AutomationsPage';
import AutomationEditorPage from './pages/AutomationEditorPage';
import SettingsPage from './pages/SettingsPage';
import ContactProfilePage from './pages/ContactProfilePage';
import SegmentsPage from './pages/SegmentsPage';
import LeadsPage from './pages/LeadsPage';
import CopilotPage from './pages/CopilotPage';
import CampaignAnalyticsPage from './pages/CampaignAnalyticsPage';
import CampaignComparePage from './pages/CampaignComparePage';
import TransactionalPage from './pages/TransactionalPage';
import SuperAdminDashboard from './pages/super-admin/SuperAdminDashboard';
import TenantsListPage from './pages/super-admin/TenantsListPage';
import TenantDetailPage from './pages/super-admin/TenantDetailPage';
import PlansManagementPage from './pages/super-admin/PlansManagementPage';
import SuperAdminAuditPage from './pages/super-admin/SuperAdminAuditPage';
import ConfirmSubscriptionPage from './pages/ConfirmSubscriptionPage';
import PreferenceCenterPage from './pages/PreferenceCenterPage';
import SocialMediaPage from './pages/SocialMediaPage';
import SocialAccountsPage from './pages/SocialAccountsPage';
import SocialPostComposer from './pages/SocialPostComposer';
import SocialCalendarPage from './pages/SocialCalendarPage';
import SocialCreatePage from './pages/SocialCreatePage';
import WhatsAppDashboardPage from './pages/whatsapp/WhatsAppDashboardPage';
import WhatsAppAccountsPage from './pages/whatsapp/WhatsAppAccountsPage';
import WhatsAppInboxPage from './pages/whatsapp/WhatsAppInboxPage';
import WhatsAppCampaignsPage from './pages/whatsapp/WhatsAppCampaignsPage';
import WhatsAppCampaignDetailPage from './pages/whatsapp/WhatsAppCampaignDetailPage';
import WhatsAppTemplatesPage from './pages/whatsapp/WhatsAppTemplatesPage';
import WhatsAppAIPage from './pages/whatsapp/WhatsAppAIPage';
import WhatsAppLinksPage from './pages/whatsapp/WhatsAppLinksPage';
import WhatsAppBotsPage from './pages/whatsapp/WhatsAppBotsPage';
import WhatsAppStoresPage from './pages/whatsapp/WhatsAppStoresPage';
import WhatsAppPaymentsPage from './pages/whatsapp/WhatsAppPaymentsPage';
import WhatsAppBillsPage from './pages/whatsapp/WhatsAppBillsPage';
import PayPage from './pages/PayPage';
import OnboardingPage from './pages/OnboardingPage';
import ModuleGate from './components/ModuleGate';
import WhatsAppBotEditorPage from './pages/whatsapp/WhatsAppBotEditorPage';
import VoiceDashboardPage from './pages/voice/VoiceDashboardPage';
import VoiceCallsPage from './pages/voice/VoiceCallsPage';
import VoiceCallDetailPage from './pages/voice/VoiceCallDetailPage';
import VoiceAgentsPage from './pages/voice/VoiceAgentsPage';
import VoiceCampaignsPage from './pages/voice/VoiceCampaignsPage';
import VoiceCampaignDetailPage from './pages/voice/VoiceCampaignDetailPage';
import VoiceNumbersPage from './pages/voice/VoiceNumbersPage';
import EnquiriesPage from './pages/super-admin/EnquiriesPage';
import HomePage from './pages/site/HomePage';
import AboutPage from './pages/site/AboutPage';
import ComparePage from './pages/site/ComparePage';
import BlogPage, { BlogPostPage } from './pages/site/BlogPage';
import LegalPage from './pages/site/LegalPage';
import FeaturesPage from './pages/site/FeaturesPage';
import FeatureDetailPage from './pages/site/FeatureDetailPage';
import ContactPage from './pages/site/ContactPage';
import EnquiryPage from './pages/site/EnquiryPage';
import PricingPage from './pages/site/PricingPage';
import BillingPage from './pages/BillingPage';
import PlanRequestsPage from './pages/super-admin/PlanRequestsPage';
import SenderHealthPage from './pages/super-admin/SenderHealthPage';
import PaymentSettingsPage from './pages/super-admin/PaymentSettingsPage';
import BlogAdminPage from './pages/super-admin/BlogAdminPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user, isImpersonating } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading || !user) return <LoadingScreen />;
  // A new organization's admin picks modules first (a super admin looking around as them is not sent there)
  if (user.onboarding_required && !isImpersonating) return <Navigate to="/welcome" replace />;
  // Trial or paid period over: only Plan & billing works until a plan is paid for
  if (user.billing?.state === 'paused') return <Navigate to="/billing" replace />;
  return <>{children}</>;
}

/** Plan & billing on its own page: where a paused organization lands. */
function BillingRoute() {
  const { isAuthenticated, isLoading, user } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading || !user) return <LoadingScreen />;
  if (!user.org_id) return <Navigate to="/super-admin" replace />;
  return <BillingPage />;
}

/** First-time setup: only while it's still needed, otherwise back to the dashboard. */
function OnboardingRoute() {
  const { isAuthenticated, isLoading, user } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading || !user) return <LoadingScreen />;
  if (!user.onboarding_required) return <Navigate to="/" replace />;
  return <OnboardingPage />;
}

function SuperAdminRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading || !user) return <LoadingScreen />;
  if (!user.is_super_admin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function LoginRedirect() {
  const { user, isAuthenticated, isLoading } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading || !user) return <LoadingScreen />;
  if (user.is_super_admin && !user.org_id) return <Navigate to="/super-admin" replace />;
  return <Navigate to="/" replace />;
}

/** Visitors see the public website at "/"; signed-in users keep their dashboard there. */
function HomeRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <HomePage />;
  return (
    <ProtectedRoute>
      <Layout><DashboardPage /></Layout>
    </ProtectedRoute>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
      <div className="text-gray-400 text-sm">Loading...</div>
    </div>
  );
}

export default function App() {
  const { isAuthenticated, loadUser } = useAuthStore();

  useEffect(() => {
    if (isAuthenticated) loadUser();
  }, []);

  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/compare" element={<ComparePage />} />
      <Route path="/blog" element={<BlogPage />} />
      <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/legal/:slug" element={<LegalPage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/billing" element={<BillingRoute />} />
      <Route path="/features/:slug" element={<FeatureDetailPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/register" element={<EnquiryPage />} />
      <Route path="/signup" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/confirm/:token" element={<ConfirmSubscriptionPage />} />
      <Route path="/preferences/:token" element={<PreferenceCenterPage />} />
      <Route path="/pay/:code" element={<PayPage />} />
      <Route path="/login-redirect" element={<LoginRedirect />} />
      <Route path="/welcome" element={<OnboardingRoute />} />

      {/* Full-screen editors (no sidebar layout) */}
      <Route path="/templates/:id/edit" element={
        <ProtectedRoute><ModuleGate><TemplateEditorPage /></ModuleGate></ProtectedRoute>
      } />
      <Route path="/automations/:id/edit" element={
        <ProtectedRoute><ModuleGate><AutomationEditorPage /></ModuleGate></ProtectedRoute>
      } />
      <Route path="/whatsapp/bots/:id/edit" element={
        <ProtectedRoute><ModuleGate><WhatsAppBotEditorPage /></ModuleGate></ProtectedRoute>
      } />

      {/* Super Admin Routes */}
      <Route path="/super-admin" element={
        <SuperAdminRoute>
          <SuperAdminLayout><SuperAdminDashboard /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/tenants" element={
        <SuperAdminRoute>
          <SuperAdminLayout><TenantsListPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/tenants/:id" element={
        <SuperAdminRoute>
          <SuperAdminLayout><TenantDetailPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/plans" element={
        <SuperAdminRoute>
          <SuperAdminLayout><PlansManagementPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/plan-requests" element={
        <SuperAdminRoute>
          <SuperAdminLayout><PlanRequestsPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/blog" element={
        <SuperAdminRoute>
          <SuperAdminLayout><BlogAdminPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/payment-settings" element={
        <SuperAdminRoute>
          <SuperAdminLayout><PaymentSettingsPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/sender-health" element={
        <SuperAdminRoute>
          <SuperAdminLayout><SenderHealthPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/enquiries" element={
        <SuperAdminRoute>
          <SuperAdminLayout><EnquiriesPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />
      <Route path="/super-admin/audit-logs" element={
        <SuperAdminRoute>
          <SuperAdminLayout><SuperAdminAuditPage /></SuperAdminLayout>
        </SuperAdminRoute>
      } />

      {/* Layout-wrapped tenant pages */}
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <Layout>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/copilot" element={<CopilotPage />} />
                <Route path="/leads" element={<LeadsPage />} />
                <Route path="/contacts" element={<ContactsPage />} />
                <Route path="/contacts/:id" element={<ContactProfilePage />} />
                <Route path="/lists" element={<ListsPage />} />
                <Route path="/campaigns" element={<CampaignsPage />} />
                <Route path="/campaigns/compare" element={<CampaignComparePage />} />
                <Route path="/campaigns/:id/analytics" element={<CampaignAnalyticsPage />} />
                <Route path="/templates" element={<TemplatesPage />} />
                <Route path="/automations" element={<AutomationsPage />} />
                <Route path="/segments" element={<SegmentsPage />} />
                <Route path="/transactional" element={<TransactionalPage />} />
                <Route path="/social" element={<SocialMediaPage />} />
                <Route path="/social/accounts" element={<SocialAccountsPage />} />
                <Route path="/social/compose" element={<SocialPostComposer />} />
                <Route path="/social/compose/:id" element={<SocialPostComposer />} />
                <Route path="/social/calendar" element={<SocialCalendarPage />} />
                <Route path="/social/create" element={<SocialCreatePage />} />
                <Route path="/whatsapp" element={<WhatsAppDashboardPage />} />
                <Route path="/whatsapp/inbox" element={<WhatsAppInboxPage />} />
                <Route path="/whatsapp/campaigns" element={<WhatsAppCampaignsPage />} />
                <Route path="/whatsapp/links" element={<WhatsAppLinksPage />} />
                <Route path="/whatsapp/bots" element={<WhatsAppBotsPage />} />
                <Route path="/whatsapp/stores" element={<WhatsAppStoresPage />} />
                <Route path="/whatsapp/payments" element={<WhatsAppPaymentsPage />} />
                <Route path="/whatsapp/reminders" element={<WhatsAppBillsPage />} />
                <Route path="/whatsapp/campaigns/:id" element={<WhatsAppCampaignDetailPage />} />
                <Route path="/whatsapp/templates" element={<WhatsAppTemplatesPage />} />
                <Route path="/whatsapp/accounts" element={<WhatsAppAccountsPage />} />
                <Route path="/whatsapp/ai" element={<WhatsAppAIPage />} />
                <Route path="/calls" element={<VoiceDashboardPage />} />
                <Route path="/calls/log" element={<VoiceCallsPage />} />
                <Route path="/calls/log/:id" element={<VoiceCallDetailPage />} />
                <Route path="/calls/agents" element={<VoiceAgentsPage />} />
                <Route path="/calls/campaigns" element={<VoiceCampaignsPage />} />
                <Route path="/calls/campaigns/:id" element={<VoiceCampaignDetailPage />} />
                <Route path="/calls/numbers" element={<VoiceNumbersPage />} />
                {/* <Route path="/forms" element={<SignupFormsPage />} /> Hidden — managed from super admin */}
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}
