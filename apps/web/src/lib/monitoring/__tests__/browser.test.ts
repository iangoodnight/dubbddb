import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Monitoring from '../browser.ts';
import type * as Sdk from '../sdk.ts';

const sdk = {
  captureException: vi.fn<typeof Sdk.captureException>(),
  init: vi.fn<typeof Sdk.init>(),
};

// Before each test, the SDK's chunk loads; a test can make the fetch fail
// instead. Each fresh import of the monitoring module imports it again.
beforeEach(() => {
  vi.doMock(import('../sdk.ts'), () => sdk);
});

const settings = { dsn: 'https://public@o0.ingest.sentry.io/2' };

/**
 * The browser's monitoring, fresh for each test, since it keeps its state for
 * the page's life.
 */
async function freshMonitoring(): Promise<typeof Monitoring> {
  vi.resetModules();
  return await import('../browser.ts');
}

/** Waits until the SDK has loaded and started. */
async function sdkStarted(): Promise<void> {
  await vi.waitFor(() => {
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: settings.dsn }),
    );
  });
}

describe('monitorBrowser', () => {
  it('loads nothing without a key', async () => {
    const { monitorBrowser, reportError } = await freshMonitoring();
    monitorBrowser({});
    reportError(new Error('Not reported.'));
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    expect(sdk.init).not.toHaveBeenCalled();
    expect(sdk.captureException).not.toHaveBeenCalled();
  });

  it('holds errors until the SDK loads, then reports them', async () => {
    const { monitorBrowser, reportError } = await freshMonitoring();
    monitorBrowser(settings);
    const shown = new Error('Shown on the error page.');
    const uncaught = new Error('Not caught.');
    const rejected = new Error('Rejected.');
    reportError(shown);
    globalThis.dispatchEvent(new ErrorEvent('error', { error: uncaught }));
    globalThis.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: rejected }),
    );
    await sdkStarted();
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: settings.dsn }),
    );
    expect(sdk.captureException.mock.calls).toStrictEqual([
      [shown],
      [uncaught],
      [rejected],
    ]);
  });

  it("reports straight to the SDK once it's loaded", async () => {
    const { monitorBrowser, reportError } = await freshMonitoring();
    monitorBrowser(settings);
    await sdkStarted();
    const error = new Error('After the SDK loaded.');
    reportError(error);
    expect(sdk.captureException).toHaveBeenCalledWith(error);
  });

  it('starts once', async () => {
    const { monitorBrowser } = await freshMonitoring();
    monitorBrowser(settings);
    monitorBrowser(settings);
    await sdkStarted();
    expect(sdk.init).toHaveBeenCalledTimes(1);
  });

  it('waits for the page to load, then for the browser to be idle', async () => {
    const idle = vi.fn<(task: () => void) => void>((task) => {
      task();
    });
    vi.stubGlobal('requestIdleCallback', idle);
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const { monitorBrowser } = await freshMonitoring();
    monitorBrowser(settings);
    expect(idle).not.toHaveBeenCalled();
    globalThis.dispatchEvent(new Event('load'));
    await sdkStarted();
    expect(idle).toHaveBeenCalledTimes(1);
  });
});

describe("a page that can't fetch the SDK", () => {
  it('leaves its errors unreported', async () => {
    vi.doMock(import('../sdk.ts'), () => {
      throw new Error('Offline.');
    });
    const { monitorBrowser, reportError } = await freshMonitoring();
    monitorBrowser(settings);
    reportError(new Error('Never sent.'));
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    expect(sdk.init).not.toHaveBeenCalled();
  });
});
