import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { examDates, generateExams, validateExams, type ExamKind } from '../lib/exams';
import { DAY_NAMES, className, subjectName, teacherName } from '../lib/model';
import { copyText, hijriNumeric, numberAr, weekdayLabel } from '../lib/utils';
import { examLookupUrl } from '../lib/examLink';
import { Card, Empty } from '../components/ui';
import { Icon } from '../components/Icon';
import { ExamsSheet } from '../components/PrintSheets';

export function ExamsView() {
  const { data, update, toast, print } = useStore();
  const [kind, setKind] = useState<ExamKind>('periodic');
  const exams = kind === 'periodic' ? data.exams.periodic : data.exams.official;
  const dates = examDates(data.exams.startDate, data.days, data.exams.startDay ?? 0);
  const errors = useMemo(() => validateExams(data, exams), [data, exams]);

  const setStartDate = (value: string) =>
    update((prev) => ({ ...prev, exams: { ...prev.exams, startDate: value || undefined } }));

  const setExcludeArt = (value: boolean) => {
    update((prev) => ({ ...prev, exams: { ...prev.exams, excludeArt: value } }));
    toast(value ? 'سيُستبعد منهج الفنية عند التوليد.' : 'ستُعاد الفنية عند التوليد.', 'ok');
  };

  const excludePe = () => {
    update((prev) => ({ ...prev, exams: { ...prev.exams, excludePe: true } }));
    toast('التربية البدنية مستبعدة من الاختبارات الفترية.', 'ok');
  };

  const shareLookup = async () => {
    if (!data.exams.periodic.length) {
      toast('ولّد جدول الاختبارات الفترية أولًا.', 'warn');
      return;
    }
    const ok = await copyText(examLookupUrl(data));
    toast(ok ? 'نُسخ رابط الاستعلام القصير — شاركه مع الطلاب.' : 'تعذّر النسخ — حدّد الرابط يدويًا.', ok ? 'ok' : 'warn');
  };

  const sendGuardians = () => {
    if (!data.exams.periodic.length) {
      toast('ولّد جدول الاختبارات الفترية أولًا.', 'warn');
      return;
    }
    const url = examLookupUrl(data);
    const phone = data.supervisorWhatsapp ?? '0555557308';
    const message = [
      'السلام عليكم ورحمة الله وبركاته',
      'أولياء أمور طلابنا الكرام،',
      'نضع بين أيديكم رابط الاستعلام عن جدول اختبارات الفترة:',
      url,
      'اختاروا فصل ابنكم/ابنتكم من القائمة لعرض جدول الاختبارات.',
      '',
      'مع تمنياتنا لأبنائنا بالتوفيق والنجاح،',
      `وكيل الشؤون التعليمية — ${phone}`,
    ].join('\n');
    const link = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(link, '_blank', 'noopener');
  };

  const generate = () => {
    const next = generateExams(data, kind);
    update((prev) => ({
      ...prev,
      exams: { ...prev.exams, [kind]: next },
    }));
    const problems = validateExams(data, next);
    if (problems.length) toast(`وُلد الجدول مع ${problems.length} ملاحظة — راجع التنبيهات.`, 'warn');
    else toast(`وُلد جدول ${kind === 'periodic' ? 'الاختبارات الفترية' : 'الاختبارات الرسمية'} (${next.length} اختبارًا).`, 'ok');
  };

  return (
    <div className="grid gap-4">
      <Card
        title="جدول الاختبارات"
        subtitle="حد أقصى اختباران في اليوم، والرياضيات في يوم مستقل متى أمكن، وبلا تعارض إشراف"
        actions={
          <>
            <div className="tabs">
              <button className="tab" data-active={kind === 'periodic'} onClick={() => setKind('periodic')}>
                الفترية
              </button>
              <button className="tab" data-active={kind === 'official'} onClick={() => setKind('official')}>
                الرسمية
              </button>
            </div>
            <button className="btn btn-primary btn-sm" onClick={generate}>
              <Icon name="sparkles" size={15} /> توليد
            </button>
            <button
              className="btn btn-sm"
              disabled={!exams.length}
              onClick={() =>
                print(kind === 'periodic' ? 'جدول الاختبارات للفترة الثانية' : 'جدول الاختبارات الرسمية', <ExamsSheet data={data} kind={kind} />, {
                  orientation: 'portrait',
                  size: 'A4',
                  compact: true,
                  tight: true,
                })
              }
            >
              <Icon name="printer" size={15} /> طباعة
            </button>
            <button className="btn btn-sm" onClick={() => void shareLookup()}>
              <Icon name="share" size={15} /> رابط الاستعلام
            </button>
            <button className="btn btn-sm" onClick={sendGuardians}>
              <Icon name="share" size={15} /> رسالة أولياء الأمور
            </button>
          </>
        }
      >
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="min-w-[220px]">
            <span className="label">تاريخ بداية الاختبار (ميلادي — يظهر بالهجري)</span>
            <input
              className="input"
              type="date"
              value={data.exams.startDate ?? ''}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 pb-2 text-[12.5px] font-semibold">
            <input
              type="checkbox"
              className="size-4 accent-[var(--brand)]"
              checked={data.exams.excludeArt ?? false}
              onChange={(e) => setExcludeArt(e.target.checked)}
            />
            استبعاد التربية الفنية
          </label>
          <button className="btn btn-sm" onClick={excludePe}>
            استبعاد البدنية
          </button>
          {data.exams.excludePe !== false && <span className="badge mb-1">البدنية مستبعدة</span>}
          {data.exams.startDate && (
            <p className="m-0 pb-2 text-[11.5px] text-[var(--muted)]">
              يبدأ {weekdayLabel(data.exams.startDate)} {hijriNumeric(data.exams.startDate)} — وتُحسب التواريخ التالية تلقائيًا (تُتخطى الجمعة والسبت).
            </p>
          )}
        </div>

        {!exams.length ? (
          <Empty
            title="لا يوجد جدول اختبارات بعد"
            hint={kind === 'periodic' ? 'اضغط «توليد» لبناء جدول الفترية للمواد التي يدرسها الطلاب — عدا النشاط والتربية البدنية.' : 'الرسمية تشمل المواد الأساسية فقط.'}
          />
        ) : (
          <div className="scroll-x">
            <table className="table table-grid">
              <thead>
                <tr>
                  <th>الفصل</th>
                  {DAY_NAMES.slice(0, data.days).map((day, index) => (
                    <th key={day}>
                      {day}
                      {dates[index] && (
                        <div className="text-[10px] font-normal text-[var(--muted)]">{hijriNumeric(dates[index])}</div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.classes.map((cls) => (
                  <tr key={cls.id}>
                    <td className="whitespace-nowrap font-bold">{cls.name}</td>
                    {DAY_NAMES.slice(0, data.days).map((_, day) => {
                      const list = exams
                        .filter((e) => e.classId === cls.id && e.day === day)
                        .sort((a, b) => a.period - b.period);
                      return (
                        <td key={day} className="text-[11.5px]">
                          {list.length
                            ? list.map((exam) => {
                                const assignment = data.assignments.find(
                                  (a) => a.classId === cls.id && a.subjectId === exam.subjectId,
                                );
                                return (
                                  <div key={`${exam.subjectId}-${exam.period}`} className="mb-1 last:mb-0">
                                    <div className="font-semibold">{subjectName(data, exam.subjectId)}</div>
                                    <div className="text-[10px] text-[var(--muted)]">
                                      الحصة {exam.period + 1}
                                      {assignment ? ` · ${teacherName(data, assignment.teacherId)}` : ''}
                                    </div>
                                  </div>
                                );
                              })
                            : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {errors.length > 0 && (
        <Card title="ملاحظات على الجدول" subtitle={`${numberAr(errors.length)} ملاحظة`}>
          <ul className="m-0 grid list-disc gap-1 ps-5 text-[12.5px] text-[var(--warn)]">
            {errors.slice(0, 10).map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="توزيع الاختبارات" subtitle="ملخص سريع">
        <div className="flex flex-wrap gap-2">
          <span className="badge">{numberAr(exams.length)} اختبارًا</span>
          <span className="badge">{numberAr(data.classes.length)} فصلًا</span>
          {kind === 'periodic' ? (
            <span className="badge">
              {numberAr(new Set(exams.map((e) => e.subjectId)).size)} مادة
            </span>
          ) : (
            <span className="badge">المواد الأساسية</span>
          )}
          <span className="badge">
            {numberAr(exams.filter((e) => e.period === 0).length)} في الحصة الأولى
          </span>
        </div>
        <p className="m-0 mt-2 text-[12px] text-[var(--muted)]">
          أمثلة: {[...new Set(exams.map((e) => className(data, e.classId)))].slice(0, 3).join('، ')} — الجدول مبني على أيام
          الأسبوع الحالية، ويُطبع مباشرة على A4.
        </p>
      </Card>
    </div>
  );
}













