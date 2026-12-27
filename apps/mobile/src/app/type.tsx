import { useLocalSearchParams } from 'expo-router';

import { TypeIt } from '../screens/TypeIt';

/** /type, or /type?addr=…&name=… from a computer found on the Wi-Fi. */
export default function TypeRoute() {
  const { addr, name } = useLocalSearchParams<{ addr?: string; name?: string }>();
  return <TypeIt initialAddr={addr ?? ''} name={name} />;
}
