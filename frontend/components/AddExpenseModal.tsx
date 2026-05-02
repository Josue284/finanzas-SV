import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Modal, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../utils/api';
import { CATEGORIES, getCategoryById } from '../constants/categories';
import { useTranslation } from '../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../utils/responsive';

interface Props {
  visible: boolean;
  onClose: () => void;
  onExpenseAdded: () => void;
}

export default function AddExpenseModal({ visible, onClose, onExpenseAdded }: Props) {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [note, setNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggested, setAiSuggested] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (visible) {
      setName(''); setAmount(''); setCategoryId('food');
      setNote(''); setAiSuggested(null); setAiLoading(false);
    }
  }, [visible]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (name.trim().length < 2) { setAiSuggested(null); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        setAiLoading(true);
        const data = await apiRequest('/api/ai/categorize', {
          method: 'POST', body: JSON.stringify({ name: name.trim() }),
        }, token);
        setAiSuggested(data.category_id);
        setCategoryId(data.category_id);
      } catch { /* ignore */ }
      finally { setAiLoading(false); }
    }, 800);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [name]);

  const handleSave = async () => {
    if (!name.trim()) { return; }
    if (!amount || parseFloat(amount) <= 0) { return; }
    try {
      setSaving(true);
      await apiRequest('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          amount: parseFloat(amount),
          category_id: categoryId,
          is_ai_categorized: aiSuggested !== null,
          note: note.trim() || null,
        }),
      }, token);
      onExpenseAdded();
    } catch (e) { console.error('Save expense error:', e); }
    finally { setSaving(false); }
  };

  const s = styles(theme);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.root}
        keyboardVerticalOffset={0}
      >
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={s.sheetWrap}>
          <View style={s.sheet}>
            <View style={s.handle} />

            <View style={s.titleRow}>
              <Text style={s.title}>{t.agregar_gasto.titulo}</Text>
              <TouchableOpacity testID="close-add-modal-btn" onPress={onClose} style={s.closeBtn} hitSlop={8}>
                <Ionicons name="close" size={20} color={theme.text2} />
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={s.scrollContent}
              {...(Platform.OS === 'ios' ? { automaticallyAdjustKeyboardInsets: true } : {})}
            >
              <Text style={s.label}>{t.agregar_gasto.nombre}</Text>
              <View style={s.inputRow}>
                <TextInput
                  testID="expense-name-input"
                  style={[s.input, { flex: 1 }]}
                  placeholder={t.agregar_gasto.placeholder_nombre}
                  placeholderTextColor={theme.text2}
                  value={name}
                  onChangeText={setName}
                  returnKeyType="next"
                  autoFocus
                />
                {aiLoading && <ActivityIndicator size="small" color={theme.accent} style={{ marginLeft: 8 }} />}
                {!aiLoading && aiSuggested && (
                  <View style={s.aiTag}>
                    <Text style={s.aiTagText}>{t.agregar_gasto.ia_tag}</Text>
                  </View>
                )}
              </View>

              <Text style={s.label}>{t.agregar_gasto.monto}</Text>
              <View style={s.amountRow}>
                <Text style={s.currSymbol}>$</Text>
                <TextInput
                  testID="expense-amount-input"
                  style={s.amountInput}
                  placeholder="0.00"
                  placeholderTextColor={theme.text2}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  returnKeyType="next"
                />
              </View>

              <View style={s.labelRow}>
                <Text style={s.label}>{t.agregar_gasto.categoria}</Text>
                {aiSuggested && (
                  <Text style={s.aiHint}>{t.agregar_gasto.sugerida}{getCategoryById(aiSuggested).name}</Text>
                )}
              </View>
              {/* Selector horizontal de chips — sin overlay, scroll lateral */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.catChipsRow}
                keyboardShouldPersistTaps="handled"
              >
                {CATEGORIES.map((cat) => {
                  const active = categoryId === cat.id;
                  const aiHighlight = aiSuggested === cat.id && !active;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      testID={`cat-btn-${cat.id}`}
                      style={[s.catChip, active && s.catChipActive, aiHighlight && s.catChipAi]}
                      onPress={() => setCategoryId(cat.id)}
                      activeOpacity={0.75}
                    >
                      <Text style={{ fontSize: 18 }}>{cat.emoji}</Text>
                      <Text style={[s.catChipText, active && { color: theme.fabText }]} numberOfLines={1}>
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={s.label}>{t.agregar_gasto.nota}</Text>
              <TextInput
                testID="expense-note-input"
                style={[s.input, { height: 64, textAlignVertical: 'top' }]}
                placeholder={t.agregar_gasto.placeholder_nota}
                placeholderTextColor={theme.text2}
                value={note}
                onChangeText={setNote}
                multiline
                returnKeyType="done"
                onFocus={() => {
                  // Asegura que la nota sea visible cuando se enfoca (Android)
                  setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250);
                }}
              />

              <TouchableOpacity
                testID="save-expense-btn"
                style={[s.saveBtn, (saving || !name.trim() || !amount) && s.saveBtnDisabled]}
                onPress={handleSave}
                disabled={saving || !name.trim() || !amount}
              >
                {saving ? (
                  <ActivityIndicator color={theme.fabText} />
                ) : (
                  <Text style={s.saveBtnText}>{t.agregar_gasto.guardar}</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.overlay },
    sheetWrap: { width: '100%', alignItems: 'center' },
    sheet: {
      backgroundColor: theme.bg2,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: spacing.lg,
      paddingBottom: Platform.OS === 'ios' ? 28 : spacing.md,
      width: '100%',
      maxWidth: maxContentWidth,
      maxHeight: '92%',
      // Sombra sutil arriba del sheet
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.12,
      shadowRadius: 12,
      elevation: 12,
    },
    handle: { width: 44, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginVertical: spacing.sm + 4 },
    titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
    title: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text },
    closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.inputBg, justifyContent: 'center', alignItems: 'center' },
    scrollContent: { paddingBottom: spacing.md },
    label: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
    aiHint: { fontSize: fontSize.xs, color: theme.accent, fontWeight: '600' },
    inputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md + 4 },
    input: { backgroundColor: theme.inputBg, borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4, fontSize: fontSize.md, color: theme.text, borderWidth: 1, borderColor: theme.border, minHeight: touchTarget },
    aiTag: { backgroundColor: theme.accentSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginLeft: 8 },
    aiTagText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.accent },
    amountRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.inputBg, borderRadius: 12, paddingHorizontal: spacing.md, marginBottom: spacing.md + 4, borderWidth: 1, borderColor: theme.border },
    currSymbol: { fontSize: fontSize.xxl, fontWeight: '700', color: theme.accent, marginRight: 8 },
    amountInput: { flex: 1, fontSize: fontSize.display, fontWeight: '800', color: theme.text, paddingVertical: spacing.sm + 4 },
    catChipsRow: { gap: spacing.sm, paddingVertical: 4, paddingRight: spacing.md, marginBottom: spacing.md + 4 },
    catChip: {
      flexDirection: 'row', alignItems: 'center', gap: 6,
      paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
      borderRadius: 999,
      backgroundColor: theme.inputBg,
      borderWidth: 1, borderColor: theme.border,
      minHeight: touchTarget,
    },
    catChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catChipAi: { borderColor: theme.accent, borderWidth: 2, backgroundColor: theme.accentSoft },
    catChipText: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 14, height: Math.max(56, touchTarget + 12), justifyContent: 'center', alignItems: 'center', marginTop: spacing.md },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnText: { fontSize: fontSize.lg, fontWeight: '700', color: theme.fabText },
  });
