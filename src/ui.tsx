import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from 'react-native';

export const C = {
  bg: '#F2EFF6', card: '#FFFFFF', ink: '#2A1530', soft: '#6C5A72', line: '#E2DAE8',
  accent: '#8E1F5B', pale: '#F3E1EB',      // beetroot
  deep: '#34143A', deepSoft: '#CDB9D3',    // brinjal
  gold: '#FFB627',                         // turmeric
  green: '#2F8F5B', within: '#CFEBDA',     // coriander
  over: '#FFDDA6',
};

export const s = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 32 },
  card: { backgroundColor: C.card, borderRadius: 22, padding: 18, gap: 12 },
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.5, color: C.ink },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: C.ink },
  text: { fontSize: 16, lineHeight: 23, color: C.ink },
  soft: { fontSize: 14, lineHeight: 20, color: C.soft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    borderWidth: 1.5, borderColor: C.line, borderRadius: 12, backgroundColor: C.card,
    paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: C.ink,
  },
  btn: {
    backgroundColor: C.accent, borderRadius: 14, minHeight: 50,
    paddingHorizontal: 16, paddingVertical: 13, alignItems: 'center', justifyContent: 'center',
  },
  btnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  chip: {
    borderRadius: 12, paddingHorizontal: 14, minHeight: 42,
    justifyContent: 'center', backgroundColor: C.bg,
  },
});

// Follows a number smoothly, or jumps straight to it when the phone asks for less motion.
export function useSmooth(to: number, ms = 600) {
  const [shown, setShown] = useState(0);
  const at = useRef(0);
  useEffect(() => {
    let frame = 0;
    let stopped = false;
    const from = at.current;
    const put = (v: number) => { at.current = v; setShown(v); };
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      if (stopped) return;
      if (still) { put(to); return; }
      const t0 = Date.now();
      const step = () => {
        const p = Math.min(1, (Date.now() - t0) / ms);
        put(from + (to - from) * (1 - (1 - p) ** 3));
        if (p < 1) frame = requestAnimationFrame(step);
      };
      step();
    });
    return () => { stopped = true; cancelAnimationFrame(frame); };
  }, [to, ms]);
  return shown;
}

export const Card = ({ children }: { children: ReactNode }) => (
  <View style={s.card}>{children}</View>
);

export function Btn({ label, onPress, quiet, disabled, grow, hint }: {
  label: string; onPress: () => void; quiet?: boolean; disabled?: boolean;
  grow?: boolean; hint?: string; // spoken by screen readers when the label is a symbol
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) =>
    Animated.spring(scale, { toValue: v, speed: 40, bounciness: 8, useNativeDriver: true }).start();
  return (
    <Animated.View style={[grow && { flex: 1 }, { transform: [{ scale }] }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hint ?? label}
        onPress={onPress}
        onPressIn={() => to(0.95)}
        onPressOut={() => to(1)}
        disabled={disabled}
        style={[s.btn, quiet && { backgroundColor: C.pale }, disabled && { opacity: 0.4 }]}
      >
        <Text style={[s.btnText, quiet && { color: C.accent }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function Field({ label, onFocus, onBlur, ...props }: { label: string } & TextInputProps) {
  const [on, setOn] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.soft}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#85748B"
        {...props}
        onFocus={(e) => { setOn(true); onFocus?.(e); }}
        onBlur={(e) => { setOn(false); onBlur?.(e); }}
        style={[
          s.input,
          on && { borderColor: C.accent },
          props.multiline && { minHeight: 76, textAlignVertical: 'top' },
        ]}
      />
    </View>
  );
}

export function Chips<T extends string | number>({ options, value, onChange, even }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void;
  even?: boolean; // keep to one row that fills the width
}) {
  return (
    <View style={[s.row, even ? { gap: 6 } : { flexWrap: 'wrap', gap: 8 }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              s.chip, even && { flexGrow: 1, paddingHorizontal: 6, alignItems: 'center' },
              on && { backgroundColor: C.deep }, pressed && { opacity: 0.7 },
            ]}
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: on ? '#FFFFFF' : C.ink }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
