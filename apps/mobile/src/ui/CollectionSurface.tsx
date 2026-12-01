import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { radius, space, useUI } from './theme';
import { Icon } from './Icon';
import { Text } from './Typography';
import { Progress } from './kit';

export function SetSummary({ title, count, learned, detail, description, pressed = false, hideDetails = false }: {
  title: string;
  count: number;
  learned: number;
  detail?: string;
  description?: string;
  pressed?: boolean;
  hideDetails?: boolean;
}) {
  const { colors, s } = useUI();
  const complete = count > 0 && learned === count;
  return (
    <CollectionSurface kind="set" pressed={pressed} style={{ minHeight: 152, gap: space.sm }}>
      <View style={[s.row, { flexWrap: 'nowrap', alignItems: 'flex-start', gap: space.sm }]}>
        <Text numberOfLines={2} style={[s.h2, { flex: 1, fontSize: 16, lineHeight: 22 }]}>{title}</Text>
        <CollectionIcon kind="set" size={28} />
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        {!hideDetails && (
          <Text numberOfLines={1} style={s.caption}>{detail || (count ? `카드 ${count}장` : '학습할 카드가 없어요')}</Text>
        )}
        {Boolean(description) && <Text numberOfLines={2} style={s.muted}>{description}</Text>}
      </View>
      <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
        <View style={{ paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.pill, backgroundColor: complete ? colors.successBg : colors.subtle }}>
          <Text style={[s.caption, { color: complete ? colors.success : colors.ink }]}>{complete ? '학습 완료' : `카드 ${count}장`}</Text>
        </View>
        {!complete && count > 0 && <Text style={[s.caption, { color: colors.success }]}>{learned}장 기억</Text>}
      </View>
      <Progress learned={learned} total={count} compact />
    </CollectionSurface>
  );
}

function folderOutline(width: number, height: number) {
  // Use layout coordinates so the stroke and corners stay the same size in every layout.
  const left = 0.5;
  const right = width - 0.5;
  const bottom = height - 0.5;
  const tabRight = Math.min(width * 0.32, 64) - 0.5;
  const top = 8.5;
  const r = radius.card;
  return [
    `M ${left} 6.5`,
    `Q ${left} 0.5 6.5 0.5`,
    `H ${tabRight - 6}`,
    `Q ${tabRight} 0.5 ${tabRight} 6.5`,
    `V ${top}`,
    `H ${right - r}`,
    `Q ${right} ${top} ${right} ${top + r}`,
    `V ${bottom - r}`,
    `Q ${right} ${bottom} ${right - r} ${bottom}`,
    `H ${left + r}`,
    `Q ${left} ${bottom} ${left} ${bottom - r}`,
    'Z',
  ].join(' ');
}

/** Folders keep their tabbed outline; sets are clean elevated cards. */
export function CollectionSurface({ kind, children, style, pressed = false }: {
  kind: 'folder' | 'set';
  pressed?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, s, shadow } = useUI();
  const [size, setSize] = useState({ width: 0, height: 0 });
  if (kind === 'set') {
    return (
      <View style={[s.box, { flexGrow: 1, borderColor: pressed ? colors.accentBorder : colors.border, boxShadow: pressed ? shadow.low : shadow.card }, style]}>
        {children}
      </View>
    );
  }
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        setSize((previous) => previous.width === layout.width && previous.height === layout.height
          ? previous : { width: layout.width, height: layout.height });
      }}
      style={{ flexGrow: 1, width: '100%', alignSelf: 'center', paddingTop: 8 }}
    >
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        {size.width > 0 && size.height > 0 && (
          <Svg width="100%" height="100%">
            <Path
              d={folderOutline(size.width, size.height)}
              fill={pressed ? colors.warmPressed : colors.warmBg}
              stroke={pressed ? colors.warmPressedBorder : colors.warmBorder}
              strokeWidth={1}
            />
          </Svg>
        )}
      </View>
      <View style={[
        s.box,
        { flexGrow: 1 },
        style,
        { backgroundColor: 'transparent', borderColor: 'transparent', boxShadow: 'none' },
      ]}>
        {children}
      </View>
    </View>
  );
}

/** Keep the original Lucide artwork; only the surrounding collection surface changes shape. */
export function CollectionIcon({ kind, size = 36 }: { kind: 'folder' | 'set'; size?: number }) {
  const { colors } = useUI();
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, flexShrink: 0, borderRadius: size >= 56 ? 16 : radius.control,
        backgroundColor: kind === 'folder' ? colors.warmBg : colors.infoBg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={kind === 'folder' ? 'folder' : 'layers'} size={Math.round(size * 0.55)} color={kind === 'folder' ? colors.warm : colors.info} />
    </View>
  );
}
