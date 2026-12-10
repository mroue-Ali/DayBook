import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import Navigation from './src/navigation';
import SetupScreen from './src/screens/SetupScreen';
import { isSupabaseConfigured } from './src/lib/supabase';

/** Status bar glyphs have to invert with the palette, which needs the context. */
function ThemedStatusBar() {
  const theme = useTheme();
  return <StatusBar style={theme.dark ? 'light' : 'dark'} />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {isSupabaseConfigured ? (
          <AuthProvider>
            <Navigation />
          </AuthProvider>
        ) : (
          <SetupScreen />
        )}
        <ThemedStatusBar />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
