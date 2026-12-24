import type { ExamSlot, ID, SchoolData } from '../types';

const CORE = [/لغتي/, /رياضيات/, /علوم/, /إنجليزي/, /إسلام/, /اجتماع/];
/** مواد الاختبار الفتري المعتمدة حاليًا فقط. */
const PERIODIC_SUBJECTS = [/رياضيات/, /علوم/, /إنجليز/, /لغتي/];
/** مواد «علمية/صعبة»: لا يجتمع اثنان منها في يوم واحد. */
const HEAVY = [/رياضيات/, /علوم/, /إنجليز/];
/** مواد لا تُدرج في جدول اختبارات الفترات. */
const NOT_EXAMINED = [/نشاط/, /بدني/];

export type ExamKind = 'periodic' | 'official';

/** تواريخ أيام الاختبارات بدءًا من تاريخ البداية، مع تخطي الجمعة والسبت. */
export function examDates(startDate: string | undefined, days: number, startDay = 0): string[] {
  if (!startDate) return [];
  const date = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return [];
  const out: string[] = Array.from({ length: startDay }, () => '');
  while (out.length < days) {
    const weekday = date.getDay();
    if (weekday !== 5 && weekday !== 6) {
      const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
      out.push(local.toISOString().slice(0, 10));
    }
    date.setDate(date.getDate() + 1);
  }
  return out;
}

