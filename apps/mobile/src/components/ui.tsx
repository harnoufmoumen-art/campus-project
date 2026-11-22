import { forwardRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  I18nManager,
  Pressable,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { detectDir } from '@/lib/bidi';
import { RADIUS, TOUCH, useTheme } from '@/lib/theme';

// ───────── Typography ─────────

const ARABIC_FONT = { regular: 'IBMPlexSansArabic_400Regular', medium: 'IBMPlexSansArabic_500Medium', bold: 'IBMPlexSansArabic_700Bold' };

type Weight = 'regular' | 'medium' | 'bold';
/**
 * Text that uses IBM Plex Sans Arabic in Arabic (it also covers Latin, so mixed strings like
 * "القاعة B204" share one font) and the platform font otherwise.
 * writingDirection follows the app direction; user content should pass `auto`.
 */
export function Text({
  weight = 'regular',
  size = 16,
  muted,
  color,
  style,
  auto,
  ...props
}: TextProps & { weight?: Weight; size?: number; muted?: boolean; color?: string; auto?: boolean }) {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  const ar = i18n.language === 'ar';
  const base: TextStyle = {
    color: color ?? (muted ? colors.muted : colors.text),
    fontSize: size,
    lineHeight: Math.round(size * (ar ? 1.6 : 1.35)),
    textAlign: 'auto',
    writingDirection: auto ? 'auto' : I18nManager.isRTL ? 'rtl' : 'ltr',
    ...(ar ? { fontFamily: ARABIC_FONT[weight] } : { fontWeight: weight === 'bold' ? '700' : weight === 'medium' ? '500' : '400' }),
  };
  return <RNText {...props} style={[base, style]} />;
}

export { isolate } from '@/lib/bidi';

// ───────── Icons that must mirror in RTL ─────────

export function DirIcon({ name, size = 24, color }: { name: 'chevron-forward' | 'chevron-back' | 'arrow-back' | 'arrow-forward' | 'send'; size?: number; color?: string }) {
  const { colors } = useTheme();
  return <Ionicons name={name} size={size} color={color ?? colors.text} style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }} />;
}

// ───────── Buttons ─────────

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
export function Button({
  title,
  icon,
  variant = 'primary',
  loading,
  disabled,
  large,
  style,
  ...props
}: PressableProps & { title: string; icon?: keyof typeof Ionicons.glyphMap; variant?: Variant; loading?: boolean; large?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const bg = { primary: colors.primary, secondary: colors.primarySoft, danger: colors.danger, success: colors.success, ghost: 'transparent' }[variant];
  const fg = variant === 'secondary' || variant === 'ghost' ? colors.primary : colors.onPrimary;
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        {
          minHeight: large ? 64 : TOUCH,
          borderRadius: RADIUS,
          backgroundColor: bg,
          paddingHorizontal: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          opacity: isDisabled ? 0.45 : pressed ? 0.85 : 1,
        },
        style,
      ]}
      {...props}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={large ? 28 : 20} color={fg} /> : null}
      <Text weight="bold" size={large ? 20 : 16} color={fg}>
        {title}
      </Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, color, size = 24, mirror }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string; size?: number; mirror?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name={icon} size={size} color={color ?? colors.text} style={mirror ? { transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] } : undefined} />
    </Pressable>
  );
}

// ───────── Inputs ─────────

/**
 * dir="auto" for TextInput. RN swaps textAlign left/right when the app is RTL, so
 * 'left' means "start" — we align to start when the content matches the app direction.
 */
export function autoDirStyle(text: string | undefined | null): TextStyle {
  const d = detectDir(text);
  if (!d) return {};
  const appDir = I18nManager.isRTL ? 'rtl' : 'ltr';
  return { writingDirection: d, textAlign: d === appDir ? 'left' : 'right' }; // rtl-ok (logical in RN)
}

export const Input = forwardRef<TextInput, TextInputProps & { label?: string; auto?: boolean }>(({ label, style, auto, ...props }, ref) => {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text weight="medium" size={14}>
          {label}
        </Text>
      ) : null}
      <TextInput
        ref={ref}
        placeholderTextColor={colors.muted}
        style={[
          {
            minHeight: TOUCH,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: RADIUS,
            paddingHorizontal: 14,
            paddingVertical: 10,
            color: colors.text,
            backgroundColor: colors.card,
            fontSize: 16,
            fontFamily: i18n.language === 'ar' ? ARABIC_FONT.regular : undefined,
          },
          auto ? autoDirStyle(props.value) : null,
          style,
        ]}
        {...props}
      />
    </View>
  );
});
Input.displayName = 'Input';

// ───────── Layout ─────────

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { colors } = useTheme();
  const s: StyleProp<ViewStyle> = [{ backgroundColor: colors.card, borderRadius: RADIUS, borderWidth: 1, borderColor: colors.border, padding: 16 }, style];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s, { opacity: pressed ? 0.85 : 1 }]}>
      {children}
    </Pressable>
  ) : (
    <View style={s}>{children}</View>
  );
}

export function Row({ children, style, gap = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  // flexDirection 'row' is mirrored automatically by RN when I18nManager.isRTL.
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Chip({ label, selected, onPress, color }: { label: string; selected?: boolean; onPress?: () => void; color?: string }) {
  const { colors } = useTheme();
  const c = color ?? colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={{
        minHeight: 40,
        paddingHorizontal: 14,
        borderRadius: 20,
        borderWidth: 1.5,
        borderColor: selected ? c : colors.border,
        backgroundColor: selected ? `${c}22` : colors.card,
        justifyContent: 'center',
      }}
    >
      <Text weight={selected ? 'bold' : 'medium'} size={14} color={selected ? c : colors.text}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text weight="bold" size={18}>
          {title}
        </Text>
        {right}
      </Row>
      {children}
    </View>
  );
}

// ───────── States ─────────

export function Loading() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ padding: 32, alignItems: 'center' }} accessibilityLabel={t('common.loading')}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const msg = (error as { message?: string })?.message ?? String(error);
  return (
    <View style={{ padding: 24, alignItems: 'center', gap: 12 }} accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={40} color={colors.danger} />
      <Text weight="bold">{t('common.error')}</Text>
      <Text muted style={{ textAlign: 'center' }}>
        {msg}
      </Text>
      {onRetry ? <Button title={t('common.retry')} variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ text, icon = 'file-tray-outline' }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const { colors } = useTheme();
  return (
    <View style={{ padding: 40, alignItems: 'center', gap: 12 }}>
      <Ionicons name={icon} size={44} color={colors.muted} />
      <Text muted style={{ textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}
