// Wake-on-LAN for a saved computer, using the MAC addresses its agent sent.
import { useCallback } from 'react';
import { Alert } from 'react-native';

import { BedsideNative } from '../../modules/bedside-native';
import { useToast } from '../components/ui';
import type { Computer } from './storage';

export const canWake = (c: Computer | null | undefined): c is Computer & { macs: string[] } => !!c?.macs?.length;

export function useWake() {
  const toast = useToast();
  return useCallback(
    async (c: Computer) => {
      if (!canWake(c)) return;
      try {
        await BedsideNative.wake(c.macs);
        toast('Wake signal sent');
      } catch {
        // The toast always shows a tick, so a failure gets a plain alert.
        Alert.alert("Couldn't send the wake signal", "Check that this phone is on the same Wi-Fi as the computer.");
      }
    },
    [toast],
  );
}
