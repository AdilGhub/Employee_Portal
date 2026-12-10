import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import { listSlaPolicies, createSlaPolicy } from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const policies = await listSlaPolicies({ department: searchParams.get('department') || null });
    return NextResponse.json({ policies });
  } catch (error) {
    return handleSdError(error, 'List SLA policies');
  }
}

export async function POST(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const policy = await createSlaPolicy(user, body, request);
    return NextResponse.json({ policy }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Create SLA policy');
  }
}
