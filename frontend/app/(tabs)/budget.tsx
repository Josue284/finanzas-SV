import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Modal, TextInput, Alert, RefreshControl,
  KeyboardAvoidingView, Platform, Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest, formatCurrency, getMonthNameLong } from '../../utils/api';
import { CATEGORIES } from '../../constants/categories';
import { useTranslation } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';

interface BudgetCategory {
  id: string; category_id: string; name: string; emoji: string;
  color: string; limit: number; spent: number; percentage: number;
}

export default function BudgetScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { t } = useTranslation();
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
    if (!newLimit || parseFloat(newLimit) <= 0) { Alert.alert(t.general.error, t.presupuesto.limite_mensual); return; }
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
    } catch (e: any) { Alert.alert(t.general.error, e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = (cat: BudgetCategory) => {
    Alert.alert(t.presupuesto.eliminar_titulo, `${t.presupuesto.eliminar_pregunta} (${cat.name})`, [
      { text: t.general.cancelar, style: 'cancel' },
      { text: t.general.eliminar, style: 'destructive', onPress: async () => {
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
        contentContainerStyle={{ paddingBottom: 100, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}
      >
        <Text style={s.headerTitle}>{t.presupuesto.titulo} — {getMonthNameLong(month)} {year}</Text>

        {/* Summary Card */}
        <View style={s.summaryCard}>
          <View style={s.summaryRow}>
            <View>
              <Text style={s.summaryLabel}>{t.presupuesto.total}</Text>
              <Text style={s.summaryValue}>{formatCurrency(totalLimit)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.summaryLabel}>{t.presupuesto.gastado}</Text>
              <Text style={[s.summaryValue, { color: getBarColor(overallPct) }]}>{formatCurrency(totalSpent)}</Text>
            </View>
          </View>
          <View style={s.overallTrack}>
            <View style={[s.overallFill, { width: `${overallPct}%`, backgroundColor: getBarColor(overallPct) }]} />
          </View>
          <Text style={[s.summaryPct, { color: getBarColor(overallPct) }]}>{overallPct.toFixed(1)}{t.presupuesto.usado}</Text>
        </View>

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: spacing.lg }} />
        ) : categories.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={{ fontSize: 40, marginBottom: 12 }}>📊</Text>
            <Text style={s.emptyTitle}>{t.presupuesto.sin_categorias}</Text>
            <Text style={s.emptyText}>{t.presupuesto.agregar_primero}</Text>
          </View>
        ) : (
          categories.map((cat) => {
            const catInfo = CATEGORIES.find((c) => c.id === cat.category_id) || { name: cat.name, emoji: cat.emoji, color: cat.color };
            return (
            <View key={cat.id} testID={`budget-cat-${cat.id}`} style={s.catCard}>
              <View style={s.catHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <View style={[s.catEmoji, { backgroundColor: catInfo.color + '33' }]}>
                    <Text style={{ fontSize: 20 }}>{catInfo.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.catName}>{catInfo.name}</Text>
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
                <Text style={[s.catPct, { color: getBarColor(cat.percentage) }]}>{cat.percentage.toFixed(0)}{t.presupuesto.usado}</Text>
                <Text style={s.remaining}>
                  {cat.spent > cat.limit ? `${formatCurrency(cat.spent - cat.limit)} ${t.presupuesto.excedido}` : `${formatCurrency(cat.limit - cat.spent)} ${t.presupuesto.restante}`}
                </Text>
              </View>
            </View>
            );
          })
        )}

        <TouchableOpacity testID="add-budget-btn" style={s.addBtn} onPress={() => { setEditItem(null); setNewLimit(''); setShowAddModal(true); }}>
          <Ionicons name="add-circle-outline" size={20} color={theme.accent} />
          <Text style={s.addBtnText}>{t.presupuesto.agregar}</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Add/Edit Modal */}
      <Modal
        visible={showAddModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAddModal(false)}
        statusBarTranslucent
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.modalRoot}
          keyboardVerticalOffset={0}
        >
          <Pressable style={s.backdrop} onPress={() => setShowAddModal(false)} />
          <View style={s.sheetWrap}>
            <View style={s.sheet}>
              <View style={s.handle} />
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                {...(Platform.OS === 'ios' ? { automaticallyAdjustKeyboardInsets: true } : {})}
              >
                <Text style={s.sheetTitle}>{editItem ? `${t.presupuesto.editar} ${editItem.name}` : t.presupuesto.nueva_categoria}</Text>
                {!editItem && (
                  <>
                    <Text style={s.sheetLabel}>{t.presupuesto.categoria}</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ marginBottom: spacing.md }}
                      contentContainerStyle={{ gap: spacing.sm, paddingRight: spacing.md }}
                      keyboardShouldPersistTaps="handled"
                    >
                      {availCats.map((c) => (
                        <TouchableOpacity key={c.id} testID={`select-cat-${c.id}`} style={[s.catChip, newCatId === c.id && s.catChipActive]} onPress={() => setNewCatId(c.id)} activeOpacity={0.75}>
                          <Text style={{ fontSize: 16 }}>{c.emoji}</Text>
                          <Text style={[s.catChipText, newCatId === c.id && { color: theme.fabText }]}>{c.name}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                )}
                <Text style={s.sheetLabel}>{t.presupuesto.limite_mensual}</Text>
                <TextInput
                  testID="budget-limit-input"
                  style={s.sheetInput}
                  placeholder="0.00"
                  placeholderTextColor={theme.text2}
                  value={newLimit}
                  onChangeText={setNewLimit}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                />
                <TouchableOpacity testID="save-budget-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleSaveCategory} disabled={saving}>
                  {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>{t.general.guardar}</Text>}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    headerTitle: { fontSize: fontSize.xl + 2, fontWeight: '800', color: theme.text, paddingHorizontal: spacing.horizontal, paddingTop: spacing.lg, paddingBottom: spacing.md, textTransform: 'capitalize' },
    summaryCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md + 4, backgroundColor: theme.card, borderRadius: 20, padding: spacing.md + 4, borderWidth: 1, borderColor: theme.border },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.md },
    summaryLabel: { fontSize: fontSize.sm, color: theme.text2 },
    summaryValue: { fontSize: fontSize.xl + 2, fontWeight: '800', color: theme.text, marginTop: 4 },
    overallTrack: { height: 8, backgroundColor: theme.border, borderRadius: 4, overflow: 'hidden', marginBottom: spacing.sm },
    overallFill: { height: '100%', borderRadius: 4 },
    summaryPct: { fontSize: fontSize.sm, fontWeight: '600' },
    catCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.sm + 4, backgroundColor: theme.card, borderRadius: 16, padding: spacing.md, borderWidth: 1, borderColor: theme.border },
    catHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm + 4 },
    catEmoji: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    catName: { fontSize: fontSize.md, fontWeight: '700', color: theme.text },
    catSub: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    iconBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center' },
    barTrack: { height: 8, backgroundColor: theme.border, borderRadius: 4, overflow: 'hidden', marginBottom: spacing.sm },
    barFill: { height: '100%', borderRadius: 4 },
    catFooter: { flexDirection: 'row', justifyContent: 'space-between' },
    catPct: { fontSize: fontSize.xs, fontWeight: '700' },
    remaining: { fontSize: fontSize.xs, color: theme.text2 },
    emptyBox: { alignItems: 'center', paddingVertical: spacing.xl + spacing.sm },
    emptyTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: spacing.sm },
    emptyText: { fontSize: fontSize.sm, color: theme.text2 },
    addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: spacing.horizontal, marginTop: spacing.sm, padding: spacing.md, borderRadius: 12, borderWidth: 2, borderColor: theme.accent, borderStyle: 'dashed', gap: spacing.sm, minHeight: touchTarget },
    addBtnText: { fontSize: fontSize.md, fontWeight: '600', color: theme.accent },
    overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.overlay },
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.overlay },
    sheetWrap: { width: '100%', alignItems: 'center' },
    kavSheet: { position: 'absolute', bottom: 0, left: 0, right: 0 },
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: Platform.OS === 'ios' ? 28 : spacing.md, width: '100%', maxWidth: maxContentWidth, maxHeight: '92%', shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 12 },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md + 4 },
    sheetTitle: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text, marginBottom: spacing.md + 4 },
    sheetLabel: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    sheetInput: { backgroundColor: theme.inputBg, borderRadius: 12, padding: spacing.md, fontSize: fontSize.lg, color: theme.text, borderWidth: 1, borderColor: theme.border, marginBottom: spacing.md + 4 },
    catChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.sm, borderRadius: 99, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    catChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catChipText: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center' },
    saveBtnText: { fontSize: fontSize.md + 1, fontWeight: '700', color: theme.fabText },
  });
