import type { BattleCommandId } from '../core/battle/ambush';

export function BattleSeal({ id }: { id: BattleCommandId }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className="battle-seal" fill="currentColor">
      {id === 'ability' && <path d="M20 1l2.8 12.2L33 7l-6.2 10.2L39 20l-12.2 2.8L33 33l-10.2-6.2L20 39l-2.8-12.2L7 33l6.2-10.2L1 20l12.2-2.8L7 7l10.2 6.2Z" />}
      {id === 'item' && <path fillRule="evenodd" d="M13 3h14v4H13zM15 8h10v5c0 3 8 4 8 13a13 11 0 01-26 0c0-9 8-10 8-13zm3 1v5c0 4-7 5-7 10q8-4 18 0c0-5-7-6-7-10V9z" />}
      {id === 'defend' && <><path d="M20 2Q26 6 35 7Q35 30 20 38Q5 30 5 7Q14 6 20 2Z" /><path fill="#927040" d="M20 5Q25 9 32 9Q32 26 20 34Z" /></>}
      {id === 'attack' && <path d="M3 32l5-3 6-7-4-5 2-2 5 4Q26 7 37 3Q36 14 21 23l4 5-2 2-6-5-6 7-3 5Z" />}
    </svg>
  );
}

export function Crest() {
  return (
    <svg className="battle-crest" aria-hidden="true" viewBox="0 0 180 38" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M0 37Q8 23 24 24Q30 13 51 18Q70 19 90 2Q110 19 129 18Q150 13 156 24Q172 23 180 37M23 37Q41 13 60 25T90 3Q101 37 120 25T157 37M55 38Q73 19 77 17L90 31L103 17Q107 19 125 38" />
      <path d="M14 37Q22 21 31 30T40 23M166 37Q158 21 149 30T140 23M90 13L93 18L90 23L87 18Z" />
    </svg>
  );
}

export function Sight() {
  return (
    <svg className="battle-sight" aria-hidden="true" viewBox="0 0 80 80" fill="none" stroke="currentColor">
      <circle cx="40" cy="40" r="26" strokeWidth="2" />
      <circle cx="40" cy="40" r="29" strokeDasharray="12 3 3 3 3 3 12 6.55" />
      <circle cx="40" cy="40" r="2" fill="currentColor" />
      {[0, 90, 180, 270].map(angle => (
        <path key={angle} transform={`rotate(${angle} 40 40)`} d="M40 1L45 13L40 22L35 13Z" strokeWidth="2" fill="#6c4319" />
      ))}
    </svg>
  );
}

export function LockSeal() {
  return (
    <svg className="battle-lock-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" fillOpacity="0.22" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
