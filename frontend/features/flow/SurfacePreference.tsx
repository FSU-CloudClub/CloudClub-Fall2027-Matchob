import { useEffect, useState } from 'react';
import { platform } from '@platform';
import type { Surface } from '../../platform/types';

// "Open Matchob in: Popup / Side panel". Extension only (renders nothing without a
// side panel). Default is Popup; Side panel is opt-in.
export function SurfacePreference() {
  const surfaces = platform.surfaces;
  const [value, setValue] = useState<Surface | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!surfaces) return;
    let active = true;
    void surfaces.getDefault().then((v) => { if (active) setValue(v); });
    return () => { active = false; };
  }, [surfaces]);

  if (!surfaces || !platform.capabilities.sidePanel) return null;

  async function change(next: Surface) {
    setValue(next);
    setMessage('');
    try {
      await surfaces!.setDefault(next);
      setMessage(next === 'sidePanel'
        ? 'Saved. Clicking the Matchob icon now opens the side panel.'
        : 'Saved. Clicking the Matchob icon now opens this popup.');
    } catch {
      setMessage('Couldn’t save that setting. Please try again.');
    }
  }

  return (
    <div className="surface-preference">
      <label htmlFor="surface-preference">Open Matchob in</label>
      <select id="surface-preference" value={value ?? 'popup'} disabled={value === null} onChange={(event) => void change(event.target.value as Surface)}>
        <option value="popup">Popup</option>
        <option value="sidePanel">Side panel</option>
      </select>
      {message && <p className="surface-preference__note" role="status">{message}</p>}
    </div>
  );
}
