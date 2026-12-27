// Socket and agent errors in plain words. Raw exception text never reaches the screen.

/** Why the socket closed, as the native module reports it. Null = nothing worth showing. */
export function closeReason(reason: string): string | null {
  const r = reason.toLowerCase();
  if (r === 'closed') return null;
  if (r.includes('bad address')) return "That address doesn't look right. It should look like 192.168.1.20:47900.";
  if (r.includes('fingerprint') || r.includes('certificate') || r.includes('trust') || r.includes('ssl') || r.includes('tls')) {
    return "This computer's identity changed. Pair it again from the Bedside menu.";
  }
  if (r.includes('refused')) return 'Bedside isn\'t running on that computer, or the address is wrong.';
  if (r.includes('timed out') || r.includes('timeout')) return "The computer didn't answer. Check it's awake and on this Wi-Fi.";
  if (r.includes('host') || r.includes('network') || r.includes('unreachable') || r.includes('offline')) {
    return "Can't reach the computer. Check both are on the same Wi-Fi.";
  }
  return "Lost the connection to the computer.";
}

/** An error frame from the agent. Agent messages are written for people, except a few. */
export function agentError(msg: string, code?: string): string {
  if (/wrong pin/i.test(msg)) return "That PIN didn't work. Check the Bedside menu on your computer and try again.";
  if (code === 'media') return "The computer couldn't do that just now.";
  return msg;
}

/** Errors that a retry with the same details can't fix: stop retrying until the user acts. */
export function isFatal(msg: string): boolean {
  return /wrong pin|too many wrong|pairing is turned off/i.test(msg);
}

/** Why a TV socket closed or failed, in plain words. */
export function tvError(reason: string): string {
  const r = reason.toLowerCase();
  if (r.includes('not built')) return "This build of Bedside can't talk to TVs yet.";
  if (r.includes('fingerprint') || r.includes('certificate') || r.includes('trust')) {
    return "This TV's identity changed (was it reset?). Forget it and pair again.";
  }
  if (r.includes('refused')) return "The TV turned the connection down. Check it's an Android TV or Google TV.";
  if (r.includes('timed out') || r.includes('timeout')) return "The TV didn't answer. Check it's on and on this Wi-Fi.";
  return "Can't reach the TV. Check both are on the same Wi-Fi.";
}
