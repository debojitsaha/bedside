import { useLocalSearchParams } from 'expo-router';

import { TvRemote } from '../screens/TvRemote';

/** /tv?fp=… : the remote for a paired TV. */
export default function TvRoute() {
  const { fp } = useLocalSearchParams<{ fp?: string }>();
  return <TvRemote fp={fp ?? ''} />;
}
