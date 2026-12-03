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
  return { subjects, classes, dates: examDates(data.exams.startDate, data.days) };
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64(code: string): string {
  const base64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeExamPayload(payload: ExamPayload): string {
  return toBase64(JSON.stringify(payload));
}

export function decodeExamPayload(code: string): ExamPayload | null {
  try {
    const payload = JSON.parse(fromBase64(code)) as ExamPayload;
    if (!Array.isArray(payload.subjects) || !Array.isArray(payload.classes)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** رابط استعلام جاهز للنسخ. */
export function examLookupUrl(payload: ExamPayload): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/exams?d=${encodeExamPayload(payload)}`;
}

