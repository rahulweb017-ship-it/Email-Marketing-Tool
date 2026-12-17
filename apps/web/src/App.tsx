import { Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense, useEffect } from 'react';
import { useAuthStore } from './stores/auth.store';
const Layout = lazy(() => import('./components/Layout'));
const SuperAdminLayout = lazy(() => import('./components/SuperAdminLayout'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ContactsPage = lazy(() => import('./pages/ContactsPage'));
const ListsPage = lazy(() => import('./pages/ListsPage'));
const CampaignsPage = lazy(() => import('./pages/CampaignsPage'));
const TemplatesPage = lazy(() => import('./pages/TemplatesPage'));
const TemplateEditorPage = lazy(() => import('./pages/TemplateEditorPage'));
const AutomationsPage = lazy(() => import('./pages/AutomationsPage'));
const AutomationEditorPage = lazy(() => import('./pages/AutomationEditorPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ContactProfilePage = lazy(() => import('./pages/ContactProfilePage'));
const SegmentsPage = lazy(() => import('./pages/SegmentsPage'));
const LeadsPage = lazy(() => import('./pages/LeadsPage'));
const CopilotPage = lazy(() => import('./pages/CopilotPage'));
const CampaignAnalyticsPage = lazy(() => import('./pages/CampaignAnalyticsPage'));
const CampaignComparePage = lazy(() => import('./pages/CampaignComparePage'));
const TransactionalPage = lazy(() => import('./pages/TransactionalPage'));
const SuperAdminDashboard = lazy(() => import('./pages/super-admin/SuperAdminDashboard'));
const TenantsListPage = lazy(() => import('./pages/super-admin/TenantsListPage'));
const TenantDetailPage = lazy(() => import('./pages/super-admin/TenantDetailPage'));
const PlansManagementPage = lazy(() => import('./pages/super-admin/PlansManagementPage'));
const SuperAdminAuditPage = lazy(() => import('./pages/super-admin/SuperAdminAuditPage'));
const ConfirmSubscriptionPage = lazy(() => import('./pages/ConfirmSubscriptionPage'));
const PreferenceCenterPage = lazy(() => import('./pages/PreferenceCenterPage'));
const SocialMediaPage = lazy(() => import('./pages/SocialMediaPage'));
const SocialAccountsPage = lazy(() => import('./pages/SocialAccountsPage'));
const SocialPostComposer = lazy(() => import('./pages/SocialPostComposer'));
const SocialCalendarPage = lazy(() => import('./pages/SocialCalendarPage'));
const SocialCreatePage = lazy(() => import('./pages/SocialCreatePage'));
const WhatsAppDashboardPage = lazy(() => import('./pages/whatsapp/WhatsAppDashboardPage'));
const WhatsAppAccountsPage = lazy(() => import('./pages/whatsapp/WhatsAppAccountsPage'));
const WhatsAppInboxPage = lazy(() => import('./pages/whatsapp/WhatsAppInboxPage'));
const WhatsAppCampaignsPage = lazy(() => import('./pages/whatsapp/WhatsAppCampaignsPage'));
const WhatsAppCampaignDetailPage = lazy(() => import('./pages/whatsapp/WhatsAppCampaignDetailPage'));
const WhatsAppTemplatesPage = lazy(() => import('./pages/whatsapp/WhatsAppTemplatesPage'));
const WhatsAppAIPage = lazy(() => import('./pages/whatsapp/WhatsAppAIPage'));
const WhatsAppLinksPage = lazy(() => import('./pages/whatsapp/WhatsAppLinksPage'));
const WhatsAppBotsPage = lazy(() => import('./pages/whatsapp/WhatsAppBotsPage'));
const WhatsAppStoresPage = lazy(() => import('./pages/whatsapp/WhatsAppStoresPage'));
const WhatsAppPaymentsPage = lazy(() => import('./pages/whatsapp/WhatsAppPaymentsPage'));
const WhatsAppBillsPage = lazy(() => import('./pages/whatsapp/WhatsAppBillsPage'));
const PayPage = lazy(() => import('./pages/PayPage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
import ModuleGate from './components/ModuleGate';
const WhatsAppBotEditorPage = lazy(() => import('./pages/whatsapp/WhatsAppBotEditorPage'));
const VoiceDashboardPage = lazy(() => import('./pages/voice/VoiceDashboardPage'));
const VoiceCallsPage = lazy(() => import('./pages/voice/VoiceCallsPage'));
const VoiceCallDetailPage = lazy(() => import('./pages/voice/VoiceCallDetailPage'));
const VoiceAgentsPage = lazy(() => import('./pages/voice/VoiceAgentsPage'));
const VoiceCampaignsPage = lazy(() => import('./pages/voice/VoiceCampaignsPage'));
const VoiceCampaignDetailPage = lazy(() => import('./pages/voice/VoiceCampaignDetailPage'));
const VoiceNumbersPage = lazy(() => import('./pages/voice/VoiceNumbersPage'));
const EnquiriesPage = lazy(() => import('./pages/super-admin/EnquiriesPage'));
const HomePage = lazy(() => import('./pages/site/HomePage'));
const AboutPage = lazy(() => import('./pages/site/AboutPage'));
const ComparePage = lazy(() => import('./pages/site/ComparePage'));
const LandingPage = lazy(() => import('./pages/site/LandingPage'));
const BlogPage = lazy(() => import('./pages/site/BlogPage'));
const BlogPostPage = lazy(() => import('./pages/site/BlogPage').then((m) => ({ default: m.BlogPostPage })));
const LegalPage = lazy(() => import('./pages/site/LegalPage'));
const FeaturesPage = lazy(() => import('./pages/site/FeaturesPage'));
const FeatureDetailPage = lazy(() => import('./pages/site/FeatureDetailPage'));
const ContactPage = lazy(() => import('./pages/site/ContactPage'));
const EnquiryPage = lazy(() => import('./pages/site/EnquiryPage'));
const PricingPage = lazy(() => import('./pages/site/PricingPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const PlanRequestsPage = lazy(() => import('./pages/super-admin/PlanRequestsPage'));
const SenderHealthPage = lazy(() => import('./pages/super-admin/SenderHealthPage'));
const PaymentSettingsPage = lazy(() => import('./pages/super-admin/PaymentSettingsPage'));
const BlogAdminPage = lazy(() => import('./pages/super-admin/BlogAdminPage'));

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
    <Suspense fallback={<LoadingScreen />}>
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/compare" element={<ComparePage />} />
      <Route path="/blog" element={<BlogPage />} />
      <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/legal/:slug" element={<LegalPage />} />
      <Route path="/features" element={<FeaturesPage />} />
      {['indiamart-lead-management', 'pharma-crm', 'payment-reminder-software', 'whatsapp-marketing-software', 'email-marketing-software', 'ai-calling-software']
        .map((s) => <Route key={s} path={`/${s}`} element={<LandingPage />} />)}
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
              <Suspense fallback={<div className="p-8 text-sm text-gray-400">Loading...</div>}>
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
              </Suspense>
            </Layout>
          </ProtectedRoute>
        }
      />
    </Routes>
    </Suspense>
  );
}
