import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Modal, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.kavContainer}>
        <View style={s.sheet}>
          <View style={s.handle} />

          <View style={s.titleRow}>
            <Text style={s.title}>{t.agregar_gasto.titulo}</Text>
            <TouchableOpacity testID="close-add-modal-btn" onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={theme.text2} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={s.label}>{t.agregar_gasto.nombre}</Text>
            <View style={s.inputRow}>
              <TextInput
                testID="expense-name-input"
                style={[s.input, { flex: 1 }]}
                placeholder={t.agregar_gasto.placeholder_nombre}
                placeholderTextColor={theme.text2}
                value={name}
                onChangeText={setName}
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
              />
            </View>

            <View style={s.labelRow}>
              <Text style={s.label}>{t.agregar_gasto.categoria}</Text>
              {aiSuggested && (
                <Text style={s.aiHint}>{t.agregar_gasto.sugerida}{getCategoryById(aiSuggested).name}</Text>
              )}
            </View>
            <View style={s.categoryGrid}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat.id}
                  testID={`cat-btn-${cat.id}`}
                  style={[
                    s.catBtn,
                    categoryId === cat.id && s.catBtnActive,
                    aiSuggested === cat.id && categoryId !== cat.id && s.catBtnAiSuggested,
                  ]}
                  onPress={() => setCategoryId(cat.id)}
                >
                  <Text style={{ fontSize: 20 }}>{cat.emoji}</Text>
                  <Text style={[s.catBtnText, categoryId === cat.id && { color: theme.fabText }]} numberOfLines={1}>
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.label}>{t.agregar_gasto.nota}</Text>
            <TextInput
              testID="expense-note-input"
              style={[s.input, { height: 60, textAlignVertical: 'top' }]}
              placeholder={t.agregar_gasto.placeholder_nota}
              placeholderTextColor={theme.text2}
              value={note}
              onChangeText={setNote}
              multiline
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

            <View style={{ height: 20 }} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.overlay },
    kavContainer: { position: 'absolute', bottom: 0, left: 0, right: 0 },
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: spacing.lg, paddingBottom: Platform.OS === 'ios' ? 34 : spacing.lg, maxHeight: '90%', alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginVertical: spacing.sm + 4 },
    titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md + 4 },
    title: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text },
    closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.inputBg, justifyContent: 'center', alignItems: 'center' },
    label: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
    aiHint: { fontSize: fontSize.xs, color: theme.accent, fontWeight: '600' },
    inputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md + 4 },
    input: { backgroundColor: theme.inputBg, borderRadius: 12, padding: spacing.sm + 6, fontSize: fontSize.md, color: theme.text, borderWidth: 1, borderColor: theme.border, minHeight: touchTarget },
    aiTag: { backgroundColor: theme.accentSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginLeft: 8 },
    aiTagText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.accent },
    amountRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.inputBg, borderRadius: 12, paddingHorizontal: spacing.md, marginBottom: spacing.md + 4, borderWidth: 1, borderColor: theme.border },
    currSymbol: { fontSize: fontSize.xxl, fontWeight: '700', color: theme.accent, marginRight: 8 },
    amountInput: { flex: 1, fontSize: fontSize.display, fontWeight: '800', color: theme.text, paddingVertical: spacing.sm + 4 },
    categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md + 4 },
    catBtn: { width: '22%', alignItems: 'center', padding: spacing.sm, borderRadius: 12, backgroundColor: theme.inputBg, borderWidth: 1, borderColor: theme.border, minHeight: 72, justifyContent: 'center' },
    catBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catBtnAiSuggested: { borderColor: theme.accent, borderWidth: 2 },
    catBtnText: { fontSize: fontSize.xs - 1, color: theme.text2, marginTop: 4, fontWeight: '600', textAlign: 'center' },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: Math.max(56, touchTarget + 12), justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnText: { fontSize: fontSize.lg, fontWeight: '700', color: theme.fabText },
  });
