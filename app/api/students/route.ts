import { hash } from 'bcryptjs';
import { Prisma, UserRole } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ensureApiRole } from '@/lib/rbac';
import { getTeacherAccessLevelsByUserId } from '@/lib/teacher-access';
import { studentCreateSchema } from '@/lib/validators';
import { randomUUID } from 'crypto';

function isLocalRestFallbackEnabled() {
  return process.env.FORCE_SUPABASE_REST_DATA_FALLBACK === '1';
}

async function supabaseRest<T>(table: string, params: Record<string, string>) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase REST fallback is not configured');
  }

  const url = new URL(`/rest/v1/${table}`, supabaseUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`
    },
    cache: 'no-store'
  });

  if (!response.ok) {
    throw new Error(`Supabase REST ${table} failed with ${response.status}`);
  }

  return (await response.json()) as T[];
}

function inFilter(ids: string[]) {
  return `in.(${ids.join(',')})`;
}

function isDatabaseConnectionError(error: unknown) {
  return (
    error instanceof Error &&
    (error.name === 'PrismaClientInitializationError' ||
      error.message.includes("Can't reach database server") ||
      error.message.includes('Timed out fetching a new connection'))
  );
}

async function supabaseRestUpdate(table: string, filterParams: Record<string, string>, data: Record<string, unknown>) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase REST update fallback is not configured');
  }

  const url = new URL(`/rest/v1/${table}`, supabaseUrl);
  for (const [key, value] of Object.entries(filterParams)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    },
    body: JSON.stringify(data),
    cache: 'no-store'
  });

  if (!response.ok) {
    throw new Error(`Supabase REST update for ${table} failed with ${response.status}`);
  }

  return (await response.json()) as Array<Record<string, unknown>>;
}

async function supabaseRestWrite(table: string, filterParams: Record<string, string>, init: { method: 'DELETE' | 'PATCH'; body?: Record<string, unknown> }) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase REST write fallback is not configured');
  }

  const url = new URL(`/rest/v1/${table}`, supabaseUrl);
  for (const [key, value] of Object.entries(filterParams)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    method: init.method,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json'
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store'
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Supabase REST ${init.method} ${table} failed with ${response.status}: ${text}`);
  }
}

