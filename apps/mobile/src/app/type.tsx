import { useLocalSearchParams } from 'expo-router';

import { TypeIt } from '../screens/TypeIt';

/** /type, or /type?addr=…&fp=…&name=… from a computer found on the Wi-Fi. */
export default function TypeRoute() {
  const { addr, fp, name } = useLocalSearchParams<{ addr?: string; fp?: string; name?: string }>();
  return <TypeIt initialAddr={addr ?? ''} expectedFp={fp} name={name} />;
}
