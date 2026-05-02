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
import { apiRequest, formatCurrency, getMonthsRemaining } from '../../utils/api';
import { GOAL_COLORS } from '../../constants/categories';
import { useTranslation } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';

interface Goal {
  id: string; name: string; target_amount: number; current_amount: number;
  target_date: string; priority: number; progress: number; note?: string;
}

export default function GoalsScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { t } = useTranslation();
  const PRIORITY_LABELS = ['', t.metas.alta, t.metas.media, t.metas.baja];
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showContributeModal, setShowContributeModal] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [priority, setPriority] = useState(1);
  const [contributeAmount, setContributeAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchGoals = async () => {
    try {
      const data = await apiRequest('/api/goals', {}, token);
      setGoals(data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { fetchGoals(); }, []));

  const defaultDate = () => {
    const d = new Date(); d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  };

  const openAdd = () => {
    setName(''); setTargetAmount(''); setTargetDate(defaultDate()); setPriority(1);
    setSelectedGoal(null); setShowAddModal(true);
  };

  const handleSave = async () => {
    if (!name.trim() || !targetAmount || parseFloat(targetAmount) <= 0) {
      Alert.alert(t.general.error, t.auth.campos_requeridos); return;
    }
    try {
      setSaving(true);
      await apiRequest('/api/goals', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), target_amount: parseFloat(targetAmount), target_date: targetDate || defaultDate(), priority }),
      }, token);
      setShowAddModal(false); fetchGoals();
    } catch (e: any) { Alert.alert(t.general.error, e.message); }
    finally { setSaving(false); }
  };

  const handleContribute = async () => {
    if (!contributeAmount || parseFloat(contributeAmount) <= 0) { Alert.alert(t.general.error, t.metas.monto_fondos); return; }
    if (!selectedGoal) return;
    try {
      setSaving(true);
      await apiRequest(`/api/goals/${selectedGoal.id}/contribute`, {
        method: 'POST', body: JSON.stringify({ amount: parseFloat(contributeAmount) }),
      }, token);
      setShowContributeModal(false); setContributeAmount(''); fetchGoals();
    } catch (e: any) { Alert.alert(t.general.error, e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = (goal: Goal) => {
    Alert.alert(t.metas.eliminar_titulo, `${t.metas.eliminar_pregunta} "${goal.name}"`, [
      { text: t.general.cancelar, style: 'cancel' },
      { text: t.general.eliminar, style: 'destructive', onPress: async () => {
        await apiRequest(`/api/goals/${goal.id}`, { method: 'DELETE' }, token);
        fetchGoals();
      }},
    ]);
  };

  const totalNeeded = goals.reduce((s, g) => s + Math.max(g.target_amount - g.current_amount, 0), 0);
  const totalMonthly = goals.reduce((g, goal) => {
    const months = getMonthsRemaining(goal.target_date);
    const remaining = Math.max(goal.target_amount - goal.current_amount, 0);
    return g + (remaining / months);
  }, 0);

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <ScrollView
        testID="goals-scroll"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchGoals(); }} tintColor={theme.accent} />}
        contentContainerStyle={{ paddingBottom: 100, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}
      >
        <View style={s.headerRow}>
          <Text style={s.headerTitle}>{t.metas.titulo}</Text>
          <TouchableOpacity testID="add-goal-btn" style={s.addBtn} onPress={openAdd}>
            <Ionicons name="add" size={20} color={theme.fabText} />
          </TouchableOpacity>
        </View>

        {/* Summary */}
        {goals.length > 0 && (
          <View style={s.summaryCard}>
            <View style={s.sumRow}>
              <View style={s.sumItem}>
                <Text style={s.sumLabel}>{t.metas.total_requerido}</Text>
                <Text style={s.sumValue}>{formatCurrency(totalNeeded)}</Text>
              </View>
              <View style={s.sumDivider} />
              <View style={s.sumItem}>
                <Text style={s.sumLabel}>{t.metas.mensual_requerido}</Text>
                <Text style={[s.sumValue, { color: theme.accent }]}>{formatCurrency(totalMonthly)}</Text>
              </View>
              <View style={s.sumDivider} />
              <View style={s.sumItem}>
                <Text style={s.sumLabel}>{t.metas.metas_activas}</Text>
                <Text style={s.sumValue}>{goals.length}</Text>
              </View>
            </View>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: spacing.lg }} />
        ) : goals.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={{ fontSize: 56, marginBottom: 16 }}>🎯</Text>
            <Text style={s.emptyTitle}>{t.metas.sin_metas}</Text>
            <Text style={s.emptyText}>{t.metas.sin_metas_desc}</Text>
            <TouchableOpacity testID="empty-add-goal-btn" style={s.emptyBtn} onPress={openAdd}>
              <Text style={s.emptyBtnText}>{t.metas.primera_meta}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          goals.map((goal, i) => {
            const colorIdx = i % GOAL_COLORS.length;
            const accentColor = GOAL_COLORS[colorIdx];
            const months = getMonthsRemaining(goal.target_date);
            const remaining = Math.max(goal.target_amount - goal.current_amount, 0);
            const monthlyNeeded = remaining / months;
            const isCompleted = goal.progress >= 100;
            return (
              <TouchableOpacity
                key={goal.id}
                testID={`goal-card-${goal.id}`}
                style={s.goalCard}
                onLongPress={() => handleDelete(goal)}
              >
                <View style={[s.goalTop, { backgroundColor: accentColor }]}>
                  <View style={s.goalTopContent}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.priorityTag}>{PRIORITY_LABELS[goal.priority]}</Text>
                      <Text style={s.goalName}>{goal.name}</Text>
                    </View>
                    <Text style={s.goalPct}>{goal.progress.toFixed(0)}%</Text>
                  </View>
                  <View style={s.progressBar}>
                    <View style={[s.progressFill, { width: `${Math.min(goal.progress, 100)}%`, backgroundColor: '#fff' }]} />
                  </View>
                  <View style={s.amountsRow}>
                    <Text style={s.currentAmt}>{formatCurrency(goal.current_amount)}</Text>
                    <Text style={s.targetAmt}>de {formatCurrency(goal.target_amount)}</Text>
                  </View>
                </View>

                <View style={s.goalBottom}>
                  <View style={s.goalInfoRow}>
                    <View style={s.goalInfo}>
                      <Text style={s.infoLabel}>{t.metas.objetivo}</Text>
                      <Text style={s.infoValue}>{goal.target_date}</Text>
                    </View>
                    <View style={s.goalInfo}>
                      <Text style={s.infoLabel}>{t.metas.mensual}</Text>
                      <Text style={s.infoValue}>{formatCurrency(monthlyNeeded)}</Text>
                    </View>
                    <View style={s.goalInfo}>
                      <Text style={s.infoLabel}>{t.metas.meses}</Text>
                      <Text style={s.infoValue}>{months}</Text>
                    </View>
                  </View>
                  {!isCompleted && (
                    <TouchableOpacity
                      testID={`contribute-btn-${goal.id}`}
                      style={[s.contributeBtn, { borderColor: accentColor }]}
                      onPress={() => { setSelectedGoal(goal); setContributeAmount(''); setShowContributeModal(true); }}
                    >
                      <Text style={[s.contributeBtnText, { color: accentColor }]}>{t.metas.agregar_fondos}</Text>
                    </TouchableOpacity>
                  )}
                  {isCompleted && (
                    <View style={s.completedBadge}>
                      <Text style={s.completedText}>{t.metas.meta_completada}</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Add Goal Modal */}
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
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                {...(Platform.OS === 'ios' ? { automaticallyAdjustKeyboardInsets: true } : {})}
              >
                <Text style={s.sheetTitle}>{t.metas.nueva_meta}</Text>
                {[
                  { testID: 'goal-name-input', label: t.metas.nombre_meta, value: name, set: setName, placeholder: 'ej. Fondo de emergencia', numeric: false },
                  { testID: 'goal-amount-input', label: t.metas.monto_objetivo, value: targetAmount, set: setTargetAmount, placeholder: '10,000', numeric: true },
                  { testID: 'goal-date-input', label: t.metas.fecha_objetivo, value: targetDate, set: setTargetDate, placeholder: '2025-12-31', numeric: false },
                ].map((f) => (
                  <View key={f.label} style={{ marginBottom: spacing.md }}>
                    <Text style={s.sheetLabel}>{f.label}</Text>
                    <TextInput
                      testID={f.testID}
                      style={s.sheetInput}
                      placeholder={f.placeholder}
                      placeholderTextColor={theme.text2}
                      value={f.value}
                      onChangeText={f.set}
                      keyboardType={f.numeric ? 'decimal-pad' : 'default'}
                      returnKeyType="next"
                    />
                  </View>
                ))}
                <Text style={s.sheetLabel}>{t.metas.prioridad}</Text>
                <View style={s.priorityRow}>
                  {[1, 2, 3].map((p) => (
                    <TouchableOpacity key={p} testID={`priority-${p}`} style={[s.priBtn, priority === p && s.priBtnActive]} onPress={() => setPriority(p)}>
                      <Text style={[s.priText, priority === p && { color: theme.fabText }]}>{PRIORITY_LABELS[p]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity testID="save-goal-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleSave} disabled={saving}>
                  {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>{t.metas.crear_meta}</Text>}
                </TouchableOpacity>
                <View style={{ height: spacing.lg }} />
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Contribute Modal */}
      <Modal
        visible={showContributeModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowContributeModal(false)}
        statusBarTranslucent
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.modalRoot}
          keyboardVerticalOffset={0}
        >
          <Pressable style={s.backdrop} onPress={() => setShowContributeModal(false)} />
          <View style={s.sheetWrap}>
            <View style={s.sheet}>
              <View style={s.handle} />
              <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                {...(Platform.OS === 'ios' ? { automaticallyAdjustKeyboardInsets: true } : {})}
              >
                <Text style={s.sheetTitle}>{t.metas.agregar_fondos}: "{selectedGoal?.name}"</Text>
                <Text style={s.sheetLabel}>{t.metas.monto_fondos}</Text>
                <TextInput
                  testID="contribute-amount-input"
                  style={s.sheetInput}
                  placeholder="0.00"
                  placeholderTextColor={theme.text2}
                  value={contributeAmount}
                  onChangeText={setContributeAmount}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  autoFocus
                />
                <TouchableOpacity testID="confirm-contribute-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleContribute} disabled={saving}>
                  {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>{t.metas.confirmar}</Text>}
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
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.horizontal, paddingTop: spacing.lg, paddingBottom: spacing.md },
    headerTitle: { fontSize: fontSize.xl + 2, fontWeight: '800', color: theme.text },
    addBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center' },
    summaryCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md + 4, backgroundColor: theme.card, borderRadius: 20, padding: spacing.md + 4, borderWidth: 1, borderColor: theme.border },
    sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
    sumItem: { flex: 1, alignItems: 'center' },
    sumDivider: { width: 1, backgroundColor: theme.border },
    sumLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4, textAlign: 'center' },
    sumValue: { fontSize: fontSize.md + 1, fontWeight: '800', color: theme.text },
    goalCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: theme.border },
    goalTop: { padding: spacing.md + 4 },
    goalTopContent: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.sm + 4 },
    priorityTag: { fontSize: fontSize.xs, color: '#fff', opacity: 0.9, marginBottom: 4 },
    goalName: { fontSize: fontSize.xl, fontWeight: '800', color: '#fff' },
    goalPct: { fontSize: fontSize.xxl, fontWeight: '800', color: '#fff' },
    progressBar: { height: 6, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 3, overflow: 'hidden', marginBottom: spacing.sm + 4 },
    progressFill: { height: '100%', borderRadius: 3 },
    amountsRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
    currentAmt: { fontSize: fontSize.xl + 2, fontWeight: '800', color: '#fff' },
    targetAmt: { fontSize: fontSize.sm, color: 'rgba(255,255,255,0.8)' },
    goalBottom: { backgroundColor: theme.card, padding: spacing.md },
    goalInfoRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm + 4 },
    goalInfo: { flex: 1, alignItems: 'center' },
    infoLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4 },
    infoValue: { fontSize: fontSize.sm, fontWeight: '700', color: theme.text },
    contributeBtn: { borderRadius: 10, borderWidth: 2, paddingVertical: spacing.sm + 4, alignItems: 'center', minHeight: touchTarget, justifyContent: 'center' },
    contributeBtnText: { fontSize: fontSize.md, fontWeight: '700' },
    completedBadge: { backgroundColor: theme.positive + '22', borderRadius: 10, padding: spacing.sm + 4, alignItems: 'center' },
    completedText: { color: theme.positive, fontWeight: '700', fontSize: fontSize.md },
    emptyBox: { alignItems: 'center', paddingVertical: spacing.xl + spacing.xl, paddingHorizontal: spacing.horizontal },
    emptyTitle: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text, marginBottom: spacing.sm },
    emptyText: { fontSize: fontSize.sm, color: theme.text2, textAlign: 'center', marginBottom: spacing.lg },
    emptyBtn: { backgroundColor: theme.accent, borderRadius: 12, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: touchTarget, justifyContent: 'center' },
    emptyBtnText: { fontSize: fontSize.md, fontWeight: '700', color: theme.fabText },
    overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.overlay },
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.overlay },
    sheetWrap: { width: '100%', alignItems: 'center' },
    kavSheet: { position: 'absolute', bottom: 0, left: 0, right: 0 },
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: Platform.OS === 'ios' ? 28 : spacing.md, width: '100%', maxWidth: maxContentWidth, maxHeight: '92%', shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 12 },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md + 4 },
    sheetTitle: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text, marginBottom: spacing.md + 4 },
    sheetLabel: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    sheetInput: { backgroundColor: theme.inputBg, borderRadius: 12, padding: spacing.md, fontSize: fontSize.md, color: theme.text, borderWidth: 1, borderColor: theme.border, marginBottom: 4 },
    priorityRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md + 4 },
    priBtn: { flex: 1, padding: spacing.sm + 2, borderRadius: 10, borderWidth: 2, borderColor: theme.border, alignItems: 'center', minHeight: touchTarget, justifyContent: 'center' },
    priBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    priText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm },
    saveBtnText: { fontSize: fontSize.md + 1, fontWeight: '700', color: theme.fabText },
  });
