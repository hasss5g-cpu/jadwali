import { describe, expect, it } from 'vitest';
import raw from '../src/data/school.json';
import type { SchoolData } from '../src/types';
import { normalizeData } from '../src/lib/model';
import { generateExams, examDates } from '../src/lib/exams';
import { hijriSlash } from '../src/lib/utils';
import { buildExamPayload, decodeExamPayload, decodeExamPayloadShort, encodeExamPayload, encodeExamPayloadShort, examLookupPath } from '../src/lib/examLink';

const data = normalizeData(raw as unknown as SchoolData);
const exams = generateExams(data, 'periodic');
const payload = buildExamPayload(data, exams);

describe('رابط استعلام الاختبارات', () => {
  it('يبني حمولة لكل الفصول والمواد', () => {
    expect(payload.classes).toHaveLength(data.classes.length);
    expect(payload.subjects.length).toBeGreaterThan(0);
    const total = payload.classes.reduce((sum, cls) => sum + cls.exams.length, 0);
    expect(total).toBe(exams.length);
  });

  it('يستعيد الحمولة من الرابط بعد الترميز', () => {
    const decoded = decodeExamPayload(encodeExamPayload(payload));
    expect(decoded).not.toBeNull();
    expect(decoded!.classes.map((cls) => cls.name)).toEqual(payload.classes.map((cls) => cls.name));
    expect(decoded!.classes[0].exams).toEqual(payload.classes[0].exams);
  });

  it('ينتج رابطًا مضغوطًا قصيرًا', async () => {
    const code = await encodeExamPayloadShort(payload);
    expect(code.startsWith('g.')).toBe(true);
    expect(code.length).toBeLessThan(1800);
    const decoded = await decodeExamPayloadShort(code);
    expect(decoded!.classes).toHaveLength(payload.classes.length);
    expect(decoded!.classes[0].exams).toEqual(payload.classes[0].exams);
  });

  it('ينتج رابط ولي الأمر بأصغر حجم باستخدام الفهارس', async () => {
    const code = await encodeExamPayloadShort(payload, data);
    expect(code.startsWith('t.')).toBe(true);
    expect(code.length).toBeLessThan(900);
    const decoded = await decodeExamPayloadShort(code, data);
    expect(decoded!.classes).toHaveLength(payload.classes.length);
    const examsOf = (value: typeof payload) =>
      value.classes[0].exams.map(([subject, day, period]) => `${value.subjects[subject]}|${day}|${period}`);
    expect(examsOf(decoded!)).toEqual(examsOf(payload));
    expect(decoded!.subjects).toHaveLength(payload.subjects.length);
  });

  it('مسار ولي الأمر قصير جدًا', () => {
    const withDate = { ...data, exams: { ...data.exams, startDate: '2026-09-27' } };
    expect(examLookupPath(withDate)).toBe('#/exams?d=2026-09-27&s=1');
    expect(examLookupPath({ ...withDate, exams: { ...withDate.exams, excludeArt: true } })).toBe(
      '#/exams?d=2026-09-27&a=1&s=1',
    );
    const withoutDate = { ...withDate, exams: { ...withDate.exams, startDate: undefined } };
    expect(examLookupPath(withoutDate)).toBe('#/exams');
  });

  it('تنسيق التاريخ الهجري 1448/6/26', () => {
    expect(hijriSlash('2026-09-27')).toBe('1448/4/16');
    expect(hijriSlash('2026-12-06')).toBe('1448/6/26');
  });

  it('لا يفشل مع رابط غير صالح', () => {
    expect(decodeExamPayload('not-a-valid-payload')).toBeNull();
  });

  it('يحسب تواريخ الاختبارات بالهجري ويتخطى الجمعة والسبت', () => {
    expect(examDates('2026-09-24', 3)).toEqual(['2026-09-24', '2026-09-27', '2026-09-28']);
    const withDate = { ...data, exams: { ...data.exams, startDate: '2026-09-24' } };
    const dated = buildExamPayload(withDate, exams);
    expect(dated.dates).toHaveLength(data.days);
    const decoded = decodeExamPayload(encodeExamPayload(dated));
    expect(decoded!.dates).toEqual(dated.dates);
  });
});


