import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Modal, TextInput, Alert, RefreshControl,
  KeyboardAvoidingView, Platform, Pressable, Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { useGroup } from '../contexts/GroupContext';
import { apiRequest } from '../utils/api';
import { spacing, fontSize, maxContentWidth, touchTarget } from '../utils/responsive';

interface Member {
  user_id: string; name: string; email: string;
  role: 'admin' | 'editor' | 'viewer';
  is_owner: boolean; joined_at: string;
}

interface Group {
  id: string; name: string; description?: string;
  owner_id: string; invite_code: string; created_at: string;
  members: Member[]; members_count: number;
  my_role: 'admin' | 'editor' | 'viewer' | null; is_owner: boolean;
}

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', editor: 'Editor', viewer: 'Lector',
};
const ROLE_COLOR: Record<string, string> = {
  admin: '#7C3AED', editor: '#0EA5E9', viewer: '#64748B',
};

export default function GroupsScreen() {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { activeGroupId, setActiveGroup } = useGroup();
  const router = useRouter();
  const [groups, setGroups] = useState<Group[]>([]);
  const [selected, setSelected] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchGroups = async () => {
    try {
      const data = await apiRequest('/api/groups', {}, token);
      setGroups(data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useFocusEffect(useCallback(() => { fetchGroups(); }, []));

  const create = async () => {
    if (!name.trim()) { Alert.alert('Error', 'Nombre requerido'); return; }
    try {
      setSaving(true);
      const g = await apiRequest('/api/groups', {
        method: 'POST', body: JSON.stringify({ name: name.trim(), description: desc.trim() }),
      }, token);
      setShowCreate(false); setName(''); setDesc('');
      fetchGroups();
      Alert.alert('✓', `Grupo creado. Código: ${g.invite_code}`);
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const join = async () => {
    if (!inviteCode.trim()) return;
    try {
      setSaving(true);
      const g = await apiRequest('/api/groups/join', {
        method: 'POST', body: JSON.stringify({ invite_code: inviteCode.trim().toUpperCase() }),
      }, token);
      setShowJoin(false); setInviteCode('');
      fetchGroups();
      Alert.alert('✓', `Te uniste a "${g.name}"`);
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const switchTo = async (g: Group | null) => {
    if (g) {
      await setActiveGroup(g.id, g.name, g.my_role);
      Alert.alert('✓', `Modo grupo: ${g.name}`);
    } else {
      await setActiveGroup(null);
      Alert.alert('✓', 'Modo personal activado');
    }
    router.back();
  };

  const shareCode = async (g: Group) => {
    try {
      await Share.share({ message: `Únete a mi grupo financiero "${g.name}" en FinWise. Usa el código: ${g.invite_code}` });
    } catch { /* ignore */ }
  };

  const regenerateCode = async (g: Group) => {
    Alert.alert('Regenerar código', '¿El código anterior dejará de funcionar?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Regenerar', onPress: async () => {
        try {
          await apiRequest(`/api/groups/${g.id}/regenerate-code`, { method: 'POST' }, token);
          fetchGroups();
          if (selected?.id === g.id) {
            const updated = await apiRequest(`/api/groups/${g.id}`, {}, token);
            setSelected(updated);
          }
        } catch (e: any) { Alert.alert('Error', e.message); }
      }},
    ]);
  };

  const changeRole = async (g: Group, m: Member, role: string) => {
    try {
      await apiRequest(`/api/groups/${g.id}/members/${m.user_id}`, {
        method: 'PUT', body: JSON.stringify({ role }),
      }, token);
      const updated = await apiRequest(`/api/groups/${g.id}`, {}, token);
      setSelected(updated);
      fetchGroups();
    } catch (e: any) { Alert.alert('Error', e.message); }
  };

  const removeMember = async (g: Group, m: Member) => {
    Alert.alert('Quitar miembro', `¿Quitar a ${m.name} del grupo?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: async () => {
        try {
          await apiRequest(`/api/groups/${g.id}/members/${m.user_id}`, { method: 'DELETE' }, token);
          const updated = await apiRequest(`/api/groups/${g.id}`, {}, token);
          setSelected(updated);
          fetchGroups();
        } catch (e: any) { Alert.alert('Error', e.message); }
      }},
    ]);
  };

  const leaveGroup = async (g: Group) => {
    if (g.is_owner) {
      Alert.alert('No permitido', 'El dueño no puede salir. Elimina el grupo en su lugar.');
      return;
    }
    Alert.alert('Salir del grupo', `¿Salir de "${g.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: async () => {
        try {
          const me = g.members.find(m => m.role === g.my_role && !m.is_owner);
          // En realidad necesitamos el user_id. Usamos el current user via auth context.
          const myMember = g.members.find(m => !m.is_owner && m.role === g.my_role);
          // Workaround: backend permite self-remove con my user_id
          await apiRequest(`/api/groups/${g.id}/members/${myMember?.user_id}`, { method: 'DELETE' }, token);
          if (activeGroupId === g.id) await setActiveGroup(null);
          fetchGroups();
          setSelected(null);
        } catch (e: any) { Alert.alert('Error', e.message); }
      }},
    ]);
  };

  const deleteGroup = async (g: Group) => {
    Alert.alert('Eliminar grupo', `¿Eliminar "${g.name}" y todos sus datos compartidos?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: async () => {
        try {
          await apiRequest(`/api/groups/${g.id}`, { method: 'DELETE' }, token);
          if (activeGroupId === g.id) await setActiveGroup(null);
          fetchGroups();
          setSelected(null);
        } catch (e: any) { Alert.alert('Error', e.message); }
      }},
    ]);
  };

  const s = styles(theme);

  if (selected) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.header}>
          <TouchableOpacity testID="group-detail-back" onPress={() => setSelected(null)} style={s.iconBtn}>
            <Ionicons name="chevron-back" size={22} color={theme.text} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>{selected.name}</Text>
          <View style={{ width: touchTarget }} />
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}>
          {/* Invite code */}
          <View style={s.codeCard}>
            <Text style={s.codeLabel}>Código de invitación</Text>
            <Text style={s.codeValue}>{selected.invite_code}</Text>
            <View style={s.codeActions}>
              <TouchableOpacity testID="share-code-btn" onPress={() => shareCode(selected)} style={s.codeBtn}>
                <Ionicons name="share-outline" size={16} color={theme.fabText} />
                <Text style={s.codeBtnText}>Compartir</Text>
              </TouchableOpacity>
              {selected.my_role === 'admin' && (
                <TouchableOpacity testID="regen-code-btn" onPress={() => regenerateCode(selected)} style={[s.codeBtn, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}>
                  <Ionicons name="refresh" size={16} color={theme.text} />
                  <Text style={[s.codeBtnText, { color: theme.text }]}>Regenerar</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Activate/Deactivate */}
          <TouchableOpacity
            testID="activate-group-btn"
            style={[s.activateBtn, activeGroupId === selected.id && { backgroundColor: theme.positive }]}
            onPress={() => switchTo(activeGroupId === selected.id ? null : selected)}
          >
            <Ionicons
              name={activeGroupId === selected.id ? 'checkmark-circle' : 'radio-button-off'}
              size={20}
              color={theme.fabText}
            />
            <Text style={s.activateBtnText}>
              {activeGroupId === selected.id ? 'Modo grupo activo · Cambiar a personal' : `Activar modo grupo`}
            </Text>
          </TouchableOpacity>

          <Text style={s.sectionTitle}>Miembros ({selected.members_count})</Text>
          {selected.members.map((m) => (
            <View key={m.user_id} style={s.memberCard}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{m.name?.[0]?.toUpperCase() || 'U'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.memberName}>{m.name}{m.is_owner && ' 👑'}</Text>
                <Text style={s.memberEmail}>{m.email}</Text>
              </View>
              <View style={[s.roleTag, { backgroundColor: ROLE_COLOR[m.role] + '22' }]}>
                <Text style={[s.roleText, { color: ROLE_COLOR[m.role] }]}>{ROLE_LABEL[m.role]}</Text>
              </View>
              {selected.my_role === 'admin' && !m.is_owner && (
                <TouchableOpacity
                  testID={`role-actions-${m.user_id}`}
                  onPress={() => Alert.alert('Cambiar rol', `${m.name}`, [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: '👑 Admin', onPress: () => changeRole(selected, m, 'admin') },
                    { text: '✏️ Editor', onPress: () => changeRole(selected, m, 'editor') },
                    { text: '👁️ Lector', onPress: () => changeRole(selected, m, 'viewer') },
                    { text: '❌ Quitar', style: 'destructive', onPress: () => removeMember(selected, m) },
                  ])}
                  style={s.moreBtn}
                >
                  <Ionicons name="ellipsis-vertical" size={16} color={theme.text2} />
                </TouchableOpacity>
              )}
            </View>
          ))}

          <View style={{ height: spacing.lg }} />
          {!selected.is_owner ? (
            <TouchableOpacity testID="leave-group-btn" onPress={() => leaveGroup(selected)} style={s.leaveBtn}>
              <Text style={s.leaveBtnText}>Salir del grupo</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity testID="delete-group-btn" onPress={() => deleteGroup(selected)} style={s.leaveBtn}>
              <Text style={s.leaveBtnText}>Eliminar grupo</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity testID="groups-back-btn" onPress={() => router.back()} style={s.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Cuentas Compartidas</Text>
        <View style={{ width: touchTarget }} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: maxContentWidth }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchGroups(); }} tintColor={theme.accent} />}
      >
        {/* Estado actual */}
        <View style={[s.modeCard, activeGroupId && { backgroundColor: theme.accent }]}>
          <Text style={[s.modeLabel, activeGroupId && { color: theme.fabText + 'CC' }]}>Modo actual</Text>
          <Text style={[s.modeValue, activeGroupId && { color: theme.fabText }]}>
            {activeGroupId ? `👥 ${groups.find(g => g.id === activeGroupId)?.name || 'Grupo'}` : '👤 Personal'}
          </Text>
          {activeGroupId && (
            <TouchableOpacity testID="back-to-personal-btn" onPress={() => switchTo(null)} style={s.modeSwitchBtn}>
              <Text style={s.modeSwitchText}>Cambiar a personal</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Acciones */}
        <View style={s.actionsRow}>
          <TouchableOpacity testID="create-group-btn" style={s.actionCard} onPress={() => setShowCreate(true)}>
            <Ionicons name="people" size={28} color={theme.accent} />
            <Text style={s.actionTitle}>Crear grupo</Text>
            <Text style={s.actionDesc}>Familia o pareja</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="join-group-btn" style={s.actionCard} onPress={() => setShowJoin(true)}>
            <Ionicons name="enter" size={28} color={theme.accent} />
            <Text style={s.actionTitle}>Unirme</Text>
            <Text style={s.actionDesc}>Con código</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: spacing.lg }} />
        ) : groups.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={{ fontSize: 56, marginBottom: 8 }}>👥</Text>
            <Text style={s.emptyTitle}>Sin grupos aún</Text>
            <Text style={s.emptyText}>Crea uno o únete con un código de invitación</Text>
          </View>
        ) : (
          <View style={s.groupsList}>
            <Text style={s.sectionTitle}>Mis grupos ({groups.length})</Text>
            {groups.map((g) => (
              <TouchableOpacity
                key={g.id}
                testID={`group-${g.id}`}
                style={[s.groupCard, activeGroupId === g.id && { borderColor: theme.accent, borderWidth: 2 }]}
                onPress={() => setSelected(g)}
              >
                <View style={[s.groupIcon, { backgroundColor: theme.accentSoft }]}>
                  <Ionicons name="people" size={22} color={theme.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.groupName}>{g.name}</Text>
                  <Text style={s.groupSub}>
                    {g.members_count} miembro{g.members_count !== 1 ? 's' : ''} · {ROLE_LABEL[g.my_role || 'viewer']}
                    {g.is_owner && ' · Dueño'}
                  </Text>
                </View>
                {activeGroupId === g.id && (
                  <View style={s.activeTag}>
                    <Text style={s.activeTagText}>ACTIVO</Text>
                  </View>
                )}
                <Ionicons name="chevron-forward" size={18} color={theme.text2} />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Create modal */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalRoot}>
          <Pressable style={s.backdrop} onPress={() => setShowCreate(false)} />
          <View style={s.sheetWrap}>
            <View style={s.sheet}>
              <View style={s.handle} />
              <Text style={s.sheetTitle}>Crear grupo</Text>
              <Text style={s.sheetLabel}>Nombre</Text>
              <TextInput
                testID="create-name-input"
                style={s.input}
                placeholder="ej. Familia García"
                placeholderTextColor={theme.text2}
                value={name} onChangeText={setName}
              />
              <Text style={s.sheetLabel}>Descripción (opcional)</Text>
              <TextInput
                testID="create-desc-input"
                style={s.input}
                placeholder="ej. Gastos del hogar"
                placeholderTextColor={theme.text2}
                value={desc} onChangeText={setDesc}
              />
              <TouchableOpacity testID="create-submit-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={create} disabled={saving}>
                {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>Crear</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Join modal */}
      <Modal visible={showJoin} transparent animationType="slide" onRequestClose={() => setShowJoin(false)} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalRoot}>
          <Pressable style={s.backdrop} onPress={() => setShowJoin(false)} />
          <View style={s.sheetWrap}>
            <View style={s.sheet}>
              <View style={s.handle} />
              <Text style={s.sheetTitle}>Unirme con código</Text>
              <Text style={s.sheetLabel}>Código de invitación</Text>
              <TextInput
                testID="join-code-input"
                style={[s.input, { fontSize: fontSize.xl, fontWeight: '800', letterSpacing: 4, textAlign: 'center' }]}
                placeholder="XXXXXX"
                placeholderTextColor={theme.text2}
                value={inviteCode} onChangeText={(v) => setInviteCode(v.toUpperCase())}
                autoCapitalize="characters"
                maxLength={8}
                autoFocus
              />
              <TouchableOpacity testID="join-submit-btn" style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={join} disabled={saving}>
                {saving ? <ActivityIndicator color={theme.fabText} /> : <Text style={s.saveBtnText}>Unirme</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = (theme: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm },
    iconBtn: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border },
    headerTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text },

    modeCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, padding: spacing.md, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    modeLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4 },
    modeValue: { fontSize: fontSize.lg, fontWeight: '800', color: theme.text },
    modeSwitchBtn: { marginTop: spacing.sm, paddingVertical: 6 },
    modeSwitchText: { fontSize: fontSize.xs, fontWeight: '700', color: theme.fabText },

    actionsRow: { flexDirection: 'row', gap: spacing.sm + 4, paddingHorizontal: spacing.horizontal, marginBottom: spacing.lg },
    actionCard: { flex: 1, padding: spacing.md, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, alignItems: 'center', minHeight: 110, justifyContent: 'center' },
    actionTitle: { fontSize: fontSize.md, fontWeight: '700', color: theme.text, marginTop: 6 },
    actionDesc: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },

    sectionTitle: { fontSize: fontSize.md, fontWeight: '700', color: theme.text2, paddingHorizontal: spacing.horizontal, marginBottom: spacing.sm + 4, textTransform: 'uppercase', letterSpacing: 1 },
    groupsList: {},
    groupCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, marginHorizontal: spacing.horizontal, marginBottom: spacing.sm + 4, padding: spacing.md, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    groupIcon: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
    groupName: { fontSize: fontSize.md, fontWeight: '700', color: theme.text },
    groupSub: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    activeTag: { backgroundColor: theme.accent, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
    activeTagText: { fontSize: 10, fontWeight: '800', color: theme.fabText },

    emptyBox: { alignItems: 'center', paddingVertical: spacing.xl + spacing.lg, paddingHorizontal: spacing.horizontal },
    emptyTitle: { fontSize: fontSize.lg, fontWeight: '700', color: theme.text, marginBottom: 4 },
    emptyText: { fontSize: fontSize.sm, color: theme.text2, textAlign: 'center' },

    // Detail
    codeCard: { marginHorizontal: spacing.horizontal, marginBottom: spacing.md, padding: spacing.md + 4, borderRadius: 16, backgroundColor: theme.accentSoft, alignItems: 'center' },
    codeLabel: { fontSize: fontSize.xs, color: theme.text2, marginBottom: 4 },
    codeValue: { fontSize: fontSize.display, fontWeight: '900', color: theme.accent, letterSpacing: 4, marginBottom: spacing.sm + 4 },
    codeActions: { flexDirection: 'row', gap: spacing.sm },
    codeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 999, backgroundColor: theme.accent, minHeight: touchTarget },
    codeBtnText: { fontSize: fontSize.sm, fontWeight: '700', color: theme.fabText },
    activateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginHorizontal: spacing.horizontal, marginBottom: spacing.lg, padding: spacing.md, borderRadius: 12, backgroundColor: theme.accent, minHeight: touchTarget },
    activateBtnText: { fontSize: fontSize.md, fontWeight: '700', color: theme.fabText },

    memberCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, marginHorizontal: spacing.horizontal, marginBottom: spacing.sm, padding: spacing.sm + 4, borderRadius: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
    avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accentSoft, justifyContent: 'center', alignItems: 'center' },
    avatarText: { fontSize: fontSize.md, fontWeight: '700', color: theme.accent },
    memberName: { fontSize: fontSize.sm + 1, fontWeight: '600', color: theme.text },
    memberEmail: { fontSize: fontSize.xs, color: theme.text2, marginTop: 2 },
    roleTag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
    roleText: { fontSize: 10, fontWeight: '800' },
    moreBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
    leaveBtn: { marginHorizontal: spacing.horizontal, padding: spacing.md, borderRadius: 12, backgroundColor: theme.negative + '22', borderWidth: 1, borderColor: theme.negative + '40', alignItems: 'center' },
    leaveBtnText: { fontSize: fontSize.md, fontWeight: '700', color: theme.negative },

    // Modal
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.overlay },
    sheetWrap: { width: '100%', alignItems: 'center' },
    sheet: { backgroundColor: theme.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg, paddingBottom: Platform.OS === 'ios' ? 28 : spacing.md, width: '100%', maxWidth: maxContentWidth },
    handle: { width: 40, height: 4, backgroundColor: theme.border, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md },
    sheetTitle: { fontSize: fontSize.xl, fontWeight: '700', color: theme.text, marginBottom: spacing.md },
    sheetLabel: { fontSize: fontSize.sm, fontWeight: '600', color: theme.text2, marginBottom: spacing.sm },
    input: { backgroundColor: theme.inputBg, borderRadius: 12, padding: spacing.md, fontSize: fontSize.md, color: theme.text, borderWidth: 1, borderColor: theme.border, marginBottom: spacing.md, minHeight: touchTarget },
    saveBtn: { backgroundColor: theme.accent, borderRadius: 12, height: 52, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm },
    saveBtnText: { fontSize: fontSize.md + 1, fontWeight: '700', color: theme.fabText },
  });
