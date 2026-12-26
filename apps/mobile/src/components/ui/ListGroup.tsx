// Grouped list: optional caps label, rows on a radius-24 card, hairline
// separators between rows. Rows pad 13 × 16.
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { Card } from './Card';
import { cn } from './cn';
import { Text, type Tone } from './Text';

export function GroupLabel({ children }: { children: string }) {
  return (
    <Text size={11} weight={700} tone="muted" caps className="mb-2 ml-4">
      {children}
    </Text>
  );
}

export function ListGroup({ label, inset, children, className }: { label?: string; inset?: boolean; children: ReactNode; className?: string }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View className={className}>
      {label ? <GroupLabel>{label}</GroupLabel> : null}
      <Card inset={inset} className="overflow-hidden">
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? <View className="ml-4 h-px bg-line" /> : null}
            {row}
          </Fragment>
        ))}
      </Card>
    </View>
  );
}

interface RowProps {
  label: string;
  /** Second line under the label (a node, e.g. a Skeleton, is drawn as is). */
  detail?: ReactNode;
  detailTone?: Tone;
  icon?: IconName;
  iconColor?: string;
  tone?: Tone;
  /** Muted text on the right. */
  value?: string;
  /** Anything on the right: a Toggle, a check. */
  right?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Full-width content under the label row (e.g. a Segment). */
  children?: ReactNode;
}

export function ListRow({ label, detail, detailTone = 'muted', icon, iconColor, tone = 'fg', value, right, chevron, onPress, onLongPress, children }: RowProps) {
  const { colors } = useTheme();
  const body = (
    <>
      <View className="w-full flex-row items-center gap-3">
        {icon ? <Icon name={icon} size={22} color={iconColor ?? (tone === 'accent' ? colors.accent : colors.fg)} /> : null}
        <View className="flex-1">
          <Text weight={600} tone={tone} numberOfLines={1}>
            {label}
          </Text>
          {typeof detail === 'string' ? (
            <Text size={12} tone={detailTone} numberOfLines={1}>
              {detail}
            </Text>
          ) : detail ? (
            <View>{detail}</View>
          ) : null}
        </View>
        {value ? <Text tone="muted">{value}</Text> : null}
        {right}
        {chevron ? <Icon name="right" size={20} color={colors.muted} /> : null}
      </View>
      {children ? <View className="mt-3 w-full">{children}</View> : null}
    </>
  );
  const pad = 'px-4 py-[13px]';
  if (!onPress && !onLongPress) return <View className={pad}>{body}</View>;
  return (
    <PressableScale scaleTo={0.98} accessibilityRole="button" onPress={onPress} onLongPress={onLongPress} className={cn(pad, 'w-full')}>
      {body}
    </PressableScale>
  );
}
