import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { PrintButton } from '@/components/reports/print-button';
import CsvDownloadButton from './csv-download-button';
import IndividualCompleteFilter, { FilterStudent } from './individual-complete-filter';

export const dynamic = 'force-dynamic';

type PageProps = {
  searchParams?: Promise<{ classId?: string; studentId?: string; from?: string; to?: string }>;
};

function parseDate(input?: string, fallback?: Date) {
  if (!input) return fallback ?? new Date();
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? fallback ?? new Date() : d;
}

function dateKey(date: Date | string) {
  const value = date instanceof Date ? date : new Date(date);
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function statusCode(status?: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED') {
  if (status === 'PRESENT' || status === 'LATE') return 'P';
  if (status === 'ABSENT') return 'A';
  if (status === 'EXCUSED') return 'L';
  return '-';
}

function formatDateLabel(date: Date) {
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

const SURAH_NAMES: Record<number, string> = {
  1: 'Al-Fatihah', 2: 'Al-Baqarah', 3: 'Ali Imran', 4: 'An-Nisa', 5: 'Al-Maidah',
  6: 'Al-Anam', 7: 'Al-Araf', 8: 'Al-Anfal', 9: 'At-Tawbah', 10: 'Yunus',
  11: 'Hud', 12: 'Yusuf', 13: 'Ar-Rad', 14: 'Ibrahim', 15: 'Al-Hijr',
  16: 'An-Nahl', 17: 'Al-Isra', 18: 'Al-Kahf', 19: 'Maryam', 20: 'Ta-Ha',
  21: 'Al-Anbiya', 22: 'Al-Hajj', 23: 'Al-Muminun', 24: 'An-Nur', 25: 'Al-Furqan',
  26: 'Ash-Shuara', 27: 'An-Naml', 28: 'Al-Qasas', 29: 'Al-Ankabut', 30: 'Ar-Rum',
  31: 'Luqman', 32: 'As-Sajdah', 33: 'Al-Ahzab', 34: 'Saba', 35: 'Fatir',
  36: 'Ya-Sin', 37: 'As-Saffat', 38: 'Sad', 39: 'Az-Zumar', 40: 'Ghafir',
  41: 'Fussilat', 42: 'Ash-Shura', 43: 'Az-Zukhruf', 44: 'Ad-Dukhan', 45: 'Al-Jathiyah',
  46: 'Al-Ahqaf', 47: 'Muhammad', 48: 'Al-Fath', 49: 'Al-Hujurat', 50: 'Qaf',
  51: 'Adh-Dhariyat', 52: 'At-Tur', 53: 'An-Najm', 54: 'Al-Qamar', 55: 'Ar-Rahman',
  56: 'Al-Waqiah', 57: 'Al-Hadid', 58: 'Al-Mujadila', 59: 'Al-Hashr', 60: 'Al-Mumtahanah',
  61: 'As-Saf', 62: 'Al-Jumuah', 63: 'Al-Munafiqun', 64: 'At-Taghabun', 65: 'At-Talaq',
  66: 'At-Tahrim', 67: 'Al-Mulk', 68: 'Al-Qalam', 69: 'Al-Haqqah', 70: 'Al-Maarij',
  71: 'Nuh', 72: 'Al-Jinn', 73: 'Al-Muzzammil', 74: 'Al-Muddaththir', 75: 'Al-Qiyamah',
  76: 'Al-Insan', 77: 'Al-Mursalat', 78: 'An-Naba', 79: 'An-Naziat', 80: 'Abasa',
  81: 'At-Takwir', 82: 'Al-Infitar', 83: 'Al-Mutaffifin', 84: 'Al-Inshiqaq', 85: 'Al-Buruj',
  86: 'At-Tariq', 87: 'Al-Ala', 88: 'Al-Ghashiyah', 89: 'Al-Fajr', 90: 'Al-Balad',
  91: 'Ash-Shams', 92: 'Al-Layl', 93: 'Ad-Duha', 94: 'Ash-Sharh', 95: 'At-Tin',
  96: 'Al-Alaq', 97: 'Al-Qadr', 98: 'Al-Bayyinah', 99: 'Az-Zalzalah', 100: 'Al-Adiyat',
  101: 'Al-Qariah', 102: 'At-Takathur', 103: 'Al-Asr', 104: 'Al-Humazah', 105: 'Al-Fil',
  106: 'Quraysh', 107: 'Al-Maun', 108: 'Al-Kawthar', 109: 'Al-Kafirun', 110: 'An-Nasr',
  111: 'Al-Masad', 112: 'Al-Ikhlas', 113: 'Al-Falaq', 114: 'An-Nas'
};

type SectionData = { range: string; kaifiyat: string; tajweed: string; hifz: string };
type SimpleClass = { id: string; name: string; section: string };
type ClassTeacherLink = { isClassLead: boolean; teacher: { user: { fullName: string } } };
type ReportStudent = {
  id: string;
  user: { fullName: string };
  admissionNo: string | null;
  whatsApp?: string | null;
  guardianPhone?: string | null;
};
type ReportSelectedStudent = ReportStudent & {
  class: (SimpleClass & { teacherLinks: ClassTeacherLink[] }) | null;
  classId?: string | null;
  rollNumber?: string | null;
  fatherName?: string | null;
};
type ReportAttendance = { date: Date; status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' };
type ReportProgress = {
  id: string;
  date: Date;
  surahRanges: { sectionKey: string; surahId: number; fromAyah: number; toAyah: number }[];
  tajweeditotal: number | null;
  hifzTotal: number | null;
  notes: string | null;
};
type ReportResult = {
  marksObtained: number;
  exam: { examDate: Date; title: string; totalMarks: number };
  subject: { name: string };
};
type ReportLoadData = {
  classes: SimpleClass[];
  allStudents: FilterStudent[];
  selectedClassId: string;
  selectedStudentId: string;
  selectedStudent: ReportSelectedStudent | null;
  attendanceRows: ReportAttendance[];
  progressRows: ReportProgress[];
  resultRows: ReportResult[];
  teacherName: string;
};

function parseSectionFromNotes(
  notes: string | null,
  sectionKey: string
): { range: string | null; kaifiyat: string | null; tajweed: string | null; hifz: string | null } {
  const empty = { range: null, kaifiyat: null, tajweed: null, hifz: null };
  if (!notes) return empty;
  const upper = sectionKey.toUpperCase();
  const block = notes.match(new RegExp(`\\[${upper}\\]([\\s\\S]*?)(?=\\[|$)`))?.[1] ?? null;
  if (!block) return empty;

  const ranges = block
    .split(/Range:\d+/)
    .slice(1)
    .map((rangeBlock) => {
      const surahIdRaw = rangeBlock.match(/SurahId:(\d+)/)?.[1];
      const surahNameRaw = rangeBlock.match(/SurahName:([^\n\r]+)/)?.[1]?.trim();
      const fromAyah = rangeBlock.match(/FromAyah:(\d+)/)?.[1];
      const toAyah = rangeBlock.match(/ToAyah:(\d+)/)?.[1];
      if (!fromAyah || !toAyah) return null;
      const surahName =
        surahNameRaw && surahNameRaw !== '-'
          ? surahNameRaw
          : surahIdRaw
            ? SURAH_NAMES[parseInt(surahIdRaw)] ?? `Surah ${surahIdRaw}`
            : null;
      return surahName ? `${surahName} (${fromAyah}-${toAyah})` : null;
    })
    .filter((value): value is string => Boolean(value));

  const surahIdRaw = block.match(/SurahId:(\d+)/)?.[1];
  const surahNameRaw = block.match(/SurahName:([^\n\r]+)/)?.[1]?.trim();
  const fromAyah = block.match(/FromAyah:(\d+)/)?.[1];
  const toAyah = block.match(/ToAyah:(\d+)/)?.[1];
  const kaifiyat = block.match(/Kaifiyat:(\w+)/)?.[1] ?? null;
  const tajweed = block.match(/TajweeditTotal:(\d+)/)?.[1] ?? null;
  const hifz = block.match(/HifzTotal:(\d+)/)?.[1] ?? null;
  const range = ranges.length
    ? ranges.join(', ')
    : surahIdRaw && fromAyah && toAyah
      ? `${surahNameRaw ?? SURAH_NAMES[parseInt(surahIdRaw)] ?? `Surah ${surahIdRaw}`} (${fromAyah}-${toAyah})`
      : null;
  return { range, kaifiyat, tajweed, hifz };
}

function getSectionData(
  items: { sectionKey: string; surahId: number; fromAyah: number; toAyah: number }[],
  key: string,
  notes: string | null
): SectionData {
  const selected = items.filter((item) => item.sectionKey.toLowerCase() === key);
  const fromNotes = parseSectionFromNotes(notes, key);
  let range = '-';
  if (selected.length > 0) {
    range = selected
      .map((item) => {
        const name = SURAH_NAMES[item.surahId] ?? `Surah ${item.surahId}`;
        return `${name} (${item.fromAyah}-${item.toAyah})`;
      })
      .join(', ');
  } else if (fromNotes.range) {
    range = fromNotes.range;
  }
  return {
    range,
    kaifiyat: fromNotes.kaifiyat ?? '-',
    tajweed: fromNotes.tajweed ?? '-',
    hifz: fromNotes.hifz ?? '-'
  };
}

function trimToDateInput(date: Date) {
  return date.toISOString().slice(0, 10);
}

function parseProgressSummary(notes: string | null): string {
  if (!notes) return '-';
  const overallMatch = notes.match(/OverallPerformance:(\S+)/);
  const mistakesMatch = notes.match(/TotalMistakes:(\d+)/);
  const overall = overallMatch?.[1]?.trim() ?? null;
  const mistakes = mistakesMatch?.[1]?.trim() ?? null;
  if (overall || mistakes) {
    const parts: string[] = [];
    if (overall) parts.push(`Overall: ${overall}`);
    if (mistakes) parts.push(`Mistakes: ${mistakes}`);
    return parts.join(' | ');
  }
  return '-';
}

function isDatabaseConnectionError(error: unknown) {
  return (
    error instanceof Error &&
    (error.name === 'PrismaClientInitializationError' ||
      error.message.includes("Can't reach database server") ||
      error.message.includes('Timed out fetching a new connection') ||
      error.message.includes('Connection terminated unexpectedly'))
  );
}

function isLocalRestFallbackEnabled() {
  return process.env.FORCE_SUPABASE_REST_DATA_FALLBACK === '1';
}

function canUseFallback(error: unknown) {
  return isDatabaseConnectionError(error) || isLocalRestFallbackEnabled();
}

async function supabaseRest<T>(table: string, params: Record<string, string | string[]>) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase REST fallback is not configured');
  }

  const url = new URL(`/rest/v1/${table}`, supabaseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        url.searchParams.append(key, item);
      }
    } else {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`
    },
    cache: 'no-store'
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Supabase REST ${table} failed with ${response.status}: ${text}`);
  }

  return (await response.json()) as T[];
}

