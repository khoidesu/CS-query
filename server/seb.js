import crypto from 'node:crypto';

/**
 * Parse Safe Exam Browser User-Agent string.
 * Examples:
 * - Mozilla/5.0 (Windows NT 10.0; Win64; x64) ... SEB/3.10.3 (x64)
 * - Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ... SEB/3.7.2
 * - Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) ... SEB/3.4.0
 */
export function parseSebUserAgent(userAgent = '') {
  const ua = String(userAgent || '');
  const match = ua.match(/\bSEB\/([0-9]+(?:\.[0-9]+){1,3})/i);
  const isSebUa = Boolean(match) || /\bSafeExamBrowser\b/i.test(ua);

  let platform = 'unknown';
  if (/Windows/i.test(ua)) platform = 'windows';
  else if (/iPad|iPhone|iPod/i.test(ua)) platform = 'ipados';
  else if (/Macintosh|Mac OS X/i.test(ua)) platform = 'macos';

  return {
    isSebUa,
    platform,
    version: match ? match[1] : null,
  };
}

export function compareSemver(a = '0.0.0', b = '0.0.0') {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function validateSebClient(userAgent = '', { minWinVersion = '3.10.3', minMacVersion = '3.7.2' } = {}) {
  const parsed = parseSebUserAgent(userAgent);
  if (!parsed.isSebUa) {
    return {
      ok: false,
      code: 'SEB_CLIENT_REQUIRED',
      parsed,
      error: 'Phiên truy cập không đến từ ứng dụng Safe Exam Browser (SEB). Vui lòng mở bài thi bằng Safe Exam Browser.',
    };
  }
  if (!parsed.version) {
    return {
      ok: false,
      code: 'SEB_UPDATE_REQUIRED',
      parsed,
      error: 'Không đọc được phiên bản Safe Exam Browser. Vui lòng cập nhật bản SEB mới nhất rồi mở lại bài thi.',
    };
  }
  if (parsed.platform === 'windows' && compareSemver(parsed.version, minWinVersion) < 0) {
    return {
      ok: false,
      code: 'SEB_UPDATE_REQUIRED',
      parsed,
      minVersion: minWinVersion,
      error: `Phiên bản SEB trên Windows hiện tại (${parsed.version}) thấp hơn mức tối thiểu (${minWinVersion}). Vui lòng cập nhật Safe Exam Browser.`,
    };
  }
  if (parsed.platform === 'macos' && compareSemver(parsed.version, minMacVersion) < 0) {
    return {
      ok: false,
      code: 'SEB_UPDATE_REQUIRED',
      parsed,
      minVersion: minMacVersion,
      error: `Phiên bản SEB trên macOS hiện tại (${parsed.version}) thấp hơn mức tối thiểu (${minMacVersion}). Vui lòng cập nhật Safe Exam Browser.`,
    };
  }
  return { ok: true, code: null, parsed };
}

export function hashSebQuitPassword(plainPassword = '') {
  return crypto.createHash('sha256').update(String(plainPassword), 'utf8').digest('hex');
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates an unencrypted SEB 3.x XML Property List (.seb) file.
 * Compatible with Safe Exam Browser 3.10+ (Windows), 3.7+ (macOS), and iPadOS.
 */
export function buildSebConfigXml({
  startUrl,
  quitUrl,
  quitPassword = '',
  allowDownloads = true,
  examLabel = 'CS Query Exam',
}) {
  const hashedQuit = quitPassword ? hashSebQuitPassword(quitPassword) : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>originatorVersion</key>
  <string>SEB_Win_3.10.3</string>
  <key>sebConfigPurpose</key>
  <integer>0</integer>
  <key>sebMode</key>
  <integer>0</integer>
  <key>startURL</key>
  <string>${escapeXml(startUrl)}</string>
  <key>sendBrowserExamKey</key>
  <true/>
  <key>examSessionClearCookiesOnStart</key>
  <false/>
  <key>examSessionClearCookiesOnEnd</key>
  <true/>
  <key>browserViewMode</key>
  <integer>1</integer>
  <key>mainBrowserWindowWidth</key>
  <string>100%</string>
  <key>mainBrowserWindowHeight</key>
  <string>100%</string>
  <key>enableBrowserWindowToolbar</key>
  <false/>
  <key>showTaskBar</key>
  <true/>
  <key>showReloadButton</key>
  <true/>
  <key>showTime</key>
  <true/>
  <key>showInputLanguage</key>
  <true/>
  <key>allowBrowsingBackForward</key>
  <false/>
  <key>browserWindowAllowReload</key>
  <true/>
  <key>newBrowserWindowByLinkPolicy</key>
  <integer>0</integer>
  <key>allowQuit</key>
  <true/>
  <key>ignoreExitKeys</key>
  <true/>
  <key>hashedQuitPassword</key>
  <string>${escapeXml(hashedQuit)}</string>
  <key>quitURL</key>
  <string>${escapeXml(quitUrl)}</string>
  <key>quitURLConfirm</key>
  <true/>
  <key>allowDownloads</key>
  <${allowDownloads ? 'true' : 'false'}/>
  <key>allowDownloadsAndUploads</key>
  <${allowDownloads ? 'true' : 'false'}/>
  <key>downloadDirectoryOSX</key>
  <string>~/Downloads</string>
  <key>downloadDirectoryWin</key>
  <string></string>
  <key>enablePrintScreen</key>
  <false/>
  <key>allowScreenSharing</key>
  <false/>
  <key>allowSpellCheck</key>
  <false/>
  <key>allowPreferencesWindow</key>
  <false/>
  <key>allowVirtualMachine</key>
  <true/>
  <key>URLFilterEnable</key>
  <false/>
  <key>browserWindowTitleSuffix</key>
  <string>${escapeXml(examLabel)}</string>
</dict>
</plist>
`;
}
