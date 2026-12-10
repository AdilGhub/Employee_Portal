import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import { listServiceAgents, upsertServiceAgent } from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const agents = await listServiceAgents(user, searchParams.get('department') || null);
    return NextResponse.json({ agents });
  } catch (error) {
    return handleSdError(error, 'List service agents');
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
    const agent = await upsertServiceAgent(user, body, request);
    return NextResponse.json({ agent }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Save service agent');
  }
}
