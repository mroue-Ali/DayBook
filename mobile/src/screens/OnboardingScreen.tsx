import React, { useState } from 'react';
import { Text, View } from 'react-native';

import { createHousehold, joinHousehold } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { makeStyles } from '../context/ThemeContext';
import {
  Avatar,
  Button,
  Card,
  ErrorNote,
  FadeIn,
  Field,
  Input,
  Screen,
  Segmented,
} from '../components/ui';
import { spacing, type } from '../lib/theme';
import * as haptics from '../lib/haptics';

/**
 * Shown once, after signing up: either start a household or join the one your
 * partner already made, using their invite code.
 */
export default function OnboardingScreen() {
  const { refreshHousehold, signOut, session } = useAuth();
  const s = useStyles();

  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [householdName, setHouseholdName] = useState('Our money');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const name = displayName.trim() || session?.user?.email?.split('@')[0] || 'Me';

    setBusy(true);
    try {
      if (mode === 'create') {
        if (!householdName.trim()) throw new Error('Give your household a name.');
        await createHousehold(householdName.trim(), name);
      } else {
        if (!code.trim()) throw new Error('Enter the invite code.');
        await joinHousehold(code.trim(), name);
      }
      haptics.succeeded();
      await refreshHousehold();
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeIn from={20}>
        <View style={s.header}>
          <Avatar icon={mode === 'create' ? 'sparkle' : 'users'} tone="accent" size={56} />
          <Text style={s.title}>Almost there</Text>
          <Text style={s.body}>
            A household is the shared space the two of you both see. Start a new one, or join the
            one your partner already made.
          </Text>
        </View>
      </FadeIn>

      <FadeIn delay={80}>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'create', label: 'Create new' },
            { value: 'join', label: 'Join existing' },
          ]}
        />
      </FadeIn>

      <FadeIn delay={140}>
        <Card>
          <Field label="Your name" hint="Shown next to the entries you add.">
            <Input
              icon="user"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Ali"
              autoCapitalize="words"
            />
          </Field>

          {mode === 'create' ? (
            <Field label="Household name">
              <Input
                icon="home"
                value={householdName}
                onChangeText={setHouseholdName}
                placeholder="Our money"
                autoCapitalize="words"
              />
            </Field>
          ) : (
            <Field label="Invite code" hint="Six characters, from the More tab on the other phone.">
              <Input
                icon="users"
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                placeholder="A1B2C3"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={6}
                style={s.code}
              />
            </Field>
          )}

          <ErrorNote>{error}</ErrorNote>

          <Button
            title={mode === 'create' ? 'Create household' : 'Join household'}
            size="lg"
            icon="arrowRight"
            onPress={submit}
            loading={busy}
            full
          />
        </Card>
      </FadeIn>

      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  header: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl },
  title: { ...type.h1, color: t.colors.text },
  body: {
    ...type.body,
    color: t.colors.muted,
    textAlign: 'center',
    maxWidth: 320,
  },
  code: { fontSize: 20, fontWeight: '700', letterSpacing: 6 },
}));
