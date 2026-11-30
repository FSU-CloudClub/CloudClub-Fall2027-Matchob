import { scanFormFields } from '../../data/formFieldDetector';
import type { DetectedField } from '../../data/autofillTypes';
import type { PageScan } from '../types/autofill';

// Injected into the current tab with chrome.scripting.executeScript when the user
// clicks "Scan this page" in the side panel. It is not a registered content script.
// It reads form metadata with the Data team's detector and remembers the elements so
// the fill step can find them. It never fills or submits anything itself.

type FormElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

declare global {
  // eslint-disable-next-line no-var
  var __matchobAutofill: { url: string; elements: Map<string, FormElement> } | undefined;
}

const NON_DATA_TYPES = ['hidden', 'submit', 'reset', 'button', 'image'];

function currentValue(el: FormElement): string {
  if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) return el.checked ? el.value : '';
  if (el instanceof HTMLInputElement && el.type === 'file') return el.files?.length ? 'file' : '';
  return el.value;
}

export default defineUnlistedScript((): PageScan => {
  const all = Array.from(document.querySelectorAll<FormElement>('input, select, textarea'));

  // The detector identifies fields by `id` (or a position-based fallback we can't map
  // back to an element). Give missing or duplicate ids a temporary unique one while
  // scanning, then restore the page exactly as it was.
  const restore: Array<[FormElement, string | null]> = [];
  const seen = new Set<string>();
  all.forEach((el, index) => {
    if (!el.id || seen.has(el.id)) {
      restore.push([el, el.getAttribute('id')]);
      el.id = `matchob-field-${index}`;
    }
    seen.add(el.id);
  });

  const elements = new Map<string, FormElement>();
  let fields: DetectedField[] = [];
  try {
    fields = scanFormFields().flatMap((detected): DetectedField[] => {
      const el = document.getElementById(detected.fieldID) as FormElement | null;
      if (!el) return [];
      elements.set(detected.fieldID, el);
      // Adapter: formFieldDetector's DetectedField → autofillTypes' DetectedField.
      return [{
        id: detected.fieldID,
        label: detected.label,
        name: detected.name,
        placeholder: detected.placeholder,
        type: detected.inputType,
        autocomplete: el.getAttribute('autocomplete') ?? undefined,
        currentValue: currentValue(el),
        disabled: el.disabled,
        readOnly: 'readOnly' in el ? el.readOnly : false,
      }];
    });
  } finally {
    for (const [el, id] of restore) {
      if (id === null) el.removeAttribute('id');
      else el.id = id;
    }
  }

  globalThis.__matchobAutofill = { url: location.href, elements };

  const dataFields = all.filter((el) => !(el instanceof HTMLInputElement && NON_DATA_TYPES.includes(el.type)));
  return {
    url: location.href,
    title: document.title,
    fields,
    skippedCount: Math.max(0, dataFields.length - fields.length),
    hasFrames: document.querySelector('iframe') !== null,
  };
});
