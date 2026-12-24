import { describe, expect, it } from 'vitest';
import raw from '../src/data/school.json';
import type { SchoolData } from '../src/types';
import { normalizeData } from '../src/lib/model';
import { absentLessons, autoCover, candidatesFor, coverageMessage } from '../src/lib/coverage';
import { generateExceptionalExams, generateExams, validateExams } from '../src/lib/exams';

const data = normalizeData(raw as unknown as SchoolData);
const date = '2026-09-27'; // الأحد

describe('الانتظار والغطاء', () => {
  it('يجد حصص الغائبين في اليوم نفسه', () => {
    const absent = data.teachers.slice(0, 3).map((t) => t.id);
    const working = { ...data, absences: absent.map((teacherId) => ({ date, teacherId })), covers: [] };
    const lessons = absentLessons(working, date);
    expect(lessons.length).toBeGreaterThan(0);
    expect(lessons.every((l) => l.day === 0)).toBe(true);
  });

  it('يوزّع البدلاء دون مضاعفة معلم في الحصة نفسها', () => {
    const absent = data.teachers.slice(0, 5).map((t) => t.id);
    const working = { ...data, absences: absent.map((teacherId) => ({ date, teacherId })), covers: [] };
    const result = autoCover(working, date);
    expect(result.covers.length).toBeGreaterThan(0);
    const keys = result.covers.map((c) => c.teacherId + ':' + c.lessonId);
    expect(new Set(keys).size).toBe(keys.length);
    const periodByTeacher = new Map<string, Set<number>>();
    for (const cover of result.covers) {
      const lesson = working.lessons.find((l) => l.id === cover.lessonId)!;
      const set = periodByTeacher.get(cover.teacherId) ?? new Set<number>();
      expect(set.has(lesson.period)).toBe(false);
      set.add(lesson.period);
      periodByTeacher.set(cover.teacherId, set);
    }
  });

  it('لا يرشح معلمًا غائبًا أو مشغولًا', () => {
    const absentTeacher = data.teachers[0].id;
    const working = { ...data, absences: [{ date, teacherId: absentTeacher }], covers: [] };
    const lesson = working.lessons.find((l) => {
      const a = working.assignments.find((x) => x.id === l.assignmentId);
      return a?.teacherId === absentTeacher && l.day === 0;
    });
    if (!lesson) return;
    const names = candidatesFor(working, lesson, date).map((c) => c.id);
    expect(names).not.toContain(absentTeacher);
  });

  it('يبني رسالة واتساب بالتنسيق الجديد', () => {
    const absent = data.teachers.slice(0, 2).map((t) => t.id);
    const working = { ...data, absences: absent.map((teacherId) => ({ date, teacherId })), covers: [] };
    const result = autoCover(working, date);
    const message = coverageMessage(working, date, result.covers);
    expect(message.split('\n')[0]).toBe('المعلمين الغائبين لليوم');
    expect(message).toContain('توزيع الانتظار');
    expect(message).toContain('الحصة');
    expect(message).toContain('/');
  });
});

