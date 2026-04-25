import React, { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../utils/api';
import { useTranslation } from '../i18n';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../utils/responsive';

type ThemeMode = 'light' | 'dark' | 'system';

export default function SettingsScreen() {
  const { theme, themeMode, setThemeMode } = useTheme();
  const { user, token, logout, updateUser } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const [editName, setEditName] = useState(false);
  const [editIncome, setEditIncome] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [income, setIncome] = useState(String(user?.monthly_income || ''));
  const [saving, setSaving] = useState(false);

  const saveProfile = async () => {
    try {
      setSaving(true);
      const updates: any = {};
      if (editName) updates.name = name.trim();
      if (editIncome) updates.monthly_income = parseFloat(income) || 0;
      if (Object.keys(updates).length > 0) {
        await apiRequest('/api/user/profile', { method: 'PUT', body: JSON.stringify(updates) }, token);
        updateUser(updates);
      }
      setEditName(false);
      setEditIncome(false);
    } catch (e: any) { Alert.alert(t.general.error, e.message); }
    finally { setSaving(false); }
  };

  const handleLogout = () => {
    Alert.alert(t.config.cerrar_sesion, t.config.cerrar_pregunta, [
      { text: t.general.cancelar, style: 'cancel' },
      { text: t.config.cerrar_sesion, style: 'destructive', onPress: async () => { await logout(); router.replace('/(auth)/login'); } },
    ]);
  };

  const themeOptions: { id: ThemeMode; label: string; icon: string }[] = [
    { id: 'system', label: t.config.sistema, icon: '⚙️' },
    { id: 'light', label: t.config.claro, icon: '☀️' },
    { id: 'dark', label: t.config.oscuro, icon: '🌙' },
  ];

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <ScrollView testID="settings-scroll" contentContainerStyle={{ paddingBottom: 60, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}>
        <View style={s.header}>
          <TouchableOpacity testID="settings-back-btn" onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="chevron-back" size={22} color={theme.text} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>{t.config.titulo}</Text>
          <View style={{ width: touchTarget }} />
        </View>

        {/* Profile */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{t.config.perfil}</Text>
          <View style={s.card}>
            <View style={s.avatarRow}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{user?.name?.[0]?.toUpperCase() || 'U'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.userName}>{user?.name}</Text>
                <Text style={s.userEmail}>{user?.email}</Text>
              </View>
            </View>

            <View style={s.fieldRow}>
              <Text style={s.fieldLabel}>{t.config.nombre}</Text>
              {editName ? (
                <TextInput testID="settings-name-input" style={s.fieldInput} value={name} onChangeText={setName} autoFocus />
              ) : (
                <TouchableOpacity testID="edit-name-btn" onPress={() => setEditName(true)}>
                  <Text style={s.fieldValue}>{user?.name} <Text style={s.editTag}>{t.config.editar}</Text></Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={s.fieldRow}>
              <Text style={s.fieldLabel}>{t.config.ingreso_mensual}</Text>
              {editIncome ? (
                <TextInput testID="settings-income-input" style={s.fieldInput} value={income} onChangeText={setIncome} keyboardType="decimal-pad" autoFocus />
              ) : (
                <TouchableOpacity testID="edit-income-btn" onPress={() => setEditIncome(true)}>
                  <Text style={s.fieldValue}>${user?.monthly_income?.toLocaleString('es-MX') || 0} <Text style={s.editTag}>{t.config.editar}</Text></Text>
                </TouchableOpacity>
              )}
            </View>

            {(editName || editIncome) && (
              <TouchableOpacity testID="save-profile-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={saveProfile} disabled={saving}>
                {saving ? <ActivityIndicator color={theme.fabText} size="small" /> : <Text style={s.saveBtnText}>{t.config.guardar_cambios}</Text>}
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Appearance */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{t.config.apariencia}</Text>
          <View style={s.card}>
            <Text style={s.fieldLabel}>{t.config.tema}</Text>
            <View style={s.themeRow}>
              {themeOptions.map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  testID={`theme-${opt.id}`}
                  style={[s.themeBtn, themeMode === opt.id && s.themeBtnActive]}
                  onPress={() => setThemeMode(opt.id)}
                >
                  <Text style={{ fontSize: 20, marginBottom: 4 }}>{opt.icon}</Text>
                  <Text style={[s.themeBtnText, themeMode === opt.id && { color: theme.fabText }]}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>

        {/* App Info */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{t.config.acerca_de}</Text>
          <View style={s.card}>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>{t.config.app}</Text>
              <Text style={s.infoValue}>FinWise</Text>
            </View>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>{t.config.version}</Text>
              <Text style={s.infoValue}>1.0.0</Text>
            </View>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>{t.config.moneda}</Text>
              <Text style={s.infoValue}>USD ($)</Text>
            </View>
          </View>
        </View>

        {/* Logout */}
        <View style={[s.section, { paddingHorizontal: spacing.horizontal }]}>
          <TouchableOpacity testID="logout-btn" style={s.logoutBtn} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={20} color={theme.negative} />
            <Text style={s.logoutText}>{t.config.cerrar_sesion}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm },
    backBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },
    section: { paddingHorizontal: spacing.horizontal, marginBottom: spacing.lg },
    sectionTitle: { fontSize: fontSize.sm, fontWeight: '700', color: theme.text2, marginBottom: spacing.sm + 4, textTransform: 'uppercase', letterSpacing: 1 },
    card: { backgroundColor: theme.card, borderRadius: 16, padding: spacing.md, borderWidth: 1, borderColor: theme.border },
    avatarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md + 4, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: theme.border },
    avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center' },
    avatarText: { fontSize: fontSize.xl + 2, fontWeight: '800', color: theme.fabText },
    userName: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },
    userEmail: { fontSize: fontSize.sm, color: theme.text2, marginTop: 2 },
    fieldRow: { paddingVertical: spacing.sm + 4, borderBottomWidth: 1, borderBottomColor: theme.border },
    fieldLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4, fontWeight: '600' },
    fieldValue: { fontSize: fontSize.md, color: theme.text },
    fieldInput: { fontSize: fontSize.md, color: theme.text, backgroundColor: theme.inputBg, borderRadius: 8, padding: spacing.sm + 2, borderWidth: 1, borderColor: theme.accent },
    editTag: { color: theme.accent, fontSize: fontSize.xs },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 10, padding: spacing.sm + 4, alignItems: 'center', marginTop: spacing.md, minHeight: touchTarget, justifyContent: 'center' },
    saveBtnText: { color: theme.fabText, fontWeight: '700', fontSize: fontSize.sm + 1 },
    themeRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
    themeBtn: { flex: 1, padding: spacing.sm + 4, borderRadius: 12, borderWidth: 2, borderColor: theme.border, alignItems: 'center', minHeight: touchTarget + 12, justifyContent: 'center' },
    themeBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    themeBtnText: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text },
    infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm + 2, borderBottomWidth: 1, borderBottomColor: theme.border },
    infoLabel: { fontSize: fontSize.sm + 1, color: theme.text2 },
    infoValue: { fontSize: fontSize.sm + 1, fontWeight: '600', color: theme.text },
    logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: theme.negative + '22', borderRadius: 12, padding: spacing.md, borderWidth: 1, borderColor: theme.negative + '44', minHeight: touchTarget },
    logoutText: { fontSize: fontSize.md + 1, fontWeight: '700', color: theme.negative },
  });
