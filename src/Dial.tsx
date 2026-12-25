import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, useSmooth } from './ui';

const TICKS = 61;
const SWEEP = 270;
const SIZE = 236;
const R = SIZE / 2;

// A kitchen-scale dial. Gold is saved food; pale gold is the meal being checked.
export function Dial({ eaten, adding, target }: {
  eaten: number; adding: number; target: number;
}) {
  const [showLeft, setShowLeft] = useState(false);
  const saved = useSmooth(eaten);
  const all = useSmooth(eaten + adding);
  const left = target - Math.round(all);
  const big = showLeft ? Math.abs(left) : Math.round(all);
  const caption = showLeft
    ? (left >= 0 ? 'kcal left' : 'kcal over target')
    : `of ${target} kcal`;
  const lit = (v: number, i: number) => v > 0 && (v / target) * (TICKS - 1) >= i;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${big} ${caption}. Tap to switch between eaten and left.`}
      onPress={() => setShowLeft(!showLeft)}
      style={st.dial}
    >
      {Array.from({ length: TICKS }, (_, i) => {
        const major = i % 10 === 0;
        const h = major ? 24 : 15;
        return (
          <View
            key={i}
            style={{
              position: 'absolute', left: R - 2, top: R - h / 2, width: 4, height: h,
              borderRadius: 2,
              backgroundColor: lit(saved, i) ? C.gold : lit(all, i) ? '#FFE3A8' : '#5B3A62',
              transform: [
                { rotate: `${-SWEEP / 2 + (i * SWEEP) / (TICKS - 1)}deg` },
                { translateY: -(R - h / 2) },
              ],
            }}
          />
        );
      })}
      <Text style={st.big}>{big}</Text>
      <Text style={st.caption}>{caption}</Text>
      <Text style={st.hint}>{showLeft ? 'Tap for eaten' : 'Tap for left'}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  dial: {
    width: SIZE, height: SIZE - 18, alignSelf: 'center',
    alignItems: 'center', justifyContent: 'center',
  },
  big: {
    fontSize: 60, lineHeight: 66, fontWeight: '800', letterSpacing: -2,
    color: '#FFFFFF', fontVariant: ['tabular-nums'],
  },
  caption: { fontSize: 16, color: '#FFFFFF' },
  hint: { fontSize: 13, color: C.deepSoft, marginTop: 8 },
});
