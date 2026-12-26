// Bottom sheet: slides up over a fading backdrop, radius 32 top corners,
// a grab handle, card background. Tap the backdrop to close.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Dimensions, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeScope } from '../../lib/theme';
import { Text } from './Text';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Backdrop darkness, 0..1. */
  dim?: number;
  children: ReactNode;
}

export function Sheet({ visible, onClose, title, dim = 0.5, children }: Props) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(progress, { toValue: visible ? 1 : 0, duration: visible ? 260 : 200, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished && !visible) setMounted(false);
      },
    );
  }, [visible, progress]);

  if (!mounted) return null;
  const height = Dimensions.get('window').height;
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <ThemeScope style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View
          style={{ position: 'absolute', inset: 0, backgroundColor: '#000', opacity: Animated.multiply(progress, dim) }}
        >
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <Animated.View style={{ transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] }}>
          <View className="rounded-t-[32px] bg-card px-[18px] pt-2.5" style={{ paddingBottom: insets.bottom + 18 }}>
            <View className="mb-4 h-[5px] w-10 self-center rounded-full bg-line" />
            {title ? (
              <Text size={18} weight={700} className="mb-4">
                {title}
              </Text>
            ) : null}
            {children}
          </View>
        </Animated.View>
      </ThemeScope>
    </Modal>
  );
}
