import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { apiRequest } from '../../utils/api';
import { useTranslation } from '../../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../../utils/responsive';

export default function RegisterScreen() {
  const { theme } = useTheme();
  const { login } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !password || !confirm) {
      setError(t.auth.campos_requeridos);
      return;
    }
    if (password !== confirm) {
      setError(t.auth.contrasenas_no_coinciden);
      return;
    }
    if (password.length < 6) {
      setError(t.auth.contrasena_corta);
      return;
    }
    try {
      setLoading(true);
      setError('');
      const data = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      });
      await login(data.access_token, data.user);
      router.replace('/onboarding');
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
          <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={s.backBtn}>
            <Text style={s.backText}>{t.auth.volver}</Text>
          </TouchableOpacity>

          <View style={s.logoBox}>
            <Text style={s.logoFin}>Fin</Text>
            <Text style={s.logoWise}>Wise</Text>
          </View>
          <Text style={s.title}>{t.auth.crear_cuenta}</Text>
          <Text style={s.subtitle}>{t.auth.comienza}</Text>

          {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

          {[
            { testID: 'register-name-input', label: t.auth.nombre_completo, value: name, set: setName, placeholder: 'Juan Pérez', type: 'default' as const },
            { testID: 'register-email-input', label: t.auth.correo, value: email, set: setEmail, placeholder: t.auth.placeholder_correo, type: 'email-address' as const },
          ].map((field) => (
            <View key={field.label} style={s.inputGroup}>
              <Text style={s.label}>{field.label}</Text>
              <TextInput
                testID={field.testID}
                style={s.input}
                placeholder={field.placeholder}
                placeholderTextColor={theme.text2}
                value={field.value}
                onChangeText={field.set}
                keyboardType={field.type}
                autoCapitalize={field.type === 'email-address' ? 'none' : 'words'}
                autoCorrect={false}
              />
            </View>
          ))}

          <View style={s.inputGroup}>
            <Text style={s.label}>{t.auth.contrasena}</Text>
            <View style={s.passRow}>
              <TextInput
                testID="register-password-input"
                style={[s.input, { flex: 1 }]}
                placeholder={t.auth.placeholder_min}
                placeholderTextColor={theme.text2}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPass}
              />
              <TouchableOpacity onPress={() => setShowPass(!showPass)} style={s.eyeBtn}>
                <Text style={s.eyeText}>{showPass ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.inputGroup}>
            <Text style={s.label}>{t.auth.confirmar_contrasena}</Text>
            <TextInput
              testID="register-confirm-input"
              style={s.input}
              placeholder={t.auth.placeholder_contrasena}
              placeholderTextColor={theme.text2}
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry={!showPass}
            />
          </View>

          <TouchableOpacity
            testID="register-submit-btn"
            style={[s.primaryBtn, loading && s.btnDisabled]}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.primaryBtnText}>{t.auth.crear_cuenta}</Text>}
          </TouchableOpacity>

          <TouchableOpacity testID="go-to-login-btn" onPress={() => router.back()} style={s.linkBtn}>
            <Text style={s.linkText}>
              {t.auth.ya_cuenta}<Text style={s.linkAccent}>{t.auth.inicia}</Text>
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
    scroll: { flexGrow: 1, paddingHorizontal: spacing.horizontal, paddingTop: spacing.lg, paddingBottom: spacing.xl, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth },
    backBtn: { marginBottom: spacing.md, minHeight: touchTarget, justifyContent: 'center' },
    backText: { color: theme.accent, fontSize: fontSize.md, fontWeight: '600' },
    logoBox: { flexDirection: 'row', justifyContent: 'center', marginBottom: spacing.lg },
    logoFin: { fontSize: fontSize.display, fontWeight: '800', color: theme.text },
    logoWise: { fontSize: fontSize.display, fontWeight: '800', color: theme.accent },
    title: { fontSize: fontSize.xxl, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: spacing.sm },
    subtitle: { fontSize: fontSize.md, color: theme.text2, textAlign: 'center', marginBottom: spacing.lg },
    errorBox: { backgroundColor: theme.negative + '22', borderRadius: 12, padding: spacing.sm + 4, marginBottom: spacing.md },
    errorText: { color: theme.negative, fontSize: fontSize.sm, textAlign: 'center' },
    inputGroup: { marginBottom: spacing.md },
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
