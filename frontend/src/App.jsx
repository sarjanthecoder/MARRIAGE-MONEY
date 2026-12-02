import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import OwnerLayout from './components/layout/OwnerLayout.jsx';
import AdminLayout from './components/layout/AdminLayout.jsx';
import { ProtectedRoute } from './components/layout/ProtectedRoute.jsx';

import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import EventsPage from './pages/EventsPage.jsx';
import CreateEventWizardPage from './pages/CreateEventWizardPage.jsx';
import EventLiveDashboardPage from './pages/EventLiveDashboardPage.jsx';
import {
  ContributionsHubPage,
  GiftsHubPage,
  ExpensesHubPage,
  HistoryPage,
} from './pages/OrgHubsPage.jsx';
import FamilyLedgerPage from './pages/FamilyLedgerPage.jsx';
import ReportsHubPage from './pages/ReportsHubPage.jsx';
import SettlementsHubPage from './pages/SettlementsHubPage.jsx';
import KiosksPage from './pages/KiosksPage.jsx';
import {
  StaffPage,
  BillingPage,
  SettingsPage,
  SupportPage,
} from './pages/OrgManagementPages.jsx';
import {
  PublicGuestEventPage,
  PaymentStatusPage,
  PublicReceiptPage,
} from './pages/PublicGuestPages.jsx';
import KioskModePage from './pages/KioskModePage.jsx';
import {
  AdminDashboardPage,
  AdminOrganizationsPage,
  AdminEventsPage,
  AdminPaymentsPage,
  AdminSettlementsPage,
  AdminPricingPage,
  AdminSupportPage,
  AdminAuditLogsPage,
} from './pages/admin/AdminPages.jsx';
import AdminFinancePage from './pages/admin/AdminFinancePage.jsx';
import ClientEventPortalPage from './pages/ClientEventPortalPage.jsx';

/**
 * Implements ALL 38 required routes from Section 28 with strict role & tenant protection.
 */
export default function App() {
  return (
    <Routes>
      {/* Public Marketing & Auth Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />

      {/* Zero-Login Guest Contribution, Payment Status & Receipt Portals */}
      <Route path="/e/:publicToken" element={<PublicGuestEventPage />} />
      <Route path="/event/:publicToken" element={<PublicGuestEventPage />} />
      <Route path="/payment/:secureToken" element={<PaymentStatusPage />} />
      <Route path="/receipt/:secureToken" element={<PublicReceiptPage />} />

      {/* Authenticated Event Client Portal (own events only) */}
      <Route path="/client/events" element={<ProtectedRoute><ClientEventPortalPage /></ProtectedRoute>} />
      <Route path="/client/events/:eventId" element={<ProtectedRoute><ClientEventPortalPage /></ProtectedRoute>} />

      {/* Full-Screen Touchscreen Smart Moi Kiosk ATM */}
      <Route path="/kiosk/:deviceId" element={<KioskModePage />} />

      {/* Protected Mandapam Owner & Counter Operator Workspace */}
      <Route
        element={
          <ProtectedRoute requireOrg>
            <OwnerLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/create" element={<CreateEventWizardPage />} />
        <Route path="/events/:eventId" element={<EventLiveDashboardPage activeSection="overview" />} />
        <Route path="/events/:eventId/contributions" element={<EventLiveDashboardPage activeSection="contributions" />} />
        <Route path="/events/:eventId/gifts" element={<EventLiveDashboardPage activeSection="gifts" />} />
        <Route path="/events/:eventId/expenses" element={<EventLiveDashboardPage activeSection="expenses" />} />
        <Route path="/events/:eventId/qr" element={<EventLiveDashboardPage activeSection="qr" />} />
        <Route path="/events/:eventId/settlements" element={<EventLiveDashboardPage activeSection="settlements" />} />
        <Route path="/events/:eventId/reports" element={<EventLiveDashboardPage activeSection="reports" />} />

        <Route path="/contributions" element={<ContributionsHubPage />} />
        <Route path="/gifts" element={<GiftsHubPage />} />
        <Route path="/expenses" element={<ExpensesHubPage />} />
        <Route path="/family-ledger" element={<FamilyLedgerPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/reports" element={<ReportsHubPage />} />
        <Route path="/settlements" element={<SettlementsHubPage />} />
        <Route path="/kiosks" element={<KiosksPage />} />
        <Route path="/staff" element={<StaffPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/support" element={<SupportPage />} />
      </Route>

      {/* Protected Innovation Hacks Super Admin Portal */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute requireSuperAdmin>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="organizations" element={<AdminOrganizationsPage />} />
        <Route path="events" element={<AdminEventsPage />} />
        <Route path="payments" element={<AdminPaymentsPage />} />
        <Route path="settlements" element={<AdminSettlementsPage />} />
        <Route path="pricing" element={<AdminPricingPage />} />
        <Route path="support" element={<AdminSupportPage />} />
        <Route path="audit-logs" element={<AdminAuditLogsPage />} />
        <Route path="finance" element={<AdminFinancePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
