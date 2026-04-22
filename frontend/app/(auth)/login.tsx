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

export default function LoginScreen() {
  const { theme } = useTheme();
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError('Please fill in all fields');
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
      setError(e.message || 'Login failed');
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
          <Text style={s.title}>Welcome back</Text>
          <Text style={s.subtitle}>Sign in to your account</Text>

          {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

          <View style={s.inputGroup}>
            <Text style={s.label}>Email</Text>
            <TextInput
              testID="login-email-input"
              style={s.input}
              placeholder="you@example.com"
              placeholderTextColor={theme.text2}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={s.inputGroup}>
            <Text style={s.label}>Password</Text>
            <View style={s.passRow}>
              <TextInput
                testID="login-password-input"
                style={[s.input, { flex: 1 }]}
                placeholder="••••••••"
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
            {loading ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.primaryBtnText}>Sign In</Text>}
          </TouchableOpacity>

          <TouchableOpacity testID="go-to-register-btn" onPress={() => router.push('/(auth)/register')} style={s.linkBtn}>
            <Text style={s.linkText}>
              Don't have an account? <Text style={s.linkAccent}>Create one</Text>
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
    scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 40 },
    logoBox: { flexDirection: 'row', justifyContent: 'center', marginBottom: 40 },
    logoFin: { fontSize: 48, fontWeight: '800', color: theme.text },
    logoWise: { fontSize: 48, fontWeight: '800', color: theme.accent },
    title: { fontSize: 28, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: 8 },
    subtitle: { fontSize: 16, color: theme.text2, textAlign: 'center', marginBottom: 32 },
    errorBox: { backgroundColor: theme.negative + '22', borderRadius: 12, padding: 12, marginBottom: 16 },
    errorText: { color: theme.negative, fontSize: 14, textAlign: 'center' },
    inputGroup: { marginBottom: 20 },
    label: { fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 8 },
    input: {
      backgroundColor: theme.inputBg,
      borderRadius: 12,
      padding: 16,
      fontSize: 16,
      color: theme.text,
      borderWidth: 1,
      borderColor: theme.border,
    },
    passRow: { flexDirection: 'row', alignItems: 'center' },
    eyeBtn: { padding: 12, marginLeft: 8 },
    eyeText: { fontSize: 18 },
    primaryBtn: {
      backgroundColor: theme.accent,
      borderRadius: 12,
      height: 56,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 8,
      marginBottom: 24,
    },
    btnDisabled: { opacity: 0.6 },
    primaryBtnText: { fontSize: 17, fontWeight: '700', color: theme.fabText },
    linkBtn: { alignItems: 'center', paddingVertical: 8 },
    linkText: { fontSize: 14, color: theme.text2 },
    linkAccent: { color: theme.accent, fontWeight: '600' },
  });
