import { router } from 'expo-router';

/** Back to the remote, dropping the pairing screens from the stack. */
export function goHome() {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/');
}
