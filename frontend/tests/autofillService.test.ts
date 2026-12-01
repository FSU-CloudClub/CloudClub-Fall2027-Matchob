import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const fake = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn(), updated: { addListener: vi.fn(), removeListener: vi.fn() }, activated: { addListener: vi.fn(), removeListener: vi.fn() }, removed: { addListener: vi.fn(), removeListener: vi.fn() } }));
vi.mock('wxt/browser', () => ({ browser: { tabs: { query: fake.query, onUpdated: fake.updated, onActivated: fake.activated, onRemoved: fake.removed }, scripting: { executeScript: fake.execute } } }));
import { scanActivePage, fillActivePage, watchScannedPage } from '../services/autofill';
const scan = { url: 'https://example.test/apply', scanId: 'scan-token', fields: [], title: 'Apply', skippedCount: 0, hasFrames: false };
beforeEach(() => { vi.clearAllMocks(); fake.execute.mockReset(); fake.query.mockResolvedValue([{ id: 10 }]); });
afterEach(() => vi.unstubAllEnvs());
describe('Chrome tab and document binding', () => {
  it('binds scans to both Chrome tab and document identifiers', async () => {
    fake.execute.mockResolvedValue([{ result: scan, documentId: 'document-A' }]);
    expect(await scanActivePage()).toEqual({ ...scan, tabId: 10, documentId: 'document-A' });
  });
  it('refuses a tab switch before executing any fill script', async () => {
    fake.query.mockResolvedValue([{ id: 11 }]);
    expect(await fillActivePage([{ fieldId: 'x', value: 'Test' }], { ...scan, tabId: 10, documentId: 'document-A' })).toEqual([{ fieldId: 'x', status: 'page-changed' }]);
    expect(fake.execute).not.toHaveBeenCalled();
  });
  it('targets the scanned document and passes its unique scan token', async () => {
    fake.execute.mockResolvedValue([{ result: [{ fieldId: 'x', status: 'filled' }] }]);
    await fillActivePage([{ fieldId: 'x', value: 'Test' }], { ...scan, tabId: 10, documentId: 'document-A' });
    expect(fake.execute.mock.calls[0]![0]).toMatchObject({ target: { tabId: 10, documentIds: ['document-A'] }, args: [[{ fieldId: 'x', value: 'Test' }], 'scan-token'] });
  });
  it('reports a replaced document as a stale scan instead of a generic read error', async () => {
    fake.execute.mockRejectedValue(new Error('No document with id document-A in tab with id 10'));
    expect(await fillActivePage([{ fieldId: 'city', value: 'North Harbor' }], { ...scan, tabId: 10, documentId: 'document-A' })).toEqual([{ fieldId: 'city', status: 'page-changed' }]);
  });
  it('invalidates a same-URL reload once, ignoring unrelated tab and title updates', () => {
    const changed = vi.fn(); const dispose = watchScannedPage({ ...scan, tabId: 10 }, changed);
    const updated = fake.updated.addListener.mock.calls[0]![0];
    updated(11, { status: 'loading' }); updated(10, { title: 'New title' }); updated(10, { status: 'complete' });
    expect(changed).not.toHaveBeenCalled();
    updated(10, { status: 'loading' }); updated(10, { url: scan.url });
    expect(changed).toHaveBeenCalledTimes(1);
    dispose();
    expect(fake.updated.removeListener).toHaveBeenCalledWith(updated);
    expect(fake.activated.removeListener).toHaveBeenCalledWith(fake.activated.addListener.mock.calls[0]![0]);
    expect(fake.removed.removeListener).toHaveBeenCalledWith(fake.removed.addListener.mock.calls[0]![0]);
  });
  it('invalidates navigation and switching away from the scanned tab', () => {
    const changed = vi.fn(); let dispose = watchScannedPage({ ...scan, tabId: 10 }, changed);
    fake.updated.addListener.mock.calls[0]![0](10, { url: scan.url + '#next' });
    expect(changed).toHaveBeenCalledTimes(1); dispose();
    dispose = watchScannedPage({ ...scan, tabId: 10 }, changed);
    const activated = fake.activated.addListener.mock.calls[1]![0];
    activated({ tabId: 10 }); expect(changed).toHaveBeenCalledTimes(1);
    activated({ tabId: 11 }); expect(changed).toHaveBeenCalledTimes(2); dispose();
  });
  it('invalidates closing the scanned tab and stops notifying after cleanup', () => {
    const changed = vi.fn(); const dispose = watchScannedPage({ ...scan, tabId: 10 }, changed);
    const removed = fake.removed.addListener.mock.calls[0]![0];
    removed(11); expect(changed).not.toHaveBeenCalled();
    removed(10); expect(changed).toHaveBeenCalledTimes(1); dispose();
    fake.updated.addListener.mock.calls[0]![0](10, { status: 'loading' });
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe('expanded sample-application scope', () => {
  beforeEach(() => vi.stubEnv('WXT_EXPANDED_AUTOFILL', 'true'));
  it('refuses an external or unknown tab before reading its fields', async () => {
    for (const url of ['https://careers.example.test/apply', undefined, 'http://localhost.example.test/']) {
      fake.query.mockResolvedValue([{ id: 10, url }]);
      await expect(scanActivePage()).rejects.toThrow('included sample application only');
    }
    expect(fake.execute).not.toHaveBeenCalled();
  });
  it('requires the included demo marker even on localhost', async () => {
    fake.query.mockResolvedValue([{ id: 10, url: 'http://127.0.0.1:5176/job/' }]);
    fake.execute.mockResolvedValue([{ result: scan }]);
    await expect(scanActivePage()).rejects.toThrow('included sample application only');
  });
  it('accepts the included sample and preserves the document binding', async () => {
    fake.query.mockResolvedValue([{ id: 10, url: 'http://127.0.0.1:5176/job/' }]);
    fake.execute.mockResolvedValue([{ result: { ...scan, demoApplication: true }, documentId: 'document-demo' }]);
    expect(await scanActivePage()).toMatchObject({ demoApplication: true, tabId: 10, documentId: 'document-demo' });
  });
  it('refuses filling when the scan did not come from the included demo', async () => {
    fake.query.mockResolvedValue([{ id: 10, url: 'http://localhost:5176/job/' }]);
    await expect(fillActivePage([{ fieldId: 'city', value: 'North Harbor' }], { ...scan, tabId: 10 })).rejects.toThrow('included sample application only');
    expect(fake.execute).not.toHaveBeenCalled();
  });
});
