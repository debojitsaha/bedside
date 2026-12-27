// Scan screen. Also where the bedside://pair?… link lands (the iPhone Camera
// app opens it). Any page or app can open such a link, so its fingerprint is
// not trusted: the link only fills in the address and PIN, and the match code
// check decides, as when the address is typed.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';

import { parsePairingLink } from '@bedside/protocol';
import { useConnection } from '../lib/connection';
import { Scan } from '../screens/Scan';

export default function Pair() {
  const { pairManual } = useConnection();
  const params = useLocalSearchParams<{ addr?: string; name?: string; pin?: string; fp?: string }>();
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !params.addr || !params.pin || !params.fp) return;
    const q = new URLSearchParams({ addr: params.addr, pin: params.pin, fp: params.fp, name: params.name ?? '' });
    const link = parsePairingLink(`bedside://pair?${q.toString()}`);
    if (!link) return;
    done.current = true;
    pairManual(link.addr, link.pin, link.name || link.addr);
    router.replace('/match');
  }, [params.addr, params.pin, params.fp, params.name, pairManual]);

  return <Scan />;
}
