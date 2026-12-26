import { View, type ViewProps } from 'react-native';

import { cn } from './cn';

/** A centred circle of the given size (radius set explicitly, not via rounded-full). */
export function Circle({ size, className, style, ...props }: ViewProps & { size: number; className?: string }) {
  return (
    <View
      className={cn('items-center justify-center', className)}
      style={[{ width: size, height: size, borderRadius: size / 2 }, style]}
      {...props}
    />
  );
}