async function supabaseRestPost(table: string, body: Record<string, unknown>, prefer = 'return=minimal') {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase REST post fallback is not configured');
  }

  const response = await fetch(new URL(`/rest/v1/${table}`, supabaseUrl), {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: prefer
    },
    body: JSON.stringify(body),
    cache: 'no-store'
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Supabase REST POST ${table} failed with ${response.status}: ${text}`);
  }
}

async function ensureStudentClassTable() {
  await prisma.$executeRaw`
    CREATE TABLE IF NOT EXISTS "StudentClass" (
      "id" TEXT PRIMARY KEY,
      "studentId" TEXT NOT NULL REFERENCES "Student"("id") ON DELETE CASCADE,
      "classId" TEXT NOT NULL REFERENCES "Class"("id") ON DELETE CASCADE,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "StudentClass_studentId_classId_key" UNIQUE ("studentId", "classId")
    )
  `;
  await prisma.$executeRaw`CREATE INDEX IF NOT EXISTS "StudentClass_studentId_idx" ON "StudentClass"("studentId")`;
  await prisma.$executeRaw`CREATE INDEX IF NOT EXISTS "StudentClass_classId_idx" ON "StudentClass"("classId")`;
}

async function getExtraClassIdsViaPrisma(studentIds: string[]) {
  if (!studentIds.length) return new Map<string, string[]>();
  await ensureStudentClassTable();
  const rows = await prisma.$queryRaw<Array<{ studentId: string; classId: string }>>`
    SELECT "studentId", "classId"
    FROM "StudentClass"
    WHERE "studentId" IN (${Prisma.join(studentIds)})
  `;
  const byStudent = new Map<string, string[]>();
  for (const row of rows) {
    byStudent.set(row.studentId, [...(byStudent.get(row.studentId) ?? []), row.classId]);
  }
  return byStudent;
}

async function replaceExtraClassIdsViaPrisma(studentId: string, primaryClassId: string | null | undefined, classIds: string[]) {
  await ensureStudentClassTable();
  const uniqueIds = Array.from(new Set(classIds.filter(Boolean))).filter((classId) => classId !== primaryClassId);
  await prisma.$executeRaw`DELETE FROM "StudentClass" WHERE "studentId" = ${studentId}`;
  for (const classId of uniqueIds) {
    await prisma.$executeRaw`
      INSERT INTO "StudentClass" ("id", "studentId", "classId")
      VALUES (${randomUUID()}, ${studentId}, ${classId})
      ON CONFLICT ("studentId", "classId") DO NOTHING
    `;
  }
}

async function supabaseRestSingle<T>(table: string, params: Record<string, string>) {
  const rows = await supabaseRest<T>(table, params);
  return rows[0] ?? null;
}

function monthStart(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function nextMonthStart(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

function normalizeFeeTitleForDedup(title: string | null | undefined) {
  return String(title ?? 'Monthly Tuition Fee')
    .replace(/\s*-\s*(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}$/i, '')
    .trim()
    .toLowerCase();
}

function deriveFeeStatus(params: {
  dueDate?: Date | string | null;
  amount: number;
  discount: number;
  paidAmount: number;
  rawStatus?: string | null;
}) {
  const total = Math.max(params.amount - params.discount, 0);
  const remaining = Math.max(total - params.paidAmount, 0);
  if (remaining <= 0 && total > 0) return 'PAID';
  if (params.paidAmount > 0) return 'PARTIAL';

  return params.rawStatus === 'PAID' || params.rawStatus === 'PARTIAL'
    ? params.rawStatus
    : 'UNPAID';
}

function serializeFeeForStudentsApi(fee: {
  id: string;
  title?: string | null;
  amount?: Prisma.Decimal | number | string | null;
  discount?: Prisma.Decimal | number | string | null;
  dueDate: Date | string;
  status?: string | null;
  updatedAt?: Date | string | null;
  payments?: Array<{ amountPaid: Prisma.Decimal | number | string }>;
}) {
  const amount = Number(fee.amount ?? 0);
  const discount = Number(fee.discount ?? 0);
  const paidAmount = (fee.payments ?? []).reduce((sum, payment) => sum + Number(payment.amountPaid), 0);
  const remaining = Math.max(amount - discount - paidAmount, 0);

  return {
    id: fee.id,
    title: fee.title ?? 'Monthly Tuition Fee',
    amount: amount.toString(),
    discount: discount.toString(),
    feeCategory: (fee as { feeCategory?: string | null }).feeCategory ?? null,
    feeType: (fee as { feeType?: string | null }).feeType ?? null,
    fromDate: (fee as { fromDate?: Date | string | null }).fromDate ?? null,
    toDate: (fee as { toDate?: Date | string | null }).toDate ?? null,
    partialFeeSupported: Boolean((fee as { partialFeeSupported?: boolean | null }).partialFeeSupported),
    collectOnMonthStart: Boolean((fee as { collectOnMonthStart?: boolean | null }).collectOnMonthStart),
    dueDate: fee.dueDate,
    status: deriveFeeStatus({
      dueDate: fee.dueDate,
      amount,
      discount,
      paidAmount,
      rawStatus: fee.status
    }),
    updatedAt: fee.updatedAt ?? null,
    totalPaid: paidAmount.toString(),
    remaining: remaining.toString()
  };
}

async function getTeacherScope(userId: string) {
  const teacher = await prisma.teacher.findUnique({
    where: { userId },
    select: { id: true, classAssignments: { select: { classId: true } } }
  });

  if (!teacher) return null;
  return {
    teacherId: teacher.id,
    classIds: teacher.classAssignments.map((item) => item.classId)
  };
}

async function getTeacherScopeViaRest(userId: string) {
  const [teacher] = await supabaseRest<{ id: string }>('Teacher', {
    select: 'id',
    userId: `eq.${userId}`,
    limit: '1'
  });
  if (!teacher) return null;
  const classLinks = await supabaseRest<{ classId: string }>('TeacherClass', {
    select: 'classId',
    teacherId: `eq.${teacher.id}`
  });
  return { teacherId: teacher.id, classIds: classLinks.map((item) => item.classId) };
}

async function getStudentsViaRest({
  id,
  classId,
  auth
}: {
  id: string | null;
  classId: string | null;
  auth: { session: { id: string; role: string } };
}) {
  const isTeacher = auth.session.role === UserRole.TEACHER;
  const teacherScope = isTeacher ? await getTeacherScopeViaRest(auth.session.id) : null;
  if (isTeacher && !teacherScope) {
    return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });
  }
  if (classId && isTeacher && !teacherScope!.classIds.includes(classId)) {
    return NextResponse.json({ error: 'Forbidden class scope' }, { status: 403 });
  }

  const params: Record<string, string> = {
    select: 'id,userId,admissionNo,classId,createdAt,updatedAt,currentAddress,emergencyContact,guardianPhone,guardianEmail,fatherName,gender,aadharNo,rollNumber,whatsApp,schoolName,joinDate,dateOfBirth',
    order: 'createdAt.desc'
  };
  if (id) params.id = `eq.${id}`;
  else if (classId) params.classId = `eq.${classId}`;
  else if (isTeacher && teacherScope!.classIds.length) params.classId = inFilter(teacherScope!.classIds);
  else if (isTeacher) return NextResponse.json([]);

  const students = await supabaseRest<Array<Record<string, unknown>> extends Array<infer T> ? T : never>('Student', params);
  if (id && students.length === 0) return NextResponse.json(null);
  if (id && students.length > 0 && isTeacher && teacherScope) {
    const studentClassId = String(students[0].classId ?? '');
    if (!studentClassId || !teacherScope.classIds.includes(studentClassId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const userIds = Array.from(new Set(students.map((student) => String(student.userId)).filter(Boolean)));
  const classIds = Array.from(new Set(students.map((student) => String(student.classId ?? '')).filter(Boolean)));
  const studentIds = students.map((student) => String(student.id));
  const [users, classes, attendanceRows, feeRows] = await Promise.all([
    userIds.length ? supabaseRest<Array<Record<string, unknown>> extends Array<infer T> ? T : never>('User', { select: '*', id: inFilter(userIds) }) : Promise.resolve([]),
    classIds.length ? supabaseRest<Array<Record<string, unknown>> extends Array<infer T> ? T : never>('Class', { select: '*', id: inFilter(classIds) }) : Promise.resolve([]),
    studentIds.length ? supabaseRest<{ studentId: string; status: string }>('Attendance', { select: 'studentId,status', studentId: inFilter(studentIds), limit: '3000' }) : Promise.resolve([]),
    studentIds.length ? supabaseRest<{ id: string; studentId: string; title: string; amount: string | number; discount: string | number; status: string; dueDate: string; updatedAt: string }>('Fee', { select: 'id,studentId,title,amount,discount,status,dueDate,updatedAt', studentId: inFilter(studentIds), order: 'dueDate.desc', limit: '1000' }) : Promise.resolve([])
  ]);
  const studentClassRows = studentIds.length
    ? await supabaseRest<{ studentId: string; classId: string }>('StudentClass', {
        select: 'studentId,classId',
        studentId: inFilter(studentIds)
      }).catch(() => [])
    : [];
  const latestFeeIds = Array.from(new Set(feeRows.map((fee) => fee.id)));
  const paymentRows = latestFeeIds.length
    ? await supabaseRest<{ feeId: string; amountPaid: string | number }>('Payment', {
        select: 'feeId,amountPaid',
        feeId: inFilter(latestFeeIds)
      })
    : [];
  const userById = new Map(users.map((user) => [String(user.id), user]));
  const classById = new Map(classes.map((cls) => [String(cls.id), cls]));
  const attendanceByStudentId = new Map<string, Array<{ status: string }>>();
  for (const row of attendanceRows) {
    attendanceByStudentId.set(row.studentId, [...(attendanceByStudentId.get(row.studentId) ?? []), { status: row.status }]);
  }
  const paymentsByFeeId = new Map<string, Array<{ amountPaid: string | number }>>();
  for (const payment of paymentRows) {
    paymentsByFeeId.set(payment.feeId, [...(paymentsByFeeId.get(payment.feeId) ?? []), { amountPaid: payment.amountPaid }]);
  }
  const feeByStudentId = new Map<string, Array<ReturnType<typeof serializeFeeForStudentsApi>>>();
  for (const fee of feeRows) {
    if (!feeByStudentId.has(fee.studentId)) {
      feeByStudentId.set(fee.studentId, [
        serializeFeeForStudentsApi({ ...fee, payments: paymentsByFeeId.get(fee.id) ?? [] })
      ]);
    }
  }
  const extraClassIdsByStudentId = new Map<string, string[]>();
  for (const row of studentClassRows) {
    extraClassIdsByStudentId.set(row.studentId, [...(extraClassIdsByStudentId.get(row.studentId) ?? []), row.classId]);
  }

  const payload = students.map((student) => ({
    ...student,
    user: userById.get(String(student.userId)),
    class: student.classId ? classById.get(String(student.classId)) ?? null : null,
    extraClassIds: extraClassIdsByStudentId.get(String(student.id)) ?? [],
    attendance: attendanceByStudentId.get(String(student.id)) ?? [],
    fees: feeByStudentId.get(String(student.id)) ?? []
  }));

  return NextResponse.json(id ? payload[0] ?? null : payload);
}

export async function GET(request: Request) {
  try {
    const auth = await ensureApiRole([UserRole.ADMIN, UserRole.TEACHER]);
    if (!auth.authorized) return auth.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const classId = searchParams.get('classId');
    const light = searchParams.get('light') === '1';
  const limit = Math.min(Math.max(parseInt(searchParams.get('limit') ?? '100') || 100, 1), 1000);
    const view = searchParams.get('view');

    if (isLocalRestFallbackEnabled()) {
      return await getStudentsViaRest({ id, classId, auth });
    }

    const isTeacher = auth.session.role === UserRole.TEACHER;
    const teacherScope = isTeacher ? await getTeacherScope(auth.session.id) : null;
    const teacherLevels = isTeacher ? await getTeacherAccessLevelsByUserId(auth.session.id) : null;
    const studentsLevel = isTeacher ? (teacherLevels?.STUDENTS ?? 'NONE') : 'FULL';
    const hasStudentsAccess = studentsLevel !== 'NONE';
    const hasGlobalStudentsScope = studentsLevel === 'FULL';

    if (isTeacher && !teacherScope) {
      return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });
    }
    if (isTeacher && !hasStudentsAccess) {
      return NextResponse.json({ error: 'Students module access is disabled for this teacher.' }, { status: 403 });
    }

    if (classId && isTeacher && !hasGlobalStudentsScope && !teacherScope!.classIds.includes(classId)) {
      return NextResponse.json({ error: 'Forbidden class scope' }, { status: 403 });
    }

    if (id) {
      const student = await prisma.student.findUnique({
        where: { id },
        include: {
          user: true,
          class: true,
          attendance: { select: { status: true } },
          fees: {
            select: {
              id: true,
              title: true,
              amount: true,
              discount: true,
              feeCategory: true,
              feeType: true,
              fromDate: true,
              toDate: true,
              partialFeeSupported: true,
              collectOnMonthStart: true,
              status: true,
              dueDate: true,
              updatedAt: true,
              payments: { select: { amountPaid: true } }
            },
            orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
            take: 20
          }
        }
      });
      if (
        isTeacher &&
        !hasGlobalStudentsScope &&
        (!student?.classId || !teacherScope!.classIds.includes(student.classId))
      ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const extraClassIds = student ? (await getExtraClassIdsViaPrisma([student.id])).get(student.id) ?? [] : [];
      return NextResponse.json(student ? { ...student, extraClassIds, fees: student.fees.map(serializeFeeForStudentsApi) } : null);
    }

    let extraClassStudentIdsForFilter: string[] = [];
    if (classId) {
      const classExists = await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
      if (!classExists) return NextResponse.json([]);
      try {
        const rows = await prisma.$queryRaw<Array<{ studentId: string }>>`
          SELECT "studentId" FROM "StudentClass" WHERE "classId" = ${classId}
        `;
        extraClassStudentIdsForFilter = rows.map((r) => r.studentId);
      } catch {}
    }

    const where = classId
      ? (extraClassStudentIdsForFilter.length > 0
          ? { OR: [{ classId }, { id: { in: extraClassStudentIdsForFilter } }] }
          : { classId })
      : isTeacher && !hasGlobalStudentsScope
        ? { classId: { in: teacherScope!.classIds } }
        : undefined;

    if (light) {
      const students = await prisma.student.findMany({
        where, take: limit,
        select: {
          id: true,
          userId: true,
          classId: true,
          admissionNo: true,
          user: { select: { fullName: true } }
        },
        orderBy: { user: { fullName: 'asc' } }
      });

      return NextResponse.json(students.map((student) => ({
        id: student.id,
        userId: student.userId,
        classId: student.classId,
        admissionNo: student.admissionNo,
        fullName: student.user.fullName
      })));
    }

    if (view === 'teacher-progress') {
      const students = await prisma.student.findMany({
        where, take: limit,
        select: {
          id: true,
          admissionNo: true,
          user: { select: { fullName: true, email: true } },
          class: { select: { id: true, name: true, section: true } }
        },
        orderBy: { user: { fullName: 'asc' } }
      });

      return NextResponse.json(students);
    }

    if (view === 'teacher-attendance') {
      const students = await prisma.student.findMany({
        where, take: limit,
        select: {
          id: true,
          admissionNo: true,
          whatsApp: true,
          guardianPhone: true,
          user: { select: { fullName: true, email: true } },
          class: { select: { id: true, name: true, section: true } }
        },
        orderBy: { user: { fullName: 'asc' } }
      });

      return NextResponse.json(students);
    }

    if (view === 'teacher-list') {
      const students = await prisma.student.findMany({
        where, take: limit,
        select: {
          id: true,
          admissionNo: true,
          emergencyContact: true,
          user: { select: { fullName: true, email: true } },
          class: { select: { id: true, name: true, section: true } },
          attendance: { select: { status: true } }
        },
        orderBy: { user: { fullName: 'asc' } }
      });

      return NextResponse.json(students);
    }

    const students = await prisma.student.findMany({
      where, take: limit,
      include: {
        user: true,
        class: true,
        attendance: { select: { status: true } },
        fees: {
          select: {
            id: true,
            title: true,
            amount: true,
            discount: true,
            status: true,
            dueDate: true,
            updatedAt: true,
            payments: { select: { amountPaid: true } }
          },
          orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
          take: 20
        }
      },
      orderBy: { user: { fullName: 'asc' } }
    });
    const extraClassIdsByStudentId = await getExtraClassIdsViaPrisma(students.map((student) => student.id));
    return NextResponse.json(students.map((student) => ({
      ...student,
      extraClassIds: extraClassIdsByStudentId.get(student.id) ?? [],
      fees: student.fees.map(serializeFeeForStudentsApi)
    })));
  } catch (error) {
    console.error('[students/get] unexpected-error', error);
    return NextResponse.json({ error: 'Unable to load students right now.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await ensureApiRole([UserRole.ADMIN, UserRole.TEACHER]);
  if (!auth.authorized) return auth.response;

  const payload = studentCreateSchema.safeParse(await request.json());
  if (!payload.success) {
    const firstIssue = payload.error.issues[0]?.message ?? 'Invalid request payload';
    return NextResponse.json({ error: firstIssue, details: payload.error.flatten() }, { status: 400 });
  }

  const isTeacher = auth.session.role === UserRole.TEACHER;
  const teacherScope = isTeacher ? await getTeacherScope(auth.session.id) : null;

  if (isTeacher && !teacherScope) {
    return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });
  }

  if (isTeacher) {
    const teacherLevels = await getTeacherAccessLevelsByUserId(auth.session.id);
    if ((teacherLevels?.STUDENTS ?? 'NONE') === 'NONE') {
      return NextResponse.json({ error: 'Students module access is disabled for this teacher.' }, { status: 403 });
    }
  }

  if (isTeacher && !payload.data.classId) {
    return NextResponse.json({ error: 'Class is required for teacher-created students.' }, { status: 400 });
  }

  if (isTeacher && payload.data.classId && !teacherScope!.classIds.includes(payload.data.classId)) {
    return NextResponse.json({ error: 'You can only add students to your assigned classes.' }, { status: 403 });
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: payload.data.email.trim().toLowerCase(),
          fullName: payload.data.fullName,
          phone: payload.data.phone,
          role: UserRole.STUDENT,
          passwordHash: await hash(payload.data.password, 12)
        }
      });

      return tx.student.create({
        data: {
          userId: user.id,
          admissionNo: payload.data.admissionNo,
          classId: payload.data.classId
        },
        include: { user: true, class: true }
      });
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return NextResponse.json({ error: 'Email or admission number already exists.' }, { status: 409 });
      }

      if (error.code === 'P2003') {
        return NextResponse.json({ error: 'Selected class is invalid. Please choose a valid class.' }, { status: 400 });
      }
    }

    console.error('[students/post] unexpected-error', error);
    return NextResponse.json({ error: 'Unable to create student right now.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  let isShareCredentialsRequest = false;
  try {
    const auth = await ensureApiRole([UserRole.ADMIN, UserRole.TEACHER]);
    if (!auth.authorized) return auth.response;

    const body = await request.json();
    const {
      id,
      classId,
      extraClassIds,
      currentAddress,
      emergencyContact,
      guardianPhone,
      guardianEmail,
      fatherName,
      gender,
      aadharNo,
      rollNumber,
      whatsApp,
      schoolName,
      dateOfBirth,
      joinDate,
      leaveDate,
      leaveReason,
      rejoinDate,
      statusRemarks,
      fullName,
      email,
      phone,
      isActive,
      password,
      shareCredentials,
      feeAmount,
      feeDueDate,
      feeTitle,
      feeCategory,
      feeType,
      fromDate,
      toDate,
      feeDiscount,
      partialFeeSupported,
      collectOnMonthStart,
      extraClassFees
    } = body;

    isShareCredentialsRequest = shareCredentials === true;

    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    let student: { id: string; classId: string | null; userId: string; admissionNo: string; joinDate?: Date | null; user: { email: string } } | null = null;
    try {
      student = await prisma.student.findUnique({
        where: { id },
        select: {
          id: true,
          classId: true,
          userId: true,
          admissionNo: true,
          joinDate: true,
          user: { select: { email: true } }
        }
      });
    } catch (error) {
      if (!isShareCredentialsRequest || !isDatabaseConnectionError(error)) throw error;
    }

    if (!student && isShareCredentialsRequest) {
      const studentFallback = await supabaseRestSingle<{ id: string; classId: string | null; userId: string; admissionNo: string }>('Student', {
        select: 'id,classId,userId,admissionNo',
        id: `eq.${id}`,
        limit: '1'
      });

      if (studentFallback) {
        const userFallback = await supabaseRestSingle<{ email: string }>('User', {
          select: 'email',
          id: `eq.${studentFallback.userId}`,
          limit: '1'
        });

        student = {
          ...studentFallback,
          user: { email: userFallback?.email ?? '' }
        };
      }
    }

    if (!student) return NextResponse.json({ error: 'Student not found' }, { status: 404 });

    if (auth.session.role === UserRole.TEACHER) {
      const teacherScope = isLocalRestFallbackEnabled() ? await getTeacherScopeViaRest(auth.session.id) : await getTeacherScope(auth.session.id);
      if (!teacherScope) return NextResponse.json({ error: 'Teacher profile missing' }, { status: 400 });

      const teacherLevels = await getTeacherAccessLevelsByUserId(auth.session.id);
      if ((teacherLevels?.STUDENTS ?? 'NONE') === 'NONE') {
        return NextResponse.json({ error: 'Students module access is disabled for this teacher.' }, { status: 403 });
      }

      if (!student.classId || !teacherScope.classIds.includes(student.classId)) {
        return NextResponse.json({ error: 'You can only update your own class students.' }, { status: 403 });
      }

      if (classId && !teacherScope.classIds.includes(classId)) {
        return NextResponse.json({ error: 'You can only assign students to your classes.' }, { status: 403 });
      }
      if (Array.isArray(extraClassIds) && extraClassIds.some((extraClassId) => !teacherScope.classIds.includes(String(extraClassId)))) {
        return NextResponse.json({ error: 'You can only assign students to your classes.' }, { status: 403 });
      }
    }

    if (isShareCredentialsRequest) {
      if (!(typeof password === 'string' && password.length >= 6)) {
        return NextResponse.json(
          { error: 'Provide a new password (minimum 6 characters) before sharing credentials.' },
          { status: 400 }
        );
      }
      const rawPassword = password;
      const hashed = await hash(rawPassword, 12);
      try {
        await prisma.user.update({
          where: { id: student.userId },
          data: { passwordHash: hashed }
        });
      } catch (error) {
        if (!isDatabaseConnectionError(error)) throw error;
        await supabaseRestUpdate('User', { id: `eq.${student.userId}` }, { passwordHash: hashed });
      }

      return NextResponse.json({
        credentials: {
          admissionNo: student.admissionNo,
          email: student.user?.email ?? '',
          password: rawPassword
        }
      });
    }

    const studentStringFields: Record<string, string | null | undefined> = {
      classId,
      currentAddress,
      emergencyContact,
      guardianPhone,
      guardianEmail,
      fatherName,
      gender,
      aadharNo,
      rollNumber,
      whatsApp,
      schoolName
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const studentUpdate: Record<string, any> = {};

    for (const [key, val] of Object.entries(studentStringFields)) {
      if (val !== undefined) {
        studentUpdate[key] = val === '' ? null : val;
      }
    }

    if (dateOfBirth !== undefined) {
      studentUpdate.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : null;
    }
    if (joinDate !== undefined) {
      studentUpdate.joinDate = joinDate ? new Date(joinDate) : null;
    }
    if (leaveDate !== undefined) {
      studentUpdate.leaveDate = leaveDate ? new Date(leaveDate) : null;
    }
    if (leaveReason !== undefined) {
      studentUpdate.leaveReason = leaveReason || null;
    }
    if (rejoinDate !== undefined) {
      studentUpdate.rejoinDate = rejoinDate ? new Date(rejoinDate) : null;
      if (rejoinDate && isActive !== false) {
        studentUpdate.joinDate = new Date(rejoinDate);
      }
    }
    if (statusRemarks !== undefined) {
      studentUpdate.statusRemarks = statusRemarks || null;
    }
    if (isActive === false && leaveDate === undefined && !(student as any).leaveDate) {
      studentUpdate.leaveDate = new Date();
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const userUpdate: Record<string, any> = {};

    if (fullName !== undefined) {
      userUpdate.fullName = fullName;
    }
    if (phone !== undefined) {
      userUpdate.phone = phone === '' ? null : phone;
    }
    if (typeof isActive === 'boolean') {
      userUpdate.isActive = isActive;
    }
    if (email !== undefined && email !== '') {
      const existing = await prisma.user.findFirst({
        where: { email: { equals: String(email).trim().toLowerCase(), mode: 'insensitive' }, NOT: { id: student.userId } },
        select: { id: true }
      });
      if (existing) {
        return NextResponse.json({ error: 'Email is already in use by another account.' }, { status: 409 });
      }
      userUpdate.email = String(email).trim().toLowerCase();
    }
    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 6) {
        return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
      }
      userUpdate.passwordHash = await hash(password, 12);
    }

    if (feeAmount && Number(feeAmount) > 0 && feeDueDate) {
      const targetDueStart = monthStart(new Date(feeDueDate));
      const targetDueEnd = nextMonthStart(targetDueStart);
      const feeData = {
        title: feeTitle ?? 'Fee',
        amount: Number(feeAmount),
        dueDate: targetDueStart,
        discount: feeDiscount ? Number(feeDiscount) : 0,
        feeCategory: feeCategory ?? null,
        feeType: feeType ?? null,
        fromDate: fromDate ? new Date(fromDate) : null,
        toDate: toDate ? new Date(toDate) : null,
        partialFeeSupported: Boolean(partialFeeSupported),
        collectOnMonthStart: Boolean(collectOnMonthStart),
        status: 'PENDING' as const
      };

      const targetMonthMatch = await prisma.fee.findFirst({
        where: {
          studentId: id,
          dueDate: { gte: targetDueStart, lt: targetDueEnd },
          payments: { none: {} },
          status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] }
        },
        select: { id: true, title: true },
        orderBy: { createdAt: 'asc' }
      });

      const periodMatch = !targetMonthMatch && (feeData.fromDate || feeData.toDate)
        ? await prisma.fee.findFirst({
            where: {
              studentId: id,
              fromDate: feeData.fromDate,
              toDate: feeData.toDate,
              payments: { none: {} },
              status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] }
            },
            select: { id: true },
            orderBy: { createdAt: 'asc' }
          })
        : null;

      const editableUnpaid = targetMonthMatch ?? periodMatch ?? await prisma.fee.findFirst({
        where: {
          studentId: id,
          dueDate: { lte: targetDueStart },
          payments: { none: {} },
          status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] }
        },
        select: { id: true },
        orderBy: { dueDate: 'asc' }
      });

      if (editableUnpaid) {
        await prisma.fee.update({
          where: { id: editableUnpaid.id },
          data: feeData
        });
      } else {
        await prisma.fee.create({
          data: {
            studentId: id,
            ...feeData
          }
        });
      }
    }

    const effectiveJoin = studentUpdate.joinDate !== undefined
      ? (studentUpdate.joinDate as Date | null)
      : student.joinDate;
    const explicitFrom = fromDate ? new Date(fromDate) : null;
    const effectiveStartDate =
      effectiveJoin && explicitFrom && !isNaN(explicitFrom.getTime())
        ? (explicitFrom > effectiveJoin ? explicitFrom : effectiveJoin)
        : (effectiveJoin ?? explicitFrom);

    if (effectiveStartDate && !isNaN(effectiveStartDate.getTime())) {
      const cutoffMonth = monthStart(effectiveStartDate);
      try {
        // If joinDate moved forward and student has no fee in/after cutoffMonth yet,
        // shift the latest unpaid pre-join fee into cutoffMonth instead of leaving 0 fees.
        const hasCurrentOrFutureFee = await prisma.fee.findFirst({
          where: { studentId: id, dueDate: { gte: cutoffMonth } },
          select: { id: true }
        });
        if (!hasCurrentOrFutureFee) {
          const latestPreJoinUnpaid = await prisma.fee.findFirst({
            where: {
              studentId: id,
              payments: { none: {} },
              status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] },
              dueDate: { lt: cutoffMonth }
            },
            select: { id: true, title: true },
            orderBy: { dueDate: 'desc' }
          });
          if (latestPreJoinUnpaid) {
            const monthLabel = cutoffMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
            const nextTitle = /\s-\s(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}$/i.test(latestPreJoinUnpaid.title)
              ? latestPreJoinUnpaid.title.replace(/\s-\s(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}$/i, ` - ${monthLabel}`)
              : latestPreJoinUnpaid.title;
            await prisma.fee.update({
              where: { id: latestPreJoinUnpaid.id },
              data: {
                dueDate: cutoffMonth,
                fromDate: effectiveStartDate,
                title: nextTitle,
                status: 'PENDING'
              }
            });
          }
        }

        await prisma.fee.deleteMany({
          where: {
            studentId: id,
            payments: { none: {} },
            status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] },
            dueDate: { lt: cutoffMonth }
          }
        });
      } catch (err) {
        console.error('[students/patch] fee cleanup failed', err);
      }
    }

    // Deduplicate any accidental same-month + same-title unpaid duplicates for this student
    try {
      const unpaidFees = await prisma.fee.findMany({
        where: {
          studentId: id,
          payments: { none: {} },
          status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] }
        },
        select: { id: true, title: true, dueDate: true, fromDate: true, updatedAt: true },
        orderBy: [{ fromDate: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'asc' }]
      });
      const seenKeys = new Set<string>();
      const duplicateIds: string[] = [];
      for (const fee of unpaidFees) {
        const d = new Date(fee.dueDate);
        const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}::${normalizeFeeTitleForDedup(fee.title)}`;
        if (seenKeys.has(key)) {
          duplicateIds.push(fee.id);
        } else {
          seenKeys.add(key);
        }
      }
      if (duplicateIds.length > 0) {
        await prisma.fee.deleteMany({ where: { id: { in: duplicateIds } } });
      }
    } catch (err) {
      console.error('[students/patch] fee deduplication failed', err);
    }

    const ops: Promise<unknown>[] = [];

    if (Object.keys(studentUpdate).length > 0) {
      ops.push(
        prisma.student.update({
          where: { id },
          data: studentUpdate
        })
      );
    }

    if (Object.keys(userUpdate).length > 0) {
      ops.push(
        prisma.user.update({
          where: { id: student.userId },
          data: userUpdate
        })
      );
    }

    if (ops.length > 0) {
      await Promise.all(ops);
    }

    if (Array.isArray(extraClassIds)) {
      const nextPrimaryClassId = classId === undefined ? student.classId : (classId || null);
      await replaceExtraClassIdsViaPrisma(
        id,
        nextPrimaryClassId,
        extraClassIds.map((value) => String(value))
      );
    }

    if (Array.isArray(extraClassFees)) {
      const dueBase = feeDueDate ? monthStart(new Date(feeDueDate)) : monthStart(new Date());
      for (const item of extraClassFees) {
        const amt = Number(item?.amount ?? 0);
        const titleStr = String(item?.title ?? '').trim();
        if (!Number.isFinite(amt) || amt <= 0 || !titleStr) continue;

        const existingExtraFee = await prisma.fee.findFirst({
          where: {
            studentId: id,
            title: titleStr,
            payments: { none: {} },
            status: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] }
          },
          select: { id: true }
        });

        if (existingExtraFee) {
          await prisma.fee.update({
            where: { id: existingExtraFee.id },
            data: { amount: amt, dueDate: dueBase }
          });
        } else {
          await prisma.fee.create({
            data: {
              studentId: id,
              title: titleStr,
              amount: amt,
              discount: 0,
              dueDate: dueBase,
              feeCategory: 'TUITION',
              feeType: 'MONTHLY',
              partialFeeSupported: true,
              collectOnMonthStart: true,
              status: 'PENDING'
            }
          });
        }
      }
    }

    const updated = await prisma.student.findUnique({
      where: { id },
      include: { user: true, class: true }
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (isShareCredentialsRequest && isDatabaseConnectionError(error)) {
      console.error('[students/patch][share-credentials] database-unavailable', error);
      return NextResponse.json(
        { error: 'Database connection unavailable while sharing credentials. Please retry after the database recovers.' },
        { status: 503 }
      );
    }

    console.error('[students/patch] unexpected-error', error);
    return NextResponse.json({ error: 'Unable to update student right now.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await ensureApiRole([UserRole.ADMIN]);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

  try {
    const student = await prisma.student.findUnique({ where: { id } });
    if (!student) return NextResponse.json({ error: 'Student not found' }, { status: 404 });

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM "StudentClass" WHERE "studentId" = ${id}`.catch(() => {});
      await tx.notification.deleteMany({
        where: {
          OR: [{ userId: student.userId }, { studentId: id }]
        }
      });
      await tx.attendance.deleteMany({ where: { studentId: id } });
      await tx.result.deleteMany({ where: { studentId: id } });
      await tx.studentProgress.deleteMany({ where: { studentId: id } });
      await tx.assignmentSubmission.deleteMany({ where: { studentId: id } });
      await tx.parentStudent.deleteMany({ where: { studentId: id } });
      await tx.campaignItem.deleteMany({ where: { studentId: id } });

      const fees = await tx.fee.findMany({ where: { studentId: id }, select: { id: true } });
      const feeIds = fees.map((f) => f.id);
      if (feeIds.length > 0) {
        await tx.payment.deleteMany({ where: { feeId: { in: feeIds } } });
      }
      await tx.fee.deleteMany({ where: { studentId: id } });

      await tx.student.delete({ where: { id } });
      await tx.user.delete({ where: { id: student.userId } });
    });

    revalidatePath('/admin/students');
    revalidatePath('/admin/attendance');
    revalidatePath('/admin/academics');
    return NextResponse.json({ success: true });
  } catch (error) {
    if (!isDatabaseConnectionError(error)) {
      console.error('[students/delete] prisma-delete-failed', error);
    }

    try {
      const [student] = await supabaseRest<{ id: string; userId: string }>('Student', {
        select: 'id,userId',
        id: `eq.${id}`,
        limit: '1'
      });
      if (!student) return NextResponse.json({ error: 'Student not found' }, { status: 404 });

      await supabaseRestWrite('Notification', { studentId: `eq.${id}` }, { method: 'DELETE' });
      await supabaseRestWrite('Notification', { userId: `eq.${student.userId}` }, { method: 'DELETE' });
      await supabaseRestWrite('Student', { id: `eq.${id}` }, { method: 'DELETE' });
      await supabaseRestWrite('User', { id: `eq.${student.userId}` }, { method: 'DELETE' });

      return NextResponse.json({ success: true });
    } catch (fallbackError) {
      console.error('[students/delete] fallback-delete-failed', fallbackError);
      return NextResponse.json({ error: 'Unable to delete student right now.' }, { status: 500 });
    }
  }
}

