import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';

export function Icon({ name, size = 22, color }: { name: SFSymbol; size?: number; color: ColorValue }) {
  return <SymbolView name={name} size={size} tintColor={color} />;
}
