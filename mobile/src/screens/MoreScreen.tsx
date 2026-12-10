import React, { useCallback, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';

import { getMembers } from '../lib/api';
import type { HouseholdMember } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme, useThemeMode, type ThemeMode } from '../context/ThemeContext';
import {
  AppHeader,
  Avatar,
  Button,
  Card,
  ConfirmSheet,
  Divider,
  ErrorNote,
  FadeIn,
  Icon,
  PressableScale,
  Row,
  Screen,
  SectionHeader,
  Sheet,
} from '../components/ui';
import { radius, spacing, type } from '../lib/theme';
import * as haptics from '../lib/haptics';
import type { RootStackParamList } from '../navigation';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: 'phone' | 'sun' | 'moon' }[] = [
  { value: 'system', label: 'System', icon: 'phone' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

export default function MoreScreen() {
  const { household, session, signOut } = useAuth();
  const navigation = useNavigation<Nav>();
  const { mode, setMode } = useThemeMode();
  const s = useStyles();
  const theme = useTheme();

  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [copied, setCopied] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!household) return;
    try {
      setMembers(await getMembers(household.id));
    } catch (e: any) {
      setError(e.message);
    }
  }, [household]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function copyCode() {
    if (!household) return;
    await Clipboard.setStringAsync(household.invite_code);
    haptics.succeeded();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function shareCode() {
    if (!household) return;
    const message = `Join our "${household.name}" budget in my money with code: ${household.invite_code}`;
    try {
      if (Platform.OS === 'web') {
        await copyCode();
      } else {
        await Share.share({ message });
      }
    } catch {
      // The share sheet was dismissed — nothing to report.
    }
  }

  return (
    <Screen header={<AppHeader title="More" subtitle={household?.name ?? undefined} large />} tabBar>
      <ErrorNote>{error}</ErrorNote>

      {/* Invite */}
      <FadeIn>
        <Card>
          <View style={s.inviteHead}>
            <Avatar icon="users" tone="accent" />
            <View style={s.inviteMain}>
              <Text style={s.inviteTitle}>Share this household</Text>
              <Text style={s.inviteSub}>
                {members.length} member{members.length === 1 ? '' : 's'} · everyone sees the same data
              </Text>
            </View>
          </View>

          <PressableScale style={s.codeBox} onPress={copyCode} scaleTo={0.98}>
            <View style={s.codeMain}>
              <Text style={s.codeLabel}>INVITE CODE</Text>
              <Text style={s.code}>{household?.invite_code ?? '······'}</Text>
            </View>
            <Icon
              name={copied ? 'check' : 'copy'}
              size={20}
              color={theme.colors.accent}
              strokeWidth={2.2}
            />
          </PressableScale>

          <Button
            title={Platform.OS === 'web' ? (copied ? 'Copied' : 'Copy code') : 'Share invite'}
            variant="secondary"
            icon={Platform.OS === 'web' ? 'copy' : 'share'}
            onPress={shareCode}
          />
          <Button
            title="How does joining work?"
            variant="ghost"
            size="sm"
            onPress={() => setInviteOpen(true)}
          />
        </Card>
      </FadeIn>

      {/* Members */}
      <FadeIn delay={60}>
        <SectionHeader title="Members" />
        <Card flush>
          {members.map((m, i) => (
            <React.Fragment key={m.user_id}>
              {i > 0 && <Divider inset={spacing.lg} />}
              <Row
                icon="user"
                iconTone={m.user_id === session?.user?.id ? 'accent' : 'neutral'}
                title={m.display_name ?? 'Unnamed'}
                subtitle={m.user_id === session?.user?.id ? 'You' : 'Partner'}
              />
            </React.Fragment>
          ))}
        </Card>
      </FadeIn>

      {/* Appearance */}
      <FadeIn delay={120}>
        <SectionHeader title="Appearance" />
        <Card>
          <View style={s.themeRow}>
            {THEME_OPTIONS.map((option) => {
              const active = mode === option.value;
              return (
                <PressableScale
                  key={option.value}
                  style={[s.themeTile, active && s.themeTileActive]}
                  onPress={() => setMode(option.value)}
                  scaleTo={0.95}
                >
                  <Icon
                    name={option.icon}
                    size={20}
                    color={active ? theme.colors.accent : theme.colors.muted}
                    strokeWidth={2}
                  />
                  <Text style={[s.themeLabel, active && s.themeLabelActive]}>{option.label}</Text>
                </PressableScale>
              );
            })}
          </View>
        </Card>
      </FadeIn>

      {/* Manage */}
      <FadeIn delay={180}>
        <SectionHeader title="Manage" />
        <Card flush>
          <Row
            icon="wallet"
            iconTone="accent"
            title="Accounts"
            subtitle="Cash, bank, wallets, cards"
            chevron
            onPress={() => navigation.navigate('Accounts')}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="refresh"
            iconTone="accent"
            title="Recurring payments"
            subtitle="Monthly and yearly bills"
            chevron
            onPress={() => navigation.navigate('Recurring')}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="tag"
            iconTone="accent"
            title="Categories"
            subtitle="Add, rename or hide"
            chevron
            onPress={() => navigation.navigate('Categories')}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="pie"
            iconTone="accent"
            title="Monthly report"
            subtitle="Where the money went"
            chevron
            onPress={() => navigation.navigate('Report')}
          />
        </Card>
      </FadeIn>

      {/* Account */}
      <FadeIn delay={240}>
        <SectionHeader title="Account" />
        <Card flush>
          <Row icon="mail" title="Signed in as" subtitle={session?.user?.email ?? '—'} />
          <Divider inset={spacing.lg} />
          <Row
            icon="logout"
            iconTone="expense"
            title="Sign out"
            subtitle="You will need your password again"
            onPress={() => setSigningOut(true)}
          />
        </Card>
      </FadeIn>

      <Sheet visible={inviteOpen} onClose={() => setInviteOpen(false)} title="Joining a household">
        <Text style={s.sheetBody}>
          Your partner installs the app and signs up with their own email. On the screen right
          after signing up they pick <Text style={s.strong}>Join existing</Text> and type in the
          six-character code above.
        </Text>
        <Text style={s.sheetBody}>
          From then on you both see and edit exactly the same accounts, transactions and debts.
        </Text>
        <Button title="Got it" variant="subtle" onPress={() => setInviteOpen(false)} />
      </Sheet>

      <ConfirmSheet
        visible={signingOut}
        title="Sign out?"
        body="Your data stays safe in the cloud — you just need to sign back in to see it."
        confirmLabel="Sign out"
        onConfirm={() => {
          setSigningOut(false);
          signOut();
        }}
        onCancel={() => setSigningOut(false)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  inviteHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  inviteMain: { flex: 1, gap: 3 },
  inviteTitle: { ...type.h3, color: t.colors.text },
  inviteSub: { ...type.small, color: t.colors.muted },

  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: t.colors.accentSoft,
    borderWidth: 1,
    borderColor: t.colors.accentBorder,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.sm,
  },
  codeMain: { flex: 1, gap: 2 },
  codeLabel: { ...type.overline, color: t.colors.accent, opacity: 0.75 },
  code: { fontSize: 26, fontWeight: '700', letterSpacing: 5, color: t.colors.accent },

  themeRow: { flexDirection: 'row', gap: spacing.sm },
  themeTile: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: t.colors.well,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  themeTileActive: { backgroundColor: t.colors.accentSoft, borderColor: t.colors.accentBorder },
  themeLabel: { ...type.smallMed, color: t.colors.muted },
  themeLabelActive: { color: t.colors.accent },

  sheetBody: { ...type.body, color: t.colors.muted },
  strong: { color: t.colors.text, fontWeight: '700' },
}));
