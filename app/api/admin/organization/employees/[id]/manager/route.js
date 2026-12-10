import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../../../lib/orgRouteHelpers.js';
import { assignReportingManager } from '../../../../../../../lib/orgLifecycleService.js';

export async function PATCH(request, context) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const employee = await assignReportingManager(user, params.id, body, request);
    return NextResponse.json({ employee });
  } catch (error) {
    return handleOrgError(error, 'Assign reporting manager');
  }
}