/** اختبار الفترة في نفس موعد حصة المادة الأسبوعية للفصل (لا في حصص ثابتة). */
function generatePeriodic(data: SchoolData): ExamSlot[] {
  const firstDay = data.exams.startDay ?? 0;
  const assignmentById = new Map(data.assignments.map((a) => [a.id, a]));
  const subjectOf = (id: ID) => data.subjects.find((s) => s.id === id);
  const isActivity = (id: ID) => /نشاط/.test(subjectOf(id)?.name ?? '');
  const isPhysical = (id: ID) => /بدني/.test(subjectOf(id)?.name ?? '');

  const teacherBusy = new Set<string>();
  const out: ExamSlot[] = [];

  const classes = [...data.classes].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  for (const cls of classes) {
    const items = [...new Set(data.assignments.filter((a) => a.classId === cls.id).map((a) => a.subjectId))]
      .filter((subjectId) => {
        const name = subjectOf(subjectId)?.name ?? '';
        if (isActivity(subjectId) || isPhysical(subjectId)) return false;
        if (!PERIODIC_SUBJECTS.some((re) => re.test(name))) return false;
        if (/فني/.test(name) && data.exams.excludeArt) return false;
        return true;
      })
      .map((subjectId) => {
        const slots: { day: number; period: number }[] = [];
        for (const lesson of data.lessons) {
          const assignment = assignmentById.get(lesson.assignmentId);
          if (!assignment || assignment.classId !== cls.id || assignment.subjectId !== subjectId) continue;
          if (lesson.day < firstDay) continue;
          if (!slots.some((slot) => slot.day === lesson.day && slot.period === lesson.period)) {
            slots.push({ day: lesson.day, period: lesson.period });
          }
        }
        const teacherId = data.assignments.find((a) => a.classId === cls.id && a.subjectId === subjectId)?.teacherId ?? '';
        const heavy = HEAVY.some((re) => re.test(subjectOf(subjectId)?.name ?? ''));
        const math = /رياضيات/.test(subjectOf(subjectId)?.name ?? '');
        const pin = data.exams.pins?.find((item) => item.classId === cls.id && item.subjectId === subjectId);
        const pinDay = pin && slots.some((slot) => slot.day === pin.day) ? pin.day : undefined;
        return { subjectId, teacherId, slots, heavy, math, pinDay };
      })
      .sort((a, b) => a.slots.length - b.slots.length || (subjectOf(a.subjectId)?.name ?? '').localeCompare(subjectOf(b.subjectId)?.name ?? '', 'ar'));

    const ordered = items.sort(
      (a, b) =>
        (a.pinDay === undefined ? 1 : 0) - (b.pinDay === undefined ? 1 : 0) ||
        a.slots.length - b.slots.length ||
        (subjectOf(a.subjectId)?.name ?? '').localeCompare(subjectOf(b.subjectId)?.name ?? '', 'ar'),
    );
    const perDay = 2;

    interface Solution {
      assigned: Map<ID, { day: number; period: number }>;
      used: Set<string>;
      dayCount: Map<number, number>;
      dayHeavy: Map<number, number>;
      mathDays: Set<number>;
      reserved: boolean;
    }

    const solve = (reserved: boolean): Solution | null => {
      const assigned = new Map<ID, { day: number; period: number }>();
      const used = new Set<string>();
      const dayCount = new Map<number, number>();
      const dayHeavy = new Map<number, number>();
      const mathDays = new Set<number>();

      const dfs = (index: number): boolean => {
        if (index === ordered.length) return true;
        const item = ordered[index];
        const options = item.slots
          .filter((slot) => {
            if (slot.day < firstDay) return false;
            if (used.has(`${slot.day}:${slot.period}`)) return false;
            if (item.pinDay !== undefined && slot.day !== item.pinDay) return false;
            if (reserved && mathDays.has(slot.day)) return false;
            if (reserved && item.math && (dayCount.get(slot.day) ?? 0) !== 0) return false;
            if ((dayCount.get(slot.day) ?? 0) >= perDay) return false;
            if (item.heavy && (dayHeavy.get(slot.day) ?? 0) > 0) return false;
            return true;
          })
          .sort((a, b) => (dayCount.get(a.day) ?? 0) - (dayCount.get(b.day) ?? 0) || a.day - b.day || a.period - b.period);
        for (const slot of options) {
          used.add(`${slot.day}:${slot.period}`);
          dayCount.set(slot.day, (dayCount.get(slot.day) ?? 0) + 1);
          if (item.heavy) dayHeavy.set(slot.day, (dayHeavy.get(slot.day) ?? 0) + 1);
          if (reserved && item.math) mathDays.add(slot.day);
          assigned.set(item.subjectId, slot);
          if (dfs(index + 1)) return true;
          assigned.delete(item.subjectId);
          used.delete(`${slot.day}:${slot.period}`);
          dayCount.set(slot.day, (dayCount.get(slot.day) ?? 0) - 1);
          if (item.heavy) dayHeavy.set(slot.day, (dayHeavy.get(slot.day) ?? 0) - 1);
          if (reserved && item.math) mathDays.delete(slot.day);
        }
        return false;
      };

      return dfs(0) ? { assigned, used, dayCount, dayHeavy, mathDays, reserved } : null;
    };

    // تُفضَّل الرياضيات في يوم مستقل، وإن تعذّر ذلك (فصل بمواد أكثر من سعة الأيام) يبقى حد مادتين.
    const solution = solve(true) ?? solve(false);
    const assigned = solution?.assigned ?? new Map<ID, { day: number; period: number }>();
    const used = solution?.used ?? new Set<string>();
    const dayCount = solution?.dayCount ?? new Map<number, number>();
    const dayHeavy = solution?.dayHeavy ?? new Map<number, number>();
    const mathDays = solution?.mathDays ?? new Set<number>();
    const reserved = solution?.reserved ?? false;

    for (const item of ordered) {
      let picked = assigned.get(item.subjectId) ?? null;
      // احتياط نادر: أي موعد متاح ضمن حد اليوم وحرية المعلم.
      if (!picked) {
        for (let day = firstDay; day < data.days && !picked; day++) {
          for (let period = 0; period < data.periods && !picked; period++) {
            if (
              (dayCount.get(day) ?? 0) < perDay &&
              !used.has(`${day}:${period}`) &&
              (!reserved || !mathDays.has(day)) &&
              (!reserved || !item.math || (dayCount.get(day) ?? 0) === 0) &&
              (!item.heavy || (dayHeavy.get(day) ?? 0) === 0) &&
              !teacherBusy.has(`${item.teacherId}:${day}:${period}`)
            ) {
              picked = { day, period };
            }
          }
        }
      }
      if (!picked) continue;
      if (!assigned.has(item.subjectId)) {
        used.add(`${picked.day}:${picked.period}`);
        dayCount.set(picked.day, (dayCount.get(picked.day) ?? 0) + 1);
        if (item.heavy) dayHeavy.set(picked.day, (dayHeavy.get(picked.day) ?? 0) + 1);
        if (reserved && item.math) mathDays.add(picked.day);
      }
      out.push({ classId: cls.id, subjectId: item.subjectId, day: picked.day, period: picked.period });
      teacherBusy.add(`${item.teacherId}:${picked.day}:${picked.period}`);
    }
  }

  return out.sort((a, b) => a.day - b.day || a.period - b.period || a.classId.localeCompare(b.classId));
}

