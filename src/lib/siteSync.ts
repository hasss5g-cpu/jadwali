import type { Season } from '../types';

const REPO = 'hasss5g-cpu/jadwali';
const FILE = 'src/data/school.json';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${REPO}/contents/${FILE}`;

function base64ToText(base64: string): string {
  const binary = atob(base64.replace(/\n/g, ''));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** يجلب الموسم المحفوظ في ملف الموقع (وليس المتصفح). */
export async function fetchSiteSeason(): Promise<Season | null> {
  try {
    const response = await fetch(API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { content?: string };
    if (!payload.content) return null;
    const data = JSON.parse(base64ToText(payload.content)) as { season?: string };
    return data.season === 'winter' || data.season === 'summer' ? data.season : null;
  } catch {
    return null;
  }
}

/** ينشر الموسم إلى ملف الموقع عبر GitHub ثم يعيد بناء الموقع تلقائيًا. */
export async function publishSeason(season: Season, token: string): Promise<void> {
  const headers = {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
  const current = await fetch(API, { headers });
  if (!current.ok) throw new Error(current.status === 401 ? 'رمز GitHub غير صالح أو منتهي.' : `تعذّر قراءة ملف الموقع (${current.status}).`);
  const payload = (await current.json()) as { content: string; sha: string };
  const data = JSON.parse(base64ToText(payload.content)) as Record<string, unknown>;
  data.season = season;
  const response = await fetch(API, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: `تحديث الموسم إلى ${season === 'winter' ? 'الشتوي' : 'الصيفي'}`,
      content: textToBase64(JSON.stringify(data, null, 2) + '\n'),
      sha: payload.sha,
      branch: BRANCH,
    }),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(detail?.message ?? `تعذّر النشر (${response.status}).`);
  }
}

