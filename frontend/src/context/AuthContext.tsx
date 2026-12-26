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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if local guest session is active
    if (localStorage.getItem(LOCAL_GUEST_KEY) === 'true') {
      setUser({
        uid: 'guest-local',
        email: 'guest@finance.ai',
        displayName: 'Guest User',
        isAnonymous: true,
      });
      setLoading(false);
      return;
    }

    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser ? toAppUser(fbUser) : null);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const loginAsLocalGuest = () => {
    localStorage.setItem(LOCAL_GUEST_KEY, 'true');
    setUser({
      uid: 'guest-local',
      email: 'guest@finance.ai',
      displayName: 'Guest User',
      isAnonymous: true,
    });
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
