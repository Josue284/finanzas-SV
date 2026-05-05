import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest, formatCurrency, formatDate } from '../../utils/api';
import { getCategoryById } from '../../constants/categories';
import AddExpenseModal from '../../components/AddExpenseModal';
import { useTranslation, getNombreMes } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';
import { requestNotificationPermissions, registerPushTokenIfPossible, presentLocalNotification, setBadgeCount } from '../../utils/notifications';

interface Overview {
  total_income: number;
  total_spent: number;
  available: number;
  savings_rate: number;
  recent_expenses: any[];
  goals_progress: any[];
  budget_alerts: any[];
}

interface Recommendation {
  title: string;
  message: string;
  type: 'warning' | 'tip' | 'success';
}

interface NotificationItem {
  id: string; type: string; title: string; message: string;
  emoji?: string; read: boolean; created_at: string;
}

export default function DashboardScreen() {
  const { theme } = useTheme();
  const { user, token } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const seenNotifIds = useRef<Set<string>>(new Set());
  const isFirstLoad = useRef(true);

  // Pide permisos al cargar el dashboard
  useEffect(() => {
    (async () => {
      await requestNotificationPermissions();
      await registerPushTokenIfPossible(token);
    })();
  }, [token]);

  const fetchData = async () => {
    try {
      const [ov, recsData, notifs] = await Promise.all([
        apiRequest('/api/reports/overview', {}, token),
        apiRequest('/api/ai/recommendations', {}, token).catch(() => ({ recommendations: [] })),
        apiRequest('/api/notifications?limit=20', {}, token).catch(() => []),
      ]);
      setOverview(ov);
      setRecs(recsData.recommendations || []);
      const unreadList = (notifs as NotificationItem[]).filter((n) => !n.read);
      setUnreadCount(unreadList.length);
      setBadgeCount(unreadList.length);

      // Disparar notificación local si hay nuevas (excepto en la primera carga)
      if (!isFirstLoad.current) {
        for (const n of unreadList) {
          if (!seenNotifIds.current.has(n.id)) {
            await presentLocalNotification(n.title, n.message, { id: n.id });
          }
        }
      }
      // Actualizar el set de IDs vistos
      seenNotifIds.current = new Set(unreadList.map((n) => n.id));
      isFirstLoad.current = false;
    } catch (e) {
      console.error('Dashboard fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchData(); }, []));

  const onRefresh = () => { setRefreshing(true); fetchData(); };

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? t.dashboard.buenos_dias : hour < 19 ? t.dashboard.buenas_tardes : t.dashboard.buenas_noches;
  const monthName = `${getNombreMes(now.getMonth() + 1)} ${now.getFullYear()}`;

  const s = styles(theme);

  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}><ActivityIndicator size="large" color={theme.accent} /></View>
      </SafeAreaView>
    );
  }

  const recColors: Record<string, string> = { warning: theme.negative, tip: theme.accent, success: theme.positive };
  const recBg: Record<string, string> = { warning: theme.negative + '22', tip: theme.accentSoft, success: theme.positive + '22' };

  return (
    <SafeAreaView style={s.container}>
      <ScrollView
        testID="dashboard-scroll"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
      >
        {/* Header */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.greeting}>{greeting}, {user?.name?.split(' ')[0]} 👋</Text>
            <Text style={s.month}>{monthName}</Text>
          </View>
          <TouchableOpacity testID="notifications-btn" onPress={() => router.push('/notifications')} style={s.headerBtn}>
            <Ionicons name="notifications-outline" size={22} color={theme.text2} />
            {unreadCount > 0 && (
              <View style={s.badge}>
                <Text style={s.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity testID="calendar-btn" onPress={() => router.push('/calendar')} style={[s.headerBtn, { marginLeft: 8 }]}>
            <Ionicons name="calendar-outline" size={22} color={theme.text2} />
          </TouchableOpacity>
          <TouchableOpacity testID="settings-btn" onPress={() => router.push('/settings')} style={[s.headerBtn, { marginLeft: 8 }]}>
            <Ionicons name="settings-outline" size={22} color={theme.text2} />
          </TouchableOpacity>
        </View>

        {/* Balance Card */}
        <View style={s.balanceCard}>
          <Text style={s.balanceLabel}>{t.dashboard.disponible}</Text>
          <Text style={s.balanceAmount}>{formatCurrency(overview?.available || 0)}</Text>
          <View style={s.statsRow}>
            <View style={s.statItem}>
              <Text style={s.statLabel}>💵 {t.dashboard.ingresos}</Text>
              <Text style={s.statValue}>{formatCurrency(overview?.total_income || 0)}</Text>
            </View>
            <View style={s.statDivider} />
            <View style={s.statItem}>
              <Text style={s.statLabel}>💸 {t.dashboard.gastado}</Text>
              <Text style={[s.statValue, { color: theme.negative }]}>{formatCurrency(overview?.total_spent || 0)}</Text>
            </View>
            <View style={s.statDivider} />
            <View style={s.statItem}>
              <Text style={s.statLabel}>📊 {t.dashboard.ahorrado}</Text>
              <Text style={[s.statValue, { color: theme.positive }]}>{overview?.savings_rate || 0}%</Text>
            </View>
          </View>
        </View>

        {/* Budget Alerts */}
        {(overview?.budget_alerts?.length || 0) > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>{t.dashboard.alertas}</Text>
            {overview?.budget_alerts.map((alert, i) => {
              const cat = alert.category_id ? getCategoryById(alert.category_id) : { name: alert.category, emoji: alert.emoji };
              return (
              <TouchableOpacity key={i} testID={`budget-alert-${i}`} style={s.alertCard} onPress={() => router.push('/(tabs)/budget')}>
                <Text style={s.alertEmoji}>{cat.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.alertName}>{cat.name}</Text>
                  <Text style={s.alertText}>{alert.percentage}% usado • {formatCurrency(alert.spent)} / {formatCurrency(alert.limit)}</Text>
                </View>
                <Text style={[s.alertPct, { color: alert.percentage >= 100 ? theme.negative : theme.amber }]}>
                  {alert.percentage >= 100 ? '¡Excedido!' : 'Alerta'}
                </Text>
              </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* AI Recommendations */}
        {recs.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>{t.dashboard.recomendaciones}</Text>
            {recs.map((rec, i) => (
              <View key={i} testID={`recommendation-${i}`} style={[s.recCard, { backgroundColor: recBg[rec.type] }]}>
                <View style={[s.recDot, { backgroundColor: recColors[rec.type] }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.recTitle, { color: recColors[rec.type] }]}>{rec.title}</Text>
                  <Text style={s.recMessage}>{rec.message}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Goals Progress */}
        {(overview?.goals_progress?.length || 0) > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>{t.dashboard.metas}</Text>
              <TouchableOpacity testID="view-all-goals-btn" onPress={() => router.push('/(tabs)/goals')}>
                <Text style={s.viewAll}>{t.dashboard.ver_todo}</Text>
              </TouchableOpacity>
            </View>
            {overview?.goals_progress.slice(0, 3).map((g, i) => (
              <View key={i} testID={`goal-item-${i}`} style={s.goalCard}>
                <View style={s.goalHeader}>
                  <Text style={s.goalName}>{g.name}</Text>
                  <Text style={s.goalPct}>{g.progress}%</Text>
                </View>
                <View style={s.progressTrack}>
                  <View style={[s.progressFill, { width: `${Math.min(g.progress, 100)}%`, backgroundColor: theme.accent }]} />
                </View>
                <Text style={s.goalAmounts}>{formatCurrency(g.current_amount)} / {formatCurrency(g.target_amount)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Recent Expenses */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>{t.dashboard.gastos_recientes}</Text>
            <TouchableOpacity testID="view-all-expenses-btn" onPress={() => router.push('/(tabs)/expenses')}>
              <Text style={s.viewAll}>{t.dashboard.ver_todo}</Text>
            </TouchableOpacity>
          </View>
          {(overview?.recent_expenses?.length || 0) === 0 ? (
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>{t.dashboard.sin_gastos}</Text>
            </View>
          ) : (
            overview?.recent_expenses.map((exp, i) => {
              const cat = getCategoryById(exp.category_id);
              return (
                <View key={i} testID={`recent-expense-${i}`} style={s.expenseItem}>
                  <View style={[s.expEmoji, { backgroundColor: cat.color + '33' }]}>
                    <Text style={s.expEmojiText}>{cat.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.expName}>{exp.name}</Text>
                    <Text style={s.expCategory}>{cat.name}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={s.expAmount}>{formatCurrency(exp.amount)}</Text>
                    <Text style={s.expDate}>{formatDate(exp.date)}</Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* FAB */}
      <TouchableOpacity testID="fab-add-expense" style={s.fab} onPress={() => setShowAddModal(true)}>
        <Ionicons name="add" size={32} color={theme.fabText} />
      </TouchableOpacity>

      <AddExpenseModal
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onExpenseAdded={() => { setShowAddModal(false); fetchData(); }}
      />
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    scrollContent: { alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.horizontal, paddingTop: spacing.md, paddingBottom: spacing.sm },
    greeting: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text },
    month: { fontSize: fontSize.sm, color: theme.text2, marginTop: 2, textTransform: 'capitalize' },
    settingsBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border, position: 'relative' },
    badge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: theme.negative, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: theme.bg },
    badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
    balanceCard: { marginHorizontal: spacing.horizontal, marginVertical: spacing.sm + 4, backgroundColor: theme.accent, borderRadius: 20, padding: spacing.lg },
    balanceLabel: { fontSize: fontSize.sm, color: theme.fabText + 'CC', fontWeight: '600', marginBottom: 4 },
    balanceAmount: { fontSize: fontSize.hero, fontWeight: '800', color: theme.fabText, marginBottom: spacing.md + 4 },
    statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
    statItem: { flex: 1, alignItems: 'center' },
    statDivider: { width: 1, backgroundColor: theme.fabText + '44' },
    statLabel: { fontSize: fontSize.xs, color: theme.fabText + 'CC', marginBottom: 4 },
    statValue: { fontSize: fontSize.md, fontWeight: '700', color: theme.fabText },
    section: { paddingHorizontal: spacing.horizontal, marginBottom: spacing.lg },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm + 4 },
    sectionTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },
    viewAll: { fontSize: fontSize.sm, color: theme.accent, fontWeight: '600' },
    alertCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 12, padding: spacing.sm + 4, marginBottom: spacing.sm, borderWidth: 1, borderColor: theme.border, gap: spacing.sm + 4 },
    alertEmoji: { fontSize: 24 },
    alertName: { fontSize: fontSize.md, fontWeight: '600', color: theme.text },
    alertText: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    alertPct: { fontSize: fontSize.sm, fontWeight: '700' },
    recCard: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, padding: spacing.sm + 6, marginBottom: spacing.sm, gap: spacing.sm + 4 },
    recDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
    recTitle: { fontSize: fontSize.sm + 1, fontWeight: '700', marginBottom: 4 },
    recMessage: { fontSize: fontSize.sm, color: theme.text2, lineHeight: 18 },
    goalCard: { backgroundColor: theme.card, borderRadius: 12, padding: spacing.md, marginBottom: 10, borderWidth: 1, borderColor: theme.border },
    goalHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
    goalName: { fontSize: fontSize.md, fontWeight: '600', color: theme.text },
    goalPct: { fontSize: fontSize.sm, fontWeight: '700', color: theme.accent },
    progressTrack: { height: 6, backgroundColor: theme.border, borderRadius: 3, marginBottom: 6, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 3 },
    goalAmounts: { fontSize: fontSize.xs, color: theme.text2 },
    expenseItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm + 4, borderBottomWidth: 1, borderBottomColor: theme.border, gap: spacing.sm + 4 },
    expEmoji: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    expEmojiText: { fontSize: 20 },
    expName: { fontSize: fontSize.md, fontWeight: '600', color: theme.text, marginBottom: 2 },
    expCategory: { fontSize: fontSize.xs, color: theme.text2 },
    expAmount: { fontSize: fontSize.md, fontWeight: '700', color: theme.text },
    expDate: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    emptyBox: { padding: spacing.lg, alignItems: 'center' },
    emptyText: { color: theme.text2, fontSize: fontSize.sm },
    fab: {
      position: 'absolute', bottom: 90, right: spacing.horizontal, width: 60, height: 60, borderRadius: 30,
      backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center',
      elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8,
    },
  });
