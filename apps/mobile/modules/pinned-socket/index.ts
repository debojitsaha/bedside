import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

type Events = {
  /** fp: SHA-256 hex (lowercase) of the leaf certificate the server showed. */
  onOpen: (e: { fp: string }) => void;
  onMessage: (e: { data: string }) => void;
  onClose: (e: { reason: string }) => void;
};

interface PinnedSocketModule {
  /** fingerprint '' trusts any certificate (trust on first use); pin the fp from onOpen. */
  connect(url: string, fingerprint: string): void;
  send(text: string): void;
  close(): void;
  addListener<K extends keyof Events>(event: K, listener: Events[K]): EventSubscription;
}

/** Null on platforms without the native side (web). */
export const PinnedSocket = requireOptionalNativeModule<PinnedSocketModule>('PinnedSocket');
