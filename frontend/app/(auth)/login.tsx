import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest } from '../../utils/api';
import { useTranslation } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';

export default function LoginScreen() {
  const { theme } = useTheme();
  const { login } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError(t.auth.campos_requeridos);
      return;
    }
    try {
      setLoading(true);
      setError('');
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      await login(data.access_token, data.user);
      if (!data.user.onboarding_done) {
        router.replace('/onboarding');
      } else {
        router.replace('/(tabs)');
      }
    } catch (e: any) {
      setError(e.message || t.general.error);
    } finally {
      setLoading(false);
    }
  };

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.logoBox}>
            <Text style={s.logoFin}>Fin</Text>
            <Text style={s.logoWise}>Wise</Text>
          </View>
          <Text style={s.title}>{t.auth.bienvenido}</Text>
          <Text style={s.subtitle}>{t.auth.comienza}</Text>

          {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

          <View style={s.inputGroup}>
            <Text style={s.label}>{t.auth.correo}</Text>
            <TextInput
              testID="login-email-input"
              style={s.input}
              placeholder={t.auth.placeholder_correo}
              placeholderTextColor={theme.text2}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={s.inputGroup}>
            <Text style={s.label}>{t.auth.contrasena}</Text>
            <View style={s.passRow}>
              <TextInput
                testID="login-password-input"
                style={[s.input, { flex: 1 }]}
                placeholder={t.auth.placeholder_contrasena}
                placeholderTextColor={theme.text2}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPass}
              />
              <TouchableOpacity testID="toggle-password-btn" onPress={() => setShowPass(!showPass)} style={s.eyeBtn}>
                <Text style={s.eyeText}>{showPass ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            testID="login-submit-btn"
            style={[s.primaryBtn, loading && s.btnDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.primaryBtnText}>{t.auth.ingresa}</Text>}
          </TouchableOpacity>

          <TouchableOpacity testID="go-to-register-btn" onPress={() => router.push('/(auth)/register')} style={s.linkBtn}>
            <Text style={s.linkText}>
              {t.auth.no_cuenta}<Text style={s.linkAccent}>{t.auth.registrate}</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.horizontal, paddingVertical: spacing.xl, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    logoBox: { flexDirection: 'row', justifyContent: 'center', marginBottom: spacing.xl + spacing.sm },
    logoFin: { fontSize: fontSize.hero, fontWeight: '800', color: theme.text },
    logoWise: { fontSize: fontSize.hero, fontWeight: '800', color: theme.accent },
    title: { fontSize: fontSize.xxl, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: spacing.sm },
    subtitle: { fontSize: fontSize.md, color: theme.text2, textAlign: 'center', marginBottom: spacing.xl },
    errorBox: { backgroundColor: theme.negative + '22', borderRadius: 12, padding: spacing.sm + 4, marginBottom: spacing.md },
    errorText: { color: theme.negative, fontSize: fontSize.sm, textAlign: 'center' },
    inputGroup: { marginBottom: spacing.md + 4 },
    label: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    input: {
      backgroundColor: theme.inputBg,
      borderRadius: 12,
      padding: spacing.md,
      fontSize: fontSize.md,
      color: theme.text,
      borderWidth: 1,
      borderColor: theme.border,
      minHeight: touchTarget,
    },
    passRow: { flexDirection: 'row', alignItems: 'center' },
    eyeBtn: { padding: spacing.sm + 4, marginLeft: spacing.sm, minHeight: touchTarget, minWidth: touchTarget, justifyContent: 'center', alignItems: 'center' },
    eyeText: { fontSize: fontSize.lg },
    primaryBtn: {
      backgroundColor: theme.accent,
      borderRadius: 12,
      height: Math.max(56, touchTarget + 12),
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: spacing.sm,
      marginBottom: spacing.lg,
    },
    btnDisabled: { opacity: 0.6 },
    primaryBtnText: { fontSize: fontSize.lg, fontWeight: '700', color: theme.fabText },
    linkBtn: { alignItems: 'center', paddingVertical: spacing.sm },
    linkText: { fontSize: fontSize.sm, color: theme.text2 },
    linkAccent: { color: theme.accent, fontWeight: '600' },
  });
