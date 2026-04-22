import React, { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  TextInput, Alert, ActivityIndicator, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../utils/api';

type ThemeMode = 'light' | 'dark' | 'system';

export default function SettingsScreen() {
  const { theme, themeMode, setThemeMode, isDark } = useTheme();
  const { user, token, logout, updateUser } = useAuth();
  const router = useRouter();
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
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: async () => { await logout(); router.replace('/(auth)/login'); } },
    ]);
  };

  const themeOptions: { id: ThemeMode; label: string; icon: string }[] = [
    { id: 'system', label: 'System', icon: '⚙️' },
    { id: 'light', label: 'Light', icon: '☀️' },
    { id: 'dark', label: 'Dark', icon: '🌙' },
  ];

  const s = styles(theme);
  return (
    <SafeAreaView style={s.container}>
      <ScrollView testID="settings-scroll" contentContainerStyle={{ paddingBottom: 60 }}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity testID="settings-back-btn" onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="chevron-back" size={22} color={theme.text} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Settings</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Profile */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Profile</Text>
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

            {/* Name Edit */}
            <View style={s.fieldRow}>
              <Text style={s.fieldLabel}>Full Name</Text>
              {editName ? (
                <TextInput testID="settings-name-input" style={s.fieldInput} value={name} onChangeText={setName} autoFocus />
              ) : (
                <TouchableOpacity testID="edit-name-btn" onPress={() => setEditName(true)}>
                  <Text style={s.fieldValue}>{user?.name} <Text style={s.editTag}>edit</Text></Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Income Edit */}
            <View style={s.fieldRow}>
              <Text style={s.fieldLabel}>Monthly Income</Text>
              {editIncome ? (
                <TextInput testID="settings-income-input" style={s.fieldInput} value={income} onChangeText={setIncome} keyboardType="decimal-pad" autoFocus />
              ) : (
                <TouchableOpacity testID="edit-income-btn" onPress={() => setEditIncome(true)}>
                  <Text style={s.fieldValue}>${user?.monthly_income?.toLocaleString() || 0} <Text style={s.editTag}>edit</Text></Text>
                </TouchableOpacity>
              )}
            </View>

            {(editName || editIncome) && (
              <TouchableOpacity testID="save-profile-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={saveProfile} disabled={saving}>
                {saving ? <ActivityIndicator color={theme.fabText} size="small" /> : <Text style={s.saveBtnText}>Save Changes</Text>}
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Appearance */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Appearance</Text>
          <View style={s.card}>
            <Text style={s.fieldLabel}>Theme</Text>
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
          <Text style={s.sectionTitle}>About</Text>
          <View style={s.card}>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>App</Text>
              <Text style={s.infoValue}>FinWise</Text>
            </View>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>Version</Text>
              <Text style={s.infoValue}>1.0.0</Text>
            </View>
            <View style={s.infoRow}>
              <Text style={s.infoLabel}>Currency</Text>
              <Text style={s.infoValue}>USD ($)</Text>
            </View>
          </View>
        </View>

        {/* Logout */}
        <View style={[s.section, { paddingHorizontal: 24 }]}>
          <TouchableOpacity testID="logout-btn" style={s.logoutBtn} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={20} color={theme.negative} />
            <Text style={s.logoutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
    backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
    section: { paddingHorizontal: 24, marginBottom: 24 },
    sectionTitle: { fontSize: 13, fontWeight: '700', color: theme.text2, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 },
    card: { backgroundColor: theme.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.border },
    avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: theme.border },
    avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: theme.accent, justifyContent: 'center', alignItems: 'center' },
    avatarText: { fontSize: 22, fontWeight: '800', color: theme.fabText },
    userName: { fontSize: 17, fontWeight: '700', color: theme.text },
    userEmail: { fontSize: 13, color: theme.text2, marginTop: 2 },
    fieldRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border },
    fieldLabel: { fontSize: 12, color: theme.text2, marginBottom: 4, fontWeight: '600' },
    fieldValue: { fontSize: 15, color: theme.text },
    fieldInput: { fontSize: 15, color: theme.text, backgroundColor: theme.inputBg, borderRadius: 8, padding: 10, borderWidth: 1, borderColor: theme.accent },
    editTag: { color: theme.accent, fontSize: 12 },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 10, padding: 12, alignItems: 'center', marginTop: 16 },
    saveBtnText: { color: theme.fabText, fontWeight: '700', fontSize: 14 },
    themeRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    themeBtn: { flex: 1, padding: 12, borderRadius: 12, borderWidth: 2, borderColor: theme.border, alignItems: 'center' },
    themeBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    themeBtnText: { fontSize: 13, fontWeight: '600', color: theme.text },
    infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.border },
    infoLabel: { fontSize: 14, color: theme.text2 },
    infoValue: { fontSize: 14, fontWeight: '600', color: theme.text },
    logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: theme.negative + '22', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.negative + '44' },
    logoutText: { fontSize: 16, fontWeight: '700', color: theme.negative },
  });
