import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  type RefreshControlProps,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import { Icon, type IconName } from './Icon';
import { makeStyles, useTheme } from '../context/ThemeContext';
import { duration, elevation, fillParent, radius, spacing, tabularNums, type } from '../lib/theme';
import { formatMoney } from '../lib/money';
import * as haptics from '../lib/haptics';

/** Space a tab screen must leave under its content to clear the floating tab bar. */
export const TAB_BAR_CLEARANCE = 96;

// ---------------------------------------------------------------
// Motion
// ---------------------------------------------------------------

/**
 * Entrance transition. Screens hand each block an increasing `delay` so the
 * page assembles top-down instead of snapping in all at once.
 */
export function FadeIn({
  children,
  delay = 0,
  from = 14,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  /** Pixels to travel upward on the way in. */
  from?: number;
  style?: ViewStyle;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 380,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [progress, delay]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Pressable that dips slightly under the finger. */
export function PressableScale({
  children,
  onPress,
  onLongPress,
  disabled,
  style,
  scaleTo = 0.97,
  feedback = true,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  feedback?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const to = useCallback(
    (value: number) => {
      Animated.spring(scale, {
        toValue: value,
        useNativeDriver: true,
        speed: 40,
        bounciness: 4,
      }).start();
    },
    [scale]
  );

  return (
    <Pressable
      disabled={disabled}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      onPress={
        onPress &&
        (() => {
          if (feedback) haptics.tapped();
          onPress();
        })
      }
      onLongPress={
        onLongPress &&
        (() => {
          haptics.warned();
          onLongPress();
        })
      }
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * Money that rolls from its previous value to the new one. Reserved for the
 * one or two headline figures per screen — it re-renders every frame, so it is
 * not something to put in a list.
 */
export function AnimatedMoney({
  value,
  style,
  signed = false,
}: {
  value: number;
  style?: TextStyle | TextStyle[];
  /** Prefix a `+` when positive. */
  signed?: boolean;
}) {
  const anim = useRef(new Animated.Value(value)).current;
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(Math.round(v)));
    const run = Animated.timing(anim, {
      toValue: value,
      duration: duration.count,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    run.start();
    return () => {
      run.stop();
      anim.removeListener(id);
    };
  }, [value, anim]);

  return (
    <Text style={[tabularNums, style]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
      {signed && shown > 0 ? '+' : ''}
      {formatMoney(shown)}
    </Text>
  );
}

/** Placeholder block that breathes while data loads. */
export function Skeleton({
  width = '100%',
  height = 16,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius.xs,
          backgroundColor: theme.colors.well,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
        },
        style,
      ]}
    />
  );
}

// ---------------------------------------------------------------
// Layout
// ---------------------------------------------------------------

export function Screen({
  children,
  scroll = true,
  refreshControl,
  header,
  footer,
  /** Adds room at the bottom for the floating tab bar. */
  tabBar = false,
  padded = true,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  header?: React.ReactNode;
  /** Pinned to the bottom, outside the scroll area. */
  footer?: React.ReactNode;
  tabBar?: boolean;
  padded?: boolean;
}) {
  const s = useScreenStyles();
  const insets = useSafeAreaInsets();

  const bottomPad =
    (tabBar ? TAB_BAR_CLEARANCE : spacing.xxl) + (footer ? 0 : insets.bottom);

  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[
        padded ? s.content : s.contentBare,
        { paddingBottom: bottomPad },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[s.flex, padded ? s.content : null]}>{children}</View>
  );

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      {header}
      {body}
      {footer ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const useScreenStyles = makeStyles((t) => ({
  screen: { flex: 1, backgroundColor: t.colors.bg },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  contentBare: { gap: spacing.md },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
}));

/**
 * The header every screen draws for itself. React Navigation's stock header is
 * switched off so titles, subtitles and actions can share one look across
 * tabs and modals.
 */
export function AppHeader({
  title,
  subtitle,
  onBack,
  onClose,
  right,
  large = false,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onClose?: () => void;
  right?: React.ReactNode;
  /** Display-size title, for the top level of a tab. */
  large?: boolean;
}) {
  const s = useHeaderStyles();

  return (
    <View style={s.header}>
      {onBack ? (
        <IconButton name="chevronLeft" onPress={onBack} label="Go back" />
      ) : null}

      <View style={s.titles}>
        <Text style={large ? s.titleLarge : s.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {right}
      {onClose ? <IconButton name="x" onPress={onClose} label="Close" /> : null}
    </View>
  );
}

const useHeaderStyles = makeStyles((t) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  titles: { flex: 1, gap: 2 },
  title: { ...type.h2, color: t.colors.text },
  titleLarge: { ...type.h1, color: t.colors.text },
  subtitle: { ...type.small, color: t.colors.muted },
}));

export function Card({
  children,
  style,
  onPress,
  onLongPress,
  /** Removes inner padding, for cards that host their own rows. */
  flush = false,
  raised = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  flush?: boolean;
  raised?: boolean;
}) {
  const s = useCardStyles();
  const body: StyleProp<ViewStyle> = [s.card, flush && s.flush, !raised && s.flat, style];

  if (onPress || onLongPress) {
    return (
      <PressableScale onPress={onPress} onLongPress={onLongPress} style={body} scaleTo={0.985}>
        {children}
      </PressableScale>
    );
  }
  return <View style={body}>{children}</View>;
}

const useCardStyles = makeStyles((t) => ({
  card: {
    backgroundColor: t.colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
    gap: spacing.sm,
    ...elevation(t, 1),
  },
  flush: { padding: 0, gap: 0, overflow: 'hidden' },
  flat: { ...Platform.select({ android: { elevation: 0 }, default: { shadowOpacity: 0 } }) },
}));

export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const s = useSectionStyles();
  const theme = useTheme();
  return (
    <View style={s.wrap}>
      <Text style={s.title}>{title.toUpperCase()}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} style={s.actionWrap}>
          <Text style={s.action}>{action}</Text>
          <Icon name="chevronRight" size={14} color={theme.colors.accent} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useSectionStyles = makeStyles((t) => ({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  title: { ...type.overline, color: t.colors.faint },
  actionWrap: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  action: { ...type.smallMed, color: t.colors.accent },
}));

export function Divider({ inset = 0 }: { inset?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: theme.colors.border,
        marginLeft: inset,
      }}
    />
  );
}

