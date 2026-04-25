import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, RefreshControl, FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest, formatCurrency, formatDate, getMonthNameLong } from '../../utils/api';
import { getCategoryById, CATEGORIES } from '../../constants/categories';
import AddExpenseModal from '../../components/AddExpenseModal';
import { useTranslation } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';

export default function ExpensesScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { t } = useTranslation();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [selectedCat, setSelectedCat] = useState('all');
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const fetchExpenses = async () => {
    try {
      const data = await apiRequest(
        `/api/expenses?month=${month}&year=${year}${selectedCat !== 'all' ? `&category_id=${selectedCat}` : ''}`,
        {}, token
      );
      setExpenses(data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { setLoading(true); fetchExpenses(); }, [month, year, selectedCat]));

  const deleteExpense = (id: string) => {
    Alert.alert(t.gastos.eliminar_titulo, t.gastos.eliminar_pregunta, [
      { text: t.general.cancelar, style: 'cancel' },
      {
        text: t.general.eliminar, style: 'destructive',
        onPress: async () => {
          await apiRequest(`/api/expenses/${id}`, { method: 'DELETE' }, token);
          setExpenses((prev) => prev.filter((e) => e.id !== id));
        },
      },
    ]);
  };

  const changeMonth = (dir: number) => {
    let m = month + dir, y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setMonth(m); setYear(y);
  };

  const total = expenses.reduce((s, e) => s + e.amount, 0);

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <View style={s.innerContainer}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity testID="month-prev-btn" onPress={() => changeMonth(-1)} style={s.arrowBtn}>
            <Ionicons name="chevron-back" size={20} color={theme.text} />
          </TouchableOpacity>
          <View style={{ alignItems: 'center' }}>
            <Text style={s.headerTitle}>{t.gastos.titulo}</Text>
            <Text style={s.headerSub}>{getMonthNameLong(month)} {year}</Text>
          </View>
          <TouchableOpacity testID="month-next-btn" onPress={() => changeMonth(1)} style={s.arrowBtn}>
            <Ionicons name="chevron-forward" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

        {/* Total */}
        <View style={s.totalBanner}>
          <Text style={s.totalLabel}>{t.gastos.total_gastado}</Text>
          <Text style={s.totalAmount}>{formatCurrency(total)}</Text>
        </View>

        {/* Category Filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterBar} contentContainerStyle={{ paddingHorizontal: spacing.horizontal, gap: spacing.sm }}>
          <TouchableOpacity
            testID="filter-all"
            style={[s.filterChip, selectedCat === 'all' && s.filterChipActive]}
            onPress={() => setSelectedCat('all')}
          >
            <Text style={[s.filterText, selectedCat === 'all' && { color: theme.fabText }]}>{t.gastos.todos}</Text>
          </TouchableOpacity>
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat.id}
              testID={`filter-${cat.id}`}
              style={[s.filterChip, selectedCat === cat.id && s.filterChipActive]}
              onPress={() => setSelectedCat(cat.id)}
            >
              <Text style={{ fontSize: 14 }}>{cat.emoji}</Text>
              <Text style={[s.filterText, selectedCat === cat.id && { color: theme.fabText }]}>{cat.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* List */}
        {loading ? (
          <View style={s.center}><ActivityIndicator color={theme.accent} /></View>
        ) : expenses.length === 0 ? (
          <View style={s.center}>
            <Text style={{ fontSize: 40, marginBottom: 12 }}>🧾</Text>
            <Text style={s.emptyTitle}>{t.gastos.sin_gastos}</Text>
            <Text style={s.emptyText}>{t.gastos.agregar_primero}</Text>
          </View>
        ) : (
          <FlatList
            testID="expenses-list"
            data={expenses}
            keyExtractor={(item) => item.id}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchExpenses(); }} tintColor={theme.accent} />}
            contentContainerStyle={{ paddingHorizontal: spacing.horizontal, paddingBottom: 100 }}
            renderItem={({ item }) => {
              const cat = getCategoryById(item.category_id);
              return (
                <TouchableOpacity
                  testID={`expense-item-${item.id}`}
                  style={s.expItem}
                  onLongPress={() => deleteExpense(item.id)}
                >
                  <View style={[s.expIcon, { backgroundColor: cat.color + '33' }]}>
                    <Text style={{ fontSize: 20 }}>{cat.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.expName}>{item.name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={s.expCat}>{cat.name}</Text>
                      {item.is_ai_categorized && <Text style={s.aiTag}>{t.gastos.ia_tag}</Text>}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={s.expAmount}>{formatCurrency(item.amount)}</Text>
                    <Text style={s.expDate}>{formatDate(item.date)}</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>

      <TouchableOpacity testID="fab-add-expense" style={s.fab} onPress={() => setShowAddModal(true)}>
        <Ionicons name="add" size={32} color={theme.fabText} />
      </TouchableOpacity>

      <AddExpenseModal
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onExpenseAdded={() => { setShowAddModal(false); fetchExpenses(); }}
      />
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    innerContainer: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.horizontal, paddingTop: spacing.md, paddingBottom: spacing.sm + 4 },
    arrowBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },
    headerSub: { fontSize: fontSize.sm, color: theme.text2, textTransform: 'capitalize' },
    totalBanner: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, backgroundColor: theme.card, borderRadius: 16, padding: spacing.md, borderWidth: 1, borderColor: theme.border },
    totalLabel: { fontSize: fontSize.sm, color: theme.text2 },
    totalAmount: { fontSize: fontSize.xxl, fontWeight: '800', color: theme.text, marginTop: 4 },
    filterBar: { maxHeight: 56, marginBottom: spacing.sm },
    filterChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.sm, borderRadius: 99, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    filterChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    filterText: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text },
    expItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm + 6, borderBottomWidth: 1, borderBottomColor: theme.border, gap: spacing.sm + 4 },
    expIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    expName: { fontSize: fontSize.md, fontWeight: '600', color: theme.text, marginBottom: 2 },
    expCat: { fontSize: fontSize.xs, color: theme.text2 },
    aiTag: { fontSize: fontSize.xs, color: theme.accent, fontWeight: '600' },
    expAmount: { fontSize: fontSize.md, fontWeight: '700', color: theme.text },
    expDate: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    emptyTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: spacing.sm },
    emptyText: { fontSize: fontSize.sm, color: theme.text2 },
    fab: {
      position: 'absolute', bottom: 90, right: spacing.horizontal, width: 60, height: 60, borderRadius: 30,
      backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center',
      elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8,
    },
  });
