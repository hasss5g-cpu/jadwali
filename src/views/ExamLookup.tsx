import { useEffect, useRef, useState } from 'react';
import type { SchoolData } from '../types';
import { DAY_NAMES } from '../lib/model';
import { examDates, generateExams } from '../lib/exams';
import { decodeExamPayloadShort, type ExamPayload } from '../lib/examLink';
import { hijriSlash, weekdayLabel } from '../lib/utils';
import { Icon } from '../components/Icon';

/** صفحة استعلام عامة: يختار الطالب فصله فيرى جدول اختباراته الفترية. */
export function ExamLookup({
  data,
  payload,
  code,
  excludeArt = false,
  includePe = false,
  startDay: startDayProp,
}: {
  data: SchoolData;
  payload: ExamPayload | null;
  code?: string;
  excludeArt?: boolean;
  includePe?: boolean;
  startDay?: number;
}) {
  const startDay = startDayProp ?? data.exams.startDay ?? 0;
  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(code ?? '');
  const [decoded, setDecoded] = useState<ExamPayload | null>(payload);
  useEffect(() => {
    let active = true;
    if (payload) {
      setDecoded(payload);
      return;
    }
    if (!code || isDate) {
      setDecoded(null);
      return;
    }
    void decodeExamPayloadShort(code, data).then((result) => {
      if (active) setDecoded(result);
    });
    return () => {
      active = false;
    };
  }, [payload, code, isDate]);
  const effective = decoded ?? payload;
  const examData = {
    ...data,
    exams: { ...data.exams, excludeArt: data.exams.excludeArt || excludeArt, excludePe: includePe ? false : true },
  };
  const examSource = data.exams.periodic.length ? data.exams.periodic : generateExams(examData, 'periodic');
  const subjects = effective?.subjects ?? data.subjects.map((subject) => subject.name);
  const classes =
    effective?.classes ??
    data.classes
      .map((cls) => ({
        name: cls.name,
        exams: examSource
          .filter((exam) => exam.classId === cls.id)
          .sort((a, b) => a.day - b.day || a.period - b.period)
          .map((exam) => {
            const index = data.subjects.findIndex((subject) => subject.id === exam.subjectId);
            return [index < 0 ? 0 : index, exam.day, exam.period] as [number, number, number];
          }),
      }))
      .filter((cls) => cls.exams.length);

  const initialClass = (() => {
    const query = window.location.hash.split('?')[1] ?? '';
    return new URLSearchParams(query).get('c');
  })();
  const [className, setClassName] = useState(
    initialClass && classes.some((cls) => cls.name === initialClass) ? initialClass : (classes[0]?.name ?? ''),
  );
  const tableRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (className && classes.some((cls) => cls.name === className)) return;
    setClassName(classes[0]?.name ?? '');
  }, [classes, className]);
  const chooseClass = (name: string) => {
    setClassName(name);
    const url = new URL(window.location.href);
    const [path, query = ''] = url.hash.split('?');
    const params = new URLSearchParams(query);
    params.set('c', name);
    url.hash = `${path}?${params.toString()}`;
    window.history.replaceState(null, '', url);
    window.requestAnimationFrame(() => tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const active = classes.find((cls) => cls.name === className) ?? classes[0];
  const dates = effective?.dates?.length ? effective.dates : examDates(isDate ? code : data.exams.startDate, data.days, startDay);
  const byDay = new Map<number, [number, number][]>();
  for (const [subjectIndex, day, period] of active?.exams ?? []) {
    const list = byDay.get(day) ?? [];
    list.push([subjectIndex, period]);
    byDay.set(day, list);
  }
  const dayRows = [...byDay.entries()].sort((a, b) => a[0] - b[0]);

  return (
    <div className="grid gap-3">
      <div className="card p-4">
        <label className="label">اختر فصل الطالب</label>
        <select
          className="select max-w-sm"
          value={active?.name ?? ''}
          onChange={(e) => chooseClass(e.target.value)}
          onInput={(e) => chooseClass((e.target as HTMLSelectElement).value)}
        >
          {classes.map((cls) => (
            <option key={cls.name} value={cls.name}>
              {cls.name}
            </option>
          ))}
        </select>
      </div>

      {!active || active.exams.length === 0 ? (
        <div className="card p-4">
          <p className="m-0 text-[13px] text-[var(--muted)]">لم يُنشأ جدول اختبارات فترية بعد.</p>
        </div>
      ) : (
        <div className="card overflow-hidden" ref={tableRef}>
          <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2">
            <p className="m-0 text-[14px] font-extrabold">اختبارات {active.name}</p>
            <button className="btn btn-sm no-print" onClick={() => window.print()}>
              <Icon name="printer" size={15} /> طباعة
            </button>
          </div>
          <div className="scroll-x">
            <table className="table table-grid">
              <thead>
                <tr>
                  <th>اليوم والتاريخ</th>
                  <th>المادتان والحصة</th>
                </tr>
              </thead>
              <tbody>
                {dayRows.map(([day, list]) => (
                  <tr key={day}>
                    <td className="whitespace-nowrap align-top">
                      <div className="font-bold">{DAY_NAMES[day] ?? weekdayLabel(dates[day] ?? '')}</div>
                      {dates[day] && <div className="text-[12px] text-[var(--muted)]">{hijriSlash(dates[day])}</div>}
                    </td>
                    <td className="align-top">
                      <div className="grid gap-1">
                        {[...list]
                          .sort((a, b) => a[1] - b[1])
                          .map(([subjectIndex, period]) => (
                            <div key={`${subjectIndex}-${period}`} className="flex flex-wrap items-baseline gap-1.5">
                              <span className="font-semibold">{subjects[subjectIndex] ?? '—'}</span>
                              <span className="text-[11px] text-[var(--muted)]">— الحصة {period + 1}</span>
                            </div>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}








