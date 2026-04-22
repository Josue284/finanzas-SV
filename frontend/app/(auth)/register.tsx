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

export default function RegisterScreen() {
  const { theme } = useTheme();
  const { login } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !password || !confirm) {
      setError('Please fill in all fields');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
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
      setError(e.message || 'Registration failed');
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
            <Text style={s.backText}>← Back</Text>
          </TouchableOpacity>

          <View style={s.logoBox}>
            <Text style={s.logoFin}>Fin</Text>
            <Text style={s.logoWise}>Wise</Text>
          </View>
          <Text style={s.title}>Create Account</Text>
          <Text style={s.subtitle}>Start your financial journey</Text>

          {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

          {[
            { testID: 'register-name-input', label: 'Full Name', value: name, set: setName, placeholder: 'John Doe', type: 'default' as const },
            { testID: 'register-email-input', label: 'Email', value: email, set: setEmail, placeholder: 'you@example.com', type: 'email-address' as const },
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
            <Text style={s.label}>Password</Text>
            <View style={s.passRow}>
              <TextInput
                testID="register-password-input"
                style={[s.input, { flex: 1 }]}
                placeholder="Min. 6 characters"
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
            <Text style={s.label}>Confirm Password</Text>
            <TextInput
              testID="register-confirm-input"
              style={s.input}
              placeholder="••••••••"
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
            {loading ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.primaryBtnText}>Create Account</Text>}
          </TouchableOpacity>

          <TouchableOpacity testID="go-to-login-btn" onPress={() => router.back()} style={s.linkBtn}>
            <Text style={s.linkText}>
              Already have an account? <Text style={s.linkAccent}>Sign in</Text>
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
    scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 40 },
    backBtn: { marginBottom: 16 },
    backText: { color: theme.accent, fontSize: 16, fontWeight: '600' },
    logoBox: { flexDirection: 'row', justifyContent: 'center', marginBottom: 24 },
    logoFin: { fontSize: 40, fontWeight: '800', color: theme.text },
    logoWise: { fontSize: 40, fontWeight: '800', color: theme.accent },
    title: { fontSize: 26, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: 8 },
    subtitle: { fontSize: 15, color: theme.text2, textAlign: 'center', marginBottom: 24 },
    errorBox: { backgroundColor: theme.negative + '22', borderRadius: 12, padding: 12, marginBottom: 16 },
    errorText: { color: theme.negative, fontSize: 14, textAlign: 'center' },
    inputGroup: { marginBottom: 16 },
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
