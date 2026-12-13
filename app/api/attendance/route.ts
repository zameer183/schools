import { UserRole } from '@prisma/client';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { ensureApiRole } from '@/lib/rbac';
import { hasTeacherAccessByUserId } from '@/lib/teacher-access';
import { attendanceSchema } from '@/lib/validators';

export const dynamic = 'force-dynamic';

function jsonNoStore(body: unknown, init?: ResponseInit) {
  const response = NextResponse.json(body, init);
  response.headers.set('Cache-Control', 'no-store, no-cache, max-age=0, must-revalidate');
  return response;
}

function parseUtcDayRange(dateStr: string) {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  let start: Date;
  if (match) {
    start = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0));
  } else {
    const raw = new Date(dateStr);
    start = new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate(), 0, 0, 0, 0));
  }
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export async function GET(request: Request) {
  const auth = await ensureApiRole([UserRole.ADMIN, UserRole.TEACHER, UserRole.PARENT, UserRole.STUDENT]);
  if (!auth.authorized) return auth.response;
  if (auth.session.role === UserRole.TEACHER) {
    const canAccess = await hasTeacherAccessByUserId(auth.session.id, 'ATTENDANCE');
    if (!canAccess) {
      return NextResponse.json({ error: 'Attendance module access is disabled by admin.' }, { status: 403 });
    }
  }

  const { searchParams } = new URL(request.url);
  const classId = searchParams.get('classId') ?? undefined;
  const studentId = searchParams.get('studentId') ?? undefined;
  const date = searchParams.get('date');
  const from = searchParams.get('from') ?? undefined;
  const to = searchParams.get('to') ?? undefined;
  const fromRange = from ? parseUtcDayRange(from) : undefined;
  const toRange = to ? parseUtcDayRange(to) : undefined;
  const dateRange = date ? parseUtcDayRange(date) : undefined;

  const dateFilter = dateRange
    ? { gte: dateRange.start, lt: dateRange.end }
    : (fromRange || toRange)
      ? {
          ...(fromRange ? { gte: fromRange.start } : {}),
          ...(toRange ? { lt: toRange.end } : {})
        }
      : undefined;

  if (auth.session.role === UserRole.STUDENT) {
    const student = await prisma.student.findUnique({ where: { userId: auth.session.id }, select: { id: true } });
    if (!student) return jsonNoStore([]);
    const records = await prisma.attendance.findMany({
      take: 100,
      where: {
        studentId: student.id,
        date: dateFilter
      },
      include: { student: { include: { user: true } }, class: true },
      orderBy: { date: 'desc' }
    });
    return jsonNoStore(records);
  }

  if (auth.session.role === UserRole.PARENT) {
    const parent = await prisma.parent.findUnique({
      where: { userId: auth.session.id },
      select: { children: { select: { studentId: true } } }
    });
    if (!parent) return jsonNoStore([]);
    const childIds = parent.children.map((c) => c.studentId);
    const effectiveStudentId = studentId && childIds.includes(studentId) ? studentId : undefined;
    const studentFilter = effectiveStudentId ? { studentId: effectiveStudentId } : { studentId: { in: childIds } };
    const records = await prisma.attendance.findMany({
      where: {
        ...studentFilter,
        date: dateFilter
      },
      include: { student: { include: { user: true } }, class: true },
      orderBy: { date: 'desc' }
    });
    return jsonNoStore(records);
  }

  let teacherClassIds: string[] | null = null;
  if (auth.session.role === UserRole.TEACHER) {
    const teacher = await prisma.teacher.findUnique({
      where: { userId: auth.session.id },
      select: {
        classAssignments: { select: { classId: true } },
        subjects: { select: { classId: true } }
      }
    });
    if (!teacher) return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });
    teacherClassIds = Array.from(
      new Set([
        ...teacher.classAssignments.map((item) => item.classId),
        ...teacher.subjects.map((item) => item.classId)
      ])
    );
    if (classId && !teacherClassIds.includes(classId)) {
      return jsonNoStore([]);
    }
  }

  const resolvedClassFilter = teacherClassIds
    ? (classId ? classId : { in: teacherClassIds })
    : classId;

  const records = await prisma.attendance.findMany({
    where: {
      classId: resolvedClassFilter,
      studentId,
      date: dateFilter
    },
    include: { student: { include: { user: true } }, class: true },
    orderBy: { date: 'desc' }
  });

  return jsonNoStore(records);
}

