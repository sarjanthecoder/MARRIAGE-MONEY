import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  onIdTokenChanged,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../config/firebase.js';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api.js';
import { listOfflineContributions, removeOfflineContribution } from '../lib/offlineDb.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [memberships, setMemberships] = useState({});
  const [activeOrgId, setActiveOrgIdState] = useState(() => localStorage.getItem('mandapampro_orgId') || '');
  const [activeBranchId, setActiveBranchId] = useState('');
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);

  const setActiveOrgId = useCallback((orgId) => {
    setActiveOrgIdState(orgId || '');
    setActiveBranchId('');
    if (orgId) localStorage.setItem('mandapampro_orgId', orgId);
    else localStorage.removeItem('mandapampro_orgId');
  }, []);

  const refreshOfflineCount = useCallback(async (orgId) => {
    try {
      const items = await listOfflineContributions(orgId || null);
      setPendingOfflineCount(items.length);
      return items.length;
    } catch {
      return 0;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setOrganizations([]);
      setMemberships({});
      setLoading(false);
      return null;
    }
    try {
      const data = await apiRequest('/auth/me');
      setUser(data.user);
      setOrganizations(data.organizations || []);
      setMemberships(data.memberships || {});
      const preferred =
        (activeOrgId && (data.organizations || []).some((o) => o.organizationId === activeOrgId) && activeOrgId) ||
        data.user?.defaultOrganizationId ||
        data.organizations?.[0]?.organizationId ||
        '';
      setActiveOrgId(preferred);
      await refreshOfflineCount(preferred);
      return data;
    } catch {
      setStoredToken('');
      setUser(null);
      setOrganizations([]);
      return null;
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, setActiveOrgId, refreshOfflineCount]);

  useEffect(() => {
    refreshProfile();
  }, []);

  // Automatically keep Firebase Auth ID token fresh when signed in via Google or Email/Password
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return undefined;
    return onIdTokenChanged(auth, async (fbUser) => {
      if (fbUser) {
        const currentStored = getStoredToken();
        if (!currentStored || !currentStored.startsWith('mpdev.')) {
          const idToken = await fbUser.getIdToken();
          setStoredToken(idToken);
        }
      }
    });
  }, []);

  // Auto-sync IndexedDB offline cash entries when connection restores
  const syncOfflineEntries = useCallback(async () => {
    if (!activeOrgId || !getStoredToken()) return { synced: 0, failed: 0 };
    try {
      const queued = await listOfflineContributions(activeOrgId);
      if (queued.length === 0) return { synced: 0, failed: 0 };
      const res = await apiRequest('/contributions/offline-sync', {
        method: 'POST',
        body: { organizationId: activeOrgId, entries: queued },
      });
      for (const s of res.synced || []) {
        await removeOfflineContribution(s.clientEntryId);
      }
      await refreshOfflineCount(activeOrgId);
      return { synced: (res.synced || []).length, failed: (res.failed || []).length };
    } catch {
      return { synced: 0, failed: 0 };
    }
  }, [activeOrgId, refreshOfflineCount]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineEntries();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineEntries]);

  const completeFirebaseSignIn = async (fbUser, extraProfile = {}) => {
    const idToken = await fbUser.getIdToken(true);
    setStoredToken(idToken);
    await apiRequest('/auth/sync-profile', {
      method: 'POST',
      body: {
        name: extraProfile.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
        phone: extraProfile.phone || '',
      },
    });
    const data = await refreshProfile();
    return data || { user: { uid: fbUser.uid, email: fbUser.email, name: fbUser.displayName }, organizations: [] };
  };

  // Email & Password sign-in (Firebase Auth primary; falls back to dev seed accounts only in dev mode)
  const login = async (email, password) => {
    if (isFirebaseConfigured && auth) {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        return await completeFirebaseSignIn(cred.user);
      } catch (fbErr) {
        // Allow local seeded dev accounts to continue signing in if they don't exist in Firebase Auth yet
        const fallbackCodes = ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'];
        if (!fallbackCodes.includes(fbErr?.code)) {
          throw fbErr;
        }
      }
    }
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuth: true,
    });
    setStoredToken(data.token);
    setUser(data.user);
    setOrganizations(data.organizations || []);
    const orgId = data.user?.defaultOrganizationId || data.organizations?.[0]?.organizationId || '';
    setActiveOrgId(orgId);
    await refreshProfile();
    return data;
  };

  // Google Sign-In via Firebase Authentication
  const loginWithGoogle = async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      throw new Error('Firebase Google Auth is not configured.');
    }
    const cred = await signInWithPopup(auth, googleProvider);
    return completeFirebaseSignIn(cred.user);
  };

  // Password Reset Email via Firebase Authentication
  const sendPasswordReset = async (targetEmail) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase Auth is not configured.');
    }
    await sendPasswordResetEmail(auth, String(targetEmail).trim());
  };

  // Email & Password Registration (creates real Firebase Auth user + syncs profile)
  const registerAccount = async ({ name, email, password, phone }) => {
    if (isFirebaseConfigured && auth) {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name) {
        await updateProfile(cred.user, { displayName: name }).catch(() => {});
      }
      return completeFirebaseSignIn(cred.user, { name, phone });
    }
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: { name, email, password, phone },
      skipAuth: true,
    });
    setStoredToken(data.token);
    setUser(data.user);
    setOrganizations([]);
    return data;
  };

  const logout = () => {
    if (isFirebaseConfigured && auth) {
      signOut(auth).catch(() => {});
    }
    setStoredToken('');
    setUser(null);
    setOrganizations([]);
    setMemberships({});
    setActiveOrgId('');
  };

  const activeOrganization = organizations.find((o) => o.organizationId === activeOrgId) || organizations[0] || null;
  const activeMembership = activeOrganization ? memberships[activeOrganization.organizationId] : null;
  const isSuperAdmin = user?.platformRole === 'super_admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        organizations,
        activeOrganization,
        activeOrgId: activeOrganization?.organizationId || activeOrgId,
        setActiveOrgId,
        activeBranchId,
        setActiveBranchId,
        activeMembership,
        isSuperAdmin,
        loading,
        isOnline,
        pendingOfflineCount,
        refreshOfflineCount,
        syncOfflineEntries,
        login,
        loginWithGoogle,
        sendPasswordReset,
        registerAccount,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
