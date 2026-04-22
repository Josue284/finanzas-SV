import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from '../utils/api';

export interface User {
  id: string;
  email: string;
  name: string;
  onboarding_done: boolean;
  monthly_income?: number;
  theme?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: User) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  updateUser: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [storedToken, storedUser] = await AsyncStorage.multiGet([
          'auth_token',
          'auth_user',
        ]);
        const tok = storedToken[1];
        const usr = storedUser[1];
        if (tok && usr) {
          setToken(tok);
          setUser(JSON.parse(usr));
          try {
            const fresh = await apiRequest('/api/auth/me', {}, tok);
            const updated = { ...JSON.parse(usr), ...fresh };
            setUser(updated);
            await AsyncStorage.setItem('auth_user', JSON.stringify(updated));
          } catch {
            await AsyncStorage.multiRemove(['auth_token', 'auth_user']);
            setToken(null);
            setUser(null);
          }
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = async (newToken: string, newUser: User) => {
    await AsyncStorage.multiSet([
      ['auth_token', newToken],
      ['auth_user', JSON.stringify(newUser)],
    ]);
    setToken(newToken);
    setUser(newUser);
  };

  const logout = async () => {
    await AsyncStorage.multiRemove(['auth_token', 'auth_user']);
    setToken(null);
    setUser(null);
  };

  const updateUser = (updates: Partial<User>) => {
    if (user) {
      const updated = { ...user, ...updates };
      setUser(updated);
      AsyncStorage.setItem('auth_user', JSON.stringify(updated));
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