/**
 * جدول اختبارات استثنائي: مواد مختارة وأيام مختارة فقط، بحد أقصى اختبارين في اليوم
 * وبلا تعارض في إشراف المعلمين. يُفضَّل موعد الحصة الأسبوعية ثم أي حصة متاحة.
 */
export function generateExceptionalExams(data: SchoolData, subjectIds: ID[], days: number[]): ExamSlot[] {
  const allowedDays = [...new Set(days)].filter((day) => day >= 0 && day < data.days).sort((a, b) => a - b);
  const selected = [...new Set(subjectIds)];
  if (!allowedDays.length || !selected.length) return [];
  const allowedSet = new Set(allowedDays);
  const teacherBusy = new Set<string>();
  const out: ExamSlot[] = [];
  const classes = [...data.classes].sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  for (const cls of classes) {
    const clsAssignments = data.assignments.filter((a) => a.classId === cls.id);
    const assignmentBySubject = new Map(clsAssignments.map((a) => [a.subjectId, a]));
    const items = selected
      .filter((id) => assignmentBySubject.has(id))
      .map((id) => {
        const assignment = assignmentBySubject.get(id)!;
        const actual: { day: number; period: number; actual: boolean }[] = [];
        const seen = new Set<string>();
        for (const lesson of data.lessons) {
          if (lesson.assignmentId !== assignment.id || !allowedSet.has(lesson.day)) continue;
          const key = `${lesson.day}:${lesson.period}`;
          if (seen.has(key)) continue;
          seen.add(key);
          actual.push({ day: lesson.day, period: lesson.period, actual: true });
        }
        const all = [...actual];
        for (const day of allowedDays) {
          for (let period = 0; period < data.periods; period++) {
            const key = `${day}:${period}`;
            if (!seen.has(key)) {
              seen.add(key);
              all.push({ day, period, actual: false });
            }
          }
        }
        return { subjectId: id, teacherId: assignment.teacherId, slots: all };
      })
      .sort(
        (a, b) =>
          a.slots.filter((s) => s.actual).length - b.slots.filter((s) => s.actual).length ||
          a.slots.length - b.slots.length,
      );
    if (!items.length) continue;

    const assigned = new Map<ID, { day: number; period: number }>();
    const used = new Set<string>();
    const dayCount = new Map<number, number>();
    const localTeachers = new Set<string>();

    const options = (item: (typeof items)[number]) =>
      item.slots
        .filter((slot) => {
          const key = `${slot.day}:${slot.period}`;
          if (used.has(key)) return false;
          if ((dayCount.get(slot.day) ?? 0) >= 2) return false;
          if (teacherBusy.has(`${item.teacherId}:${key}`)) return false;
          if (localTeachers.has(`${item.teacherId}:${key}`)) return false;
          return true;
        })
        .sort(
          (a, b) =>
            (dayCount.get(a.day) ?? 0) - (dayCount.get(b.day) ?? 0) ||
            (a.actual ? 0 : 1) - (b.actual ? 0 : 1) ||
            a.day - b.day ||
            a.period - b.period,
        );

    const place = (item: (typeof items)[number], slot: { day: number; period: number }) => {
      const key = `${slot.day}:${slot.period}`;
      used.add(key);
      dayCount.set(slot.day, (dayCount.get(slot.day) ?? 0) + 1);
      localTeachers.add(`${item.teacherId}:${key}`);
      assigned.set(item.subjectId, { day: slot.day, period: slot.period });
    };

    const coverageRequired = items.length >= allowedDays.length;
    const dfs = (index: number): boolean => {
      if (index === items.length) {
        return !coverageRequired || allowedDays.every((day) => (dayCount.get(day) ?? 0) >= 1);
      }
      const item = items[index];
      for (const slot of options(item)) {
        place(item, slot);
        if (dfs(index + 1)) return true;
        const key = `${slot.day}:${slot.period}`;
        assigned.delete(item.subjectId);
        used.delete(key);
        dayCount.set(slot.day, (dayCount.get(slot.day) ?? 0) - 1);
        localTeachers.delete(`${item.teacherId}:${key}`);
      }
      return false;
    };

    if (!dfs(0)) {
      // تعذّر استيعاب كل المواد (السعة أو تعارض الإشراف): نُثبّت ما يمكن تثبيته.
      for (const item of items) {
        if (assigned.has(item.subjectId)) continue;
        const slot = options(item)[0];
        if (slot) place(item, slot);
      }
    }

    // لا يُترك أي يوم مختار بلا اختبار: إن بقي يوم فارغ نضع فيه مادة مختارة
    // ولو لم تكن ضمن الحصص الأسبوعية للطالب.
    const extras: { subjectId: ID; teacherId: string; day: number; period: number }[] = [];
    for (const day of allowedDays) {
      if ((dayCount.get(day) ?? 0) > 0) continue;
      let added = false;
      for (const item of items) {
        for (let period = 0; period < data.periods && !added; period++) {
          const key = `${day}:${period}`;
          if (used.has(key)) continue;
          if (localTeachers.has(`${item.teacherId}:${key}`)) continue;
          if (teacherBusy.has(`${item.teacherId}:${key}`)) continue;
          used.add(key);
          dayCount.set(day, (dayCount.get(day) ?? 0) + 1);
          localTeachers.add(`${item.teacherId}:${key}`);
          extras.push({ subjectId: item.subjectId, teacherId: item.teacherId, day, period });
          added = true;
        }
        if (added) break;
      }
    }

    for (const item of items) {
      const slot = assigned.get(item.subjectId);
      if (!slot) continue;
      out.push({ classId: cls.id, subjectId: item.subjectId, day: slot.day, period: slot.period });
      teacherBusy.add(`${item.teacherId}:${slot.day}:${slot.period}`);
    }
    for (const extra of extras) {
      out.push({ classId: cls.id, subjectId: extra.subjectId, day: extra.day, period: extra.period });
      teacherBusy.add(`${extra.teacherId}:${extra.day}:${extra.period}`);
    }
  }

  return out.sort((a, b) => a.day - b.day || a.period - b.period || a.classId.localeCompare(b.classId));
}

