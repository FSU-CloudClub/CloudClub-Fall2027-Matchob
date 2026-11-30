import { browser } from 'wxt/browser';
import type { FillAssignment, FillOutcome, PageScan } from '../types/autofill';

// Autofill runs only in the tab the user is looking at, only after they click
// Matchob (activeTab), and only by injecting a script on demand (scripting).

const ACCESS_HELP = 'Matchob can’t read this page yet. On the job application tab, click the Matchob icon in the toolbar, then try again. Chrome only lets Matchob read a page after you click it there, and again after the page changes.';

function friendlyError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/cannot access|permission|cannot be scripted|extensions gallery/i.test(message)) return new Error(ACCESS_HELP);
  if (/chrome:\/\/|edge:\/\/|about:/i.test(message)) return new Error('Autofill doesn’t work on browser pages. Open a job application first.');
  if (/no tab/i.test(message)) return new Error('Open a job application tab first.');
  return new Error('Matchob couldn’t read this page. Reload it and try again.');
}

async function activeTabId(): Promise<number> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No tab');
  return tab.id;
}

export async function scanActivePage(): Promise<PageScan> {
  try {
    const tabId = await activeTabId();
    const [result] = await browser.scripting.executeScript({ target: { tabId }, files: ['/autofill-scan.js'] });
    const scan = result?.result as PageScan | undefined;
    if (!scan || !Array.isArray(scan.fields)) throw new Error('The scan returned nothing.');
    return scan;
  } catch (error) {
    throw friendlyError(error);
  }
}

// Runs inside the page (serialized by executeScript), so it can't use imports.
// It reuses the elements the scan remembered in the extension's isolated world.
function fillInPage(assignments: FillAssignment[]): FillOutcome[] {
  type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  const state = (globalThis as unknown as { __matchobAutofill?: { url: string; elements: Map<string, El> } }).__matchobAutofill;
  return assignments.map(({ fieldId, value }) => {
    if (!state || state.url !== location.href) return { fieldId, status: 'page-changed' };
    const el = state.elements.get(fieldId);
    if (!el || !el.isConnected) return { fieldId, status: 'not-found' };
    if (el.value.trim()) return { fieldId, status: 'has-value' }; // Never overwrite what the user typed.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    // Use the native setter so frameworks (React, Vue) notice the change.
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { fieldId, status: 'filled' };
  });
}

export async function fillActivePage(assignments: FillAssignment[]): Promise<FillOutcome[]> {
  try {
    const tabId = await activeTabId();
    const [result] = await browser.scripting.executeScript({ target: { tabId }, func: fillInPage, args: [assignments] });
    return (result?.result as FillOutcome[] | undefined) ?? [];
  } catch (error) {
    throw friendlyError(error);
  }
}
