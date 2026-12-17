import 'react-native-url-polyfill/auto'; // supabase-js needs the browser URL API, which React Native lacks
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

// These come from the .env file (see README). EXPO_PUBLIC_ variables are
// baked into the app at build time. The anon key is designed to be public:
// Row Level Security in schema.sql is what protects your data.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && anonKey);

export const supabase = createClient(url ?? 'https://not-configured.supabase.co', anonKey ?? 'missing', {
  auth: {
    storage: AsyncStorage,      // keep you signed in between app launches
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,  // that's for websites, not phone apps
  },
});

// Only refresh the sign-in token while the app is open: saves battery.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
