import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { supabase } from '../lib/supabase';
import { makeStyles, useTheme } from '../context/ThemeContext';
import {
  Button,
  Card,
  ErrorNote,
  FadeIn,
  Field,
  Icon,
  InfoNote,
  Input,
  Screen,
} from '../components/ui';
import { elevation, radius, spacing, type } from '../lib/theme';
import * as haptics from '../lib/haptics';

export default function SignInScreen() {
  const s = useStyles();
  const theme = useTheme();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      haptics.failed();
      return setError('Enter your email and password.');
    }
    if (mode === 'signup' && password.length < 6) {
      haptics.failed();
      return setError('Password must be at least 6 characters.');
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;

        // With email confirmation enabled, no session comes back yet.
        if (!data.session) {
          setNotice('Check your email to confirm the account, then sign in.');
          setMode('signin');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
      // On success the auth listener in AuthContext swaps the screen out.
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FadeIn from={20}>
          <View style={s.brand}>
            <LinearGradient
              colors={theme.brandGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.mark}
            >
              <Icon name="wallet" size={30} color="#FFFFFF" strokeWidth={2} />
            </LinearGradient>

            <Text style={s.title}>my money</Text>
            <Text style={s.tagline}>
              What you have, what you owe, and what you are owed — shared between the two of you.
            </Text>
          </View>
        </FadeIn>

        <FadeIn delay={100}>
          <Card>
            <Field label="Email">
              <Input
                icon="mail"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
              />
            </Field>

            <Field label="Password">
              <Input
                icon="lock"
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                secureTextEntry={!reveal}
                autoCapitalize="none"
                onSubmitEditing={submit}
                returnKeyType="go"
                trailing={
                  <Pressable onPress={() => setReveal((v) => !v)} hitSlop={10}>
                    <Icon
                      name={reveal ? 'eyeOff' : 'eye'}
                      size={18}
                      color={theme.colors.faint}
                    />
                  </Pressable>
                }
              />
            </Field>

            <ErrorNote>{error}</ErrorNote>
            <InfoNote>{notice}</InfoNote>

            <Button
              title={mode === 'signin' ? 'Sign in' : 'Create account'}
              size="lg"
              onPress={submit}
              loading={busy}
              full
            />
          </Card>
        </FadeIn>

        <FadeIn delay={160}>
          <Button
            title={
              mode === 'signin'
                ? 'New here? Create an account'
                : 'Already have an account? Sign in'
            }
            variant="ghost"
            onPress={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setError(null);
              setNotice(null);
            }}
          />
        </FadeIn>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  brand: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxxl, paddingBottom: spacing.xxl },
  mark: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation(t, 2),
  },
  title: { ...type.h1, fontSize: 32, color: t.colors.text },
  tagline: {
    ...type.small,
    color: t.colors.muted,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 20,
  },
}));
