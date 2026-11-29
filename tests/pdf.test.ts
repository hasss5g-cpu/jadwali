import { describe, expect, it } from 'vitest';
import raw from '../src/data/school.json';
import type { SchoolData } from '../src/types';
import { normalizeData, validate } from '../src/lib/model';

const data = normalizeData(raw as unknown as SchoolData);

describe('الجدول المستورد من ملف PDF', () => {
  it('يحتوي 875 حصة موزعة على كل الفصول', () => {
    expect(data.lessons).toHaveLength(875);
    const byClass = new Map<string, number>();
    for (const lesson of data.lessons) {
      const assignment = data.assignments.find((a) => a.id === lesson.assignmentId)!;
      byClass.set(assignment.classId, (byClass.get(assignment.classId) ?? 0) + 1);
    }
    expect(byClass.size).toBe(data.classes.length);
    expect([...byClass.values()].every((count) => count === 35)).toBe(true);
  });

  it('لا يحوي أي تعارض (معلم/فصل/قاعة/بدنية)', () => {
    expect(validate(data)).toEqual([]);
  });

  it('يطابق موضعًا معروفًا من الملف: إبراهيم الأحمدي الأحد الحصة الأولى = الأول / 3', () => {
    const teacher = data.teachers.find((t) => t.name === 'إبراهيم الأحمدي')!;
    const lesson = data.lessons.find((l) => {
      const assignment = data.assignments.find((a) => a.id === l.assignmentId)!;
      return assignment.teacherId === teacher.id && l.day === 0 && l.period === 0;
    })!;
    const assignment = data.assignments.find((a) => a.id === lesson.assignmentId)!;
    const cls = data.classes.find((c) => c.id === assignment.classId)!;
    expect(cls.name).toBe('الأول متوسط / 3');
  });

  it('لا يتجاوز أي معلم نصابه الأقصى', () => {
    const loads = new Map<string, number>();
    for (const assignment of data.assignments) {
      loads.set(assignment.teacherId, (loads.get(assignment.teacherId) ?? 0) + assignment.count);
    }
    for (const teacher of data.teachers) {
      expect(loads.get(teacher.id) ?? 0).toBeLessThanOrEqual(teacher.max);
    }
  });
});

