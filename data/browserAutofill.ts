import { getFieldLabel, isRelevantField } from './formFieldDetector';
import type { DetectedField } from './autofillTypes';
type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
export type BrowserOutcome = { fieldId: string; status: 'filled' | 'has-value' | 'not-found' | 'page-changed' | 'not-editable' | 'failed' };
type ScanMemory = { url: string; scanId: string; elements: Map<string, El>; valid: (id: string, el: El) => boolean; stale: boolean; dispose: () => void };
declare global { var __matchobAutofill: ScanMemory | undefined; }
function question(el: El): string {
  if (!(el instanceof HTMLInputElement) || el.type !== 'radio') return '';
  const group = el.closest('[role="radiogroup"], fieldset');
  const ids = group?.getAttribute('aria-labelledby')?.split(/\s+/) || [];
  return ids.map(id => document.getElementById(id)?.textContent || '').join(' ').trim()
    || group?.querySelector(':scope > legend')?.textContent?.trim() || '';
}
function context(el: El): string { return el.closest('fieldset')?.querySelector(':scope > legend')?.textContent?.trim() || ''; }
function radioGroup(el: HTMLInputElement): HTMLInputElement[] {
  if (!el.name) return [el];
  return [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(e => e.name === el.name && e.form === el.form);
}
function hasValue(el: El): string {
  if (el instanceof HTMLInputElement && el.type === 'radio') return radioGroup(el).some(e => e.checked) ? 'answered' : '';
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.checked ? el.value : '';
  if (el instanceof HTMLInputElement && el.type === 'file') return el.files?.length ? 'file attached' : '';
  return el.value;
}
function signature(el: El): string {
  return JSON.stringify([el.tagName, el.getAttribute('type'), el.name, getFieldLabel(el), context(el), question(el), el.autocomplete, el.required,
    el instanceof HTMLSelectElement ? [...el.options].map(o => [o.value, o.text, o.disabled, o.closest('optgroup')?.disabled]) : null,
    el instanceof HTMLInputElement && el.type === 'radio' ? radioGroup(el).map(e => [e.value, getFieldLabel(e), question(e), e.disabled]) : null]);
}
/** Keeps element references in the isolated extension world, without changing page IDs. */
export function scanDocument() {
  globalThis.__matchobAutofill?.dispose();
  const scanId = crypto.randomUUID();
  const elements = new Map<string, El>();
  const signatures = new Map<string, string>();
  const all = [...document.querySelectorAll<El>('input, select, textarea')];
  const fields: DetectedField[] = all.filter(isRelevantField).map((el, i) => {
    const id = `scan-${i}`;
    elements.set(id, el); signatures.set(id, signature(el));
    return {
      id, label: getFieldLabel(el), name: el.name, placeholder: el.getAttribute('placeholder') || '',
      type: el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase(), tagName: el.tagName.toLowerCase(),
      autocomplete: el.autocomplete, context: context(el), question: question(el), required: el.required,
      currentValue: hasValue(el), disabled: el.matches(':disabled'), readOnly: 'readOnly' in el && el.readOnly,
      options: el instanceof HTMLSelectElement ? [...el.options].map(o => ({ value: o.value, label: o.text, disabled: o.disabled || !!o.closest('optgroup')?.disabled }))
        : el instanceof HTMLInputElement && el.type === 'radio' ? radioGroup(el).map(e => ({ value: e.value, label: getFieldLabel(e), disabled: e.disabled || !isRelevantField(e) })) : undefined,
      groupHasValue: el instanceof HTMLInputElement && el.type === 'radio' ? radioGroup(el).some(e => e.checked) : undefined,
      radioOptionValue: el instanceof HTMLInputElement && el.type === 'radio' ? el.value : undefined,
    };
  });
  const state: ScanMemory = {
    url: location.href, scanId, elements, stale: false,
    valid: (id, el) => isRelevantField(el) && signatures.get(id) === signature(el), dispose: () => {},
  };
  const invalidate = () => { state.stale = true; };
  const events = ['pagehide', 'popstate', 'hashchange'] as const;
  events.forEach(e => window.addEventListener(e, invalidate));
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('navigate', invalidate);
  state.dispose = () => { events.forEach(e => window.removeEventListener(e, invalidate)); navigation?.removeEventListener('navigate', invalidate); };
  globalThis.__matchobAutofill = state;
  return { url: location.href, title: document.title, scanId, fields,
    demoApplication: document.querySelector('meta[name="matchob-demo-application"]')?.getAttribute('content') === '1',
    skippedCount: Math.max(0, all.filter(el => !(el instanceof HTMLInputElement && ['hidden', 'submit', 'button', 'image', 'reset'].includes(el.type))).length - fields.length),
    hasFrames: !!document.querySelector('iframe') };
}
// Serialized by executeScript. Keep all runtime helpers inside this function.
export function fillDocument(assignments: { fieldId: string; value: string }[], scanId: string): BrowserOutcome[] {
  const state = globalThis.__matchobAutofill;
  return assignments.map(({ fieldId, value }): BrowserOutcome => {
    const out = (status: BrowserOutcome['status']) => ({ fieldId, status });
    if (!state || state.scanId !== scanId || state.stale || state.url !== location.href) return out('page-changed');
    const el = state.elements.get(fieldId);
    if (!el || !el.isConnected || el.ownerDocument !== document) return out('not-found');
    if (!state.valid(fieldId, el)) return out('page-changed');
    if (el.matches(':disabled') || ('readOnly' in el && el.readOnly)) return out('not-editable');
    const radio = el instanceof HTMLInputElement && el.type === 'radio';
    if (radio) {
      const group = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(e => e === el || (el.name && e.name === el.name && e.form === el.form));
      if (group.some(e => e.checked)) return out('has-value');
      if (el.value !== value) return out('failed');
    } else if (el.value.trim()) return out('has-value');
    if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement ||
      (el instanceof HTMLInputElement && ['text', 'email', 'tel', 'url', 'month', 'radio'].includes(el.type)))) return out('not-editable');
    if (el instanceof HTMLSelectElement && (el.multiple || ![...el.options].some(o => o.value === value && !o.disabled && !o.closest('optgroup')?.disabled))) return out('not-editable');
    if (!radio) {
      const probe = el.cloneNode(false) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      if (!(el instanceof HTMLSelectElement)) {
        probe.value = value;
        if (probe.value !== value || !probe.validity.valid || ('maxLength' in el && el.maxLength >= 0 && value.length > el.maxLength)) return out('not-editable');
      }
    }
    try {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, radio ? 'checked' : 'value')?.set?.call(el, radio ? true : value);
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      return out((radio ? (el as HTMLInputElement).checked : el.value === value) ? 'filled' : 'failed');
    } catch { return out('failed'); }
  });
}
