import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService';
import { reviewTaxDeclaration } from '../../../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../../../lib/security';
import { requireRole } from '../../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await reviewTaxDeclaration({
      declarationId: id,
      actorId: auth.user.id,
      status: parsed.data?.status,
      comment: parsed.data?.comment ?? null,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ declaration: result.declaration }, { status: 200 });
  } catch (err) {
    console.error('Failed to review tax declaration:', err);
    return NextResponse.json({ error: 'Failed to review tax declaration.' }, { status: 500 });
  }
}
