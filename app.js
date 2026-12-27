(function () {
  'use strict';

  const REPO = 'hamza-masalma/masraf-app';
  const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
  const CACHE_KEY = 'masraf_latest_release_v1';
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const THEME_KEY = 'masraf_theme';

  // Verified fallback release so downloads always work even if offline or rate-limited
  const FALLBACK_RELEASE = {
    tag_name: 'v1.2.0-build3',
    name: 'Masraf v1.2.0 (Build 3)',
    body: 'Release APK (94.39 MB) built on 2026-12-07.',
    published_at: '2026-12-26T21:38:25Z',
    html_url: `https://github.com/${REPO}/releases/tag/v1.2.0-build3`,
    assets: [
      {
        name: 'app-release.apk',
        size: 98978256,
        download_count: 3,
        browser_download_url: `https://github.com/${REPO}/releases/download/v1.2.0-build3/app-release.apk`,
        digest: 'sha256:d1ab1dde9d51951ce1ee08197a51a92945376a2fd1507a08e1c29565b3ae86ff',
      },
    ],
  };

  let currentSha256 = '';
  let toastTimer = null;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function formatBytes(bytes) {
    if (!bytes || Number.isNaN(bytes)) return '—';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  }

  function formatDateAr(iso) {
    if (!iso) return '';
    try {
      const date = new Date(iso);
      return new Intl.DateTimeFormat('ar', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(date);
    } catch {
      return '';
    }
  }

  function extractSha256(asset) {
    if (!asset) return '';
    if (typeof asset.digest === 'string' && asset.digest.startsWith('sha256:')) {
      return asset.digest.slice('sha256:'.length).trim();
    }
    return '';
  }

  function detectOS() {
    const uaData = navigator.userAgentData;
    const platform = (uaData && uaData.platform ? uaData.platform : navigator.platform || '').toLowerCase();
    const ua = (navigator.userAgent || '').toLowerCase();
    if (ua.includes('android')) return 'android';
    if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'ios';
    if (platform.includes('win') || ua.includes('windows')) return 'windows';
    if (platform.includes('mac') || ua.includes('macintosh')) return 'macos';
    return 'other';
  }

  function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 3000);
  }

  function applyTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    const toggle = document.getElementById('theme-toggle');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(next === 'dark'));
    }
    const meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', next === 'dark' ? '#0A0A0A' : '#F4F4F2');
    }
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  }

  function initTheme() {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const toggle = document.getElementById('theme-toggle');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(current === 'dark'));
      toggle.addEventListener('click', () => {
        const isDark = document.documentElement.dataset.theme === 'dark';
        applyTheme(isDark ? 'light' : 'dark');
      });
    }
  }

  function findAsset(assets, patterns) {
    if (!Array.isArray(assets)) return null;
    return assets.find((asset) => {
      const name = (asset.name || '').toLowerCase();
      return patterns.some((ext) => name.endsWith(ext));
    }) || null;
  }

  function bindOptionalPlatform(prefix, asset, detectedOS, key, label) {
    const card = document.getElementById(`card-${prefix}`);
    const badge = document.getElementById(`${prefix}-badge`);
    const subtitle = document.getElementById(`${prefix}-subtitle`);
    const note = document.getElementById(`${prefix}-note`);
    const btn = document.getElementById(`${prefix}-download-btn`);
    if (!card || !badge || !btn) return;

    if (asset) {
      badge.textContent = detectedOS === key ? 'موصى به لجهازك' : 'متاح الآن';
      badge.classList.add('is-solid');
      if (subtitle) {
        subtitle.textContent = asset.name;
        subtitle.setAttribute('dir', 'ltr');
      }
      if (note) {
        note.textContent = `الحجم: ${formatBytes(asset.size)} · التحميلات: ${asset.download_count ?? 0}`;
      }
      btn.textContent = `تحميل لـ ${label}`;
      btn.setAttribute('href', asset.browser_download_url);
      btn.setAttribute('rel', 'noopener noreferrer');
      btn.classList.remove('is-disabled');
      btn.removeAttribute('aria-disabled');
      btn.removeAttribute('tabindex');
    } else {
      badge.textContent = 'قريباً';
      badge.classList.remove('is-solid');
      btn.textContent = 'غير متاح في هذا الإصدار';
      btn.removeAttribute('href');
      btn.classList.add('is-disabled');
      btn.setAttribute('aria-disabled', 'true');
      btn.setAttribute('tabindex', '-1');
    }
  }

  function renderRelease(release, usedFallback) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apk = findAsset(assets, ['.apk']);
    const winAsset = findAsset(assets, ['.exe', '.msix', '.msi']);
    const macAsset = findAsset(assets, ['.dmg']);
    const detectedOS = detectOS();
    const versionTag = release.tag_name || FALLBACK_RELEASE.tag_name;
    const shortVersion = versionTag.replace(/-build\d+$/i, '');

    // Hero pill & release metadata
    const heroBadge = document.getElementById('hero-release-badge');
    if (heroBadge) {
      heroBadge.classList.remove('is-loading');
      const pillText = heroBadge.querySelector('.pill-text');
      if (pillText) {
        pillText.textContent = `الإصدار ${shortVersion} · جاهز للتحميل`;
      }
    }

    const versionChip = document.getElementById('release-version-chip');
    if (versionChip) versionChip.textContent = versionTag;

    const dateLabel = document.getElementById('release-date-label');
    if (dateLabel) {
      const formatted = formatDateAr(release.published_at);
      dateLabel.textContent = formatted ? `نُشر في ${formatted}` : '';
    }

    const footerVersion = document.getElementById('footer-version');
    if (footerVersion) footerVersion.textContent = versionTag;

    // Android primary card & Hero CTA
    const heroBtn = document.getElementById('hero-download-btn');
    const heroLabel = document.getElementById('hero-download-label');
    const androidCard = document.getElementById('card-android');
    const androidBadge = document.getElementById('android-rec-badge');
    const androidFile = document.getElementById('android-filename');
    const androidSize = document.getElementById('android-size');
    const androidDownloads = document.getElementById('android-downloads');
    const androidVersion = document.getElementById('android-version');
    const androidBtn = document.getElementById('android-download-btn');
    const shaPreview = document.getElementById('android-sha-preview');
    const copyShaBtn = document.getElementById('copy-sha-btn');

    if (apk) {
      const sizeText = formatBytes(apk.size);
      if (androidBadge) {
        androidBadge.textContent = detectedOS === 'android' ? 'موصى به لجهازك' : 'متاح الآن';
      }
      if (androidFile) androidFile.innerHTML = `<bdi dir="ltr">${escapeHtml(apk.name)}</bdi>`;
      if (androidSize) androidSize.innerHTML = `<bdi dir="ltr">${escapeHtml(sizeText)}</bdi>`;
      if (androidDownloads) androidDownloads.textContent = String(apk.download_count ?? 0);
      if (androidVersion) androidVersion.innerHTML = `<bdi dir="ltr">${escapeHtml(versionTag)}</bdi>`;
      if (androidBtn) androidBtn.setAttribute('href', apk.browser_download_url);

      if (heroBtn && heroLabel) {
        if (detectedOS === 'windows' && winAsset) {
          heroBtn.setAttribute('href', winAsset.browser_download_url);
          heroLabel.innerHTML = `حمّل مصرف لويندوز · <bdi dir="ltr">${escapeHtml(formatBytes(winAsset.size))}</bdi>`;
        } else if (detectedOS === 'macos' && macAsset) {
          heroBtn.setAttribute('href', macAsset.browser_download_url);
          heroLabel.innerHTML = `حمّل مصرف لماك · <bdi dir="ltr">${escapeHtml(formatBytes(macAsset.size))}</bdi>`;
        } else {
          heroBtn.setAttribute('href', apk.browser_download_url);
          heroLabel.innerHTML = `حمّل مصرف للأندرويد · <bdi dir="ltr">${escapeHtml(sizeText)}</bdi>`;
        }
      }

      currentSha256 = extractSha256(apk);
      if (shaPreview) {
        if (currentSha256) {
          shaPreview.textContent = `SHA-256: ${currentSha256}`;
          shaPreview.hidden = false;
        } else {
          shaPreview.hidden = true;
        }
      }
      if (copyShaBtn) {
        copyShaBtn.hidden = !currentSha256;
      }
    }

    if (androidCard && detectedOS !== 'android') {
      if ((detectedOS === 'windows' && winAsset) || (detectedOS === 'macos' && macAsset)) {
        androidCard.classList.remove('is-primary');
      }
    }

    // Optional desktop platforms
    bindOptionalPlatform('windows', winAsset, detectedOS, 'windows', 'Windows');
    bindOptionalPlatform('macos', macAsset, detectedOS, 'macos', 'macOS');

    // Release notes
    const notesEl = document.getElementById('release-notes-body');
    if (notesEl) {
      notesEl.textContent = (release.body || '').trim() || `إصدار ${versionTag} متاح للتحميل المباشر.`;
    }

    // Toggle skeleton -> real cards
    const skeleton = document.getElementById('downloads-skeleton');
    const grid = document.getElementById('downloads-grid');
    if (skeleton) skeleton.hidden = true;
    if (grid) grid.hidden = false;

    const notice = document.getElementById('release-notice');
    if (notice) notice.hidden = !usedFallback;
  }

  function readCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || Date.now() - parsed.ts > CACHE_TTL_MS) return null;
      return parsed.data;
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
  }

  async function fetchLatestRelease(forceRefresh) {
    if (!forceRefresh) {
      const cached = readCache();
      if (cached) {
        renderRelease(cached, false);
        return;
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      writeCache(data);
      renderRelease(data, false);
    } catch {
      renderRelease(FALLBACK_RELEASE, true);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  function initCopySha() {
    const btn = document.getElementById('copy-sha-btn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (!currentSha256) return;
      try {
        await navigator.clipboard.writeText(currentSha256);
        showToast('تم نسخ بصمة التحقق SHA-256');
      } catch {
        // Fallback selection copy
        const input = document.createElement('textarea');
        input.value = currentSha256;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        try {
          document.execCommand('copy');
          showToast('تم نسخ بصمة التحقق SHA-256');
        } catch {
          showToast('تعذّر النسخ التلقائي — انسخ البصمة من مربع ملاحظات الإصدار');
        }
        document.body.removeChild(input);
      }
    });
  }

  function initRetry() {
    const retryBtn = document.getElementById('retry-release-btn');
    if (!retryBtn) return;
    retryBtn.addEventListener('click', () => {
      const notice = document.getElementById('release-notice');
      if (notice) notice.hidden = true;
      fetchLatestRelease(true);
    });
  }

  function initReveal() {
    const items = document.querySelectorAll('.reveal');
    if (!items.length) return;
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' }
    );
    items.forEach((el) => observer.observe(el));
  }

  initTheme();
  initCopySha();
  initRetry();
  initReveal();
  fetchLatestRelease(false);
})();
