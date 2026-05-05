import React, { useCallback, useState, useMemo } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Modal, TextInput, Alert, RefreshControl,
  KeyboardAvoidingView, Platform, Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, formatCurrency } from '../utils/api';
import { CATEGORIES, getCategoryById } from '../constants/categories';
import { useTranslation } from '../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../utils/responsive';

interface RecurringPayment {
  id: string; name: string; amount: number; category_id: string;
  frequency: 'monthly' | 'weekly' | 'yearly';
  day_of_month: number; day_of_week: number; month: number;
  alert_days_before: number; note?: string; active: boolean;
}

interface UpcomingItem {
  id: string; name: string; amount: number; category_id: string;
  due_date: string; days_until: number; should_alert: boolean;
}

interface MonthData {
  month: number; year: number;
  total_recurring: number;
  monthly_income: number;
  remaining_after_recurring: number;
  is_critical: boolean;
  by_category: { category_id: string; total: number }[];
  days: { date: string; total: number; payments: { id: string; name: string; amount: number; category_id: string }[] }[];
}

const FREQ_LABEL: Record<string, string> = { monthly: 'Mensual', weekly: 'Semanal', yearly: 'Anual' };

function buildMonthGrid(year: number, month: number) {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const startWeekday = first.getDay(); // 0=domingo
  const days: ({ day: number; date: string } | null)[] = [];
  for (let i = 0; i < startWeekday; i++) days.push(null);
  for (let d = 1; d <= last.getDate(); d++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    days.push({ day: d, date });
  }
  while (days.length % 7 !== 0) days.push(null);
  return days;
}

