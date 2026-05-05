import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'finwise_active_group_id';

interface GroupCtxValue {
  activeGroupId: string | null;
  activeGroupName: string | null;
  activeRole: 'admin' | 'editor' | 'viewer' | null;
  setActiveGroup: (id: string | null, name?: string | null, role?: any) => Promise<void>;
}

const GroupContext = createContext<GroupCtxValue>({
  activeGroupId: null,
  activeGroupName: null,
  activeRole: null,
  setActiveGroup: async () => {},
});

export function GroupProvider({ children }: { children: ReactNode }) {
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [activeGroupName, setActiveGroupName] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<any>(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setActiveGroupId(parsed.id || null);
          setActiveGroupName(parsed.name || null);
          setActiveRole(parsed.role || null);
        }
      } catch { /* ignore */ }
    })();
  }, []);

  const setActiveGroup: GroupCtxValue['setActiveGroup'] = async (id, name = null, role = null) => {
    setActiveGroupId(id);
    setActiveGroupName(name);
    setActiveRole(role);
    try {
      if (id) {
        await AsyncStorage.setItem(KEY, JSON.stringify({ id, name, role }));
      } else {
        await AsyncStorage.removeItem(KEY);
      }
    } catch { /* ignore */ }
  };

  return (
    <GroupContext.Provider value={{ activeGroupId, activeGroupName, activeRole, setActiveGroup }}>
      {children}
    </GroupContext.Provider>
  );
}

export function useGroup() {
  return useContext(GroupContext);
}

// Helper: agrega ?group_id=... a la url si hay grupo activo
export function withGroup(url: string, groupId: string | null): string {
  if (!groupId) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}group_id=${groupId}`;
}
