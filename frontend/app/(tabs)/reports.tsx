import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest, formatCurrency, getMonthNameLong } from '../../utils/api';
import { getCategoryById } from '../../constants/categories';
import { useTranslation } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';

export default function ReportsScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { t } = useTranslation();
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
      <View style={s.innerContainer}>
        {/* Month Selector */}
        <View style={s.monthSelector}>
          <TouchableOpacity testID="report-month-prev" onPress={() => changeMonth(-1)} style={s.arrowBtn}>
            <Ionicons name="chevron-back" size={20} color={theme.text} />
          </TouchableOpacity>
          <View style={{ alignItems: 'center' }}>
            <Text style={s.headerTitle}>{t.reportes.titulo}</Text>
            <Text style={s.headerSub}>{getMonthNameLong(month)} {year}</Text>
          </View>
          <TouchableOpacity testID="report-month-next" onPress={() => changeMonth(1)} style={s.arrowBtn}>
            <Ionicons name="chevron-forward" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={s.center}><ActivityIndicator size="large" color={theme.accent} /></View>
        ) : (
          <ScrollView testID="reports-scroll" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.horizontal, paddingBottom: 100 }}>
            {/* Summary Cards */}
            <View style={s.statsGrid}>
              <View style={[s.statCard, { backgroundColor: theme.positive + '22' }]}>
                <Text style={s.statIcon}>💵</Text>
                <Text style={s.statLabel}>{t.reportes.ingresos}</Text>
                <Text style={[s.statValue, { color: theme.positive }]}>{formatCurrency(report?.total_income || 0)}</Text>
              </View>
              <View style={[s.statCard, { backgroundColor: theme.negative + '22' }]}>
                <Text style={s.statIcon}>💸</Text>
                <Text style={s.statLabel}>{t.reportes.gastado}</Text>
                <Text style={[s.statValue, { color: theme.negative }]}>{formatCurrency(report?.total_spent || 0)}</Text>
              </View>
            </View>

            <View style={s.statsRow}>
              <View style={[s.wideCard, { backgroundColor: theme.accentSoft }]}>
                <View style={s.wideCardContent}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.wideLabel}>{t.reportes.ahorros_netos}</Text>
                    <Text style={[s.wideValue, { color: (report?.net_savings || 0) >= 0 ? theme.positive : theme.negative }]}>
                      {formatCurrency(report?.net_savings || 0)}
                    </Text>
                  </View>
                  <View style={s.savingsBadge}>
                    <Text style={[s.savingsRate, { color: theme.accent }]}>{report?.savings_rate || 0}%</Text>
                    <Text style={[s.savingsLabel, { color: theme.text2 }]}>{t.reportes.tasa_ahorro}</Text>
                  </View>
                </View>
                <View style={s.compareBar}>
                  <View style={[s.incomeBar, { flex: report?.total_income || 1 }]} />
                  <View style={[s.spentBar, { flex: report?.total_spent || 0 }]} />
                </View>
                <View style={s.barLegend}>
                  <View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: theme.positive }]} /><Text style={s.legendText}>{t.reportes.ingresos}</Text></View>
                  <View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: theme.negative }]} /><Text style={s.legendText}>{t.reportes.gastado}</Text></View>
                </View>
              </View>
            </View>

            {/* Category Breakdown */}
            {(report?.category_breakdown?.length || 0) > 0 && (
              <>
                <Text style={s.sectionTitle}>{t.reportes.gasto_categoria}</Text>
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
                        <Text style={s.catCount}>{item.count} {item.count !== 1 ? t.reportes.transacciones_plural : t.reportes.transacciones}</Text>
                      </View>
                    </View>
                  );
                })}
              </>
            )}

            {(report?.category_breakdown?.length || 0) === 0 && !loading && (
              <View style={s.emptyBox}>
                <Text style={{ fontSize: 40, marginBottom: 12 }}>📊</Text>
                <Text style={s.emptyText}>{t.reportes.sin_gastos}</Text>
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    innerContainer: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    monthSelector: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.horizontal, paddingTop: spacing.md, paddingBottom: spacing.md },
    arrowBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },
    headerSub: { fontSize: fontSize.sm, color: theme.text2, textTransform: 'capitalize' },
    statsGrid: { flexDirection: 'row', gap: spacing.sm + 4, marginBottom: spacing.sm + 4 },
    statCard: { flex: 1, borderRadius: 16, padding: spacing.md },
    statIcon: { fontSize: 24, marginBottom: spacing.sm },
    statLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4 },
    statValue: { fontSize: fontSize.lg, fontWeight: '800' },
    statsRow: { marginBottom: spacing.lg },
    wideCard: { borderRadius: 16, padding: spacing.md + 4 },
    wideCardContent: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
    wideLabel: { fontSize: fontSize.sm, color: theme.text2, marginBottom: 4 },
    wideValue: { fontSize: fontSize.xxl, fontWeight: '800' },
    savingsBadge: { alignItems: 'center', backgroundColor: theme.bg + '88', borderRadius: 12, padding: spacing.sm + 4 },
    savingsRate: { fontSize: fontSize.xl + 2, fontWeight: '800' },
    savingsLabel: { fontSize: fontSize.xs },
    compareBar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', marginBottom: spacing.sm },
    incomeBar: { backgroundColor: theme.positive },
    spentBar: { backgroundColor: theme.negative },
    barLegend: { flexDirection: 'row', gap: spacing.md },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendDot: { width: 8, height: 8, borderRadius: 4 },
    legendText: { fontSize: fontSize.xs, color: theme.text2 },
    sectionTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: spacing.md },
    catRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md, gap: spacing.sm + 4 },
    catIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    catHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
    catName: { fontSize: fontSize.sm + 1, fontWeight: '600', color: theme.text, flex: 1 },
    catPct: { fontSize: fontSize.xs, color: theme.text2, fontWeight: '600' },
    catAmount: { fontSize: fontSize.sm + 1, fontWeight: '700', color: theme.text },
    barTrack: { height: 6, backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden', marginBottom: 4 },
    barFill: { height: '100%', borderRadius: 3 },
    catCount: { fontSize: fontSize.xs, color: theme.text2 },
    emptyBox: { alignItems: 'center', paddingVertical: spacing.xl + spacing.sm },
    emptyText: { fontSize: fontSize.sm, color: theme.text2 },
  });
