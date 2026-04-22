import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest, formatCurrency, getMonthName } from '../../utils/api';
import { getCategoryById } from '../../constants/categories';

export default function ReportsScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = async () => {
    try {
      setLoading(true);
      const data = await apiRequest(`/api/reports/monthly?month=${month}&year=${year}`, {}, token);
      setReport(data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useFocusEffect(useCallback(() => { fetchReport(); }, [month, year]));

  const changeMonth = (dir: number) => {
    let m = month + dir, y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setMonth(m); setYear(y);
  };

  const maxCategoryValue = report?.category_breakdown?.length
    ? Math.max(...report.category_breakdown.map((c: any) => c.total))
    : 1;

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      {/* Month Selector */}
      <View style={s.monthSelector}>
        <TouchableOpacity testID="report-month-prev" onPress={() => changeMonth(-1)} style={s.arrowBtn}>
          <Ionicons name="chevron-back" size={20} color={theme.text} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={s.headerTitle}>Reports</Text>
          <Text style={s.headerSub}>{getMonthName(month)} {year}</Text>
        </View>
        <TouchableOpacity testID="report-month-next" onPress={() => changeMonth(1)} style={s.arrowBtn}>
          <Ionicons name="chevron-forward" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color={theme.accent} /></View>
      ) : (
        <ScrollView testID="reports-scroll" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 100 }}>
          {/* Summary Cards */}
          <View style={s.statsGrid}>
            <View style={[s.statCard, { backgroundColor: theme.positive + '22' }]}>
              <Text style={s.statIcon}>💵</Text>
              <Text style={s.statLabel}>Income</Text>
              <Text style={[s.statValue, { color: theme.positive }]}>{formatCurrency(report?.total_income || 0)}</Text>
            </View>
            <View style={[s.statCard, { backgroundColor: theme.negative + '22' }]}>
              <Text style={s.statIcon}>💸</Text>
              <Text style={s.statLabel}>Spent</Text>
              <Text style={[s.statValue, { color: theme.negative }]}>{formatCurrency(report?.total_spent || 0)}</Text>
            </View>
          </View>

          <View style={s.statsRow}>
            <View style={[s.wideCard, { backgroundColor: theme.accentSoft }]}>
              <View style={s.wideCardContent}>
                <View>
                  <Text style={s.wideLabel}>Net Savings</Text>
                  <Text style={[s.wideValue, { color: (report?.net_savings || 0) >= 0 ? theme.positive : theme.negative }]}>
                    {formatCurrency(report?.net_savings || 0)}
                  </Text>
                </View>
                <View style={s.savingsBadge}>
                  <Text style={[s.savingsRate, { color: theme.accent }]}>{report?.savings_rate || 0}%</Text>
                  <Text style={[s.savingsLabel, { color: theme.text2 }]}>saved</Text>
                </View>
              </View>
              {/* Income vs Spent Bar */}
              <View style={s.compareBar}>
                <View style={[s.incomeBar, { flex: report?.total_income || 1 }]} />
                <View style={[s.spentBar, { flex: report?.total_spent || 0 }]} />
              </View>
              <View style={s.barLegend}>
                <View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: theme.positive }]} /><Text style={s.legendText}>Income</Text></View>
                <View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: theme.negative }]} /><Text style={s.legendText}>Spent</Text></View>
              </View>
            </View>
          </View>

          {/* Category Breakdown */}
          {(report?.category_breakdown?.length || 0) > 0 && (
            <>
              <Text style={s.sectionTitle}>Spending by Category</Text>
              {report.category_breakdown.map((item: any, i: number) => {
                const cat = getCategoryById(item.category_id);
                const barPct = maxCategoryValue > 0 ? (item.total / maxCategoryValue * 100) : 0;
                return (
                  <View key={i} testID={`report-cat-${item.category_id}`} style={s.catRow}>
                    <View style={[s.catIcon, { backgroundColor: cat.color + '33' }]}>
                      <Text style={{ fontSize: 18 }}>{cat.emoji}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={s.catHeader}>
                        <Text style={s.catName}>{cat.name}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={s.catPct}>{item.percentage}%</Text>
                          <Text style={s.catAmount}>{formatCurrency(item.total)}</Text>
                        </View>
                      </View>
                      <View style={s.barTrack}>
                        <View style={[s.barFill, { width: `${barPct}%`, backgroundColor: cat.color }]} />
                      </View>
                      <Text style={s.catCount}>{item.count} transaction{item.count !== 1 ? 's' : ''}</Text>
                    </View>
                  </View>
                );
              })}
            </>
          )}

          {(report?.category_breakdown?.length || 0) === 0 && !loading && (
            <View style={s.emptyBox}>
              <Text style={{ fontSize: 40, marginBottom: 12 }}>📊</Text>
              <Text style={s.emptyText}>No expenses this month</Text>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    monthSelector: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
    arrowBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
    headerSub: { fontSize: 13, color: theme.text2 },
    statsGrid: { flexDirection: 'row', gap: 12, marginBottom: 12 },
    statCard: { flex: 1, borderRadius: 16, padding: 16 },
    statIcon: { fontSize: 24, marginBottom: 8 },
    statLabel: { fontSize: 12, color: theme.text2, marginBottom: 4 },
    statValue: { fontSize: 18, fontWeight: '800' },
    statsRow: { marginBottom: 24 },
    wideCard: { borderRadius: 16, padding: 20 },
    wideCardContent: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    wideLabel: { fontSize: 13, color: theme.text2, marginBottom: 4 },
    wideValue: { fontSize: 24, fontWeight: '800' },
    savingsBadge: { alignItems: 'center', backgroundColor: theme.bg + '88', borderRadius: 12, padding: 12 },
    savingsRate: { fontSize: 22, fontWeight: '800' },
    savingsLabel: { fontSize: 12 },
    compareBar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', marginBottom: 8 },
    incomeBar: { backgroundColor: theme.positive },
    spentBar: { backgroundColor: theme.negative },
    barLegend: { flexDirection: 'row', gap: 16 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendDot: { width: 8, height: 8, borderRadius: 4 },
    legendText: { fontSize: 12, color: theme.text2 },
    sectionTitle: { fontSize: 18, fontWeight: '700', color: theme.text, marginBottom: 16 },
    catRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 12 },
    catIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    catHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
    catName: { fontSize: 14, fontWeight: '600', color: theme.text },
    catPct: { fontSize: 12, color: theme.text2, fontWeight: '600' },
    catAmount: { fontSize: 14, fontWeight: '700', color: theme.text },
    barTrack: { height: 6, backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden', marginBottom: 4 },
    barFill: { height: '100%', borderRadius: 3 },
    catCount: { fontSize: 11, color: theme.text2 },
    emptyBox: { alignItems: 'center', paddingVertical: 40 },
    emptyText: { fontSize: 14, color: theme.text2 },
  });
