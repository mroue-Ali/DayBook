import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  useNavigation,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from './context/AuthContext';
import { makeStyles, useTheme } from './context/ThemeContext';
import { Icon, type IconName } from './components/Icon';
import { Loading, PressableScale, Row, Sheet, Divider } from './components/ui';
import { elevation, radius, spacing, type } from './lib/theme';
import * as haptics from './lib/haptics';
import type { DebtDirection, TxKind } from './lib/types';

import SignInScreen from './screens/SignInScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import HomeScreen from './screens/HomeScreen';
import TransactionsScreen from './screens/TransactionsScreen';
import AddTransactionScreen from './screens/AddTransactionScreen';
import DebtsScreen from './screens/DebtsScreen';
import AddDebtScreen from './screens/AddDebtScreen';
import SettleDebtScreen from './screens/SettleDebtScreen';
import AccountsScreen from './screens/AccountsScreen';
import ReportScreen from './screens/ReportScreen';
import MoreScreen from './screens/MoreScreen';
import CategoriesScreen from './screens/CategoriesScreen';
import RecurringScreen from './screens/RecurringScreen';
import AddRecurringScreen from './screens/AddRecurringScreen';
import PayRecurringScreen from './screens/PayRecurringScreen';

export type TabParamList = {
  Home: undefined;
  Activity: undefined;
  Debts: undefined;
  More: undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;
  /** With an `id`, edits that transaction instead of adding one. */
  AddTransaction: { kind?: TxKind; id?: string };
  AddDebt: { direction?: DebtDirection };
  SettleDebt: { debtId: string };
  Accounts: undefined;
  Report: undefined;
  Categories: undefined;
  Recurring: undefined;
  /** With an `id`, edits that recurring payment instead of adding one. */
  AddRecurring: { id?: string };
  PayRecurring: { id: string };
};

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

const TAB_META: Record<keyof TabParamList, { icon: IconName; label: string }> = {
  Home: { icon: 'home', label: 'Home' },
  Activity: { icon: 'list', label: 'Activity' },
  Debts: { icon: 'swap', label: 'Debts' },
  More: { icon: 'settings', label: 'More' },
};

/**
 * Floating tab bar with a central add button. The default bar can't host a
 * raised action in the middle, and its stock look is the most dated thing on
 * the screen, so the whole thing is drawn here.
 */
function TabBar({ state, navigation }: BottomTabBarProps) {
  const s = useTabStyles();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const stack = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [addOpen, setAddOpen] = useState(false);

  const routes = state.routes;
  const half = Math.ceil(routes.length / 2);

  function renderTab(route: (typeof routes)[number], index: number) {
    const focused = state.index === index;
    const meta = TAB_META[route.name as keyof TabParamList];

    return (
      <Pressable
        key={route.key}
        style={s.tab}
        accessibilityRole="button"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={meta.label}
        onPress={() => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (focused || event.defaultPrevented) return;
          haptics.tapped();
          navigation.navigate(route.name);
        }}
      >
        <View style={[s.iconWrap, focused && s.iconWrapActive]}>
          <Icon
            name={meta.icon}
            size={21}
            color={focused ? theme.colors.accent : theme.colors.faint}
            strokeWidth={focused ? 2.2 : 1.9}
          />
        </View>
        <Text style={[s.label, focused && s.labelActive]}>{meta.label}</Text>
      </Pressable>
    );
  }

  function go(screen: keyof RootStackParamList, params?: object) {
    setAddOpen(false);
    // Let the sheet finish closing before the modal pushes over it.
    setTimeout(() => stack.navigate(screen as any, params as any), 180);
  }

  return (
    <>
      <View style={[s.wrap, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <View style={s.bar}>
          {routes.slice(0, half).map((route, i) => renderTab(route, i))}

          <PressableScale
            style={s.fab}
            scaleTo={0.9}
            feedback={false}
            onPress={() => {
              haptics.pressed();
              setAddOpen(true);
            }}
          >
            <View accessibilityRole="button" accessibilityLabel="Add something">
              <Icon name="plus" size={24} color={theme.colors.onAccent} strokeWidth={2.6} />
            </View>
          </PressableScale>

          {routes.slice(half).map((route, i) => renderTab(route, i + half))}
        </View>
      </View>

      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} title="Add">
        <View style={s.sheetList}>
          <Row
            icon="arrowUpRight"
            iconTone="expense"
            title="Expense"
            subtitle="Money you spent"
            chevron
            onPress={() => go('AddTransaction', { kind: 'expense' })}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="arrowDownLeft"
            iconTone="income"
            title="Income"
            subtitle="Money you received"
            chevron
            onPress={() => go('AddTransaction', { kind: 'income' })}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="swap"
            iconTone="info"
            title="Transfer"
            subtitle="Between your own accounts"
            chevron
            onPress={() => go('AddTransaction', { kind: 'transfer' })}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="clock"
            iconTone="warn"
            title="Debt"
            subtitle="Something owed, either way"
            chevron
            onPress={() => go('AddDebt', {})}
          />
          <Divider inset={spacing.lg} />
          <Row
            icon="refresh"
            iconTone="accent"
            title="Recurring payment"
            subtitle="A bill that comes round monthly or yearly"
            chevron
            onPress={() => go('AddRecurring', {})}
          />
        </View>
      </Sheet>
    </>
  );
}