/**
 * يولّد جدول اختبارات: لكل فصل مادة واحدة لكل اختبار، بحد أقصى اختبارين في اليوم،
 * وبلا تعارض للمعلم (لا يشرف على اختبارين في الموعد نفسه).
 */
export function generateExams(data: SchoolData, kind: ExamKind): ExamSlot[] {
  if (kind === 'periodic') return generatePeriodic(data);
  const perDay = 2;
  const slots = data.periods >= 3 ? [0, 1, 2] : data.periods >= 2 ? [0, 1] : [0];
  const teacherBusy = new Map<string, ID>();
  const usedClassSlot = new Set<string>();
  const classDay = new Map<string, number>();
  const dayLoad = new Map<number, number>();
  const out: ExamSlot[] = [];

  const subjectOf = (id: string) => data.subjects.find((s) => s.id === id);
  const isCore = (id: string) => {
    const name = subjectOf(id)?.name ?? '';
    return CORE.some((re) => re.test(name));
  };
  const isExcluded = (id: string) => {
    const name = subjectOf(id)?.name ?? '';
    return NOT_EXAMINED.some((re) => re.test(name));
  };

  const classes = [...data.classes].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  for (const cls of classes) {
    const subjects = [...new Set(
      data.assignments.filter((a) => a.classId === cls.id).map((a) => a.subjectId),
    )].filter((id) => !isExcluded(id) && (kind === 'official' ? isCore(id) : true));
    subjects.sort((a, b) => (subjectOf(a)?.name ?? '').localeCompare(subjectOf(b)?.name ?? '', 'ar'));
    for (const subjectId of subjects) {
      const assignment = data.assignments.find((a) => a.classId === cls.id && a.subjectId === subjectId);
      if (!assignment) continue;
      let placed: ExamSlot | null = null;
      let bestCost = Infinity;
      for (let day = 0; day < data.days; day++) {
        const dayKey = `${cls.id}:${day}`;
        if ((classDay.get(dayKey) ?? 0) >= perDay) continue;
        for (const period of slots) {
          if (usedClassSlot.has(`${cls.id}:${day}:${period}`)) continue;
          if (teacherBusy.has(`${assignment.teacherId}:${day}:${period}`)) continue;
          const cost =
            (classDay.get(dayKey) ?? 0) * 20 +
            (dayLoad.get(day) ?? 0) * 2 +
            day * 0.5 +
            period;
          if (cost < bestCost) {
            bestCost = cost;
            placed = { classId: cls.id, subjectId, day, period };
          }
        }
      }
      if (placed) {
        out.push(placed);
        usedClassSlot.add(`${cls.id}:${placed.day}:${placed.period}`);
        classDay.set(`${cls.id}:${placed.day}`, (classDay.get(`${cls.id}:${placed.day}`) ?? 0) + 1);
        dayLoad.set(placed.day, (dayLoad.get(placed.day) ?? 0) + 1);
        teacherBusy.set(`${assignment.teacherId}:${placed.day}:${placed.period}`, cls.id);
      }
    }
  }
  return out.sort((a, b) => a.day - b.day || a.period - b.period || a.classId.localeCompare(b.classId));
}

