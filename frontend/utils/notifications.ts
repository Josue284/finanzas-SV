import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { apiRequest } from './api';

// Configuración global del manejador de notificaciones (foreground)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowAlert: true,
  } as any),
});

let permissionsRequested = false;

export async function requestNotificationPermissions(): Promise<boolean> {
  if (permissionsRequested) {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  }
  permissionsRequested = true;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('budget-alerts', {
        name: 'Alertas de Presupuesto',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#4338CA',
      });
    } catch (e) { /* ignore */ }
  }

  return finalStatus === 'granted';
}

export async function registerPushTokenIfPossible(authToken: string | null): Promise<void> {
  try {
    const granted = await requestNotificationPermissions();
    if (!granted || !authToken) return;
    let pushToken: string | null = null;
    try {
      const result = await Notifications.getExpoPushTokenAsync();
      pushToken = result.data;
    } catch {
      try {
        const dev = await Notifications.getDevicePushTokenAsync();
        pushToken = (dev as any).data || null;
      } catch { /* skip */ }
    }
    if (pushToken) {
      await apiRequest('/api/notifications/register-push', {
        method: 'POST',
        body: JSON.stringify({ token: pushToken, platform: Platform.OS }),
      }, authToken);
    }
  } catch (e) {
    // Sin tokens push (web, simulador) — silencioso
  }
}

export async function presentLocalNotification(title: string, body: string, data?: any): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: data || {},
        sound: 'default',
      },
      trigger: null, // inmediato
    });
  } catch (e) {
    // ignorar — fallback ya cubierto por badge en UI
  }
}

export async function setBadgeCount(count: number): Promise<void> {
  try { await Notifications.setBadgeCountAsync(count); } catch { /* ignore */ }
}
