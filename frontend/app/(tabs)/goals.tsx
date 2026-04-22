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
import { apiRequest, formatCurrency, getMonthsRemaining } from '../../utils/api';
import { GOAL_COLORS } from '../../constants/categories';

interface Goal {
  id: string; name: string; target_amount: number; current_amount: number;
  target_date: string; priority: number; progress: number; note?: string;
}

const PRIORITY_LABELS = ['', 'High 🔴', 'Medium 🟡', 'Low 🟢'];

export default function GoalsScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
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
      Alert.alert('Error', 'Please fill in name and valid amount'); return;
    }
    try {
      setSaving(true);
      await apiRequest('/api/goals', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), target_amount: parseFloat(targetAmount), target_date: targetDate || defaultDate(), priority }),
      }, token);
      setShowAddModal(false); fetchGoals();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleContribute = async () => {
    if (!contributeAmount || parseFloat(contributeAmount) <= 0) { Alert.alert('Error', 'Enter valid amount'); return; }
    if (!selectedGoal) return;
    try {
      setSaving(true);
      await apiRequest(`/api/goals/${selectedGoal.id}/contribute`, {
        method: 'POST', body: JSON.stringify({ amount: parseFloat(contributeAmount) }),
      }, token);
      setShowContributeModal(false); setContributeAmount(''); fetchGoals();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = (goal: Goal) => {
    Alert.alert('Delete Goal', `Delete "${goal.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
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
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        <View style={s.headerRow}>
          <Text style={s.headerTitle}>Financial Goals</Text>
          <TouchableOpacity testID="add-goal-btn" style={s.addBtn} onPress={openAdd}>
            <Ionicons name="add" size={20} color={theme.fabText} />
          </TouchableOpacity>
        </View>

        {/* Summary */}
        {goals.length > 0 && (
          <View style={s.summaryCard}>
            <View style={s.sumRow}>
              <View style={s.sumItem}>
                <Text style={s.sumLabel}>Total Needed</Text>
                <Text style={s.sumValue}>{formatCurrency(totalNeeded)}</Text>
              </View>
              <View style={s.sumDivider} />
              <View style={s.sumItem}>
                <Text style={s.sumLabel}>Monthly Needed</Text>
                <Text style={[s.sumValue, { color: theme.accent }]}>{formatCurrency(totalMonthly)}</Text>
              </View>
              <View style={s.sumDivider} />
              <View style={s.sumItem}>
                <Text style={s.sumLabel}>Active Goals</Text>
                <Text style={s.sumValue}>{goals.length}</Text>
              </View>
            </View>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: 24 }} />
        ) : goals.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={{ fontSize: 56, marginBottom: 16 }}>🎯</Text>
            <Text style={s.emptyTitle}>No goals yet</Text>
            <Text style={s.emptyText}>Set a financial goal and start saving</Text>
            <TouchableOpacity testID="empty-add-goal-btn" style={s.emptyBtn} onPress={openAdd}>
              <Text style={s.emptyBtnText}>Create First Goal</Text>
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
                {/* Top section with color */}
                <View style={[s.goalTop, { backgroundColor: accentColor }]}>
                  <View style={s.goalTopContent}>
                    <View>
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
                    <Text style={s.targetAmt}>of {formatCurrency(goal.target_amount)}</Text>
                  </View>
                </View>

                {/* Bottom section */}
                <View style={s.goalBottom}>
                  <View style={s.goalInfoRow}>
                    <View style={s.goalInfo}>
                      <Text style={s.infoLabel}>🗓 Target</Text>
                      <Text style={s.infoValue}>{goal.target_date}</Text>
                    </View>
                    <View style={s.goalInfo}>
                      <Text style={s.infoLabel}>📅 Monthly</Text>
                      <Text style={s.infoValue}>{formatCurrency(monthlyNeeded)}</Text>
                    </View>
                    <View style={s.goalInfo}>
                      <Text style={s.infoLabel}>⏱ Months left</Text>
                      <Text style={s.infoValue}>{months}</Text>
                    </View>
                  </View>
                  {!isCompleted && (
                    <TouchableOpacity
                      testID={`contribute-btn-${goal.id}`}
                      style={[s.contributeBtn, { borderColor: accentColor }]}
                      onPress={() => { setSelectedGoal(goal); setContributeAmount(''); setShowContributeModal(true); }}
                    >
                      <Text style={[s.contributeBtnText, { color: accentColor }]}>+ Add Funds</Text>
                    </TouchableOpacity>
                  )}
                  {isCompleted && (
                    <View style={s.completedBadge}>
                      <Text style={s.completedText}>✅ Goal Completed!</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Add Goal Modal */}
      <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
        <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={() => setShowAddModal(false)} />
        <ScrollView style={s.sheet} keyboardShouldPersistTaps="handled">
          <View style={s.handle} />
          <Text style={s.sheetTitle}>New Goal</Text>
          {[
            { testID: 'goal-name-input', label: 'Goal Name', value: name, set: setName, placeholder: 'e.g. Emergency Fund', numeric: false },
            { testID: 'goal-amount-input', label: 'Target Amount ($)', value: targetAmount, set: setTargetAmount, placeholder: '10,000', numeric: true },
            { testID: 'goal-date-input', label: 'Target Date (YYYY-MM-DD)', value: targetDate, set: setTargetDate, placeholder: '2025-12-31', numeric: false },
          ].map((f) => (
            <View key={f.label} style={{ marginBottom: 16 }}>
              <Text style={s.sheetLabel}>{f.label}</Text>
              <TextInput
                testID={f.testID}
                style={s.sheetInput}
                placeholder={f.placeholder}
                placeholderTextColor={theme.text2}
                value={f.value}
                onChangeText={f.set}
                keyboardType={f.numeric ? 'decimal-pad' : 'default'}
              />
            </View>
          ))}
          <Text style={s.sheetLabel}>Priority</Text>
          <View style={s.priorityRow}>
            {[1, 2, 3].map((p) => (
              <TouchableOpacity key={p} testID={`priority-${p}`} style={[s.priBtn, priority === p && s.priBtnActive]} onPress={() => setPriority(p)}>
                <Text style={[s.priText, priority === p && { color: theme.fabText }]}>{PRIORITY_LABELS[p]}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity testID="save-goal-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleSave} disabled={saving}>
            {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>Create Goal</Text>}
          </TouchableOpacity>
          <View style={{ height: 40 }} />
        </ScrollView>
      </Modal>

      {/* Contribute Modal */}
      <Modal visible={showContributeModal} transparent animationType="slide" onRequestClose={() => setShowContributeModal(false)}>
        <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={() => setShowContributeModal(false)} />
        <View style={s.sheet}>
          <View style={s.handle} />
          <Text style={s.sheetTitle}>Add Funds to "{selectedGoal?.name}"</Text>
          <Text style={s.sheetLabel}>Amount ($)</Text>
          <TextInput
            testID="contribute-amount-input"
            style={s.sheetInput}
            placeholder="0.00"
            placeholderTextColor={theme.text2}
            value={contributeAmount}
            onChangeText={setContributeAmount}
            keyboardType="decimal-pad"
            autoFocus
          />
          <TouchableOpacity testID="confirm-contribute-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleContribute} disabled={saving}>
            {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>Add Funds</Text>}
          </TouchableOpacity>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 20, paddingBottom: 16 },
    headerTitle: { fontSize: 22, fontWeight: '800', color: theme.text },
    addBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center' },
    summaryCard: { marginHorizontal: 24, marginBottom: 20, backgroundColor: theme.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: theme.border },
    sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
    sumItem: { flex: 1, alignItems: 'center' },
    sumDivider: { width: 1, backgroundColor: theme.border },
    sumLabel: { fontSize: 12, color: theme.text2, marginBottom: 4 },
    sumValue: { fontSize: 16, fontWeight: '800', color: theme.text },
    goalCard: { marginHorizontal: 24, marginBottom: 16, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: theme.border },
    goalTop: { padding: 20 },
    goalTopContent: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
    priorityTag: { fontSize: 12, color: '#fff', opacity: 0.9, marginBottom: 4 },
    goalName: { fontSize: 20, fontWeight: '800', color: '#fff' },
    goalPct: { fontSize: 24, fontWeight: '800', color: '#fff' },
    progressBar: { height: 6, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 3, overflow: 'hidden', marginBottom: 12 },
    progressFill: { height: '100%', borderRadius: 3 },
    amountsRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    currentAmt: { fontSize: 22, fontWeight: '800', color: '#fff' },
    targetAmt: { fontSize: 14, color: 'rgba(255,255,255,0.8)' },
    goalBottom: { backgroundColor: theme.card, padding: 16 },
    goalInfoRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
    goalInfo: { flex: 1, alignItems: 'center' },
    infoLabel: { fontSize: 11, color: theme.text2, marginBottom: 4 },
    infoValue: { fontSize: 13, fontWeight: '700', color: theme.text },
    contributeBtn: { borderRadius: 10, borderWidth: 2, paddingVertical: 12, alignItems: 'center' },
    contributeBtnText: { fontSize: 15, fontWeight: '700' },
    completedBadge: { backgroundColor: theme.positive + '22', borderRadius: 10, padding: 12, alignItems: 'center' },
    completedText: { color: theme.positive, fontWeight: '700', fontSize: 15 },
    emptyBox: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 },
    emptyTitle: { fontSize: 20, fontWeight: '700', color: theme.text, marginBottom: 8 },
    emptyText: { fontSize: 14, color: theme.text2, textAlign: 'center', marginBottom: 24 },
    emptyBtn: { backgroundColor: theme.accent, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 14 },
    emptyBtnText: { fontSize: 15, fontWeight: '700', color: theme.fabText },
    overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.overlay },
    sheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
    sheetTitle: { fontSize: 20, fontWeight: '700', color: theme.text, marginBottom: 20 },
    sheetLabel: { fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 8 },
    sheetInput: { backgroundColor: theme.inputBg, borderRadius: 12, padding: 16, fontSize: 16, color: theme.text, borderWidth: 1, borderColor: theme.border, marginBottom: 4 },
    priorityRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
    priBtn: { flex: 1, padding: 10, borderRadius: 10, borderWidth: 2, borderColor: theme.border, alignItems: 'center' },
    priBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    priText: { fontSize: 12, fontWeight: '700', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
    saveBtnText: { fontSize: 16, fontWeight: '700', color: theme.fabText },
  });
