import React from 'react';
import { Platform, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { makeStyles, useTheme } from '../context/ThemeContext';
import { Card, FadeIn, Icon, InfoNote, Screen } from '../components/ui';
import { elevation, radius, spacing, type } from '../lib/theme';

/** RN has no cross-platform monospace alias; these are the built-in names. */
const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, monospace',
})!;

const STEPS = [
  'Create a free project at supabase.com.',
  'Open the SQL Editor, paste in supabase/schema.sql from this repo, and run it.',
  'Go to Project Settings → API and copy the Project URL and the anon public key.',
  'Copy mobile/.env.example to mobile/.env and paste both values in.',
  'Restart the dev server with: npx expo start -c',
];

/** Shown instead of the app when mobile/.env has not been filled in yet. */
export default function SetupScreen() {
  const s = useStyles();
  const theme = useTheme();

  return (
    <Screen>
      <FadeIn from={20}>
        <View style={s.header}>
          <LinearGradient
            colors={theme.brandGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.mark}
          >
            <Icon name="settings" size={28} color="#FFFFFF" strokeWidth={2} />
          </LinearGradient>
          <Text style={s.title}>One step left</Text>
          <Text style={s.body}>
            The app needs your Supabase project details before it can store anything.
          </Text>
        </View>
      </FadeIn>

      <FadeIn delay={80}>
        <Card>
          {STEPS.map((step, i) => (
            <View key={i} style={s.step}>
              <View style={s.bullet}>
                <Text style={s.bulletText}>{i + 1}</Text>
              </View>
              <Text style={s.stepText}>{step}</Text>
            </View>
          ))}
        </Card>
      </FadeIn>

      <FadeIn delay={140}>
        <Card>
          <Text style={s.caption}>mobile/.env should end up looking like this:</Text>
          <View style={s.code}>
            <Text style={s.codeText}>EXPO_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co</Text>
            <Text style={s.codeText}>EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...</Text>
          </View>
          <InfoNote>
            The anon key is meant to be public — Row Level Security is what protects your data.
            The service_role key must never go in here.
          </InfoNote>
        </Card>
      </FadeIn>
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  header: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl },
  mark: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation(t, 2),
  },
  title: { ...type.h1, color: t.colors.text },
  body: { ...type.body, color: t.colors.muted, textAlign: 'center', maxWidth: 320 },

  step: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', paddingVertical: spacing.sm },
  bullet: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: t.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletText: { ...type.smallMed, color: t.colors.accent, fontWeight: '700' },
  stepText: { ...type.body, color: t.colors.text, flex: 1 },

  caption: { ...type.small, color: t.colors.muted },
  code: {
    backgroundColor: t.colors.well,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  codeText: { fontFamily: MONO, fontSize: 12, color: t.colors.text },
}));