export async function POST(request: Request) {
  const auth = await ensureApiRole([UserRole.ADMIN, UserRole.TEACHER]);
  if (!auth.authorized) return auth.response;
  if (auth.session.role === UserRole.TEACHER) {
    const canAccess = await hasTeacherAccessByUserId(auth.session.id, 'ATTENDANCE');
    if (!canAccess) {
      return NextResponse.json({ error: 'Attendance module access is disabled by admin.' }, { status: 403 });
    }
  }

  const parsed = attendanceSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const teacher = await prisma.teacher.findFirst({
    where: { userId: auth.session.id },
    select: {
      id: true,
      classAssignments: { select: { classId: true } },
      subjects: { select: { classId: true } }
    }
  });

  if (auth.session.role === UserRole.TEACHER && !teacher) {
    return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });
  }

  if (auth.session.role === UserRole.TEACHER && teacher) {
    const allowedClassIds = Array.from(
      new Set([
        ...teacher.classAssignments.map((item) => item.classId),
        ...teacher.subjects.map((item) => item.classId)
      ])
    );
    if (!allowedClassIds.includes(parsed.data.classId)) {
      return NextResponse.json({ error: 'You can only mark attendance for your assigned classes.' }, { status: 403 });
    }
  }

  const { start: normalizedDate } = parseUtcDayRange(parsed.data.date);

  const result = await prisma.$transaction(
    parsed.data.records.map((record) =>
      prisma.attendance.upsert({
        where: {
          studentId_date: {
            studentId: record.studentId,
            date: normalizedDate
          }
        },
        update: {
          status: record.status,
          remarks: record.remarks,
          classId: parsed.data.classId,
          markedById: teacher?.id
        },
        create: {
          studentId: record.studentId,
          classId: parsed.data.classId,
          date: normalizedDate,
          status: record.status,
          remarks: record.remarks,
          markedById: teacher?.id
        }
      })
    )
  );

  try {
    revalidatePath('/teacher/attendance');
    revalidatePath('/admin/attendance');
    revalidatePath('/admin/reports');
    revalidatePath('/admin/reports/individual-attendance');
    revalidatePath('/admin/reports/class-attendance');
    revalidatePath('/admin/reports/individual-complete');
  } catch {}

  return jsonNoStore(result, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await ensureApiRole([UserRole.ADMIN, UserRole.TEACHER]);
  if (!auth.authorized) return auth.response;
  if (auth.session.role === UserRole.TEACHER) {
    const canAccess = await hasTeacherAccessByUserId(auth.session.id, 'ATTENDANCE');
    if (!canAccess) {
      return NextResponse.json({ error: 'Attendance module access is disabled by admin.' }, { status: 403 });
    }
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  if (auth.session.role === UserRole.TEACHER) {
    const teacher = await prisma.teacher.findUnique({
      where: { userId: auth.session.id },
      select: {
        classAssignments: { select: { classId: true } },
        subjects: { select: { classId: true } }
      }
    });
    if (!teacher) {
      return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });
    }

    const allowedClassIds = Array.from(
      new Set([
        ...teacher.classAssignments.map((item) => item.classId),
        ...teacher.subjects.map((item) => item.classId)
      ])
    );

    const attendance = await prisma.attendance.findUnique({
      where: { id },
      select: { classId: true }
    });

    if (!attendance || !allowedClassIds.includes(attendance.classId)) {
      return NextResponse.json({ error: 'You can only unmark attendance for your assigned classes.' }, { status: 403 });
    }
  }

  await prisma.attendance.delete({ where: { id } });
  return jsonNoStore({ success: true });
}