// ---------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  style,
  full = false,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Stretch to fill the row. */
  full?: boolean;
}) {
  const s = useButtonStyles();
  const theme = useTheme();
  const isDisabled = disabled || loading;

  const fg =
    variant === 'primary'
      ? theme.colors.onAccent
      : variant === 'danger'
        ? '#FFFFFF'
        : variant === 'secondary'
          ? theme.colors.accent
          : theme.colors.text;

  return (
    <PressableScale
      onPress={() => {
        if (isDisabled) return;
        if (variant === 'primary' || variant === 'danger') haptics.pressed();
        onPress();
      }}
      disabled={isDisabled}
      feedback={false}
      scaleTo={0.96}
      style={[s.base, s[size], s[variant], full && s.full, isDisabled && s.disabled, style]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === 'sm' ? 15 : 17} color={fg} strokeWidth={2.2} /> : null}
          <Text style={[s.label, size === 'sm' && s.labelSm, { color: fg }]} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

const useButtonStyles = makeStyles((t) => ({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  sm: { height: 36, paddingHorizontal: spacing.md, borderRadius: radius.sm },
  md: { height: 48 },
  lg: { height: 56, borderRadius: radius.md },
  full: { alignSelf: 'stretch' },

  primary: { backgroundColor: t.colors.accent },
  secondary: { backgroundColor: t.colors.accentSoft, borderColor: t.colors.accentBorder },
  subtle: { backgroundColor: t.colors.well, borderColor: t.colors.border },
  danger: { backgroundColor: t.colors.expense },
  ghost: { backgroundColor: 'transparent' },

  disabled: { opacity: 0.45 },
  label: { ...type.bodyMed, fontWeight: '600' },
  labelSm: { ...type.smallMed },
}));

export function IconButton({
  name,
  onPress,
  label,
  tone = 'neutral',
  size = 20,
}: {
  name: IconName;
  onPress: () => void;
  /** Accessibility label — icons carry no text. */
  label: string;
  tone?: 'neutral' | 'accent' | 'danger';
  size?: number;
}) {
  const s = useIconButtonStyles();
  const theme = useTheme();
  const color =
    tone === 'accent'
      ? theme.colors.accent
      : tone === 'danger'
        ? theme.colors.expense
        : theme.colors.text;

  return (
    <PressableScale onPress={onPress} style={s.button} scaleTo={0.9}>
      <View accessibilityRole="button" accessibilityLabel={label}>
        <Icon name={name} size={size} color={color} strokeWidth={2.1} />
      </View>
    </PressableScale>
  );
}

const useIconButtonStyles = makeStyles((t) => ({
  button: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.colors.well,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
}));

// ---------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label?: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  const s = useFieldStyles();
  return (
    <View style={s.field}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      {children}
      {error ? (
        <Text style={s.error}>{error}</Text>
      ) : hint ? (
        <Text style={s.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const useFieldStyles = makeStyles((t) => ({
  field: { gap: spacing.sm },
  label: { ...type.smallMed, color: t.colors.muted },
  hint: { ...type.tiny, color: t.colors.faint },
  error: { ...type.tiny, color: t.colors.expense },
}));

export function Input({
  icon,
  trailing,
  ...props
}: TextInputProps & { icon?: IconName; trailing?: React.ReactNode }) {
  const s = useInputStyles();
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={[s.wrap, focused && s.wrapFocused, props.multiline && s.wrapMultiline]}>
      {icon ? (
        <Icon name={icon} size={17} color={focused ? theme.colors.accent : theme.colors.faint} />
      ) : null}
      <TextInput
        placeholderTextColor={theme.colors.faint}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[s.input, props.multiline && s.inputMultiline, props.style]}
      />
      {trailing}
    </View>
  );
}

const useInputStyles = makeStyles((t) => ({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: t.colors.well,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  wrapFocused: { borderColor: t.colors.accent, backgroundColor: t.colors.surface },
  wrapMultiline: { alignItems: 'flex-start', paddingVertical: spacing.md, minHeight: 92 },
  input: {
    flex: 1,
    ...type.body,
    color: t.colors.text,
    paddingVertical: spacing.sm,
    // Web renders a focus ring around the inner field on top of ours.
    ...Platform.select({ web: { outlineStyle: 'none' as any }, default: {} }),
  },
  inputMultiline: { textAlignVertical: 'top', paddingTop: 0, minHeight: 68 },
}));

/**
 * Segmented control with a thumb that slides between options rather than
 * jumping, which makes the selection easy to follow.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; tone?: 'accent' | 'income' | 'expense' }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const s = useSegmentedStyles();
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const offset = useRef(new Animated.Value(index)).current;

  useEffect(() => {
    Animated.spring(offset, {
      toValue: index,
      useNativeDriver: true,
      speed: 20,
      bounciness: 6,
    }).start();
  }, [index, offset]);

  const pad = 4;
  const thumbWidth = width > 0 ? (width - pad * 2) / options.length : 0;
  const active = options[index];
  const thumbColor =
    active?.tone === 'income'
      ? theme.colors.income
      : active?.tone === 'expense'
        ? theme.colors.expense
        : theme.colors.accent;

  return (
    <View style={s.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {thumbWidth > 0 ? (
        <Animated.View
          style={[
            s.thumb,
            {
              width: thumbWidth,
              backgroundColor: thumbColor,
              transform: [
                {
                  translateX: offset.interpolate({
                    inputRange: [0, 1],
                    outputRange: [pad, pad + thumbWidth],
                  }),
                },
              ],
            },
          ]}
        />
      ) : null}

      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            style={s.option}
            onPress={() => {
              if (!isActive) haptics.tapped();
              onChange(opt.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
          >
            <Text style={[s.optionText, isActive && { color: theme.colors.onAccent }]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useSegmentedStyles = makeStyles((t) => ({
  track: {
    flexDirection: 'row',
    backgroundColor: t.colors.well,
    borderRadius: radius.sm + 2,
    padding: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: radius.sm - 1,
  },
  option: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center' },
  optionText: { ...type.smallMed, color: t.colors.muted },
}));

export function Chip({
  label,
  active,
  onPress,
  icon,
  ghost = false,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  icon?: IconName;
  /** Outlined in the accent colour, for an action that sits among choices. */
  ghost?: boolean;
}) {
  const s = useChipStyles();
  const theme = useTheme();
  const fg = active ? theme.colors.onAccent : ghost ? theme.colors.accent : theme.colors.text;

  return (
    <PressableScale
      onPress={onPress}
      style={[s.chip, active && s.chipActive, ghost && s.chipGhost]}
      scaleTo={0.94}
    >
      {icon ? <Icon name={icon} size={14} color={fg} strokeWidth={2.2} /> : null}
      <Text style={[s.label, { color: fg }, active && s.labelActive]}>{label}</Text>
    </PressableScale>
  );
}

const useChipStyles = makeStyles((t) => ({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md + 2,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: t.colors.well,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.colors.border,
  },
  chipActive: { backgroundColor: t.colors.accent, borderColor: t.colors.accent },
  chipGhost: { backgroundColor: 'transparent', borderColor: t.colors.accentBorder, borderWidth: 1 },
  label: { ...type.small },
  labelActive: { fontWeight: '600' },
}));

