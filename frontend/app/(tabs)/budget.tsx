import React, { useState, useCallback, useMemo, useEffect } from 'react';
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
  color: string; limit: number; spent: number; remaining: number;
  percentage: number; income_percentage: number;
}

interface BudgetSummary {
  monthly_income: number;
  total_budgeted: number;
  available: number;
  is_exceeded: boolean;
  budgeted_percentage: number;
}

export default function BudgetScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { t } = useTranslation();
  const now = new Date();
  const [month] = useState(now.getMonth() + 1);
  const [year] = useState(now.getFullYear());
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editItem, setEditItem] = useState<BudgetCategory | null>(null);
  const [newCatId, setNewCatId] = useState('food');
  const [newLimit, setNewLimit] = useState('');
  const [inputMode, setInputMode] = useState<'amount' | 'percent'>('amount');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string>('');

  const fetchBudget = async () => {
    try {
      const [cats, sum] = await Promise.all([
        apiRequest(`/api/budget/categories?month=${month}&year=${year}`, {}, token),
        apiRequest(`/api/budget/summary?month=${month}&year=${year}`, {}, token),
      ]);
      setCategories(cats);
      setSummary(sum);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { fetchBudget(); }, []));

  // Reset modal cuando se cierra
  useEffect(() => {
    if (!showAddModal) {
      setNewLimit(''); setModalError(''); setInputMode('amount');
    }
  }, [showAddModal]);

  const totalSpent = categories.reduce((s, c) => s + c.spent, 0);
  const overallPct = summary && summary.total_budgeted > 0
    ? Math.min((totalSpent / summary.total_budgeted) * 100, 100)
    : 0;

  const getBarColor = (pct: number) =>
    pct >= 100 ? theme.negative : pct >= 75 ? theme.amber : theme.positive;

  // Calcula el monto máximo permitido para el formulario
  const maxAllowedForForm = useMemo(() => {
    if (!summary) return 0;
    const currentLimit = editItem ? editItem.limit : 0;
    return Math.max(0, summary.available + currentLimit);
  }, [summary, editItem]);

  // Convierte input según el modo
  const limitAmount = useMemo(() => {
    const v = parseFloat(newLimit);
    if (isNaN(v) || v <= 0) return 0;
    if (inputMode === 'percent' && summary) {
      return Math.round((v / 100) * summary.monthly_income * 100) / 100;
    }
    return v;
  }, [newLimit, inputMode, summary]);

  // Validación en vivo
  useEffect(() => {
    if (!showAddModal || limitAmount <= 0) { setModalError(''); return; }
    if (limitAmount > maxAllowedForForm) {
      const excess = limitAmount - maxAllowedForForm;
      setModalError(`${t.presupuesto.excede_ingreso} ${formatCurrency(excess)}`);
    } else {
      setModalError('');
    }
  }, [limitAmount, maxAllowedForForm, showAddModal]);

  const handleSaveCategory = async () => {
    if (!newLimit || limitAmount <= 0) {
      setModalError(t.presupuesto.limite_mensual);
      return;
    }
    if (limitAmount > maxAllowedForForm) return; // bloqueado por validación
    try {
      setSaving(true);
      if (editItem) {
        await apiRequest(`/api/budget/categories/${editItem.id}`, {
          method: 'PUT', body: JSON.stringify({ limit: limitAmount }),
        }, token);
      } else {
        const cat = CATEGORIES.find((c) => c.id === newCatId)!;
        await apiRequest('/api/budget/categories', {
          method: 'POST',
          body: JSON.stringify({ category_id: newCatId, name: cat.name, emoji: cat.emoji, color: cat.color, limit: limitAmount, month, year }),
        }, token);
      }
      setShowAddModal(false); setEditItem(null);
      fetchBudget();
    } catch (e: any) {
      setModalError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (cat: BudgetCategory) => {
    Alert.alert(t.presupuesto.eliminar_titulo, `${t.presupuesto.eliminar_pregunta} (${cat.name})`, [
      { text: t.general.cancelar, style: 'cancel' },
      {
        text: t.general.eliminar, style: 'destructive', onPress: async () => {
          await apiRequest(`/api/budget/categories/${cat.id}`, { method: 'DELETE' }, token);
          fetchBudget();
        }
      },
    ]);
  };

  const handleRecalculate = () => {
    Alert.alert(t.presupuesto.recalcular_titulo, t.presupuesto.recalcular_msg, [
      { text: t.general.cancelar, style: 'cancel' },
      {
        text: t.presupuesto.recalcular, onPress: async () => {
          try {
            await apiRequest('/api/budget/recalculate', {
              method: 'POST', body: JSON.stringify({ month, year }),
            }, token);
            Alert.alert('✓', t.presupuesto.recalculado_ok);
            fetchBudget();
          } catch (e: any) { Alert.alert(t.general.error, e.message); }
        }
      },
    ]);
  };

  const openEdit = (cat: BudgetCategory) => {
    setEditItem(cat);
    setNewLimit(String(cat.limit));
    setInputMode('amount');
    setShowAddModal(true);
  };

  const availCats = CATEGORIES.filter((c) => !categories.find((b) => b.category_id === c.id));

  const noIncome = summary !== null && summary.monthly_income <= 0;
  const summaryColor = summary?.is_exceeded ? theme.negative : (summary && summary.budgeted_percentage >= 90 ? theme.amber : theme.positive);

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <ScrollView
        testID="budget-scroll"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchBudget(); }} tintColor={theme.accent} />}
        contentContainerStyle={{ paddingBottom: 100, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}
      >
        <View style={s.headerRow}>
          <Text style={s.headerTitle}>{t.presupuesto.titulo}</Text>
          <Text style={s.headerSub}>{getMonthNameLong(month)} {year}</Text>
        </View>

        {/* Resumen Ingreso vs Presupuestado vs Disponible */}
        {summary && (
          <View style={s.summaryCard}>
            <View style={s.summaryGrid}>
              <View style={s.summaryItem}>
                <Text style={s.summaryItemLabel}>{t.presupuesto.ingreso_mensual}</Text>
                <Text style={s.summaryItemValue}>{formatCurrency(summary.monthly_income)}</Text>
              </View>
              <View style={s.summaryDivider} />
              <View style={s.summaryItem}>
                <Text style={s.summaryItemLabel}>{t.presupuesto.presupuestado}</Text>
                <Text style={[s.summaryItemValue, { color: summaryColor }]}>{formatCurrency(summary.total_budgeted)}</Text>
              </View>
              <View style={s.summaryDivider} />
              <View style={s.summaryItem}>
                <Text style={s.summaryItemLabel}>{t.presupuesto.disponible}</Text>
                <Text style={[s.summaryItemValue, { color: theme.accent }]}>{formatCurrency(summary.available)}</Text>
              </View>
            </View>

            {/* Barra: cuánto del ingreso está presupuestado */}
            <View style={s.summaryBarTrack}>
              <View style={[s.summaryBarFill, { width: `${Math.min(summary.budgeted_percentage, 100)}%`, backgroundColor: summaryColor }]} />
              {summary.is_exceeded && (
                <View style={s.summaryBarOverflow} />
              )}
            </View>

            <View style={s.summaryFooter}>
              <Text style={[s.summaryFooterText, { color: summaryColor }]}>
                {summary.budgeted_percentage.toFixed(1)}% {t.presupuesto.del_ingreso}
              </Text>
              {summary.is_exceeded && (
                <TouchableOpacity testID="recalculate-btn" onPress={handleRecalculate} style={s.recalculateBtn}>
                  <Ionicons name="refresh" size={14} color={theme.accent} />
                  <Text style={s.recalculateBtnText}>{t.presupuesto.recalcular}</Text>
                </TouchableOpacity>
              )}
            </View>

            {summary.is_exceeded && (
              <View style={s.warningBanner}>
                <Ionicons name="warning" size={16} color={theme.negative} />
                <Text style={s.warningText}>{t.presupuesto.presupuesto_total_excede}</Text>
              </View>
            )}
          </View>
        )}

        {noIncome && (
          <View style={s.warningBanner}>
            <Ionicons name="information-circle" size={16} color={theme.amber} />
            <Text style={[s.warningText, { color: theme.amber }]}>{t.presupuesto.ingresa_ingreso}</Text>
          </View>
        )}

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
            const isExceeded = cat.spent > cat.limit;
            const remainingDisplay = isExceeded ? cat.spent - cat.limit : cat.remaining;
            return (
              <View key={cat.id} testID={`budget-cat-${cat.id}`} style={s.catCard}>
                <View style={s.catHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <View style={[s.catEmoji, { backgroundColor: catInfo.color + '33' }]}>
                      <Text style={{ fontSize: 20 }}>{catInfo.emoji}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.catName}>{catInfo.name}</Text>
                      <Text style={s.catSub}>
                        {formatCurrency(cat.spent)} / {formatCurrency(cat.limit)} · {cat.income_percentage.toFixed(1)}% {t.presupuesto.del_ingreso}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity testID={`edit-cat-${cat.id}`} onPress={() => openEdit(cat)} style={s.iconBtn} hitSlop={6}>
                      <Ionicons name="pencil-outline" size={16} color={theme.text2} />
                    </TouchableOpacity>
                    <TouchableOpacity testID={`delete-cat-${cat.id}`} onPress={() => handleDelete(cat)} style={s.iconBtn} hitSlop={6}>
                      <Ionicons name="trash-outline" size={16} color={theme.negative} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={s.barTrack}>
                  <View style={[s.barFill, { width: `${Math.min(cat.percentage, 100)}%`, backgroundColor: getBarColor(cat.percentage) }]} />
                </View>

                {/* Cuánto queda disponible — lo más prominente */}
                <View style={s.catFooter}>
                  <Text style={[s.catPct, { color: getBarColor(cat.percentage) }]}>{cat.percentage.toFixed(0)}{t.presupuesto.usado}</Text>
                  <View style={[s.remainingBadge, { backgroundColor: isExceeded ? theme.negative + '22' : theme.positive + '22' }]}>
                    <Text style={[s.remainingBadgeText, { color: isExceeded ? theme.negative : theme.positive }]}>
                      {isExceeded
                        ? `${t.presupuesto.ya_excediste} ${formatCurrency(remainingDisplay)}`
                        : `${t.presupuesto.te_quedan} ${formatCurrency(remainingDisplay)}`
                      }
                    </Text>
                  </View>
                </View>
              </View>
            );
          })
        )}

        <TouchableOpacity
          testID="add-budget-btn"
          style={[s.addBtn, noIncome && { opacity: 0.5 }]}
          onPress={() => { setEditItem(null); setShowAddModal(true); }}
          disabled={noIncome}
        >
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
                <Text style={s.sheetTitle}>
                  {editItem ? `${t.presupuesto.editar} ${editItem.name}` : t.presupuesto.nueva_categoria}
                </Text>

                {/* Banner de disponible */}
                {summary && (
                  <View style={[s.disponibleBanner, { backgroundColor: maxAllowedForForm > 0 ? theme.accentSoft : theme.negative + '22' }]}>
                    <Text style={s.disponibleLabel}>{t.presupuesto.disponible_para}</Text>
                    <Text style={[s.disponibleAmount, { color: maxAllowedForForm > 0 ? theme.accent : theme.negative }]}>
                      {formatCurrency(maxAllowedForForm)}
                    </Text>
                  </View>
                )}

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

                {/* Toggle modo: monto / porcentaje */}
                <View style={s.modeToggle}>
                  <TouchableOpacity
                    testID="mode-amount-btn"
                    style={[s.modeBtn, inputMode === 'amount' && s.modeBtnActive]}
                    onPress={() => { setInputMode('amount'); setNewLimit(''); }}
                  >
                    <Text style={[s.modeBtnText, inputMode === 'amount' && { color: theme.fabText }]}>$ {t.presupuesto.monto}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="mode-percent-btn"
                    style={[s.modeBtn, inputMode === 'percent' && s.modeBtnActive]}
                    onPress={() => { setInputMode('percent'); setNewLimit(''); }}
                  >
                    <Text style={[s.modeBtnText, inputMode === 'percent' && { color: theme.fabText }]}>% {t.presupuesto.porcentaje}</Text>
                  </TouchableOpacity>
                </View>

                <Text style={s.sheetLabel}>
                  {inputMode === 'amount' ? t.presupuesto.limite_mensual : `${t.presupuesto.porcentaje} (%)`}
                </Text>
                <View style={s.inputContainer}>
                  <TextInput
                    testID="budget-limit-input"
                    style={[s.sheetInput, modalError && s.sheetInputError]}
                    placeholder={inputMode === 'amount' ? '0.00' : '20'}
                    placeholderTextColor={theme.text2}
                    value={newLimit}
                    onChangeText={setNewLimit}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                  />
                  <Text style={s.inputSuffix}>{inputMode === 'amount' ? 'USD' : '%'}</Text>
                </View>

                {/* Conversión en vivo */}
                {limitAmount > 0 && summary && (
                  <Text style={s.conversionHint}>
                    {inputMode === 'amount'
                      ? `≈ ${((limitAmount / summary.monthly_income) * 100).toFixed(1)}% ${t.presupuesto.del_ingreso}`
                      : `= ${formatCurrency(limitAmount)}`}
                  </Text>
                )}

                {/* Mensaje de error */}
                {modalError ? (
                  <View style={s.errorBox}>
                    <Ionicons name="alert-circle" size={16} color={theme.negative} />
                    <Text style={s.errorText}>{modalError}</Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  testID="save-budget-btn"
                  style={[s.saveBtn, (saving || !!modalError || limitAmount <= 0) && { opacity: 0.5 }]}
                  onPress={handleSaveCategory}
                  disabled={saving || !!modalError || limitAmount <= 0}
                >
                  {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>{t.general.guardar}</Text>}
                </TouchableOpacity>
                <View style={{ height: spacing.lg }} />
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
    headerRow: { paddingHorizontal: spacing.horizontal, paddingTop: spacing.lg, paddingBottom: spacing.md },
    headerTitle: { fontSize: fontSize.xl + 2, fontWeight: '800', color: theme.text },
    headerSub: { fontSize: fontSize.sm, color: theme.text2, marginTop: 2, textTransform: 'capitalize' },

    summaryCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, backgroundColor: theme.card, borderRadius: 20, padding: spacing.md + 4, borderWidth: 1, borderColor: theme.border },
    summaryGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.md },
    summaryItem: { flex: 1, alignItems: 'center' },
    summaryDivider: { width: 1, backgroundColor: theme.border },
    summaryItemLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4, textAlign: 'center' },
    summaryItemValue: { fontSize: fontSize.lg, fontWeight: '800', color: theme.text },
    summaryBarTrack: { height: 10, backgroundColor: theme.border, borderRadius: 5, overflow: 'hidden', marginBottom: spacing.sm, position: 'relative' },
    summaryBarFill: { height: '100%', borderRadius: 5 },
    summaryBarOverflow: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, backgroundColor: theme.negative, borderTopRightRadius: 5, borderBottomRightRadius: 5 },
    summaryFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryFooterText: { fontSize: fontSize.sm, fontWeight: '700' },
    recalculateBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 6, backgroundColor: theme.accentSoft, borderRadius: 999 },
    recalculateBtnText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.accent },
    warningBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: spacing.horizontal, marginTop: spacing.sm, padding: spacing.sm + 4, backgroundColor: theme.negative + '15', borderRadius: 10, borderWidth: 1, borderColor: theme.negative + '40' },
    warningText: { flex: 1, fontSize: fontSize.xs, color: theme.negative, fontWeight: '600' },

    catCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.sm + 4, backgroundColor: theme.card, borderRadius: 16, padding: spacing.md, borderWidth: 1, borderColor: theme.border },
    catHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm + 4 },
    catEmoji: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    catName: { fontSize: fontSize.md, fontWeight: '700', color: theme.text },
    catSub: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    iconBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center' },
    barTrack: { height: 8, backgroundColor: theme.border, borderRadius: 4, overflow: 'hidden', marginBottom: spacing.sm },
    barFill: { height: '100%', borderRadius: 4 },
    catFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    catPct: { fontSize: fontSize.xs, fontWeight: '700' },
    remainingBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    remainingBadgeText: { fontSize: fontSize.xs, fontWeight: '700' },

    emptyBox: { alignItems: 'center', paddingVertical: spacing.xl + spacing.sm },
    emptyTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: spacing.sm },
    emptyText: { fontSize: fontSize.sm, color: theme.text2 },
    addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: spacing.horizontal, marginTop: spacing.sm, padding: spacing.md, borderRadius: 12, borderWidth: 2, borderColor: theme.accent, borderStyle: 'dashed', gap: spacing.sm, minHeight: touchTarget },
    addBtnText: { fontSize: fontSize.md, fontWeight: '600', color: theme.accent },

    // Modal
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.overlay },
    sheetWrap: { width: '100%', alignItems: 'center' },
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: Platform.OS === 'ios' ? 28 : spacing.md, width: '100%', maxWidth: maxContentWidth, maxHeight: '92%', shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 12 },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md + 4 },
    sheetTitle: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text, marginBottom: spacing.md },
    disponibleBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md, borderRadius: 12, marginBottom: spacing.md + 4 },
    disponibleLabel: { fontSize: fontSize.sm, color: theme.text2, fontWeight: '600' },
    disponibleAmount: { fontSize: fontSize.xl, fontWeight: '800' },
    sheetLabel: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    modeToggle: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: theme.inputBg, borderRadius: 12, marginBottom: spacing.md },
    modeBtn: { flex: 1, paddingVertical: spacing.sm + 2, alignItems: 'center', borderRadius: 10 },
    modeBtnActive: { backgroundColor: theme.accent },
    modeBtnText: { fontSize: fontSize.sm, fontWeight: '700', color: theme.text },
    inputContainer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    sheetInput: { flex: 1, backgroundColor: theme.inputBg, borderRadius: 12, padding: spacing.md, fontSize: fontSize.lg, color: theme.text, borderWidth: 1, borderColor: theme.border, minHeight: touchTarget },
    sheetInputError: { borderColor: theme.negative, borderWidth: 2 },
    inputSuffix: { fontSize: fontSize.md, fontWeight: '700', color: theme.text2 },
    conversionHint: { fontSize: fontSize.xs, color: theme.text2, marginTop: spacing.sm, textAlign: 'right' },
    errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: spacing.sm + 4, marginTop: spacing.md, backgroundColor: theme.negative + '15', borderRadius: 10, borderWidth: 1, borderColor: theme.negative + '40' },
    errorText: { flex: 1, fontSize: fontSize.xs, color: theme.negative, fontWeight: '600' },
    catChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.sm, borderRadius: 99, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, minHeight: touchTarget },
    catChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catChipText: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: spacing.md },
    saveBtnText: { fontSize: fontSize.md + 1, fontWeight: '700', color: theme.fabText },
  });
