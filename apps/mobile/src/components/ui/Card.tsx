import { View, type ViewProps } from 'react-native';

import { cn } from './cn';

/** Radius 24 surface in the card color (`inset`: bg color, for cards on a sheet). */
export function Card({ className, inset, ...props }: ViewProps & { className?: string; inset?: boolean }) {
  return <View className={cn('rounded-[24px]', inset ? 'bg-bg' : 'bg-card', className)} {...props} />;
}
