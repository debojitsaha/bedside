// Scan screen. Also where the bedside://pair?… link lands (the iPhone Camera
// app opens it): pair straight away from its parameters.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';

import { parsePairingLink } from '@bedside/protocol';
import { useConnection } from '../lib/connection';
import { goHome } from '../lib/nav';
import { Scan } from '../screens/Scan';

export default function Pair() {
  const { pair } = useConnection();
  const params = useLocalSearchParams<{ addr?: string; name?: string; pin?: string; fp?: string }>();
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !params.addr || !params.pin || !params.fp) return;
    const q = new URLSearchParams({ addr: params.addr, pin: params.pin, fp: params.fp, name: params.name ?? '' });
    const link = parsePairingLink(`bedside://pair?${q.toString()}`);
    if (!link) return;
    done.current = true;
    pair({ addr: link.addr, name: link.name || link.addr, fp: link.fp, pin: link.pin });
    goHome();
  }, [params.addr, params.pin, params.fp, params.name, pair]);

  return <Scan />;
}
