import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User, signOut } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
}

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  logout: () => Promise<void>;
  loginAsLocalGuest: () => void;
}

const LOCAL_GUEST_KEY = 'financeai_local_guest';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const toAppUser = (fbUser: User): AppUser => ({
  uid: fbUser.uid,
  email: fbUser.email,
  displayName: fbUser.displayName,
  isAnonymous: fbUser.isAnonymous,
});

const LOCAL_GUEST_USER: AppUser = {
  uid: 'guest-local',
  email: 'guest@finance.ai',
  displayName: 'Guest User',
  isAnonymous: true,
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const isLocalGuest = localStorage.getItem(LOCAL_GUEST_KEY) === 'true';

    if (!isFirebaseConfigured || !auth) {
      setUser(isLocalGuest ? LOCAL_GUEST_USER : null);
      setLoading(false);
      return;
    }

    // Always attach onAuthStateChanged so signing into a real account seamlessly
    // replaces any local guest session without requiring a page reload.
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        if (!fbUser.isAnonymous) {
          localStorage.removeItem(LOCAL_GUEST_KEY);
        }
        setUser(toAppUser(fbUser));
      } else if (localStorage.getItem(LOCAL_GUEST_KEY) === 'true') {
        setUser(LOCAL_GUEST_USER);
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const loginAsLocalGuest = () => {
    localStorage.setItem(LOCAL_GUEST_KEY, 'true');
    setUser(LOCAL_GUEST_USER);
  };

  const logout = async () => {
    localStorage.removeItem(LOCAL_GUEST_KEY);
    if (auth && isFirebaseConfigured) {
      try {
        await signOut(auth);
      } catch (err) {
        console.warn('Firebase signOut error:', err);
      }
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, logout, loginAsLocalGuest }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
