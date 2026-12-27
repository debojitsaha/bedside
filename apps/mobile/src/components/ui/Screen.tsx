// Screen frame: bg color, safe areas, 18 padding; optional header with a
// back circle and a 20/700 title.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from './IconButton';
import { cn } from './cn';
import { Text } from './Text';

interface Props {
  children: ReactNode;
  scroll?: boolean;
  className?: string;
}

export function Screen({ children, scroll, className }: Props) {
  const insets = useSafeAreaInsets();
  const pad = { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 18 };
  if (scroll) {
    return (
      <ScrollView
        className="flex-1 bg-bg"
        contentContainerStyle={pad}
        contentContainerClassName={cn('px-[18px]', className)}
        // Elastic edges: iOS bounces even when the content fits; Android shows its stretch.
        alwaysBounceVertical
        overScrollMode="always"
        // A tap on a button while the keyboard is up presses it (and keeps the keyboard).
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {children}
      </ScrollView>
    );
  }
  return (
    <View className={cn('flex-1 bg-bg px-[18px]', className)} style={pad}>
      {children}
    </View>
  );
}

export function ScreenHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <View className="mb-4 flex-row items-center gap-3">
      <IconButton
        icon="back"
        label="Back"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      />
      <Text size={20} weight={700}>
        {title}
      </Text>
    </View>
  );
}
