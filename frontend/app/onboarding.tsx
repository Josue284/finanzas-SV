import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, formatCurrency } from '../utils/api';
import { useTranslation } from '../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../utils/responsive';

export default function OnboardingScreen() {
  const { theme } = useTheme();
  const { token, updateUser } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState('');
  const [fixedExp, setFixedExp] = useState('');
  const [goal, setGoal] = useState('save');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const STEPS = [
    { id: 1, title: t.onboarding.paso1_titulo, subtitle: t.onboarding.paso1_sub, emoji: '💵' },
    { id: 2, title: t.onboarding.paso2_titulo, subtitle: t.onboarding.paso2_sub, emoji: '🏠' },
    { id: 3, title: t.onboarding.paso3_titulo, subtitle: t.onboarding.paso3_sub, emoji: '🎯' },
  ];

  const GOALS = [
    { id: 'save', label: t.onboarding.metas.ahorrar, emoji: '💰', desc: t.onboarding.metas.ahorrar_desc },
    { id: 'invest', label: t.onboarding.metas.invertir, emoji: '📈', desc: t.onboarding.metas.invertir_desc },
    { id: 'debt', label: t.onboarding.metas.deuda, emoji: '🔓', desc: t.onboarding.metas.deuda_desc },
    { id: 'emergency', label: t.onboarding.metas.emergencia, emoji: '🛡️', desc: t.onboarding.metas.emergencia_desc },
  ];

  const currentStep = STEPS[step];

  const handleNext = async () => {
    if (step === 0) {
      if (!income || parseFloat(income) <= 0) { setError(t.auth.campos_requeridos); return; }
      setError('');
      setStep(1);
    } else if (step === 1) {
      if (!fixedExp && fixedExp !== '0') { setError(t.auth.campos_requeridos); return; }
      setError('');
      setStep(2);
    } else {
      try {
        setLoading(true);
        await apiRequest('/api/user/onboarding', {
          method: 'POST',
          body: JSON.stringify({
            monthly_income: parseFloat(income),
            fixed_expenses: parseFloat(fixedExp) || 0,
            financial_goal: goal,
          }),
        }, token);
        updateUser({ onboarding_done: true, monthly_income: parseFloat(income) });
        router.replace('/(tabs)');
      } catch (e: any) {
        setError(e.message || t.general.error);
      } finally {
        setLoading(false);
      }
    }
  };

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.dotsRow}>
            {STEPS.map((_, i) => (
              <View key={i} style={[s.dot, i === step && s.dotActive, i < step && s.dotDone]} />
            ))}
          </View>

          <Text style={s.emoji}>{currentStep.emoji}</Text>
          <Text style={s.title}>{currentStep.title}</Text>
          <Text style={s.subtitle}>{currentStep.subtitle}</Text>

          {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

          {step === 0 && (
            <View style={s.inputBox}>
              <Text style={s.currencySymbol}>$</Text>
              <TextInput
                testID="income-input"
                style={s.bigInput}
                placeholder="5,000"
                placeholderTextColor={theme.text2}
                value={income}
                onChangeText={setIncome}
                keyboardType="decimal-pad"
                autoFocus
              />
            </View>
          )}

          {step === 1 && (
            <>
              <View style={s.inputBox}>
                <Text style={s.currencySymbol}>$</Text>
                <TextInput
                  testID="fixed-expenses-input"
                  style={s.bigInput}
                  placeholder="1,500"
                  placeholderTextColor={theme.text2}
                  value={fixedExp}
                  onChangeText={setFixedExp}
                  keyboardType="decimal-pad"
                  autoFocus
                />
              </View>
              {income && fixedExp ? (
                <View style={s.previewBox}>
                  <Text style={s.previewLabel}>{t.onboarding.disponible}</Text>
                  <Text style={s.previewAmount}>
                    {formatCurrency(Math.max(parseFloat(income) - parseFloat(fixedExp), 0))}
                  </Text>
                </View>
              ) : null}
            </>
          )}

          {step === 2 && (
            <View style={s.goalsGrid}>
              {GOALS.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  testID={`goal-option-${g.id}`}
                  style={[s.goalCard, goal === g.id && s.goalCardActive]}
                  onPress={() => setGoal(g.id)}
                >
                  <Text style={s.goalEmoji}>{g.emoji}</Text>
                  <Text style={[s.goalLabel, goal === g.id && { color: theme.accent }]}>{g.label}</Text>
                  <Text style={s.goalDesc}>{g.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <TouchableOpacity
            testID="onboarding-next-btn"
            style={[s.primaryBtn, loading && s.btnDisabled]}
            onPress={handleNext}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={theme.fabText} />
            ) : (
              <Text style={s.primaryBtnText}>{step < 2 ? t.onboarding.continuar : t.onboarding.configurar}</Text>
            )}
          </TouchableOpacity>

          {step > 0 && (
            <TouchableOpacity testID="onboarding-back-btn" onPress={() => setStep(step - 1)} style={s.backBtn}>
              <Text style={s.backText}>{t.general.atras}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    scroll: { flexGrow: 1, paddingHorizontal: spacing.horizontal, paddingTop: spacing.xl, paddingBottom: spacing.xl, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, marginBottom: spacing.xxl },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.border },
    dotActive: { width: 24, backgroundColor: theme.accent },
    dotDone: { backgroundColor: theme.positive },
    emoji: { fontSize: 56, textAlign: 'center', marginBottom: spacing.md },
    title: { fontSize: fontSize.xxl, fontWeight: '800', color: theme.text, textAlign: 'center', marginBottom: spacing.sm + 4 },
    subtitle: { fontSize: fontSize.md, color: theme.text2, textAlign: 'center', lineHeight: 24, marginBottom: spacing.xl },
    errorBox: { backgroundColor: theme.negative + '22', borderRadius: 12, padding: spacing.sm + 4, marginBottom: spacing.md },
    errorText: { color: theme.negative, fontSize: fontSize.sm, textAlign: 'center' },
    inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.inputBg, borderRadius: 16, paddingHorizontal: spacing.lg, marginBottom: spacing.lg, borderWidth: 1, borderColor: theme.border },
    currencySymbol: { fontSize: fontSize.display, fontWeight: '700', color: theme.accent, marginRight: spacing.sm },
    bigInput: { flex: 1, fontSize: fontSize.hero, fontWeight: '700', color: theme.text, paddingVertical: spacing.lg },
    previewBox: { backgroundColor: theme.accentSoft, borderRadius: 12, padding: spacing.md, alignItems: 'center', marginBottom: spacing.lg },
    previewLabel: { fontSize: fontSize.sm, color: theme.text2, marginBottom: 4 },
    previewAmount: { fontSize: fontSize.xxl, fontWeight: '800', color: theme.accent },
    goalsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 4, marginBottom: spacing.xl, justifyContent: 'center' },
    goalCard: {
      width: '47%', backgroundColor: theme.card, borderRadius: 16, padding: spacing.md,
      borderWidth: 2, borderColor: theme.border, alignItems: 'center', minHeight: 120,
    },
    goalCardActive: { borderColor: theme.accent, backgroundColor: theme.accentSoft },
    goalEmoji: { fontSize: 32, marginBottom: spacing.sm },
    goalLabel: { fontSize: fontSize.md, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: 4 },
    goalDesc: { fontSize: fontSize.xs, color: theme.text2, textAlign: 'center', lineHeight: 16 },
    primaryBtn: {
      backgroundColor: theme.accent, borderRadius: 12, height: Math.max(56, touchTarget + 12),
      justifyContent: 'center', alignItems: 'center', marginBottom: spacing.md,
    },
    btnDisabled: { opacity: 0.6 },
    primaryBtnText: { fontSize: fontSize.lg, fontWeight: '700', color: theme.fabText },
    backBtn: { alignItems: 'center', paddingVertical: spacing.sm + 4, minHeight: touchTarget, justifyContent: 'center' },
    backText: { color: theme.text2, fontSize: fontSize.md },
  });
