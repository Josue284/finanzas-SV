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
import { apiRequest, formatCurrency, formatDate, getMonthName } from '../../utils/api';
import { getCategoryById, CATEGORIES } from '../../constants/categories';
import AddExpenseModal from '../../components/AddExpenseModal';

export default function ExpensesScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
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
    Alert.alert('Delete Expense', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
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
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity testID="month-prev-btn" onPress={() => changeMonth(-1)} style={s.arrowBtn}>
          <Ionicons name="chevron-back" size={20} color={theme.text} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={s.headerTitle}>Expenses</Text>
          <Text style={s.headerSub}>{getMonthName(month)} {year}</Text>
        </View>
        <TouchableOpacity testID="month-next-btn" onPress={() => changeMonth(1)} style={s.arrowBtn}>
          <Ionicons name="chevron-forward" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      {/* Total */}
      <View style={s.totalBanner}>
        <Text style={s.totalLabel}>Total Spent</Text>
        <Text style={s.totalAmount}>{formatCurrency(total)}</Text>
      </View>

      {/* Category Filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterBar} contentContainerStyle={{ paddingHorizontal: 24, gap: 8 }}>
        <TouchableOpacity
          testID="filter-all"
          style={[s.filterChip, selectedCat === 'all' && s.filterChipActive]}
          onPress={() => setSelectedCat('all')}
        >
          <Text style={[s.filterText, selectedCat === 'all' && { color: theme.fabText }]}>All</Text>
        </TouchableOpacity>
        {CATEGORIES.map((cat) => (
          <TouchableOpacity
            key={cat.id}
            testID={`filter-${cat.id}`}
            style={[s.filterChip, selectedCat === cat.id && s.filterChipActive]}
            onPress={() => setSelectedCat(cat.id)}
          >
            <Text style={{ fontSize: 14 }}>{cat.emoji}</Text>
            <Text style={[s.filterText, selectedCat === cat.id && { color: theme.fabText }]}>{cat.name.split(' ')[0]}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* List */}
      {loading ? (
        <View style={s.center}><ActivityIndicator color={theme.accent} /></View>
      ) : expenses.length === 0 ? (
        <View style={s.center}>
          <Text style={{ fontSize: 40, marginBottom: 12 }}>🧾</Text>
          <Text style={s.emptyTitle}>No expenses</Text>
          <Text style={s.emptyText}>Tap + to add your first expense</Text>
        </View>
      ) : (
        <FlatList
          testID="expenses-list"
          data={expenses}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchExpenses(); }} tintColor={theme.accent} />}
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 100 }}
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
                    {item.is_ai_categorized && <Text style={s.aiTag}>✨ AI</Text>}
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
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12 },
    arrowBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
    headerSub: { fontSize: 13, color: theme.text2 },
    totalBanner: { marginHorizontal: 24, marginBottom: 16, backgroundColor: theme.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.border },
    totalLabel: { fontSize: 13, color: theme.text2 },
    totalAmount: { fontSize: 28, fontWeight: '800', color: theme.text, marginTop: 4 },
    filterBar: { maxHeight: 56, marginBottom: 8 },
    filterChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    filterChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    filterText: { fontSize: 13, fontWeight: '600', color: theme.text },
    expItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.border, gap: 12 },
    expIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    expName: { fontSize: 15, fontWeight: '600', color: theme.text, marginBottom: 2 },
    expCat: { fontSize: 12, color: theme.text2 },
    aiTag: { fontSize: 11, color: theme.accent, fontWeight: '600' },
    expAmount: { fontSize: 15, fontWeight: '700', color: theme.text },
    expDate: { fontSize: 12, color: theme.text2, marginTop: 2 },
    emptyTitle: { fontSize: 18, fontWeight: '700', color: theme.text, marginBottom: 8 },
    emptyText: { fontSize: 14, color: theme.text2 },
    fab: {
      position: 'absolute', bottom: 90, right: 24, width: 60, height: 60, borderRadius: 30,
      backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center',
      elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8,
    },
  });
