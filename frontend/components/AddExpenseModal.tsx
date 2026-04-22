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

interface Props {
  visible: boolean;
  onClose: () => void;
  onExpenseAdded: () => void;
}

export default function AddExpenseModal({ visible, onClose, onExpenseAdded }: Props) {
  const { theme } = useTheme();
  const { token } = useAuth();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [note, setNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggested, setAiSuggested] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset on open
  useEffect(() => {
    if (visible) {
      setName(''); setAmount(''); setCategoryId('food');
      setNote(''); setAiSuggested(null); setAiLoading(false);
    }
  }, [visible]);

  // AI categorization debounce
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

          {/* Title Row */}
          <View style={s.titleRow}>
            <Text style={s.title}>Add Expense</Text>
            <TouchableOpacity testID="close-add-modal-btn" onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={theme.text2} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Name input */}
            <Text style={s.label}>Expense Name</Text>
            <View style={s.inputRow}>
              <TextInput
                testID="expense-name-input"
                style={[s.input, { flex: 1 }]}
                placeholder="e.g. McDonald's, Netflix..."
                placeholderTextColor={theme.text2}
                value={name}
                onChangeText={setName}
                autoFocus
              />
              {aiLoading && <ActivityIndicator size="small" color={theme.accent} style={{ marginLeft: 8 }} />}
              {!aiLoading && aiSuggested && (
                <View style={s.aiTag}>
                  <Text style={s.aiTagText}>✨ AI</Text>
                </View>
              )}
            </View>

            {/* Amount */}
            <Text style={s.label}>Amount</Text>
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

            {/* Category */}
            <View style={s.labelRow}>
              <Text style={s.label}>Category</Text>
              {aiSuggested && (
                <Text style={s.aiHint}>✨ AI suggested: {getCategoryById(aiSuggested).name}</Text>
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
                    {cat.name.split(' ')[0]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Note */}
            <Text style={s.label}>Note (optional)</Text>
            <TextInput
              testID="expense-note-input"
              style={[s.input, { height: 60, textAlignVertical: 'top' }]}
              placeholder="Add a note..."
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
                <Text style={s.saveBtnText}>Add Expense</Text>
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
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 34 : 24, maxHeight: '90%' },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginVertical: 12 },
    titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    title: { fontSize: 20, fontWeight: '700', color: theme.text },
    closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.inputBg, justifyContent: 'center', alignItems: 'center' },
    label: { fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 8 },
    labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    aiHint: { fontSize: 11, color: theme.accent, fontWeight: '600' },
    inputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
    input: { backgroundColor: theme.inputBg, borderRadius: 12, padding: 14, fontSize: 16, color: theme.text, borderWidth: 1, borderColor: theme.border },
    aiTag: { backgroundColor: theme.accentSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginLeft: 8 },
    aiTagText: { fontSize: 11, fontWeight: '700', color: theme.accent },
    amountRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.inputBg, borderRadius: 12, paddingHorizontal: 16, marginBottom: 20, borderWidth: 1, borderColor: theme.border },
    currSymbol: { fontSize: 24, fontWeight: '700', color: theme.accent, marginRight: 8 },
    amountInput: { flex: 1, fontSize: 32, fontWeight: '800', color: theme.text, paddingVertical: 12 },
    categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
    catBtn: { width: '22%', alignItems: 'center', padding: 8, borderRadius: 12, backgroundColor: theme.inputBg, borderWidth: 1, borderColor: theme.border },
    catBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    catBtnAiSuggested: { borderColor: theme.accent, borderWidth: 2 },
    catBtnText: { fontSize: 10, color: theme.text2, marginTop: 4, fontWeight: '600' },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 56, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnText: { fontSize: 17, fontWeight: '700', color: theme.fabText },
  });