export default function CalendarScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [monthData, setMonthData] = useState<MonthData | null>(null);
  const [upcoming, setUpcoming] = useState<{ items: UpcomingItem[]; balance_warning: boolean; available_after_pending: number }>({ items: [], balance_warning: false, available_after_pending: 0 });
  const [recurring, setRecurring] = useState<RecurringPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editItem, setEditItem] = useState<RecurringPayment | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('housing');
  const [frequency, setFrequency] = useState<'monthly' | 'weekly' | 'yearly'>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [yearlyMonth, setYearlyMonth] = useState(1);
  const [alertDays, setAlertDays] = useState(2);
  const [saving, setSaving] = useState(false);

  const fetchAll = async () => {
    try {
      const [m, up, rec] = await Promise.all([
        apiRequest(`/api/calendar/month?month=${month}&year=${year}`, {}, token),
        apiRequest('/api/calendar/upcoming?days=30', {}, token),
        apiRequest('/api/calendar/recurring', {}, token),
      ]);
      setMonthData(m);
      setUpcoming(up);
      setRecurring(rec);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { fetchAll(); }, [month, year]));

  const changeMonth = (dir: number) => {
    let m = month + dir, y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setMonth(m); setYear(y); setSelectedDate(null);
  };

  const grid = useMemo(() => buildMonthGrid(year, month), [year, month]);
  const dayMap = useMemo(() => {
    const map: Record<string, { total: number; payments: any[] }> = {};
    monthData?.days.forEach((d) => { map[d.date] = { total: d.total, payments: d.payments }; });
    return map;
  }, [monthData]);

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const selectedPayments = selectedDate ? dayMap[selectedDate]?.payments || [] : [];

  const openAdd = (date?: string) => {
    setEditItem(null); setName(''); setAmount(''); setCategoryId('housing');
    setFrequency('monthly');
    if (date) {
      const d = new Date(date);
      setDayOfMonth(d.getDate());
      setDayOfWeek(d.getDay() === 0 ? 6 : d.getDay() - 1);
      setYearlyMonth(d.getMonth() + 1);
    } else {
      setDayOfMonth(now.getDate()); setDayOfWeek(0); setYearlyMonth(now.getMonth() + 1);
    }
    setAlertDays(2);
    setShowAddModal(true);
  };

  const openEdit = (rp: RecurringPayment) => {
    setEditItem(rp); setName(rp.name); setAmount(String(rp.amount));
    setCategoryId(rp.category_id); setFrequency(rp.frequency);
    setDayOfMonth(rp.day_of_month); setDayOfWeek(rp.day_of_week); setYearlyMonth(rp.month);
    setAlertDays(rp.alert_days_before);
    setShowAddModal(true);
  };

  const handleSave = async () => {
    if (!name.trim() || !amount || parseFloat(amount) <= 0) {
      Alert.alert(t.general.error, t.auth.campos_requeridos); return;
    }
    try {
      setSaving(true);
      const payload: any = {
        name: name.trim(), amount: parseFloat(amount), category_id: categoryId,
        frequency, alert_days_before: alertDays,
      };
      if (frequency === 'monthly' || frequency === 'yearly') payload.day_of_month = dayOfMonth;
      if (frequency === 'weekly') payload.day_of_week = dayOfWeek;
      if (frequency === 'yearly') payload.month = yearlyMonth;
      if (editItem) {
        await apiRequest(`/api/calendar/recurring/${editItem.id}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
      } else {
        await apiRequest('/api/calendar/recurring', { method: 'POST', body: JSON.stringify(payload) }, token);
      }
      setShowAddModal(false);
      fetchAll();
    } catch (e: any) { Alert.alert(t.general.error, e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = (rp: RecurringPayment) => {
    Alert.alert(t.calendario.eliminar_titulo, `${t.calendario.eliminar_pregunta} (${rp.name})`, [
      { text: t.general.cancelar, style: 'cancel' },
      { text: t.general.eliminar, style: 'destructive', onPress: async () => {
        await apiRequest(`/api/calendar/recurring/${rp.id}`, { method: 'DELETE' }, token);
        fetchAll();
      }},
    ]);
  };

  const dueLabel = (item: UpcomingItem) => {
    if (item.days_until === 0) return t.calendario.vence_hoy;
    if (item.days_until === 1) return t.calendario.manana;
    return `En ${item.days_until} días`;
  };

  const s = styles(theme);

  if (loading && !monthData) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}><ActivityIndicator size="large" color={theme.accent} /></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity testID="cal-back-btn" onPress={() => router.back()} style={s.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>{t.calendario.titulo}</Text>
        <TouchableOpacity testID="cal-add-btn" onPress={() => openAdd()} style={[s.iconBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}>
          <Ionicons name="add" size={20} color={theme.fabText} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 60, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchAll(); }} tintColor={theme.accent} />}
      >
        {/* Month navigator */}
        <View style={s.monthNav}>
          <TouchableOpacity testID="cal-prev-month" onPress={() => changeMonth(-1)} style={s.navBtn}>
            <Ionicons name="chevron-back" size={20} color={theme.text} />
          </TouchableOpacity>
          <Text style={s.monthTitle}>{t.calendario.meses[month - 1]} {year}</Text>
          <TouchableOpacity testID="cal-next-month" onPress={() => changeMonth(1)} style={s.navBtn}>
            <Ionicons name="chevron-forward" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

        {/* Resumen de impacto */}
        {monthData && (
          <View style={[s.summaryCard, monthData.is_critical && { borderColor: theme.negative, borderWidth: 2 }]}>
            <View style={s.summaryRow}>
              <View style={s.summaryItem}>
                <Text style={s.summaryLabel}>{t.calendario.total_recurrente}</Text>
                <Text style={s.summaryValue}>{formatCurrency(monthData.total_recurring)}</Text>
              </View>
              <View style={s.summaryDivider} />
              <View style={s.summaryItem}>
                <Text style={s.summaryLabel}>{t.calendario.disponible_pos}</Text>
                <Text style={[s.summaryValue, { color: monthData.is_critical ? theme.negative : theme.positive }]}>
                  {formatCurrency(monthData.remaining_after_recurring)}
                </Text>
              </View>
            </View>
            {monthData.monthly_income > 0 && (
              <View style={s.barTrack}>
                <View style={[s.barFill, {
                  width: `${Math.min((monthData.total_recurring / monthData.monthly_income) * 100, 100)}%`,
                  backgroundColor: monthData.is_critical ? theme.negative : theme.accent,
                }]} />
              </View>
            )}
            {monthData.is_critical && (
              <View style={s.warnBanner}>
                <Ionicons name="warning" size={14} color={theme.negative} />
                <Text style={s.warnText}>{t.calendario.sin_saldo}</Text>
              </View>
            )}
          </View>
        )}

        {/* Calendario */}
        <View style={s.calendarBox}>
          <View style={s.weekHeader}>
            {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'].map((d, i) => (
              <Text key={i} style={s.weekDay}>{d}</Text>
            ))}
          </View>
          <View style={s.grid}>
            {grid.map((cell, i) => {
              if (!cell) return <View key={i} style={s.gridCell} />;
              const data = dayMap[cell.date];
              const hasPayments = !!data && data.payments.length > 0;
              const isToday = cell.date === todayStr;
              const isSelected = selectedDate === cell.date;
              return (
                <TouchableOpacity
                  key={i}
                  testID={`day-${cell.date}`}
                  style={[s.gridCell, hasPayments && s.cellHasPayments, isToday && s.cellToday, isSelected && s.cellSelected]}
                  onPress={() => setSelectedDate(isSelected ? null : cell.date)}
                  activeOpacity={0.7}
                >
                  <Text style={[s.cellDay, isToday && { color: theme.accent, fontWeight: '800' }, isSelected && { color: theme.fabText }]}>{cell.day}</Text>
                  {hasPayments && (
                    <View style={[s.cellDot, { backgroundColor: isSelected ? theme.fabText : theme.accent }]} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Detalle del día seleccionado */}
        {selectedDate && (
          <View style={s.daySection}>
            <View style={s.daySectionHeader}>
              <Text style={s.daySectionTitle}>📅 {selectedDate}</Text>
              <TouchableOpacity testID="add-on-day-btn" onPress={() => openAdd(selectedDate)} style={s.smallAddBtn}>
                <Ionicons name="add" size={14} color={theme.accent} />
                <Text style={s.smallAddText}>{t.calendario.agregar_pago}</Text>
              </TouchableOpacity>
            </View>
            {selectedPayments.length === 0 ? (
              <Text style={s.noPaymentsDay}>Sin pagos</Text>
            ) : (
              selectedPayments.map((p, i) => {
                const cat = getCategoryById(p.category_id);
                return (
                  <View key={i} style={s.dayPayment}>
                    <View style={[s.payIcon, { backgroundColor: cat.color + '33' }]}>
                      <Text style={{ fontSize: 18 }}>{cat.emoji}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.payName}>{p.name}</Text>
                      <Text style={s.payCat}>{cat.name}</Text>
                    </View>
                    <Text style={s.payAmount}>{formatCurrency(p.amount)}</Text>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* Próximos pagos */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{t.calendario.proximos_pagos}</Text>
          {upcoming.balance_warning && (
            <View style={s.warnBanner}>
              <Ionicons name="warning" size={14} color={theme.negative} />
              <Text style={s.warnText}>{t.calendario.sin_saldo}</Text>
            </View>
          )}
          {upcoming.items.length === 0 ? (
            <Text style={s.noPaymentsDay}>{t.calendario.sin_pagos}</Text>
          ) : (
            upcoming.items.slice(0, 8).map((item) => {
              const cat = getCategoryById(item.category_id);
              return (
                <View key={`${item.id}-${item.due_date}`} style={s.upcomingCard}>
                  <View style={[s.payIcon, { backgroundColor: cat.color + '33' }]}>
                    <Text style={{ fontSize: 18 }}>{cat.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.payName}>{item.name}</Text>
                    <Text style={[s.dueText, { color: item.days_until <= 1 ? theme.amber : theme.text2 }]}>
                      {dueLabel(item)} · {item.due_date}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={s.payAmount}>{formatCurrency(item.amount)}</Text>
                    {item.should_alert && (
                      <Text style={s.alertTag}>🔔 {t.calendario.aviso_pre}</Text>
                    )}
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Lista de pagos recurrentes */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{t.calendario.pagos_recurrentes}</Text>
          {recurring.length === 0 ? (
            <View style={s.emptyBox}>
              <Text style={{ fontSize: 40, marginBottom: 8 }}>🗓️</Text>
              <Text style={s.emptyTitle}>{t.calendario.sin_pagos}</Text>
              <Text style={s.emptyText}>{t.calendario.sin_pagos_desc}</Text>
            </View>
          ) : (
            recurring.map((rp) => {
              const cat = getCategoryById(rp.category_id);
              return (
                <TouchableOpacity
                  key={rp.id}
                  testID={`recurring-${rp.id}`}
                  style={[s.recurringCard, !rp.active && { opacity: 0.5 }]}
                  onPress={() => openEdit(rp)}
                  onLongPress={() => handleDelete(rp)}
                >
                  <View style={[s.payIcon, { backgroundColor: cat.color + '33' }]}>
                    <Text style={{ fontSize: 18 }}>{cat.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.payName}>{rp.name}</Text>
                    <Text style={s.payCat}>
                      {FREQ_LABEL[rp.frequency]}
                      {rp.frequency === 'monthly' && ` · día ${rp.day_of_month}`}
                      {rp.frequency === 'weekly' && ` · ${t.calendario.dias_completos[rp.day_of_week]}`}
                      {rp.frequency === 'yearly' && ` · ${t.calendario.meses[rp.month - 1]} ${rp.day_of_month}`}
                    </Text>
                  </View>
                  <Text style={s.payAmount}>{formatCurrency(rp.amount)}</Text>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Modal Add/Edit */}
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
        >
          <Pressable style={s.backdrop} onPress={() => setShowAddModal(false)} />
          <View style={s.sheetWrap}>
            <View style={s.sheet}>
              <View style={s.handle} />
              <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
                <Text style={s.sheetTitle}>{editItem ? t.calendario.editar_pago : t.calendario.agregar_pago}</Text>

                <Text style={s.sheetLabel}>{t.calendario.nombre_pago}</Text>
                <TextInput
                  testID="rp-name-input"
                  style={s.sheetInput}
                  placeholder={t.calendario.placeholder_nombre}
                  placeholderTextColor={theme.text2}
                  value={name} onChangeText={setName}
                  returnKeyType="next"
                />

                <Text style={s.sheetLabel}>{t.calendario.monto}</Text>
                <TextInput
                  testID="rp-amount-input"
                  style={s.sheetInput}
                  placeholder="0.00"
                  placeholderTextColor={theme.text2}
                  value={amount} onChangeText={setAmount}
                  keyboardType="decimal-pad"
                />

                <Text style={s.sheetLabel}>{t.calendario.frecuencia}</Text>
                <View style={s.freqRow}>
                  {(['monthly', 'weekly', 'yearly'] as const).map((f) => (
                    <TouchableOpacity
                      key={f}
                      testID={`freq-${f}`}
                      style={[s.freqBtn, frequency === f && s.freqBtnActive]}
                      onPress={() => setFrequency(f)}
                    >
                      <Text style={[s.freqText, frequency === f && { color: theme.fabText }]}>{FREQ_LABEL[f]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Selector de día según frecuencia */}
                {frequency === 'monthly' && (
                  <>
                    <Text style={s.sheetLabel}>{t.calendario.dia_mes}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: spacing.md }}>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <TouchableOpacity
                          key={d}
                          testID={`dom-${d}`}
                          style={[s.dayChip, dayOfMonth === d && s.dayChipActive]}
                          onPress={() => setDayOfMonth(d)}
                        >
                          <Text style={[s.dayChipText, dayOfMonth === d && { color: theme.fabText }]}>{d}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                )}

                {frequency === 'weekly' && (
                  <>
                    <Text style={s.sheetLabel}>{t.calendario.dia_semana}</Text>
                    <View style={s.dowRow}>
                      {t.calendario.dias_completos.map((dn, i) => (
                        <TouchableOpacity
                          key={i}
                          testID={`dow-${i}`}
                          style={[s.dowBtn, dayOfWeek === i && s.dowBtnActive]}
                          onPress={() => setDayOfWeek(i)}
                        >
                          <Text style={[s.dowText, dayOfWeek === i && { color: theme.fabText }]}>{dn.slice(0, 3)}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}

                {frequency === 'yearly' && (
                  <>
                    <Text style={s.sheetLabel}>{t.calendario.mes}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: spacing.md, marginBottom: spacing.sm }}>
                      {t.calendario.meses_cortos.map((mn, i) => (
                        <TouchableOpacity
                          key={i}
                          testID={`ym-${i + 1}`}
                          style={[s.dayChip, yearlyMonth === i + 1 && s.dayChipActive, { paddingHorizontal: 14 }]}
                          onPress={() => setYearlyMonth(i + 1)}
                        >
                          <Text style={[s.dayChipText, yearlyMonth === i + 1 && { color: theme.fabText }]}>{mn}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    <Text style={s.sheetLabel}>{t.calendario.dia_mes}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: spacing.md }}>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <TouchableOpacity
                          key={d}
                          style={[s.dayChip, dayOfMonth === d && s.dayChipActive]}
                          onPress={() => setDayOfMonth(d)}
                        >
                          <Text style={[s.dayChipText, dayOfMonth === d && { color: theme.fabText }]}>{d}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                )}

                <Text style={s.sheetLabel}>{t.calendario.categoria}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: spacing.md, marginBottom: spacing.md }}>
                  {CATEGORIES.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      testID={`rp-cat-${c.id}`}
                      style={[s.catChip, categoryId === c.id && s.catChipActive]}
                      onPress={() => setCategoryId(c.id)}
                    >
                      <Text style={{ fontSize: 14 }}>{c.emoji}</Text>
                      <Text style={[s.catChipText, categoryId === c.id && { color: theme.fabText }]}>{c.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={s.sheetLabel}>{t.calendario.avisar_dias}</Text>
                <View style={s.alertRow}>
                  {[0, 1, 2, 3, 5, 7].map((n) => (
                    <TouchableOpacity
                      key={n}
                      testID={`alert-${n}`}
                      style={[s.alertChip, alertDays === n && s.alertChipActive]}
                      onPress={() => setAlertDays(n)}
                    >
                      <Text style={[s.alertChipText, alertDays === n && { color: theme.fabText }]}>{n === 0 ? 'Sin' : n}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity testID="rp-save-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={handleSave} disabled={saving}>
                  {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>{t.calendario.guardar}</Text>}
                </TouchableOpacity>

                {editItem && (
                  <TouchableOpacity testID="rp-delete-btn" style={s.deleteBtn} onPress={() => { setShowAddModal(false); handleDelete(editItem); }}>
                    <Text style={s.deleteBtnText}>{t.general.eliminar}</Text>
                  </TouchableOpacity>
                )}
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
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm },
    iconBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },

    monthNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.horizontal, paddingVertical: spacing.sm + 4 },
    navBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    monthTitle: { fontSize: fontSize.lg, fontWeight: '800', color: theme.text, textTransform: 'capitalize' },

    summaryCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, backgroundColor: theme.card, borderRadius: 16, padding: spacing.md, borderWidth: 1, borderColor: theme.border },
    summaryRow: { flexDirection: 'row', marginBottom: spacing.sm + 4 },
    summaryItem: { flex: 1, alignItems: 'center' },
    summaryDivider: { width: 1, backgroundColor: theme.border },
    summaryLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4 },
    summaryValue: { fontSize: fontSize.lg, fontWeight: '800', color: theme.text },
    barTrack: { height: 6, backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden' },
    barFill: { height: '100%', borderRadius: 3 },
    warnBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm, padding: spacing.sm, backgroundColor: theme.negative + '15', borderRadius: 8 },
    warnText: { flex: 1, fontSize: fontSize.xs, color: theme.negative, fontWeight: '600' },

    calendarBox: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, backgroundColor: theme.card, borderRadius: 16, padding: spacing.sm + 4, borderWidth: 1, borderColor: theme.border },
    weekHeader: { flexDirection: 'row', marginBottom: 6 },
    weekDay: { flex: 1, textAlign: 'center', fontSize: fontSize.xs, fontWeight: '700', color: theme.text2 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    gridCell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2, justifyContent: 'center', alignItems: 'center', borderRadius: 8 },
    cellHasPayments: { backgroundColor: theme.accentSoft },
    cellToday: { borderWidth: 2, borderColor: theme.accent },
    cellSelected: { backgroundColor: theme.accent },
    cellDay: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text },
    cellDot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2 },

    daySection: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, padding: spacing.md, backgroundColor: theme.bg2, borderRadius: 14, borderWidth: 1, borderColor: theme.border },
    daySectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm + 4 },
    daySectionTitle: { fontSize: fontSize.md, fontWeight: '700', color: theme.text },
    smallAddBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 4, backgroundColor: theme.accentSoft, borderRadius: 999 },
    smallAddText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.accent },
    noPaymentsDay: { textAlign: 'center', fontSize: fontSize.sm, color: theme.text2, paddingVertical: spacing.sm },
    dayPayment: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingVertical: spacing.sm },

    section: { paddingHorizontal: spacing.horizontal, marginBottom: spacing.md },
    sectionTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: spacing.sm + 4 },
    upcomingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, padding: spacing.sm + 4, marginBottom: spacing.sm, backgroundColor: theme.card, borderRadius: 12, borderWidth: 1, borderColor: theme.border },
    payIcon: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
    payName: { fontSize: fontSize.md, fontWeight: '600', color: theme.text },
    payCat: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    payAmount: { fontSize: fontSize.md, fontWeight: '800', color: theme.text },
    dueText: { fontSize: fontSize.xs, marginTop: 2, fontWeight: '600' },
    alertTag: { fontSize: 10, color: theme.amber, fontWeight: '700', marginTop: 2 },

    recurringCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, padding: spacing.sm + 4, marginBottom: spacing.sm, backgroundColor: theme.card, borderRadius: 12, borderWidth: 1, borderColor: theme.border },

    emptyBox: { alignItems: 'center', paddingVertical: spacing.lg },
    emptyTitle: { fontSize: fontSize.md, fontWeight: '700', color: theme.text, marginBottom: 4 },
    emptyText: { fontSize: fontSize.sm, color: theme.text2, textAlign: 'center' },

    // Modal
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.overlay },
    sheetWrap: { width: '100%', alignItems: 'center' },
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: Platform.OS === 'ios' ? 28 : spacing.md, width: '100%', maxWidth: maxContentWidth, maxHeight: '92%' },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md },
    sheetTitle: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text, marginBottom: spacing.md },
    sheetLabel: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    sheetInput: { backgroundColor: theme.inputBg, borderRadius: 12, padding: spacing.md, fontSize: fontSize.md, color: theme.text, borderWidth: 1, borderColor: theme.border, marginBottom: spacing.md, minHeight: touchTarget },
    freqRow: { flexDirection: 'row', gap: 6, marginBottom: spacing.md },
    freqBtn: { flex: 1, paddingVertical: spacing.sm + 4, borderRadius: 10, borderWidth: 1, borderColor: theme.border, alignItems: 'center', minHeight: touchTarget, justifyContent: 'center', backgroundColor: theme.card },
    freqBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    freqText: { fontSize: fontSize.sm, fontWeight: '700', color: theme.text },
    dayChip: { minWidth: 36, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center' },
    dayChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    dayChipText: { fontSize: fontSize.sm, fontWeight: '700', color: theme.text },
    dowRow: { flexDirection: 'row', gap: 4, marginBottom: spacing.md, flexWrap: 'wrap' },
    dowBtn: { flex: 1, minWidth: 40, paddingVertical: spacing.sm, borderRadius: 8, borderWidth: 1, borderColor: theme.border, alignItems: 'center', backgroundColor: theme.card },
    dowBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    dowText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.text },
    catChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    catChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catChipText: { fontSize: fontSize.xs, fontWeight: '600', color: theme.text },
    alertRow: { flexDirection: 'row', gap: 6, marginBottom: spacing.md, flexWrap: 'wrap' },
    alertChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card },
    alertChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    alertChipText: { fontSize: fontSize.sm, fontWeight: '700', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm },
    saveBtnText: { fontSize: fontSize.md + 1, fontWeight: '700', color: theme.fabText },
    deleteBtn: { padding: spacing.sm + 4, alignItems: 'center', marginTop: spacing.sm },
    deleteBtnText: { fontSize: fontSize.sm, fontWeight: '700', color: theme.negative },
  });
