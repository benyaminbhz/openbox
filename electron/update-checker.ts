import https from 'node:https';
import { APP_VERSION } from '../src/shared/brand';
import type { UpdateCheckResult } from '../src/shared/types';

const RELEASES_API_URL = 'https://api.github.com/repos/benyaminbhz/openbox/releases/latest';
const RELEASES_PAGE_URL = 'https://github.com/benyaminbhz/openbox/releases/latest';

export function compareSemver(a: string, b: string): number {
  const parse = (v: string): number[] =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function checkLatestGitHubRelease(
  currentVersion = APP_VERSION,
  timeoutMs = 6000,
): Promise<UpdateCheckResult> {
  return new Promise((resolve) => {
    const req = https.get(
      RELEASES_API_URL,
      {
        timeout: timeoutMs,
        headers: {
          'User-Agent': `OpenBox/${currentVersion}`,
          Accept: 'application/vnd.github+json',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            resolve({
              hasUpdate: false,
              currentVersion,
              latestVersion: currentVersion,
              releaseUrl: RELEASES_PAGE_URL,
              error: `HTTP ${res.statusCode}`,
            });
            return;
          }
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              tag_name?: string;
              html_url?: string;
            };
            const rawTag = (parsed.tag_name ?? '').trim();
            const latestVersion = rawTag.replace(/^v/i, '') || currentVersion;
            const releaseUrl =
              parsed.html_url && parsed.html_url.startsWith('https://github.com/')
                ? parsed.html_url
                : RELEASES_PAGE_URL;
            resolve({
              hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
              currentVersion,
              latestVersion,
              releaseUrl,
            });
          } catch {
            resolve({
              hasUpdate: false,
              currentVersion,
              latestVersion: currentVersion,
              releaseUrl: RELEASES_PAGE_URL,
              error: 'Invalid release response',
            });
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: RELEASES_PAGE_URL,
        error: 'Timed out',
      });
    });
    req.on('error', (err) => {
      resolve({
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: RELEASES_PAGE_URL,
        error: err.message,
      });
    });
  });
}
