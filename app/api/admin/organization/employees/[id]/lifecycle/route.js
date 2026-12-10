import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../../../lib/orgRouteHelpers.js';
import { recordLifecycleAction } from '../../../../../../../lib/orgLifecycleService.js';

export async function POST(request, context) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const employee = await recordLifecycleAction(user, params.id, body, request);
    return NextResponse.json({ employee });
  } catch (error) {
    return handleOrgError(error, 'Record lifecycle action');
  }
}
