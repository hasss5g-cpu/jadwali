import type { ExamSlot, SchoolData } from '../types';
import { examDates } from './exams';

/** حمولة رابط استعلام الاختبارات: أسماء المواد والفصول واختبارات كل فصل. */
export interface ExamPayload {
  subjects: string[];
  classes: { name: string; exams: [subjectIndex: number, day: number, period: number][] }[];
  /** تواريخ أيام الاختبارات (ISO) بالترتيب. */
  dates?: string[];
}

/** يبني حمولة مختصرة من جدول اختبارات فترية. */
export function buildExamPayload(data: SchoolData, exams: ExamSlot[]): ExamPayload {
  const subjects: string[] = [];
  const subjectIndex = new Map<string, number>();
  for (const exam of exams) {
    if (!subjectIndex.has(exam.subjectId)) {
      subjectIndex.set(exam.subjectId, subjects.length);
      subjects.push(data.subjects.find((subject) => subject.id === exam.subjectId)?.name ?? '—');
    }
  }
  const classes: ExamPayload['classes'] = [];
  for (const cls of data.classes) {
    const own = exams
      .filter((exam) => exam.classId === cls.id)
      .sort((a, b) => a.day - b.day || a.period - b.period)
      .map((exam) => [subjectIndex.get(exam.subjectId) ?? 0, exam.day, exam.period] as [number, number, number]);
    if (own.length) classes.push({ name: cls.name, exams: own });
  }
  return { subjects, classes, dates: examDates(data.exams.startDate, data.days, data.exams.startDay ?? 0) };
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return bytesToBase64(bytes);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64ToBytes(code: string): Uint8Array {
  const base64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function fromBase64(code: string): string {
  return new TextDecoder().decode(base64ToBytes(code));
}

async function gzipCode(text: string): Promise<string | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

async function gunzipCode(code: string): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  const bytes = base64ToBytes(code);
  const stream = new Blob([bytes.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

interface CompactPayload {
  s: string[];
  c: [name: string, exams: string[]][];
  d?: string[];
}

export function encodeExamPayload(payload: ExamPayload): string {
  const compact: CompactPayload = {
    s: payload.subjects,
    c: payload.classes.map((cls) => [
      cls.name,
      cls.exams.map(([subjectIndex, day, period]) => `${subjectIndex.toString(36)}${day.toString(36)}${period.toString(36)}`),
    ]),
    d: payload.dates,
  };
  return toBase64(JSON.stringify(compact));
}

export function decodeExamPayload(code: string): ExamPayload | null {
  try {
    const parsed = JSON.parse(fromBase64(code)) as Partial<ExamPayload> & Partial<CompactPayload>;
    if (Array.isArray(parsed.s) && Array.isArray(parsed.c)) {
      return {
        subjects: parsed.s,
        classes: parsed.c.map(([name, exams]) => ({
          name,
          exams: exams.map((entry) => [
            parseInt(entry[0], 36),
            parseInt(entry[1], 36),
            parseInt(entry[2], 36),
          ]),
        })),
        dates: parsed.d,
      };
    }
    if (Array.isArray(parsed.subjects) && Array.isArray(parsed.classes)) {
      return parsed as ExamPayload;
    }
    return null;
  } catch {
    return null;
  }
}

interface TinyPayload {
  c: [classIndex: number, exams: string[]][];
  d?: string[];
}

/** ترميز أصغر: فهارس الفصول والمواد بدل أسمائها (يُفكّ باستخدام بيانات الموقع). */
async function encodeTiny(payload: ExamPayload, data: SchoolData): Promise<string | null> {
  const subjectIndex = new Map(data.subjects.map((subject, index) => [subject.name, index]));
  const classIndex = new Map(data.classes.map((cls, index) => [cls.name, index]));
  const classes: TinyPayload['c'] = [];
  for (const cls of payload.classes) {
    const classAt = classIndex.get(cls.name);
    if (classAt === undefined) return null;
    const exams: string[] = [];
    for (const [subject, day, period] of cls.exams) {
      const subjectAt = subjectIndex.get(payload.subjects[subject] ?? '');
      if (subjectAt === undefined) return null;
      exams.push(`${subjectAt.toString(36)}${day.toString(36)}${period.toString(36)}`);
    }
    classes.push([classAt, exams]);
  }
  const gz = await gzipCode(JSON.stringify({ c: classes, d: payload.dates } satisfies TinyPayload));
  return gz ? `t.${gz}` : null;
}

async function decodeTiny(code: string, data: SchoolData): Promise<ExamPayload | null> {
  const json = await gunzipCode(code.slice(2));
  if (!json) return null;
  try {
    const tiny = JSON.parse(json) as TinyPayload;
    if (!Array.isArray(tiny.c)) return null;
    const subjects: string[] = [];
    const subjectMap = new Map<number, number>();
    const classes: ExamPayload['classes'] = [];
    for (const [classAt, entries] of tiny.c) {
      const cls = data.classes[classAt];
      if (!cls) return null;
      const exams: [number, number, number][] = [];
      for (const entry of entries) {
        const subjectAt = parseInt(entry[0], 36);
        const day = parseInt(entry[1], 36);
        const period = parseInt(entry[2], 36);
        const subject = data.subjects[subjectAt];
        if (!subject) return null;
        if (!subjectMap.has(subjectAt)) {
          subjectMap.set(subjectAt, subjects.length);
          subjects.push(subject.name);
        }
        exams.push([subjectMap.get(subjectAt)!, day, period]);
      }
      classes.push({ name: cls.name, exams });
    }
    return { subjects, classes, dates: tiny.d };
  } catch {
    return null;
  }
}

/** ترميز مضغوط (gzip) للرابط المختصر، مع الرجوع للترميز العادي عند عدم الدعم. */
export async function encodeExamPayloadShort(payload: ExamPayload, data?: SchoolData): Promise<string> {
  if (data) {
    const tiny = await encodeTiny(payload, data);
    if (tiny) return tiny;
  }
  const gz = await gzipCode(JSON.stringify(payload));
  return gz ? `g.${gz}` : encodeExamPayload(payload);
}

export async function decodeExamPayloadShort(code: string, data?: SchoolData): Promise<ExamPayload | null> {
  if (code.startsWith('t.')) return data ? decodeTiny(code, data) : null;
  if (code.startsWith('g.')) {
    const json = await gunzipCode(code.slice(2));
    if (!json) return null;
    try {
      const payload = JSON.parse(json) as ExamPayload;
      if (!Array.isArray(payload.subjects) || !Array.isArray(payload.classes)) return null;
      return payload;
    } catch {
      return null;
    }
  }
  return decodeExamPayload(code);
}

/** مسار قصير جدًا: يعيد الموقع توليد جدول الاختبارات نفسه من بياناته. */
export function examLookupPath(data: SchoolData): string {
  const params = new URLSearchParams();
  if (data.exams.startDate) params.set('d', data.exams.startDate);
  if (data.exams.excludeArt) params.set('a', '1');
  if (data.exams.excludePe === false) params.set('p', '1');
  if (data.exams.startDate && (data.exams.startDay ?? 0) > 0) params.set('s', String(data.exams.startDay));
  const query = params.toString();
  return `#/exams${query ? `?${query}` : ''}`;
}

export async function examLookupUrl(data: SchoolData): Promise<string> {
  const base = `${window.location.origin}${window.location.pathname}`;
  if (data.exams.exceptionalMode && data.exams.periodic.length) {
    const payload = buildExamPayload(data, data.exams.periodic);
    const code = await encodeExamPayloadShort(payload, data);
    return `${base}#/exams?d=${code}&x=1`;
  }
  return `${base}${examLookupPath(data)}`;
}



