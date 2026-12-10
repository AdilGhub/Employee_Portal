import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../lib/orgRouteHelpers.js';
import {
  listCertificationsForAdmin,
  verifyCertification,
} from '../../../../../lib/orgLifecycleService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const certifications = await listCertificationsForAdmin({
      status: searchParams.get('status') || 'PENDING',
    });
    return NextResponse.json({ certifications });
  } catch (error) {
    return handleOrgError(error, 'List certifications');
  }
}

export async function PATCH(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const certification = await verifyCertification(user, body.id, body, request);
    return NextResponse.json({ certification });
  } catch (error) {
    return handleOrgError(error, 'Verify certification');
  }
}