/** فحص تعارضات جدول الاختبارات. */
export function validateExams(data: SchoolData, exams: ExamSlot[]): string[] {
  const errors: string[] = [];
  const byClass = new Map<string, ExamSlot>();
  const byTeacher = new Map<string, ExamSlot>();
  const classDay = new Map<string, number>();
  for (const exam of exams) {
    const assignment = data.assignments.find((a) => a.classId === exam.classId && a.subjectId === exam.subjectId);
    if (!assignment) {
      errors.push(`اختبار بلا إسناد: ${exam.classId}`);
      continue;
    }
    const key = `${exam.classId}:${exam.day}:${exam.period}`;
    if (byClass.has(key)) errors.push(`اختباران لنفس الفصل في الموعد نفسه (${exam.day + 1}/${exam.period + 1})`);
    byClass.set(key, exam);
    const teacherKey = `${assignment.teacherId}:${exam.day}:${exam.period}`;
    if (byTeacher.has(teacherKey)) {
      const t = data.teachers.find((x) => x.id === assignment.teacherId)?.name;
      errors.push(`${t}: إشراف على اختبارين في الموعد نفسه`);
    }
    byTeacher.set(teacherKey, exam);
    const dk = `${exam.classId}:${exam.day}`;
    const n = (classDay.get(dk) ?? 0) + 1;
    classDay.set(dk, n);
    if (n > 2) errors.push(`أكثر من اختبارين في يوم واحد للفصل ${exam.classId}`);
  }
  return [...new Set(errors)];
}








