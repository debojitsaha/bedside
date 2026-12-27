import { useLocalSearchParams } from 'expo-router';

import { TvPair } from '../screens/TvPair';

/** /tv-pair, or /tv-pair?host=…&name=…&bt=… from a TV found on the Wi-Fi. */
export default function TvPairRoute() {
  const { host, name, bt } = useLocalSearchParams<{ host?: string; name?: string; bt?: string }>();
  return <TvPair host={host} name={name} bt={bt || undefined} />;
}
