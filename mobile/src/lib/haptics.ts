import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Web falls back to the Vibration API, which browsers mostly ignore and which
// feels wrong on a desktop anyway — so native only. Every call is fire-and-forget:
// feedback that fails is never worth interrupting the interaction for.

const enabled = Platform.OS === 'ios' || Platform.OS === 'android';

/** Light tick for selection changes: tabs, chips, segmented controls, keypad. */
export function tapped() {
  if (!enabled) return;
  Haptics.selectionAsync().catch(() => {});
}

/** Slightly weightier press, for primary buttons. */
export function pressed() {
  if (!enabled) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** Something was saved. */
export function succeeded() {
  if (!enabled) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** Validation failed or the server refused. */
export function failed() {
  if (!enabled) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}

/** Destructive confirmation, e.g. a long-press that arms a delete. */
export function warned() {
  if (!enabled) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}