export function ChipPicker<T extends { id: string; name: string }>({
  items,
  selectedId,
  onSelect,
  iconFor,
  emptyText = 'Nothing to pick',
  onAdd,
  addLabel = 'New',
}: {
  items: T[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  iconFor?: (item: T) => IconName | undefined;
  emptyText?: string;
  /** Shows a trailing "+ New" chip, for creating an option without leaving the form. */
  onAdd?: () => void;
  addLabel?: string;
}) {
  const s = usePickerStyles();
  if (items.length === 0 && !onAdd) return <Text style={s.empty}>{emptyText}</Text>;
  return (
    <View style={s.wrap}>
      {items.map((item) => (
        <Chip
          key={item.id}
          label={item.name}
          icon={iconFor?.(item)}
          active={item.id === selectedId}
          onPress={() => onSelect(item.id)}
        />
      ))}
      {onAdd ? <Chip label={addLabel} icon="plus" ghost onPress={onAdd} /> : null}
    </View>
  );
}

const usePickerStyles = makeStyles((t) => ({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  empty: { ...type.small, color: t.colors.faint },
}));

// ---------------------------------------------------------------
// Content
// ---------------------------------------------------------------

export type Tone = 'neutral' | 'accent' | 'income' | 'expense' | 'warn' | 'info';

function toneColors(theme: ReturnType<typeof useTheme>, tone: Tone) {
  switch (tone) {
    case 'accent':
      return { fg: theme.colors.accent, bg: theme.colors.accentSoft };
    case 'income':
      return { fg: theme.colors.income, bg: theme.colors.incomeSoft };
    case 'expense':
      return { fg: theme.colors.expense, bg: theme.colors.expenseSoft };
    case 'warn':
      return { fg: theme.colors.warn, bg: theme.colors.warnSoft };
    case 'info':
      return { fg: theme.colors.info, bg: theme.colors.infoSoft };
    default:
      return { fg: theme.colors.muted, bg: theme.colors.well };
  }
}

/** Rounded-square icon tile used as the leading element of a row. */
export function Avatar({
  icon,
  tone = 'neutral',
  size = 40,
}: {
  icon: IconName;
  tone?: Tone;
  size?: number;
}) {
  const theme = useTheme();
  const { fg, bg } = toneColors(theme, tone);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 3,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
      }}
    >
      <Icon name={icon} size={size * 0.5} color={fg} strokeWidth={2} />
    </View>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const theme = useTheme();
  const { fg, bg } = toneColors(theme, tone);
  return (
    <View
      style={{
        paddingHorizontal: spacing.sm + 2,
        paddingVertical: 4,
        borderRadius: radius.pill,
        backgroundColor: bg,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={[type.tiny, { color: fg, fontWeight: '700' }]}>{label}</Text>
    </View>
  );
}

export function Row({
  icon,
  iconTone = 'neutral',
  title,
  subtitle,
  value,
  valueSub,
  valueColor,
  badge,
  onPress,
  onLongPress,
  chevron = false,
  trailing,
}: {
  icon?: IconName;
  iconTone?: Tone;
  title: string;
  subtitle?: string;
  value?: string;
  valueSub?: string;
  valueColor?: string;
  badge?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  trailing?: React.ReactNode;
}) {
  const s = useRowStyles();
  const theme = useTheme();

  const body = (
    <View style={s.row}>
      {icon ? <Avatar icon={icon} tone={iconTone} /> : null}

      <View style={s.main}>
        <Text style={s.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {badge}
      </View>

      {value ? (
        <View style={s.right}>
          <Text style={[s.value, valueColor ? { color: valueColor } : null]} numberOfLines={1}>
            {value}
          </Text>
          {valueSub ? <Text style={s.valueSub}>{valueSub}</Text> : null}
        </View>
      ) : null}

      {trailing}
      {chevron ? <Icon name="chevronRight" size={17} color={theme.colors.faint} /> : null}
    </View>
  );

  if (!onPress && !onLongPress) return body;
  return (
    <Pressable
      onPress={
        onPress &&
        (() => {
          haptics.tapped();
          onPress();
        })
      }
      onLongPress={
        onLongPress &&
        (() => {
          haptics.warned();
          onLongPress();
        })
      }
      style={({ pressed }) => (pressed ? s.pressed : undefined)}
    >
      {body}
    </Pressable>
  );
}

const useRowStyles = makeStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  pressed: { backgroundColor: t.colors.surfacePressed },
  main: { flex: 1, gap: 3 },
  title: { ...type.bodyMed, color: t.colors.text },
  subtitle: { ...type.small, color: t.colors.muted },
  right: { alignItems: 'flex-end', gap: 3 },
  value: { ...type.bodyMed, fontWeight: '600', color: t.colors.text, ...tabularNums },
  valueSub: { ...type.tiny, color: t.colors.faint, ...tabularNums },
}));

