// Native side of the theme reveal: a JPEG of the screen as it looks now.
import type { ComponentRef } from 'react';
import type { View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';

export type Point = { x: number; y: number };

export async function snapshot(view: ComponentRef<typeof View> | null): Promise<string | null> {
  if (!view) return null;
  try {
    return await captureRef(view, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
  } catch {
    return null;
  }
}

export function release(uri: string | null) {
  if (uri) {
    try {
      releaseCapture(uri);
    } catch {
      // A temp file the OS will clear anyway.
    }
  }
}

export function viewTransition(_at: Point, _apply: () => void, _duration: number, _reduced: boolean): boolean {
  return false;
}
