import React, { useState, useEffect, useCallback } from 'react';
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

export default function DashboardScreen() {
  const { theme } = useTheme();
  const { user, token } = useAuth();
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const fetchData = async () => {
    try {
      const [ov, recsData] = await Promise.all([
        apiRequest('/api/reports/overview', {}, token),
        apiRequest('/api/ai/recommendations', {}, token).catch(() => ({ recommendations: [] })),
      ]);
      setOverview(ov);
      setRecs(recsData.recommendations || []);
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
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const monthName = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
      >
        {/* Header */}
        <View style={s.header}>
          <View>
            <Text style={s.greeting}>{greeting}, {user?.name?.split(' ')[0]} 👋</Text>
            <Text style={s.month}>{monthName}</Text>
          </View>
          <TouchableOpacity testID="settings-btn" onPress={() => router.push('/settings')} style={s.settingsBtn}>
            <Ionicons name="settings-outline" size={22} color={theme.text2} />
          </TouchableOpacity>
        </View>

        {/* Balance Card */}
        <View style={s.balanceCard}>
          <Text style={s.balanceLabel}>Available This Month</Text>
          <Text style={s.balanceAmount}>{formatCurrency(overview?.available || 0)}</Text>
          <View style={s.statsRow}>
            <View style={s.statItem}>
              <Text style={s.statLabel}>💵 Income</Text>
              <Text style={s.statValue}>{formatCurrency(overview?.total_income || 0)}</Text>
            </View>
            <View style={s.statDivider} />
            <View style={s.statItem}>
              <Text style={s.statLabel}>💸 Spent</Text>
              <Text style={[s.statValue, { color: theme.negative }]}>{formatCurrency(overview?.total_spent || 0)}</Text>
            </View>
            <View style={s.statDivider} />
            <View style={s.statItem}>
              <Text style={s.statLabel}>📊 Saved</Text>
              <Text style={[s.statValue, { color: theme.positive }]}>{overview?.savings_rate || 0}%</Text>
            </View>
          </View>
        </View>

        {/* Budget Alerts */}
        {(overview?.budget_alerts?.length || 0) > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>⚠️ Budget Alerts</Text>
            {overview?.budget_alerts.map((alert, i) => (
              <TouchableOpacity key={i} testID={`budget-alert-${i}`} style={s.alertCard} onPress={() => router.push('/(tabs)/budget')}>
                <Text style={s.alertEmoji}>{alert.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.alertName}>{alert.category}</Text>
                  <Text style={s.alertText}>{alert.percentage}% used • ${alert.spent} / ${alert.limit}</Text>
                </View>
                <Text style={[s.alertPct, { color: alert.percentage >= 100 ? theme.negative : theme.amber }]}>
                  {alert.percentage >= 100 ? 'Over!' : 'Alert'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* AI Recommendations */}
        {recs.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>✨ AI Recommendations</Text>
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
              <Text style={s.sectionTitle}>🎯 Goals</Text>
              <TouchableOpacity testID="view-all-goals-btn" onPress={() => router.push('/(tabs)/goals')}>
                <Text style={s.viewAll}>View all</Text>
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
            <Text style={s.sectionTitle}>🧾 Recent Expenses</Text>
            <TouchableOpacity testID="view-all-expenses-btn" onPress={() => router.push('/(tabs)/expenses')}>
              <Text style={s.viewAll}>View all</Text>
            </TouchableOpacity>
          </View>
          {(overview?.recent_expenses?.length || 0) === 0 ? (
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>No expenses yet. Add your first!</Text>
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
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8 },
    greeting: { fontSize: 20, fontWeight: '700', color: theme.text },
    month: { fontSize: 13, color: theme.text2, marginTop: 2 },
    settingsBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    balanceCard: { marginHorizontal: 24, marginVertical: 12, backgroundColor: theme.accent, borderRadius: 20, padding: 24 },
    balanceLabel: { fontSize: 13, color: theme.fabText + 'CC', fontWeight: '600', marginBottom: 4 },
    balanceAmount: { fontSize: 40, fontWeight: '800', color: theme.fabText, marginBottom: 20 },
    statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
    statItem: { flex: 1, alignItems: 'center' },
    statDivider: { width: 1, backgroundColor: theme.fabText + '44' },
    statLabel: { fontSize: 11, color: theme.fabText + 'CC', marginBottom: 4 },
    statValue: { fontSize: 15, fontWeight: '700', color: theme.fabText },
    section: { paddingHorizontal: 24, marginBottom: 24 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    sectionTitle: { fontSize: 17, fontWeight: '700', color: theme.text },
    viewAll: { fontSize: 13, color: theme.accent, fontWeight: '600' },
    alertCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.border, gap: 12 },
    alertEmoji: { fontSize: 24 },
    alertName: { fontSize: 15, fontWeight: '600', color: theme.text },
    alertText: { fontSize: 12, color: theme.text2, marginTop: 2 },
    alertPct: { fontSize: 13, fontWeight: '700' },
    recCard: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, padding: 14, marginBottom: 8, gap: 12 },
    recDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
    recTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
    recMessage: { fontSize: 13, color: theme.text2, lineHeight: 18 },
    goalCard: { backgroundColor: theme.card, borderRadius: 12, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: theme.border },
    goalHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
    goalName: { fontSize: 15, fontWeight: '600', color: theme.text },
    goalPct: { fontSize: 13, fontWeight: '700', color: theme.accent },
    progressTrack: { height: 6, backgroundColor: theme.border, borderRadius: 3, marginBottom: 6, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 3 },
    goalAmounts: { fontSize: 12, color: theme.text2 },
    expenseItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border, gap: 12 },
    expEmoji: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    expEmojiText: { fontSize: 20 },
    expName: { fontSize: 15, fontWeight: '600', color: theme.text, marginBottom: 2 },
    expCategory: { fontSize: 12, color: theme.text2 },
    expAmount: { fontSize: 15, fontWeight: '700', color: theme.text },
    expDate: { fontSize: 12, color: theme.text2, marginTop: 2 },
    emptyBox: { padding: 24, alignItems: 'center' },
    emptyText: { color: theme.text2, fontSize: 14 },
    fab: {
      position: 'absolute', bottom: 90, right: 24, width: 60, height: 60, borderRadius: 30,
      backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center',
      elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8,
    },
  });