export function ProgressBar({
  progress,
  color,
  height = 8,
  /** Animate from empty on mount. */
  animated = true,
}: {
  progress: number;
  color?: string;
  height?: number;
  animated?: boolean;
}) {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const anim = useRef(new Animated.Value(animated ? 0 : clamped)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: clamped,
      duration: duration.slow,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [clamped, anim]);

  return (
    <View
      style={{
        height,
        borderRadius: radius.pill,
        backgroundColor: theme.colors.well,
        overflow: 'hidden',
      }}
    >
      <Animated.View
        style={{
          height,
          borderRadius: radius.pill,
          backgroundColor: color ?? theme.colors.accent,
          width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
    </View>
  );
}

/** The hero balance card: gradient, rolling figure, and up to two sub-stats. */
export function HeroCard({
  label,
  value,
  caption,
  stats,
}: {
  label: string;
  value: number;
  caption?: string;
  stats?: { label: string; value: string; icon?: IconName }[];
}) {
  const theme = useTheme();
  const s = useHeroStyles();

  return (
    <LinearGradient
      colors={theme.brandGradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.card}
    >
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <AnimatedMoney value={value} style={s.value} />
      {caption ? <Text style={s.caption}>{caption}</Text> : null}

      {stats && stats.length > 0 ? (
        <View style={s.stats}>
          {stats.map((stat, i) => (
            <View key={stat.label} style={[s.stat, i > 0 && s.statBorder]}>
              <View style={s.statLabelRow}>
                {stat.icon ? (
                  <Icon name={stat.icon} size={12} color={theme.colors.onBrandMuted} strokeWidth={2.4} />
                ) : null}
                <Text style={s.statLabel}>{stat.label}</Text>
              </View>
              <Text style={s.statValue}>{stat.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </LinearGradient>
  );
}

const useHeroStyles = makeStyles((t) => ({
  card: {
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.xs,
    ...elevation(t, 3),
  },
  label: { ...type.overline, color: t.colors.onBrandMuted },
  value: { ...type.display, color: t.colors.onBrand },
  caption: { ...type.small, color: t.colors.onBrandMuted },
  stats: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.22)',
    paddingTop: spacing.md,
  },
  stat: { flex: 1, gap: 4, paddingHorizontal: spacing.sm },
  statBorder: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: 'rgba(255,255,255,0.22)',
  },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statLabel: { ...type.tiny, color: t.colors.onBrandMuted },
  statValue: { ...type.h3, color: t.colors.onBrand, ...tabularNums },
}));

// ---------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------

export function ErrorNote({ children }: { children?: string | null }) {
  const s = useNoteStyles();
  const theme = useTheme();
  if (!children) return null;
  return (
    <View style={s.error}>
      <Icon name="alert" size={17} color={theme.colors.expense} />
      <Text style={s.errorText}>{children}</Text>
    </View>
  );
}

export function InfoNote({ children }: { children?: string | null }) {
  const s = useNoteStyles();
  const theme = useTheme();
  if (!children) return null;
  return (
    <View style={s.info}>
      <Icon name="info" size={17} color={theme.colors.info} />
      <Text style={s.infoText}>{children}</Text>
    </View>
  );
}

const useNoteStyles = makeStyles((t) => ({
  error: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: t.colors.expenseSoft,
    padding: spacing.md,
    borderRadius: radius.sm,
  },
  errorText: { ...type.small, color: t.colors.expense, flex: 1 },
  info: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: t.colors.infoSoft,
    padding: spacing.md,
    borderRadius: radius.sm,
  },
  infoText: { ...type.small, color: t.colors.info, flex: 1 },
}));

export function Empty({
  icon = 'inbox',
  title,
  body,
  action,
  onAction,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  const s = useEmptyStyles();
  const theme = useTheme();
  return (
    <View style={s.wrap}>
      <View style={s.iconWrap}>
        <Icon name={icon} size={26} color={theme.colors.faint} strokeWidth={1.7} />
      </View>
      <Text style={s.title}>{title}</Text>
      {body ? <Text style={s.body}>{body}</Text> : null}
      {action && onAction ? (
        <Button title={action} variant="secondary" size="sm" onPress={onAction} />
      ) : null}
    </View>
  );
}

const useEmptyStyles = makeStyles((t) => ({
  wrap: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: t.colors.well,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: { ...type.h3, color: t.colors.text, textAlign: 'center' },
  body: { ...type.small, color: t.colors.muted, textAlign: 'center', maxWidth: 280 },
}));

export function Loading({ label }: { label?: string }) {
  const s = useLoadingStyles();
  const theme = useTheme();
  return (
    <View style={s.wrap}>
      <ActivityIndicator size="large" color={theme.colors.accent} />
      {label ? <Text style={s.label}>{label}</Text> : null}
    </View>
  );
}

const useLoadingStyles = makeStyles((t) => ({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: t.colors.bg },
  label: { ...type.small, color: t.colors.muted },
}));

/** Bottom sheet. Used for confirmations and pickers instead of system alerts. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  const s = useSheetStyles();
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  // The Modal has to outlive `visible` or it unmounts before the slide-out runs.
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(anim, {
      toValue: visible ? 1 : 0,
      duration: visible ? duration.base : duration.fast,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, anim]);

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[s.scrim, { opacity: anim }]}>
        <Pressable style={s.scrimFill} onPress={onClose} accessibilityLabel="Dismiss" />
      </Animated.View>

      <Animated.View
        style={[
          s.sheet,
          {
            paddingBottom: Math.max(insets.bottom, spacing.lg),
            transform: [
              { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) },
            ],
          },
        ]}
      >
        <View style={s.grabber} />
        {title ? <Text style={s.title}>{title}</Text> : null}
        {children}
      </Animated.View>
    </Modal>
  );
}

const useSheetStyles = makeStyles((t) => ({
  scrim: { ...fillParent, backgroundColor: t.colors.scrim },
  scrimFill: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: t.colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
    ...elevation(t, 3),
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: t.colors.borderStrong,
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  title: { ...type.h3, color: t.colors.text },
}));

/**
 * Destructive confirmation as a sheet. `Alert` has no web implementation and
 * `window.confirm` looks like 1998, so both platforms get this instead.
 */
export function ConfirmSheet({
  visible,
  title,
  body,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const s = useConfirmStyles();
  return (
    <Sheet visible={visible} onClose={onCancel} title={title}>
      {body ? <Text style={s.body}>{body}</Text> : null}
      <Button title={confirmLabel} variant="danger" icon="trash" onPress={onConfirm} />
      <Button title="Cancel" variant="subtle" onPress={onCancel} />
    </Sheet>
  );
}

const useConfirmStyles = makeStyles((t) => ({
  body: { ...type.body, color: t.colors.muted },
}));

/** Re-exported so screens can pull icons from one place. */
export { Icon };
export type { IconName };
