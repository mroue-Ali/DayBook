import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** False until mobile/.env is filled in; App.tsx shows setup instructions instead. */
export const isSupabaseConfigured = Boolean(url && anonKey);

// createClient rejects an empty URL, so fall back to a placeholder that is
// never actually called — the app renders the setup screen in that case.
export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  anonKey || 'placeholder-anon-key',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      // React Native has no URL bar to read a session out of.
      detectSessionInUrl: false,
    },
  }
);