function inFilter(ids: string[]) {
  return `in.(${ids.join(',')})`;
}

function toDate(value: string | Date) {
  return value instanceof Date ? value : new Date(value);
}

function toSelectedStudent(
  student: ReportStudent,
  classItem: (SimpleClass & { teacherLinks: ClassTeacherLink[] }) | null
): ReportSelectedStudent {
  return { ...student, class: classItem };
}

async function loadReportViaPrisma(params: {
  classId?: string;
  studentId?: string;
  from?: string;
  to?: string;
}): Promise<ReportLoadData> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const fromDate = parseDate(params.from, monthStart);
  fromDate.setHours(0, 0, 0, 0);
  const toDateBoundary = parseDate(params.to, now);
  toDateBoundary.setHours(23, 59, 59, 999);

  const classes = await prisma.class.findMany({
    select: { id: true, name: true, section: true },
    orderBy: [{ name: 'asc' }, { section: 'asc' }]
  });

  const rawStudents = await prisma.student.findMany({
    select: {
      id: true,
      admissionNo: true,
      classId: true,
      user: { select: { fullName: true } }
    }
  });

  // Strict alphabetical order A to Z
  const allStudents: FilterStudent[] = rawStudents
    .map((s) => ({
      id: s.id,
      fullName: s.user?.fullName?.trim() || 'Unknown Student',
      admissionNo: s.admissionNo,
      classId: s.classId
    }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' }));

  let selectedClassId = params.classId && classes.some((c) => c.id === params.classId) ? params.classId : 'all';

  if (params.studentId && selectedClassId === 'all') {
    const matchedStudent = allStudents.find((s) => s.id === params.studentId);
    if (matchedStudent?.classId && classes.some((c) => c.id === matchedStudent.classId)) {
      selectedClassId = matchedStudent.classId;
    }
  }

  const filteredStudents =
    selectedClassId === 'all' ? allStudents : allStudents.filter((s) => s.classId === selectedClassId);

  const selectedStudentId =
    params.studentId && filteredStudents.some((s) => s.id === params.studentId)
      ? params.studentId
      : filteredStudents[0]?.id ?? allStudents[0]?.id ?? '';

  const selectedStudentRaw = selectedStudentId
    ? await prisma.student.findUnique({
        where: { id: selectedStudentId },
        select: {
          id: true,
          classId: true,
          rollNumber: true,
          fatherName: true,
          admissionNo: true,
          whatsApp: true,
          guardianPhone: true,
          user: { select: { fullName: true } }
        }
      })
    : null;

  const targetClassId = selectedStudentRaw?.classId || (selectedClassId !== 'all' ? selectedClassId : null);
  const selectedClassRaw = targetClassId
    ? classes.find((classItem) => classItem.id === targetClassId) ?? null
    : null;

  let teacherName = '-';
  if (targetClassId) {
    const classTeacherLink = await prisma.teacherClass.findFirst({
      where: { classId: targetClassId },
      orderBy: [{ isClassLead: 'desc' }, { createdAt: 'asc' }],
      select: { isClassLead: true, teacher: { select: { user: { select: { fullName: true } } } } }
    });
    if (classTeacherLink?.teacher?.user?.fullName) {
      teacherName = classTeacherLink.teacher.user.fullName;
    }
  }

  // Fallback: If no teacher link found on class, check if student progress records have a teacher
  if (teacherName === '-' && selectedStudentRaw) {
    const progressWithTeacher = await prisma.studentProgress.findFirst({
      where: { studentId: selectedStudentRaw.id, teacher: { user: { fullName: { not: '' } } } },
      orderBy: { date: 'desc' },
      select: { teacher: { select: { user: { select: { fullName: true } } } } }
    });
    if (progressWithTeacher?.teacher?.user?.fullName) {
      teacherName = progressWithTeacher.teacher.user.fullName;
    }
  }

  const selectedClassWithTeacher = selectedClassRaw
    ? {
        ...selectedClassRaw,
        teacherLinks: teacherName !== '-' ? [{ isClassLead: true, teacher: { user: { fullName: teacherName } } }] : []
      }
    : null;

  const selectedStudent = selectedStudentRaw
    ? toSelectedStudent(
        {
          id: selectedStudentRaw.id,
          admissionNo: selectedStudentRaw.admissionNo,
          whatsApp: selectedStudentRaw.whatsApp,
          guardianPhone: selectedStudentRaw.guardianPhone,
          user: { fullName: selectedStudentRaw.user.fullName }
        },
        selectedClassWithTeacher
      )
    : null;

  const [attendanceRows, progressRows, resultRows] = selectedStudent
    ? await Promise.all([
        prisma.attendance.findMany({
          where: { studentId: selectedStudent.id, date: { gte: fromDate, lte: toDateBoundary } },
          select: { date: true, status: true },
          orderBy: { date: 'asc' }
        }),
        prisma.studentProgress.findMany({
          where: { studentId: selectedStudent.id, date: { gte: fromDate, lte: toDateBoundary } },
          select: {
            id: true,
            date: true,
            surahRanges: { select: { sectionKey: true, surahId: true, fromAyah: true, toAyah: true } },
            tajweeditotal: true,
            hifzTotal: true,
            notes: true
          },
          orderBy: { date: 'asc' }
        }),
        prisma.result.findMany({
          where: { studentId: selectedStudent.id, exam: { examDate: { gte: fromDate, lte: toDateBoundary } } },
          select: {
            marksObtained: true,
            exam: { select: { examDate: true, title: true, totalMarks: true } },
            subject: { select: { name: true } }
          },
          orderBy: { exam: { examDate: 'asc' } }
        })
      ])
    : [[], [], []];

  return {
    classes,
    allStudents,
    selectedClassId,
    selectedStudentId,
    selectedStudent,
    attendanceRows,
    progressRows,
    resultRows,
    teacherName
  };
}

async function loadReportViaRest(params: {
  classId?: string;
  studentId?: string;
  from?: string;
  to?: string;
}): Promise<ReportLoadData> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const fromDate = parseDate(params.from, monthStart);
  fromDate.setHours(0, 0, 0, 0);
  const toDateBoundary = parseDate(params.to, now);
  toDateBoundary.setHours(23, 59, 59, 999);

  const classes = await supabaseRest<SimpleClass>('Class', { select: 'id,name,section', order: 'name.asc,section.asc' });

  const studentRows = await supabaseRest<{
    id: string;
    classId: string | null;
    rollNumber: string | null;
    fatherName: string | null;
    userId: string;
    admissionNo: string | null;
  }>('Student', {
    select: 'id,classId,rollNumber,fatherName,userId,admissionNo'
  });

  const studentUserIds = Array.from(new Set(studentRows.map((student) => student.userId).filter(Boolean)));
  const studentUsers = studentUserIds.length
    ? await supabaseRest<{ id: string; fullName: string }>('User', { select: 'id,fullName', id: inFilter(studentUserIds) }).catch(() => [])
    : [];
  const studentUsersById = new Map(studentUsers.map((user) => [user.id, user]));

  // Strict alphabetical order A to Z
  const allStudents: FilterStudent[] = studentRows
    .map((student) => ({
      id: student.id,
      admissionNo: student.admissionNo ?? null,
      classId: student.classId ?? null,
      fullName: studentUsersById.get(student.userId)?.fullName?.trim() ?? 'Unknown Student'
    }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' }));

  let selectedClassId = params.classId && classes.some((c) => c.id === params.classId) ? params.classId : 'all';

  if (params.studentId && selectedClassId === 'all') {
    const matchedStudent = allStudents.find((s) => s.id === params.studentId);
    if (matchedStudent?.classId && classes.some((c) => c.id === matchedStudent.classId)) {
      selectedClassId = matchedStudent.classId;
    }
  }

  const filteredStudents =
    selectedClassId === 'all' ? allStudents : allStudents.filter((s) => s.classId === selectedClassId);

  const selectedStudentId =
    params.studentId && filteredStudents.some((s) => s.id === params.studentId)
      ? params.studentId
      : filteredStudents[0]?.id ?? allStudents[0]?.id ?? '';

  let selectedStudentRaw = null;
  if (selectedStudentId) {
    const raw = await supabaseRest<any>('Student', { select: 'id,classId,rollNumber,fatherName,userId,admissionNo,whatsApp,guardianPhone', id: `eq.${selectedStudentId}`, limit: '1' }).then(r => r[0]);
    if (raw) {
      const u = await supabaseRest<any>('User', { select: 'fullName', id: `eq.${raw.userId}`, limit: '1' }).then(r => r[0]);
      selectedStudentRaw = { ...raw, user: { fullName: u?.fullName ?? '' } };
    }
  }

  const targetClassId = selectedStudentRaw?.classId || (selectedClassId !== 'all' ? selectedClassId : null);
  const selectedClassRaw = targetClassId ? classes.find((classItem) => classItem.id === targetClassId) ?? null : null;

  let teacherName = '-';
  if (targetClassId) {
    const teacherLinks = await supabaseRest<{ teacherId: string; classId: string; isClassLead: boolean }>('TeacherClass', {
      select: 'teacherId,classId,isClassLead',
      classId: `eq.${targetClassId}`,
      order: 'isClassLead.desc',
      limit: '1'
    }).catch(() => []);

    if (teacherLinks.length > 0) {
      const teacher = await supabaseRest<{ id: string; userId: string }>('Teacher', {
        select: 'id,userId',
        id: inFilter([teacherLinks[0].teacherId])
      }).catch(() => []);
      const teacherUser = teacher.length
        ? await supabaseRest<{ id: string; fullName: string }>('User', { select: 'id,fullName', id: inFilter([teacher[0].userId]) }).catch(() => [])
        : [];
      if (teacherUser[0]?.fullName) {
        teacherName = teacherUser[0].fullName;
      }
    }
  }

  const selectedClassWithTeacher = selectedClassRaw
    ? {
        ...selectedClassRaw,
        teacherLinks: teacherName !== '-' ? [{ isClassLead: true, teacher: { user: { fullName: teacherName } } }] : []
      }
    : null;

  const selectedStudent = selectedStudentRaw
    ? toSelectedStudent(
        {
          id: selectedStudentRaw.id,
          admissionNo: selectedStudentRaw.admissionNo,
          whatsApp: selectedStudentRaw.whatsApp,
          guardianPhone: selectedStudentRaw.guardianPhone,
          user: { fullName: selectedStudentRaw.user.fullName }
        },
        selectedClassWithTeacher
      )
    : null;

  const attendanceRowsRaw = selectedStudent
    ? await supabaseRest<{ date: string; status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' }>('Attendance', {
        select: 'date,status',
        studentId: `eq.${selectedStudent.id}`,
        date: [`gte.${fromDate.toISOString()}`, `lte.${toDateBoundary.toISOString()}`],
        order: 'date.asc'
      }).catch(() => [])
    : [];
  const attendanceRows: ReportAttendance[] = attendanceRowsRaw.map((row) => ({ date: toDate(row.date), status: row.status }));

  const progressRowsRaw = selectedStudent
    ? await supabaseRest<{
        id: string;
        date: string;
        tajweeditotal: number | string | null;
        hifzTotal: number | string | null;
        notes: string | null;
      }>('StudentProgress', {
        select: 'id,date,tajweeditotal,hifzTotal,notes',
        studentId: `eq.${selectedStudent.id}`,
        date: [`gte.${fromDate.toISOString()}`, `lte.${toDateBoundary.toISOString()}`],
        order: 'date.asc'
      }).catch(() => [])
    : [];

  const progressIds = progressRowsRaw.map((row) => row.id);
  const surahRanges = progressIds.length
    ? await supabaseRest<{
        progressId: string;
        sectionKey: string;
        surahId: number | string;
        fromAyah: number | string;
        toAyah: number | string;
      }>('SurahRange', {
        select: 'progressId,sectionKey,surahId,fromAyah,toAyah',
        progressId: inFilter(progressIds),
        order: 'progressId.asc,sectionKey.asc,createdAt.asc'
      }).catch(() => [])
    : [];

  const surahRangesByProgressId = new Map<string, ReportProgress['surahRanges']>();
  for (const range of surahRanges) {
    surahRangesByProgressId.set(range.progressId, [
      ...(surahRangesByProgressId.get(range.progressId) ?? []),
      {
        sectionKey: range.sectionKey,
        surahId: Number(range.surahId),
        fromAyah: Number(range.fromAyah),
        toAyah: Number(range.toAyah)
      }
    ]);
  }
  const progressRows: ReportProgress[] = progressRowsRaw.map((row) => ({
    id: row.id,
    date: toDate(row.date),
    surahRanges: surahRangesByProgressId.get(row.id) ?? [],
    tajweeditotal: row.tajweeditotal == null ? null : Number(row.tajweeditotal),
    hifzTotal: row.hifzTotal == null ? null : Number(row.hifzTotal),
    notes: row.notes
  }));

  const resultRowsRaw = selectedStudent
    ? await supabaseRest<{
        marksObtained: number | string;
        examId: string;
        subjectId: string;
      }>('Result', {
        select: 'marksObtained,examId,subjectId',
        studentId: `eq.${selectedStudent.id}`,
        order: 'createdAt.asc'
      }).catch(() => [])
    : [];

  const examIds = Array.from(new Set(resultRowsRaw.map((row) => row.examId).filter(Boolean)));
  const subjectIds = Array.from(new Set(resultRowsRaw.map((row) => row.subjectId).filter(Boolean)));
  const [exams, subjects] = await Promise.all([
    examIds.length
      ? supabaseRest<{ id: string; title: string; examDate: string; totalMarks: number | string }>('Exam', {
          select: 'id,title,examDate,totalMarks',
          id: inFilter(examIds)
        }).catch(() => [])
      : Promise.resolve([]),
    subjectIds.length
      ? supabaseRest<{ id: string; name: string }>('Subject', {
          select: 'id,name',
          id: inFilter(subjectIds)
        }).catch(() => [])
      : Promise.resolve([])
  ]);
  const examsById = new Map(exams.map((exam) => [exam.id, exam]));
  const subjectsById = new Map(subjects.map((subject) => [subject.id, subject]));
  const resultRows: ReportResult[] = resultRowsRaw
    .map((row) => {
      const exam = examsById.get(row.examId);
      const subject = subjectsById.get(row.subjectId);
      if (!exam || !subject) return null;
      return {
        marksObtained: Number(row.marksObtained),
        exam: { examDate: toDate(exam.examDate), title: exam.title, totalMarks: Number(exam.totalMarks) },
        subject: { name: subject.name }
      };
    })
    .filter((row): row is ReportResult => Boolean(row));

  return {
    classes,
    allStudents,
    selectedClassId,
    selectedStudentId,
    selectedStudent,
    attendanceRows,
    progressRows,
    resultRows,
    teacherName
  };
}

export default async function IndividualCompleteReportPage({ searchParams }: PageProps) {
  const params = (await searchParams) ?? {};

  let classes: SimpleClass[] = [];
  let selectedClassId = 'all';
  let allStudents: FilterStudent[] = [];
  let selectedStudentId = '';
  let selectedStudent: ReportSelectedStudent | null = null;
  let attendanceRows: ReportAttendance[] = [];
  let progressRows: ReportProgress[] = [];
  let resultRows: ReportResult[] = [];
  let teacherName = '-';

  try {
    const data = await loadReportViaPrisma(params);
    classes = data.classes;
    selectedClassId = data.selectedClassId;
    allStudents = data.allStudents;
    selectedStudentId = data.selectedStudentId;
    selectedStudent = data.selectedStudent;
    attendanceRows = data.attendanceRows;
    progressRows = data.progressRows;
    resultRows = data.resultRows;
    teacherName = data.teacherName;
  } catch (error) {
    console.error('[admin/reports/individual-complete] prisma load failed', error);
    try {
      const data = await loadReportViaRest(params);
      classes = data.classes;
      selectedClassId = data.selectedClassId;
      allStudents = data.allStudents;
      selectedStudentId = data.selectedStudentId;
      selectedStudent = data.selectedStudent;
      attendanceRows = data.attendanceRows;
      progressRows = data.progressRows;
      resultRows = data.resultRows;
      teacherName = data.teacherName;
    } catch (restError) {
      console.error('[admin/reports/individual-complete] rest fallback failed', restError);
      if (!canUseFallback(error)) {
        throw error;
      }

      return (
        <div className="rounded-2xl bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
          <h1 className="text-2xl font-bold text-[#0f172a]">Individual Complete Report</h1>
          <p className="mt-2 text-sm text-[#64748b]">Database is temporarily unreachable, so this report cannot be loaded right now.</p>
          <p className="mt-1 text-sm text-[#64748b]">Please refresh once the connection recovers.</p>
          <Link href="/admin/reports" className="mt-4 inline-flex text-sm font-semibold text-[#1F5A5C] hover:text-[#1b5e62]">
            Back to Reports
          </Link>
        </div>
      );
    }
  }

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const fromDate = parseDate(params.from, monthStart);
  fromDate.setHours(0, 0, 0, 0);
  const toDateBoundary = parseDate(params.to, now);
  toDateBoundary.setHours(23, 59, 59, 999);

  const attendanceByDate = new Map<string, 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'>();
  for (const row of attendanceRows) attendanceByDate.set(dateKey(row.date), row.status);

  const progressByDate = new Map<string, ReportProgress>();
  for (const row of progressRows) progressByDate.set(dateKey(row.date), row);

  const examByDate = new Map<string, string[]>();
  for (const row of resultRows) {
    const key = dateKey(row.exam.examDate);
    if (!examByDate.has(key)) examByDate.set(key, []);
    examByDate.get(key)?.push(`${row.subject.name}: ${row.marksObtained}/${row.exam.totalMarks} (${row.exam.title})`);
  }

  const rows: { date: Date; attendance: string; sabq: SectionData; sabqi: SectionData; manzil: SectionData; testExam: string }[] = [];
  const emptySec: SectionData = { range: '-', kaifiyat: '-', tajweed: '-', hifz: '-' };
  const cursor = new Date(fromDate);
  const maxRows = 120;
  let rowCount = 0;

  while (cursor <= toDateBoundary && rowCount < maxRows) {
    const key = dateKey(cursor);
    const progress = progressByDate.get(key);
    rows.push({
      date: new Date(cursor),
      attendance: statusCode(attendanceByDate.get(key)),
      sabq: progress ? getSectionData(progress.surahRanges, 'sabaq', progress.notes) : emptySec,
      sabqi: progress ? getSectionData(progress.surahRanges, 'sabqi', progress.notes) : emptySec,
      manzil: progress ? getSectionData(progress.surahRanges, 'manzil', progress.notes) : emptySec,
      testExam:
        examByDate.get(key)?.join(' | ') ||
        (progress
          ? progress.tajweeditotal != null || progress.hifzTotal != null
            ? `T: ${progress.tajweeditotal ?? 0} | H: ${progress.hifzTotal ?? 0}`
            : parseProgressSummary(progress.notes)
          : '-')
    });
    cursor.setDate(cursor.getDate() + 1);
    rowCount++;
  }

  const totalPresent = rows.filter((row) => row.attendance === 'P').length;
  const totalAbsent = rows.filter((row) => row.attendance === 'A').length;
  const totalLeave = rows.filter((row) => row.attendance === 'L').length;
  const totalHoliday = rows.reduce((sum, row) => ((row.date.getDay() === 0 || row.date.getDay() === 6) && row.attendance === '-' ? sum + 1 : sum), 0);

  return (
    <div className="space-y-4 pb-8">
      <div className="rounded-2xl bg-white p-4 shadow-[0_4px_12px_rgba(0,0,0,0.08)] sm:p-6 print:hidden">
        <Link href="/admin/reports" className="text-xs font-semibold text-[#1F5A5C] hover:text-[#1b5e62]">
          &larr; Back to Reports
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-[#0f172a]">Individual Complete Report</h1>
        <p className="mt-1 text-sm text-[#64748b]">Date-wise complete sheet with attendance, sabq/sabqi/manzil, and test/exam notes.</p>

        <IndividualCompleteFilter
          classes={classes}
          allStudents={allStudents}
          initialClassId={selectedClassId}
          initialStudentId={selectedStudentId}
          initialFrom={trimToDateInput(fromDate)}
          initialTo={trimToDateInput(toDateBoundary)}
        />
      </div>

      {selectedStudent ? (
        <div className="rounded-2xl bg-white p-4 shadow-[0_4px_12px_rgba(0,0,0,0.08)] sm:p-6">
          <div className="mb-3 flex justify-end gap-2 print:hidden">
            <PrintButton label="Print / PDF" orientation="landscape" />
            <CsvDownloadButton
              rows={rows.map((r) => ({
                date: formatDateLabel(r.date),
                attendance: r.attendance,
                sabqRange: r.sabq.range,
                sabqKaifiyat: r.sabq.kaifiyat,
                sabqTajweed: r.sabq.tajweed,
                sabqHifz: r.sabq.hifz,
                sabqiRange: r.sabqi.range,
                sabqiKaifiyat: r.sabqi.kaifiyat,
                sabqiTajweed: r.sabqi.tajweed,
                sabqiHifz: r.sabqi.hifz,
                manzilRange: r.manzil.range,
                manzilKaifiyat: r.manzil.kaifiyat,
                manzilTajweed: r.manzil.tajweed,
                manzilHifz: r.manzil.hifz,
                testExam: r.testExam
              }))}
              studentName={selectedStudent.user.fullName}
              className={selectedStudent.class ? `${selectedStudent.class.name} ${selectedStudent.class.section}` : 'Unassigned'}
              teacherName={teacherName}
              fromLabel={formatDateLabel(fromDate)}
              toLabel={formatDateLabel(toDateBoundary)}
              whatsApp={selectedStudent.whatsApp}
              guardianPhone={selectedStudent.guardianPhone}
              totalPresent={totalPresent}
              totalAbsent={totalAbsent}
              totalLeave={totalLeave}
              totalHoliday={totalHoliday}
            />
          </div>
          <div className="hidden print:block border-b border-[#e5e7eb] pb-2 mb-3">
            <h2 className="text-lg font-bold">Individual Complete Report</h2>
            <p className="text-xs text-[#64748b]">
              Date: {formatDateLabel(fromDate)} to {formatDateLabel(toDateBoundary)}
            </p>
          </div>
          <h2 className="text-xl font-bold text-[#0f172a]">Individual Complete Report</h2>
          <div className="mt-2 grid gap-1 text-sm text-[#374151] sm:grid-cols-2 lg:grid-cols-4">
            <p>
              <span className="font-semibold">Date:</span> {formatDateLabel(fromDate)} to {formatDateLabel(toDateBoundary)}
            </p>
            <p>
              <span className="font-semibold">Name:</span> {selectedStudent.user.fullName}
            </p>
            <p>
              <span className="font-semibold">Class:</span>{' '}
              {selectedStudent.class ? `${selectedStudent.class.name} ${selectedStudent.class.section}` : 'Unassigned'}
            </p>
            <p>
              <span className="font-semibold">Teacher:</span> {teacherName}
            </p>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryBadge label="Total Present" value={totalPresent} tone="green" />
            <SummaryBadge label="Total Absent" value={totalAbsent} tone="red" />
            <SummaryBadge label="Total Leave" value={totalLeave} tone="gray" />
            <SummaryBadge label="Total Holiday" value={totalHoliday} tone="blue" />
          </div>

          <div className="mt-4 overflow-x-auto print:overflow-visible rounded-xl border border-[#e5e7eb]">
            <table className="min-w-[1600px] print:min-w-0 print:w-full w-full border-collapse text-xs print:text-[9px]">
              <thead>
                <tr className="bg-[#1F5A5C] text-white">
                  <th rowSpan={2} className="border-b border-r border-[#1b5e62] px-3 py-2 text-left font-semibold align-middle">
                    Date
                  </th>
                  <th rowSpan={2} className="border-b border-r border-[#1b5e62] px-3 py-2 text-left font-semibold align-middle">
                    Att.
                  </th>
                  <th colSpan={4} className="border-b border-r border-[#1b5e62] px-3 py-2 text-center font-semibold">
                    Sabaq (New Lesson)
                  </th>
                  <th colSpan={4} className="border-b border-r border-[#1b5e62] px-3 py-2 text-center font-semibold">
                    Sabqi (Previous)
                  </th>
                  <th colSpan={4} className="border-b border-r border-[#1b5e62] px-3 py-2 text-center font-semibold">
                    Manzil (Memorised)
                  </th>
                  <th rowSpan={2} className="border-b border-[#1b5e62] px-3 py-2 text-left font-semibold align-middle">
                    Test / Exam
                  </th>
                </tr>
                <tr className="bg-[#0a5558] text-white text-[11px]">
                  {['Range', 'Kaifiyat', 'T.Ghalt', 'H.Ghalt', 'Range', 'Kaifiyat', 'T.Ghalt', 'H.Ghalt', 'Range', 'Kaifiyat', 'T.Ghalt', 'H.Ghalt'].map((h, i) => (
                    <th key={i} className={`border-b border-r border-[#1b5e62] px-2 py-1 text-center font-medium ${i === 11 ? 'border-r-0' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.date.toISOString()} className="even:bg-[#fafafa] hover:bg-[#f0fafa]">
                    <td className="border-b border-r border-[#e5e7eb] px-3 py-2 font-medium whitespace-nowrap text-[#334155]">{formatDateLabel(row.date)}</td>
                    <td
                      className={`border-b border-r border-[#e5e7eb] px-3 py-2 text-center font-bold ${
                        row.attendance === 'P' ? 'text-[#15803d]' : row.attendance === 'A' ? 'text-[#be123c]' : row.attendance === 'L' ? 'text-[#1d4ed8]' : 'text-[#9ca3af]'
                      }`}
                    >
                      {row.attendance}
                    </td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-[#1e3a3a]">{row.sabq.range}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.sabq.kaifiyat}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.sabq.tajweed}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.sabq.hifz}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-[#1e3a3a]">{row.sabqi.range}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.sabqi.kaifiyat}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.sabqi.tajweed}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.sabqi.hifz}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-[#1e3a3a]">{row.manzil.range}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.manzil.kaifiyat}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.manzil.tajweed}</td>
                    <td className="border-b border-r border-[#e5e7eb] px-2 py-2 text-center text-[#374151]">{row.manzil.hifz}</td>
                    <td className="border-b border-[#e5e7eb] px-2 py-2 text-[#334155]">{row.testExam}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-xs text-[#6b7280]">Format: P = Present, A = Absent, L = Leave, - = No entry.</p>
          <div className="hidden print:flex mt-8 justify-between text-xs text-[#475569]">
            <span>Generated: {new Date().toLocaleDateString('en-GB')}</span>
            <span>Authorized Sign: __________________</span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white p-6 text-sm text-[#64748b] shadow-[0_4px_12px_rgba(0,0,0,0.08)]">No student data found.</div>
      )}
    </div>
  );
}

function SummaryBadge({ label, value, tone }: { label: string; value: number; tone: 'green' | 'red' | 'gray' | 'blue' }) {
  const tones = {
    green: 'bg-[#ecfdf3] text-[#15803d]',
    red: 'bg-[#fff1f2] text-[#be123c]',
    gray: 'bg-[#f3f4f6] text-[#4b5563]',
    blue: 'bg-[#eff6ff] text-[#1d4ed8]'
  } as const;

  return (
    <div className={`rounded-xl px-3 py-2 ${tones[tone]}`}>
      <p className="text-xs font-semibold">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}
