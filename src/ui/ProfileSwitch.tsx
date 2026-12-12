// Difficulty profile switch for the header, with the average highscores of each profile.
import type { ProfileId } from '../core/model';
import { PROFILES, PROFILE_LABEL, PROFILE_WINDOWS, profileAverages } from '../core/profiles';
import type { ScoreBook } from '../core/scores';
import { bpmTier, tierFor } from '../core/summary';

export function ProfileSwitch(props: {
  profile: ProfileId;
  books: Record<ProfileId, ScoreBook>;
  onChange: (p: ProfileId) => void;
}) {
  return (
    <div className="profile-switch" role="radiogroup" aria-label="Difficulty profile">
      {PROFILES.map((id) => {
        const avg = profileAverages(props.books[id]);
        const accuracy = avg.accuracy === null ? '–' : `${Math.round(avg.accuracy)} %`;
        const bpm = avg.challengeBpm === null ? '–' : `${Math.round(avg.challengeBpm)} BPM`;
        const active = id === props.profile;
        const w = PROFILE_WINDOWS[id];
        return (
          <button
            key={id}
            role="radio"
            aria-checked={active}
            className={active ? 'profile-option active' : 'profile-option'}
            title={`${PROFILE_LABEL[id]}: perfect ±${w.perfectMs} ms, good ±${w.goodMs} ms. Ø accuracy highscore ${accuracy}, Ø challenge highscore ${bpm}`}
            onClick={() => {
              if (!active) props.onChange(id);
            }}
          >
            <span className="profile-name">
              <span className="profile-full">{PROFILE_LABEL[id]}</span>
              <span className="profile-short" aria-hidden>
                {PROFILE_LABEL[id][0]}
              </span>
            </span>
            <span className="profile-stats">
              <span className={avg.accuracy === null ? undefined : `tier-${tierFor(avg.accuracy)}`}>Ø {accuracy}</span>
              <span className={avg.challengeBpm === null ? 'profile-bpm' : `profile-bpm tier-${bpmTier(avg.challengeBpm)}`}>
                Ø {bpm}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