const useTabStyles = makeStyles((t) => ({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    backgroundColor: 'transparent',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: t.colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    ...elevation(t, 3),
  },
  tab: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 2 },
  iconWrap: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'transparent',
  },
  iconWrapActive: { backgroundColor: t.colors.accentSoft },
  label: { ...type.tiny, fontSize: 10, color: t.colors.faint },
  labelActive: { color: t.colors.accent, fontWeight: '700' },

  fab: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: t.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.xs,
    ...elevation(t, 2),
  },

  sheetList: { marginHorizontal: -spacing.lg },
}));

function Tabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: 'transparent' } }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Activity" component={TransactionsScreen} />
      <Tab.Screen name="Debts" component={DebtsScreen} />
      <Tab.Screen name="More" component={MoreScreen} />
    </Tab.Navigator>
  );
}

export default function Navigation() {
  const { session, household, loading } = useAuth();
  const theme = useTheme();

  const navTheme = {
    ...(theme.dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.dark ? DarkTheme : DefaultTheme).colors,
      primary: theme.colors.accent,
      background: theme.colors.bg,
      card: theme.colors.surface,
      text: theme.colors.text,
      border: theme.colors.border,
    },
  };

  if (loading) return <Loading label="Getting your money…" />;

  return (
    <NavigationContainer theme={navTheme}>
      {!session ? (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Tabs" component={SignInScreen} />
        </Stack.Navigator>
      ) : !household ? (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Tabs" component={OnboardingScreen} />
        </Stack.Navigator>
      ) : (
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.bg },
            // iOS gets the sheet look; elsewhere a modal is a full-screen push.
            ...(Platform.OS === 'ios' ? {} : { animation: 'slide_from_bottom' as const }),
          }}
        >
          <Stack.Screen name="Tabs" component={Tabs} />
          <Stack.Screen
            name="AddTransaction"
            component={AddTransactionScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen name="AddDebt" component={AddDebtScreen} options={{ presentation: 'modal' }} />
          <Stack.Screen
            name="SettleDebt"
            component={SettleDebtScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen
            name="Accounts"
            component={AccountsScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="Report"
            component={ReportScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="Categories"
            component={CategoriesScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="Recurring"
            component={RecurringScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="AddRecurring"
            component={AddRecurringScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen
            name="PayRecurring"
            component={PayRecurringScreen}
            options={{ presentation: 'modal' }}
          />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
