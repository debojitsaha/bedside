import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

type Events = {
  onOpen: () => void;
  onMessage: (e: { data: string }) => void;
  onClose: (e: { reason: string }) => void;
};

interface PinnedSocketModule {
  connect(url: string, fingerprint: string): void;
  send(text: string): void;
  close(): void;
  addListener<K extends keyof Events>(event: K, listener: Events[K]): EventSubscription;
}

/** Null on platforms without the native side yet (Android, web). */
export const PinnedSocket = requireOptionalNativeModule<PinnedSocketModule>('PinnedSocket');
