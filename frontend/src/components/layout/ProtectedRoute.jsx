import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';

export function ProtectedRoute({ children, requireSuperAdmin = false, requireOrg = false }) {
  const { user, loading, isSuperAdmin, organizations } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-ivory-main flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-gold-yellow border-t-maroon-primary animate-spin" />
          <p className="text-sm font-semibold text-maroon-deep">Loading MandapamPro...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requireOrg && user.platformRole === 'event_client') {
    return <Navigate to="/client/events" replace />;
  }

  if (requireSuperAdmin && !isSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requireOrg && organizations.length === 0 && !isSuperAdmin) {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}
