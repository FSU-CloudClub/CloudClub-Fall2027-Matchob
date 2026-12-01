import { browser } from 'wxt/browser';
import { fillDocument } from '../../data/browserAutofill';
import type { FillAssignment, FillOutcome, PageScan } from '../types/autofill';

// Autofill runs only in the tab the user is looking at, only after they click
// Matchob (activeTab), and only by injecting a script on demand (scripting).

const ACCESS_HELP = 'Click the Matchob toolbar icon on the application tab, then scan again.';
const DEMO_HELP = 'This demo supports the included sample application only. Open the sample job page, then scan again.';

function friendlyError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (message === DEMO_HELP) return new Error(DEMO_HELP);
  if (/chrome:\/\/|edge:\/\/|about:/i.test(message)) return new Error('Autofill doesn’t work on browser pages. Open a job application first.');
  if (/cannot access|permission|cannot be scripted|extensions gallery/i.test(message)) return new Error(ACCESS_HELP);
  if (/no tab/i.test(message)) return new Error('Open a job application tab first.');
  return new Error('Matchob couldn’t read this page. Reload it and try again.');
}

async function activeTabId(): Promise<number> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No tab');
  if (import.meta.env.WXT_EXPANDED_AUTOFILL === 'true') {
    let allowed = false;
    try { const url = new URL(tab.url || ''); allowed = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname); } catch { /* Unknown origins stay blocked. */ }
    if (!allowed) throw new Error(DEMO_HELP);
  }
  return tab.id;
}

export async function scanActivePage(): Promise<PageScan> {
  try {
    const tabId = await activeTabId();
    const [result] = await browser.scripting.executeScript({ target: { tabId }, files: ['/autofill-scan.js'] });
    const scan = result?.result as PageScan | undefined;
    if (!scan || !Array.isArray(scan.fields)) throw new Error('The scan returned nothing.');
    if (import.meta.env.WXT_EXPANDED_AUTOFILL === 'true' && !scan.demoApplication) throw new Error(DEMO_HELP);
    return { ...scan, tabId, documentId: result?.documentId };
  } catch (error) {
    throw friendlyError(error);
  }
}

export async function fillActivePage(assignments: FillAssignment[], scan: PageScan): Promise<FillOutcome[]> {
  try {
    const tabId = await activeTabId();
    if (import.meta.env.WXT_EXPANDED_AUTOFILL === 'true' && !scan.demoApplication) throw new Error(DEMO_HELP);
    if (tabId !== scan.tabId || !scan.scanId) return assignments.map(a => ({ fieldId: a.fieldId, status: 'page-changed' as const }));
    const [result] = await browser.scripting.executeScript({ target: scan.documentId ? { tabId, documentIds: [scan.documentId] } : { tabId }, func: fillDocument, args: [assignments, scan.scanId] });
    return (result?.result as FillOutcome[] | undefined) ?? [];
  } catch (error) {
    // Chrome rejects a document target once a reload has replaced it.
    const message = error instanceof Error ? error.message : String(error);
    if (/no document with id|no frame with id|frame.*(?:removed|not found)|no tab with id/i.test(message)) {
      return assignments.map(a => ({ fieldId: a.fieldId, status: 'page-changed' as const }));
    }
    throw friendlyError(error);
  }
}

/** Clear the displayed plan and past result as soon as its tab changes. */
export function watchScannedPage(scan: PageScan, changed: () => void): () => void {
  let active = true;
  const invalidate = () => { if (active) { active = false; changed(); } };
  const updated = (tabId: number, info: { status?: string; url?: string }) => {
    if (tabId === scan.tabId && (info.status === 'loading' || info.url !== undefined)) invalidate();
  };
  const activated = (info: { tabId: number }) => { if (info.tabId !== scan.tabId) invalidate(); };
  const removed = (tabId: number) => { if (tabId === scan.tabId) invalidate(); };
  browser.tabs.onUpdated.addListener(updated);
  browser.tabs.onActivated.addListener(activated);
  browser.tabs.onRemoved.addListener(removed);
  return () => {
    active = false;
    browser.tabs.onUpdated.removeListener(updated);
    browser.tabs.onActivated.removeListener(activated);
    browser.tabs.onRemoved.removeListener(removed);
  };
}
