import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, formatDate } from '../utils/api';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../utils/responsive';
import { setBadgeCount } from '../utils/notifications';

interface Notification {
  id: string; type: string; title: string; message: string;
  emoji?: string; category_id?: string; read: boolean; created_at: string;
}

const TYPE_COLORS: Record<string, string> = {
  budget_warning: '#F59E0B',
  over_budget: '#EF4444',
  goal_reached: '#10B981',
  default: '#4338CA',
};

export default function NotificationsScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAll = async () => {
    try {
      const data = await apiRequest('/api/notifications', {}, token);
      setItems(data);
      const unread = (data as Notification[]).filter((n) => !n.read).length;
      setBadgeCount(unread);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { fetchAll(); }, []));

  const markRead = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' }, token);
      setItems((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
    } catch { /* ignore */ }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' }, token);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setBadgeCount(0);
    } catch { /* ignore */ }
  };

  const unreadCount = items.filter((n) => !n.read).length;

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity testID="notif-back-btn" onPress={() => router.back()} style={s.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Notificaciones</Text>
        {unreadCount > 0 ? (
          <TouchableOpacity testID="mark-all-read-btn" onPress={markAllRead} style={s.markAllBtn}>
            <Text style={s.markAllText}>Marcar leídas</Text>
          </TouchableOpacity>
        ) : <View style={{ width: touchTarget }} />}
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={theme.accent} /></View>
      ) : items.length === 0 ? (
        <View style={s.center}>
          <Text style={{ fontSize: 56, marginBottom: 12 }}>🔔</Text>
          <Text style={s.emptyTitle}>Sin notificaciones</Text>
          <Text style={s.emptyText}>Te avisaremos cuando alcances el 80% o 100% de tu presupuesto en alguna categoría</Text>
        </View>
      ) : (
        <ScrollView
          testID="notif-scroll"
          contentContainerStyle={{ paddingBottom: 60, paddingHorizontal: spacing.horizontal, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchAll(); }} tintColor={theme.accent} />}
        >
          {items.map((n) => {
            const accent = TYPE_COLORS[n.type] || TYPE_COLORS.default;
            return (
              <TouchableOpacity
                key={n.id}
                testID={`notif-${n.id}`}
                style={[s.card, !n.read && s.cardUnread, !n.read && { borderLeftColor: accent }]}
                onPress={() => !n.read && markRead(n.id)}
                activeOpacity={0.85}
              >
                <View style={[s.emojiBox, { backgroundColor: accent + '22' }]}>
                  <Text style={{ fontSize: 22 }}>{n.emoji || '🔔'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={s.titleRow}>
                    <Text style={[s.title, !n.read && { fontWeight: '800' }]} numberOfLines={1}>{n.title}</Text>
                    {!n.read && <View style={[s.dot, { backgroundColor: accent }]} />}
                  </View>
                  <Text style={s.message}>{n.message}</Text>
                  <Text style={s.date}>{formatDate(n.created_at)}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm + 4 },
    iconBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },
    markAllBtn: { paddingHorizontal: spacing.sm + 4, paddingVertical: 6, backgroundColor: theme.accentSoft, borderRadius: 999, minHeight: touchTarget, justifyContent: 'center' },
    markAllText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.accent },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
    emptyTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: spacing.sm },
    emptyText: { fontSize: fontSize.sm, color: theme.text2, textAlign: 'center' },
    card: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm + 4, padding: spacing.md, marginBottom: spacing.sm + 2, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    cardUnread: { borderLeftWidth: 4, backgroundColor: theme.bg2 },
    emojiBox: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    title: { flex: 1, fontSize: fontSize.md, fontWeight: '600', color: theme.text },
    dot: { width: 8, height: 8, borderRadius: 4 },
    message: { fontSize: fontSize.sm, color: theme.text2, lineHeight: 18, marginBottom: 4 },
    date: { fontSize: fontSize.xs, color: theme.text2 },
  });
