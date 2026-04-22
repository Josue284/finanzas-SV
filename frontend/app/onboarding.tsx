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

const STEPS = [
  { id: 1, title: 'Monthly Income', subtitle: "What's your total monthly income after taxes?", emoji: '💵' },
  { id: 2, title: 'Fixed Expenses', subtitle: 'How much do you spend on rent, utilities, and other fixed bills?', emoji: '🏠' },
  { id: 3, title: 'Primary Goal', subtitle: "What's your main financial goal?", emoji: '🎯' },
];

const GOALS = [
  { id: 'save', label: 'Save More', emoji: '💰', desc: 'Build savings & emergency fund' },
  { id: 'invest', label: 'Invest', emoji: '📈', desc: 'Grow wealth through investments' },
  { id: 'debt', label: 'Pay Off Debt', emoji: '🔓', desc: 'Eliminate loans & credit cards' },
  { id: 'emergency', label: 'Emergency Fund', emoji: '🛡️', desc: '3-6 months of expenses saved' },
];

export default function OnboardingScreen() {
  const { theme } = useTheme();
  const { token, updateUser } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState('');
  const [fixedExp, setFixedExp] = useState('');
  const [goal, setGoal] = useState('save');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const currentStep = STEPS[step];

  const handleNext = async () => {
    if (step === 0) {
      if (!income || parseFloat(income) <= 0) { setError('Please enter a valid income'); return; }
      setError('');
      setStep(1);
    } else if (step === 1) {
      if (!fixedExp && fixedExp !== '0') { setError('Please enter your fixed expenses (or 0)'); return; }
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
        setError(e.message || 'Setup failed');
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
          {/* Progress dots */}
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
                  <Text style={s.previewLabel}>Available for budgeting</Text>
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
              <Text style={s.primaryBtnText}>{step < 2 ? 'Continue →' : 'Set Up My Budget'}</Text>
            )}
          </TouchableOpacity>

          {step > 0 && (
            <TouchableOpacity testID="onboarding-back-btn" onPress={() => setStep(step - 1)} style={s.backBtn}>
              <Text style={s.backText}>← Back</Text>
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
    scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 40 },
    dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 48 },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.border },
    dotActive: { width: 24, backgroundColor: theme.accent },
    dotDone: { backgroundColor: theme.positive },
    emoji: { fontSize: 56, textAlign: 'center', marginBottom: 16 },
    title: { fontSize: 28, fontWeight: '800', color: theme.text, textAlign: 'center', marginBottom: 12 },
    subtitle: { fontSize: 16, color: theme.text2, textAlign: 'center', lineHeight: 24, marginBottom: 40 },
    errorBox: { backgroundColor: theme.negative + '22', borderRadius: 12, padding: 12, marginBottom: 16 },
    errorText: { color: theme.negative, fontSize: 14, textAlign: 'center' },
    inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.inputBg, borderRadius: 16, paddingHorizontal: 20, marginBottom: 24, borderWidth: 1, borderColor: theme.border },
    currencySymbol: { fontSize: 32, fontWeight: '700', color: theme.accent, marginRight: 8 },
    bigInput: { flex: 1, fontSize: 40, fontWeight: '700', color: theme.text, paddingVertical: 20 },
    previewBox: { backgroundColor: theme.accentSoft, borderRadius: 12, padding: 16, alignItems: 'center', marginBottom: 24 },
    previewLabel: { fontSize: 13, color: theme.text2, marginBottom: 4 },
    previewAmount: { fontSize: 24, fontWeight: '800', color: theme.accent },
    goalsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 32 },
    goalCard: {
      width: '47%', backgroundColor: theme.card, borderRadius: 16, padding: 16,
      borderWidth: 2, borderColor: theme.border, alignItems: 'center',
    },
    goalCardActive: { borderColor: theme.accent, backgroundColor: theme.accentSoft },
    goalEmoji: { fontSize: 32, marginBottom: 8 },
    goalLabel: { fontSize: 15, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: 4 },
    goalDesc: { fontSize: 12, color: theme.text2, textAlign: 'center', lineHeight: 16 },
    primaryBtn: {
      backgroundColor: theme.accent, borderRadius: 12, height: 56,
      justifyContent: 'center', alignItems: 'center', marginBottom: 16,
    },
    btnDisabled: { opacity: 0.6 },
    primaryBtnText: { fontSize: 17, fontWeight: '700', color: theme.fabText },
    backBtn: { alignItems: 'center', paddingVertical: 12 },
    backText: { color: theme.text2, fontSize: 15 },
  });
