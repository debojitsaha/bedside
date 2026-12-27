// 2 × 2 action pills from the session's caps. Missing caps drop their pill
// and the grid reflows; Skip intro is highlighted while it's offered and
// gives a small burst of dots when tapped. Subtitles is a toggle: accent with
// "Subtitles on" while they show (flipped at once on tap, the next state frame
// confirms), plain while off or unknown. Fullscreen works the same way:
// "Exit fullscreen" on accent while the player fills the screen. Pills fade in
// and out as caps come and go.
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { hasCap, type MediaAction, type SessionState } from '@bedside/protocol';
import { isEpisodic } from '../../lib/format';
import { useRemote } from '../../lib/remote';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import type { IconName } from '../Icon';
import { fadeIn, fadeOut, ParticleBurst } from '../motion';
import { STILL } from '../motion/presets';
import { Pill } from '../ui';

interface Action {
  label: string;
  icon: IconName;
  action: MediaAction;
  active?: boolean;
}

function actionsFor(s: SessionState): Action[] {
  const list: Action[] = [];
  if (hasCap(s, 'skip_intro')) list.push({ label: 'Skip intro', icon: 'skip', action: 'skip_intro', active: true });
  // The extension offers next_episode wherever the player has a Next button,
  // YouTube's included, so the label goes by the site: episodes on the
  // streaming sites, videos on YouTube.
  const nextLabel = isEpisodic(s.site) || (s.site !== 'youtube' && hasCap(s, 'next_episode')) ? 'Next episode' : 'Next video';
  if (hasCap(s, 'next_episode')) list.push({ label: nextLabel, icon: 'next', action: 'next_episode' });
  else if (hasCap(s, 'next')) list.push({ label: nextLabel, icon: 'next', action: 'next' });
  if (hasCap(s, 'subtitles')) {
    const on = s.subtitles === true;
    list.push({ label: on ? 'Subtitles on' : 'Subtitles', icon: 'cc', action: 'toggle_subtitles', active: on });
  }
  if (hasCap(s, 'fullscreen')) {
    const on = s.fullscreen === true;
    list.push({ label: on ? 'Exit fullscreen' : 'Fullscreen', icon: on ? 'fullx' : 'full', action: 'fullscreen', active: on });
  }
  return list;
}

export function Actions({ session }: { session: SessionState }) {
  const remote = useRemote(session);
  const { tick } = useHaptics();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [burst, setBurst] = useState(0);
  const actions = actionsFor(session);
  if (!actions.length) return null;
  return (
    <View className="mb-3 flex-row flex-wrap gap-2.5">
      {actions.map((a) => (
        <Animated.View
          key={a.action}
          style={{ flexBasis: '45%', flexGrow: 1 }}
          entering={STILL ? undefined : fadeIn(200)}
          exiting={fadeOut(150)}
          layout={reduced ? undefined : LinearTransition.duration(220)}
        >
          <Pill
            className="w-full"
            label={a.label}
            icon={a.icon}
            active={a.active}
            onPress={() => {
              tick();
              if (a.action === 'skip_intro') setBurst((n) => n + 1);
              remote.media(a.action);
            }}
          />
          {a.action === 'skip_intro' ? <ParticleBurst trigger={burst} color={colors.accent} /> : null}
        </Animated.View>
      ))}
    </View>
  );
}
