import { NextResponse } from 'next/server';
import {
  grantLeaveTypeEligibility,
  listLeaveTypeEligibility,
  readJsonBody,
  revokeLeaveTypeEligibility,
} from '../../../../../../../lib/leaveTypeService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../../lib/security';
import { requireRole } from '../../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave type ID.' }, { status: 400 });
  }

  try {
    const result = await listLeaveTypeEligibility({ leaveTypeId: id });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      leaveType: { id: result.leaveType.id, code: result.leaveType.code, name: result.leaveType.name, eligibilityMode: result.leaveType.eligibilityMode },
      eligibilities: result.records,
    });
  } catch (err) {
    console.error('Failed to list leave type eligibility:', err);
    return NextResponse.json({ error: 'Failed to load eligibility assignments.' }, { status: 500 });
  }
}

export async function POST(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave type ID.' }, { status: 400 });
  }

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const employeeId = String(parsed.data.employeeId || '').trim();
    if (!isValidObjectId(employeeId)) {
      return NextResponse.json({ error: 'Valid employeeId is required.' }, { status: 400 });
    }

    const result = await grantLeaveTypeEligibility({
      leaveTypeId: id,
      employeeId,
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ eligibility: result.eligibility }, { status: 201 });
  } catch (err) {
    console.error('Failed to grant leave eligibility:', err);
    return NextResponse.json({ error: 'Failed to assign leave eligibility.' }, { status: 500 });
  }
}

export async function DELETE(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave type ID.' }, { status: 400 });
  }

  try {
    const { searchParams } = new URL(request.url);
    let employeeId = String(searchParams.get('employeeId') || '').trim();
    if (!employeeId) {
      const parsed = await readJsonBody(request);
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      employeeId = String(parsed.data.employeeId || '').trim();
    }

    if (!isValidObjectId(employeeId)) {
      return NextResponse.json({ error: 'Valid employeeId is required.' }, { status: 400 });
    }

    const result = await revokeLeaveTypeEligibility({
      leaveTypeId: id,
      employeeId,
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ message: 'Leave eligibility assignment removed.' });
  } catch (err) {
    console.error('Failed to revoke leave eligibility:', err);
    return NextResponse.json({ error: 'Failed to remove leave eligibility.' }, { status: 500 });
  }
}
