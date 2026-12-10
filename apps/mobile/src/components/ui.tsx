import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { colors, radius, space, statusTone } from '@medtour/ui-tokens';
import { label } from '@/lib/api';

export { colors };

const toneColors = {
  success: { bg: '#DCFCE7', fg: colors.success },
  warning: { bg: '#FEF3C7', fg: colors.warning },
  error: { bg: '#FEE2E2', fg: colors.error },
  info: { bg: colors.turquoise100, fg: colors.teal },
  neutral: { bg: colors.bgSoft, fg: colors.muted },
} as const;
export type Tone = keyof typeof toneColors;

/** Scrollable screen body with pull-to-refresh. */
export function Screen({ children, onRefresh, refreshing = false, padded = true }: { children: ReactNode; onRefresh?: () => void; refreshing?: boolean; padded?: boolean }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bgSoft }}
      contentContainerStyle={padded ? { padding: space(4), paddingBottom: space(12), gap: space(3) } : undefined}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ title, right, children, style, onPress }: { title?: ReactNode; right?: ReactNode; children?: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  const body = (
    <>
      {(title || right) && (
        <View style={s.cardHead}>
          {typeof title === 'string' ? <Text style={s.cardTitle}>{title}</Text> : title}
          {right}
        </View>
      )}
      {children}
    </>
  );
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        {body}
      </Pressable>
    );
  return <View style={[s.card, style]}>{body}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}
export function P({ children, muted, small, bold, style }: { children: ReactNode; muted?: boolean; small?: boolean; bold?: boolean; style?: object }) {
  return <Text style={[s.p, muted && { color: colors.muted }, small && { fontSize: 13 }, bold && { fontWeight: '600' }, style]}>{children}</Text>;
}
export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={s.section}>{children}</Text>;
}

export function Button({ title, onPress, variant = 'primary', busy, disabled, small }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; busy?: boolean; disabled?: boolean; small?: boolean }) {
  const v = { primary: [colors.teal, '#fff'], secondary: ['#fff', colors.navy], danger: ['#fff', colors.error], ghost: ['transparent', colors.teal] }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small && { paddingVertical: 8, paddingHorizontal: 12 },
        { backgroundColor: v[0], borderColor: variant === 'primary' ? colors.teal : variant === 'ghost' ? 'transparent' : colors.border },
        (pressed || busy || disabled) && { opacity: 0.6 },
      ]}
    >
      {busy ? <ActivityIndicator color={v[1]} /> : <Text style={{ color: v[1], fontWeight: '600', fontSize: small ? 14 : 15 }}>{title}</Text>}
    </Pressable>
  );
}

export function Input({ label: l, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 4 }}>
      {l && <Text style={s.label}>{l}</Text>}
      <TextInput placeholderTextColor="#9AA5B1" accessibilityLabel={l ?? props.placeholder} {...props} style={[s.input, props.multiline && { minHeight: 84, textAlignVertical: 'top' }, props.style]} />
    </View>
  );
}

export function Badge({ children, tone = 'info' }: { children: ReactNode; tone?: Tone }) {
  const t = toneColors[tone];
  return (
    <View style={[s.badge, { backgroundColor: t.bg }]}>
      <Text style={{ color: t.fg, fontSize: 12, fontWeight: '600' }}>{children}</Text>
    </View>
  );
}
export const StatusChip = ({ status }: { status: string }) => <Badge tone={statusTone(status)}>{label(status)}</Badge>;
export const SimulatedBadge = ({ text = 'SIMULATED' }: { text?: string }) => <Badge tone="warning">{text}</Badge>;

/** Selectable pill row (used for filters and simple selects). */
export function Pills<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} style={[s.pill, on && { backgroundColor: colors.teal, borderColor: colors.teal }]} accessibilityState={{ selected: on }}>
            <Text style={{ color: on ? '#fff' : colors.charcoal, fontSize: 13 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Alert({ children, tone = 'error' }: { children?: ReactNode; tone?: Tone }) {
  if (!children) return null;
  const t = toneColors[tone];
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: 12 }}>
      <Text style={{ color: t.fg, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

/** Mandatory notice shown with every AI output: decision support only. */
export function AiNotice({ text, simulated }: { text?: string; simulated?: boolean }) {
  return (
    <View style={s.ai}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.navy, fontSize: 13 }}>{text ?? 'AI-generated. For review only; not a diagnosis or prescription.'}</Text>
      </View>
      {simulated && <SimulatedBadge text="SIMULATED AI" />}
    </View>
  );
}

export function Stat({ label: l, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <View style={[s.card, { flex: 1, minWidth: 140 }]}>
      <Text style={s.label}>{l}</Text>
      <Text style={{ fontSize: 22, fontWeight: '700', color: colors.navy, marginTop: 4 }}>{value}</Text>
      {hint && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{hint}</Text>}
    </View>
  );
}

export const Row = ({ children, gap = 8, wrap }: { children: ReactNode; gap?: number; wrap?: boolean }) => <View style={{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }}>{children}</View>;
export const Loading = () => <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={colors.teal} /></View>;
export const Empty = ({ children }: { children: ReactNode }) => <View style={[s.card, { alignItems: 'center', paddingVertical: 28 }]}><Text style={{ color: colors.muted, textAlign: 'center' }}>{children}</Text></View>;
export const Divider = () => <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} />;

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: radius.lg, padding: space(4), borderWidth: 1, borderColor: colors.border, gap: 6 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: colors.navy, flexShrink: 1 },
  h1: { fontSize: 24, fontWeight: '700', color: colors.navy },
  p: { fontSize: 15, color: colors.charcoal, lineHeight: 21 },
  section: { fontSize: 12, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  label: { fontSize: 13, color: colors.muted, fontWeight: '500' },
  btn: { borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, minHeight: 44 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, backgroundColor: '#fff', color: colors.charcoal },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  pill: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  ai: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: colors.turquoise100, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: '#BDE7E1' },
});
