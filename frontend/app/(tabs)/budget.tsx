import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Modal, TextInput, Alert, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest, formatCurrency, getMonthName } from '../../utils/api';
import { CATEGORIES } from '../../constants/categories';

interface BudgetCategory {
  id: string; category_id: string; name: string; emoji: string;
  color: string; limit: number; spent: number; percentage: number;
}

export default function BudgetScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const now = new Date();
  const [month] = useState(now.getMonth() + 1);
  const [year] = useState(now.getFullYear());
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editItem, setEditItem] = useState<BudgetCategory | null>(null);
  const [newCatId, setNewCatId] = useState('food');
  const [newLimit, setNewLimit] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchBudget = async () => {
    try {
      const data = await apiRequest(`/api/budget/categories?month=${month}&year=${year}`, {}, token);
      setCategories(data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { fetchBudget(); }, []));

  const totalLimit = categories.reduce((s, c) => s + c.limit, 0);
  const totalSpent = categories.reduce((s, c) => s + c.spent, 0);
  const overallPct = totalLimit > 0 ? Math.min((totalSpent / totalLimit) * 100, 100) : 0;

  const getBarColor = (pct: number) =>
    pct >= 100 ? theme.negative : pct >= 75 ? theme.amber : theme.positive;

  const handleSaveCategory = async () => {
    if (!newLimit || parseFloat(newLimit) <= 0) { Alert.alert('Error', 'Enter a valid limit'); return; }
    try {
      setSaving(true);
      if (editItem) {
        await apiRequest(`/api/budget/categories/${editItem.id}`, { method: 'PUT', body: JSON.stringify({ limit: parseFloat(newLimit) }) }, token);
      } else {
        const cat = CATEGORIES.find((c) => c.id === newCatId)!;
        await apiRequest('/api/budget/categories', {
          method: 'POST',
          body: JSON.stringify({ category_id: newCatId, name: cat.name, emoji: cat.emoji, color: cat.color, limit: parseFloat(newLimit), month, year }),
        }, token);
      }
      setShowAddModal(false); setEditItem(null); setNewLimit(''); fetchBudget();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = (cat: BudgetCategory) => {
    Alert.alert('Delete Budget', `Remove ${cat.name} budget?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await apiRequest(`/api/budget/categories/${cat.id}`, { method: 'DELETE' }, token);
        fetchBudget();
      }},
    ]);
  };

  const openEdit = (cat: BudgetCategory) => { setEditItem(cat); setNewLimit(String(cat.limit)); setShowAddModal(true); };

  const availCats = CATEGORIES.filter((c) => !categories.find((b) => b.category_id === c.id));

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <ScrollView
        testID="budget-scroll"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchBudget(); }} tintColor={theme.accent} />}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        <Text style={s.headerTitle}>Budget — {getMonthName(month)} {year}</Text>

        {/* Summary Card */}
        <View style={s.summaryCard}>
          <View style={s.summaryRow}>
            <View>
              <Text style={s.summaryLabel}>Total Budget</Text>
              <Text style={s.summaryValue}>{formatCurrency(totalLimit)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.summaryLabel}>Spent</Text>
              <Text style={[s.summaryValue, { color: getBarColor(overallPct) }]}>{formatCurrency(totalSpent)}</Text>
            </View>
          </View>
          <View style={s.overallTrack}>
            <View style={[s.overallFill, { width: `${overallPct}%`, backgroundColor: getBarColor(overallPct) }]} />
          </View>
          <Text style={[s.summaryPct, { color: getBarColor(overallPct) }]}>{overallPct.toFixed(1)}% used</Text>
        </View>

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: 24 }} />
        ) : categories.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={{ fontSize: 40, marginBottom: 12 }}>📊</Text>
            <Text style={s.emptyTitle}>No budget set</Text>
            <Text style={s.emptyText}>Add categories to start tracking</Text>
          </View>
        ) : (
          categories.map((cat) => (
            <View key={cat.id} testID={`budget-cat-${cat.id}`} style={s.catCard}>
              <View style={s.catHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={[s.catEmoji, { backgroundColor: cat.color + '33' }]}>
                    <Text style={{ fontSize: 20 }}>{cat.emoji}</Text>
                  </View>
                  <View>
                    <Text style={s.catName}>{cat.name}</Text>
                    <Text style={s.catSub}>{formatCurrency(cat.spent)} / {formatCurrency(cat.limit)}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity testID={`edit-cat-${cat.id}`} onPress={() => openEdit(cat)} style={s.iconBtn}>
                    <Ionicons name="pencil-outline" size={16} color={theme.text2} />
                  </TouchableOpacity>
                  <TouchableOpacity testID={`delete-cat-${cat.id}`} onPress={() => handleDelete(cat)} style={s.iconBtn}>
                    <Ionicons name="trash-outline" size={16} color={theme.negative} />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${Math.min(cat.percentage, 100)}%`, backgroundColor: getBarColor(cat.percentage) }]} />
              </View>
              <View style={s.catFooter}>
                <Text style={[s.catPct, { color: getBarColor(cat.percentage) }]}>{cat.percentage.toFixed(0)}% used</Text>
                <Text style={s.remaining}>
                  {cat.spent > cat.limit ? `${formatCurrency(cat.spent - cat.limit)} over` : `${formatCurrency(cat.limit - cat.spent)} left`}
                </Text>
              </View>
            </View>
          ))
        )}

        <TouchableOpacity testID="add-budget-btn" style={s.addBtn} onPress={() => { setEditItem(null); setNewLimit(''); setShowAddModal(true); }}>
          <Ionicons name="add-circle-outline" size={20} color={theme.accent} />
          <Text style={s.addBtnText}>Add Budget Category</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Add/Edit Modal */}
      <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
        <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={() => setShowAddModal(false)} />
        <View style={s.sheet}>
          <View style={s.handle} />
          <Text style={s.sheetTitle}>{editItem ? `Edit ${editItem.name}` : 'Add Budget Category'}</Text>
          {!editItem && (
            <>
              <Text style={s.sheetLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
                {availCats.map((c) => (
                  <TouchableOpacity key={c.id} testID={`select-cat-${c.id}`} style={[s.catChip, newCatId === c.id && s.catChipActive]} onPress={() => setNewCatId(c.id)}>
                    <Text style={{ fontSize: 16 }}>{c.emoji}</Text>
                    <Text style={[s.catChipText, newCatId === c.id && { color: theme.fabText }]}>{c.name.split(' ')[0]}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          )}
          <Text style={s.sheetLabel}>Monthly Limit ($)</Text>
          <TextInput
            testID="budget-limit-input"
            style={s.sheetInput}
            placeholder="0.00"
            placeholderTextColor={theme.text2}
            value={newLimit}
            onChangeText={setNewLimit}
            keyboardType="decimal-pad"
          />
          <TouchableOpacity testID="save-budget-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleSaveCategory} disabled={saving}>
            {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>Save</Text>}
          </TouchableOpacity>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    headerTitle: { fontSize: 22, fontWeight: '800', color: theme.text, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 16 },
    summaryCard: { marginHorizontal: 24, marginBottom: 20, backgroundColor: theme.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: theme.border },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
    summaryLabel: { fontSize: 13, color: theme.text2 },
    summaryValue: { fontSize: 22, fontWeight: '800', color: theme.text, marginTop: 4 },
    overallTrack: { height: 8, backgroundColor: theme.border, borderRadius: 4, overflow: 'hidden', marginBottom: 8 },
    overallFill: { height: '100%', borderRadius: 4 },
    summaryPct: { fontSize: 13, fontWeight: '600' },
    catCard: { marginHorizontal: 24, marginBottom: 12, backgroundColor: theme.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.border },
    catHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    catEmoji: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    catName: { fontSize: 15, fontWeight: '700', color: theme.text },
    catSub: { fontSize: 12, color: theme.text2, marginTop: 2 },
    iconBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center' },
    barTrack: { height: 8, backgroundColor: theme.border, borderRadius: 4, overflow: 'hidden', marginBottom: 8 },
    barFill: { height: '100%', borderRadius: 4 },
    catFooter: { flexDirection: 'row', justifyContent: 'space-between' },
    catPct: { fontSize: 12, fontWeight: '700' },
    remaining: { fontSize: 12, color: theme.text2 },
    emptyBox: { alignItems: 'center', paddingVertical: 40 },
    emptyTitle: { fontSize: 18, fontWeight: '700', color: theme.text, marginBottom: 8 },
    emptyText: { fontSize: 14, color: theme.text2 },
    addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: 24, marginTop: 8, padding: 16, borderRadius: 12, borderWidth: 2, borderColor: theme.accent, borderStyle: 'dashed', gap: 8 },
    addBtnText: { fontSize: 15, fontWeight: '600', color: theme.accent },
    overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.overlay },
    sheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
    sheetTitle: { fontSize: 20, fontWeight: '700', color: theme.text, marginBottom: 20 },
    sheetLabel: { fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 8 },
    sheetInput: { backgroundColor: theme.inputBg, borderRadius: 12, padding: 16, fontSize: 18, color: theme.text, borderWidth: 1, borderColor: theme.border, marginBottom: 20 },
    catChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    catChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catChipText: { fontSize: 13, fontWeight: '600', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center' },
    saveBtnText: { fontSize: 16, fontWeight: '700', color: theme.fabText },
  });
