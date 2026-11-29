import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { api } from './api';
import type { MobileRole } from './auth';

const PUSH_TOKEN_KEY = 'cm.pushToken';

// Show notifications while the app is in the foreground too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: true }),
});

/**
 * Ask permission, get the Expo push token and register it with the API (POST /devices).
 * Idempotent: the API upserts by token.
 */
export async function registerForPush(): Promise<string | null> {
  if (!Device.isDevice) return null; // simulators can't receive push
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Campus Fix',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#11399A',
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.devices.register({ token, platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID', provider: 'EXPO' });
    await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
    return token;
  } catch (e) {
    console.warn('[push] registration failed', e);
    return null;
  }
}

/** Returns the stored token (sent with /auth/logout so the API deletes it). */
export async function unregisterPush(): Promise<string | null> {
  const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
  return token;
}

/** Deep link: the API puts { ticketId } in the push data. Role decides the screen. */
export function openFromNotification(data: unknown, role: MobileRole | null) {
  const ticketId = (data as { ticketId?: string } | undefined)?.ticketId;
  if (!ticketId || !role) return;
  router.push(role === 'REPORTER' ? { pathname: '/ticket/[id]', params: { id: ticketId } } : { pathname: '/task/[id]', params: { id: ticketId } });
}

/** Wire tap handling (warm + cold start). Returns an unsubscribe function. */
export function listenForNotificationTaps(getRole: () => MobileRole | null) {
  void Notifications.getLastNotificationResponseAsync().then((r) => {
    if (r) openFromNotification(r.notification.request.content.data, getRole());
  });
  const sub = Notifications.addNotificationResponseReceivedListener((r) => openFromNotification(r.notification.request.content.data, getRole()));
  return () => sub.remove();
}
