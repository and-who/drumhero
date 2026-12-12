// Difficulty profile switch for the header, with the average highscores of each profile.
import type { ProfileId } from '../core/model';
import { PROFILES, PROFILE_LABEL, profileAverages } from '../core/profiles';
import type { ScoreBook } from '../core/scores';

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
        return (
          <button
            key={id}
            role="radio"
            aria-checked={active}
            className={active ? 'profile-option active' : 'profile-option'}
            title={`${PROFILE_LABEL[id]}: Ø accuracy highscore ${accuracy}, Ø challenge highscore ${bpm}`}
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
              <span>Ø {accuracy}</span>
              <span className="profile-bpm">Ø {bpm}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