describe('جدول الاختبارات', () => {
  it('الجدول الاستثنائي يلتزم بالمواد والأيام المختارة', () => {
    const days = [1, 3];
    const subjectIds = ['s0', 's7', 's9'];
    const exams = generateExceptionalExams(data, subjectIds, days);
    expect(exams.length).toBeGreaterThan(0);
    expect(exams.every((exam) => subjectIds.includes(exam.subjectId))).toBe(true);
    expect(exams.every((exam) => days.includes(exam.day))).toBe(true);
    expect(validateExams(data, exams)).toEqual([]);
    const counts = new Map<string, number>();
    for (const exam of exams) {
      const key = `${exam.classId}:${exam.day}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it('الجدول الاستثنائي يملأ كل يوم مختار لكل فصل', () => {
    const days = [1, 2, 3, 4];
    const exams = generateExceptionalExams(data, ['s0', 's7', 's9', 's2'], days);
    for (const cls of data.classes) {
      for (const day of days) {
        expect(exams.some((exam) => exam.classId === cls.id && exam.day === day)).toBe(true);
      }
    }
    expect(validateExams(data, exams)).toEqual([]);
  });

  it('الجدول الاستثنائي يكرر مادة مختارة لملء يوم فارغ عند الحاجة', () => {
    const exams = generateExceptionalExams(data, ['s0'], [1, 2]);
    for (const cls of data.classes) {
      expect(exams.some((exam) => exam.classId === cls.id && exam.day === 1)).toBe(true);
      expect(exams.some((exam) => exam.classId === cls.id && exam.day === 2)).toBe(true);
    }
    expect(validateExams(data, exams)).toEqual([]);
  });

  it('الجدول الاستثنائي يقبل يوم الأحد', () => {
    const exams = generateExceptionalExams(data, ['s0', 's7'], [0, 1]);
    expect(exams.some((exam) => exam.day === 0)).toBe(true);
    expect(exams.every((exam) => exam.day === 0 || exam.day === 1)).toBe(true);
    expect(validateExams(data, exams)).toEqual([]);
  });

  it('الجدول الاستثنائي لا يتجاوز سعة الأيام المختارة', () => {
    const exams = generateExceptionalExams(data, ['s0', 's2', 's7', 's9', 's4'], [2]);
    expect(exams.every((exam) => exam.day === 2)).toBe(true);
    expect(validateExams(data, exams)).toEqual([]);
  });

  it('يولّد فترية بالمواد الأربع فقط بدءًا من الاثنين', () => {
    const exams = generateExams(data, 'periodic');
    expect(validateExams(data, exams)).toEqual([]);
    const nameOf = (id: string) => data.subjects.find((s) => s.id === id)?.name ?? '';
    const allowed = [/رياضيات/, /علوم/, /إنجليز/, /لغتي/];
    expect(exams.every((e) => allowed.some((re) => re.test(nameOf(e.subjectId))))).toBe(true);
    expect(exams.some((e) => /نشاط|بدني/.test(nameOf(e.subjectId)))).toBe(false);
    expect(exams.every((e) => e.day >= 1)).toBe(true);
    expect(exams).toHaveLength(100);
  });

  it('الإنجليزية للأول متوسط 8 يوم الاثنين والرياضيات في يوم آخر', () => {
    const exams = generateExams(data, 'periodic');
    const english = data.subjects.find((subject) => /إنجليز/.test(subject.name))!;
    const math = data.subjects.find((subject) => /رياضيات/.test(subject.name))!;
    const englishExam = exams.find((exam) => exam.classId === 'c1-8' && exam.subjectId === english.id);
    const mathExam = exams.find((exam) => exam.classId === 'c1-8' && exam.subjectId === math.id);
    expect(englishExam?.day).toBe(1);
    expect(mathExam?.day).not.toBe(1);
  });

  it('لا يزيد اليوم عن مادتين، والرياضيات منفردة حيث تتسع الأيام', () => {
    const exams = generateExams(data, 'periodic');
    const math = data.subjects.find((subject) => /رياضيات/.test(subject.name))!;
    const perClassDay = new Map<string, number>();
    for (const exam of exams) {
      const key = `${exam.classId}:${exam.day}`;
      perClassDay.set(key, (perClassDay.get(key) ?? 0) + 1);
    }
    expect([...perClassDay.values()].every((count) => count <= 2)).toBe(true);

    const subjectCount = new Map<string, Set<string>>();
    for (const exam of exams) {
      const set = subjectCount.get(exam.classId) ?? new Set<string>();
      set.add(exam.subjectId);
      subjectCount.set(exam.classId, set);
    }
    const mathExams = exams.filter((exam) => exam.subjectId === math.id);
    expect(mathExams.length).toBeGreaterThan(0);
    for (const exam of mathExams) {
      expect(perClassDay.get(`${exam.classId}:${exam.day}`)).toBe(1);
    }
  });

  it('الجدول المحفوظ الحالي سليم وبحد مادتين', () => {
    const exams = data.exams.periodic;
    expect(validateExams(data, exams)).toEqual([]);
    const counts = new Map<string, number>();
    for (const exam of exams) {
      const key = `${exam.classId}:${exam.day}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(exams.every((exam) => exam.day >= 1)).toBe(true);
    expect(exams).toHaveLength(100);
  });

  it('كل اختبار فترة في نفس موعد حصة المادة الأسبوعية', () => {
    const exams = generateExams(data, 'periodic');
    const lessonSlots = new Set(
      data.lessons.map((lesson) => {
        const assignment = data.assignments.find((a) => a.id === lesson.assignmentId)!;
        return `${assignment.classId}|${assignment.subjectId}|${lesson.day}|${lesson.period}`;
      }),
    );
    const moved = new Set(['c2-1', 'c2-8', 'c2-9']);
    const violations = exams.filter(
      (exam) =>
        !moved.has(exam.classId) &&
        !lessonSlots.has(`${exam.classId}|${exam.subjectId}|${exam.day}|${exam.period}`),
    );
    console.log('VIOLATIONS', violations);
    expect(violations).toEqual([]);
  });

  it('لا يجتمع اختباران علميان في يوم واحد', () => {
    const exams = generateExams(data, 'periodic');
    const heavy = new Set(
      data.subjects.filter((subject) => /رياضيات|علوم|إنجليز/.test(subject.name)).map((subject) => subject.id),
    );
    const heavyPerDay = new Map<string, number>();
    for (const exam of exams) {
      if (!heavy.has(exam.subjectId)) continue;
      const key = `${exam.classId}:${exam.day}`;
      heavyPerDay.set(key, (heavyPerDay.get(key) ?? 0) + 1);
    }
    expect([...heavyPerDay.values()].every((count) => count <= 1)).toBe(true);
    expect(exams).toHaveLength(100);
  });

  it('الرسمية للمواد الأساسية فقط', () => {
    const exams = generateExams(data, 'official');
    expect(exams.length).toBeGreaterThan(0);
    expect(validateExams(data, exams)).toEqual([]);
    const subjects = new Set(exams.map((e) => e.subjectId));
    const names = [...subjects].map((id) => data.subjects.find((s) => s.id === id)?.name ?? '');
    expect(names.every((n) => /لغتي|رياضيات|علوم|إنجليزي|إسلام|اجتماع/.test(n))).toBe(true);
  });
});






