import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  getTravelRequisitionDetails,
  updateOrSubmitTravelRequisition,
} from '../../../../../lib/travelRequisitionService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid travel requisition ID.' }, { status: 400 });

  try {
    const res = await getTravelRequisitionDetails({ requisitionId: id, actor: auth.user });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ requisition: res.requisition, history: res.history });
  } catch (err) {
    console.error('Failed to get travel requisition:', err);
    return NextResponse.json({ error: 'Failed to load travel requisition.' }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid travel requisition ID.' }, { status: 400 });

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await updateOrSubmitTravelRequisition({
      requisitionId: id,
      actorId: auth.user.id,
      body: parsed.data,
      submit: Boolean(parsed.data.submit),
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ requisition: res.requisition });
  } catch (err) {
    console.error('Failed to update travel requisition:', err);
    return NextResponse.json({ error: 'Failed to update travel requisition.' }, { status: 500 });
  }
}
