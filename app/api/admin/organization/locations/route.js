import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../lib/orgRouteHelpers.js';
import {
  listOfficeLocations,
  createOfficeLocation,
  updateOfficeLocation,
  archiveOfficeLocation,
} from '../../../../../lib/orgStructureService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const locations = await listOfficeLocations({
      includeArchived: searchParams.get('includeArchived') === 'true',
    });
    return NextResponse.json({ locations });
  } catch (error) {
    return handleOrgError(error, 'List office locations');
  }
}

export async function POST(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const location = await createOfficeLocation(user, body, request);
    return NextResponse.json({ location }, { status: 201 });
  } catch (error) {
    return handleOrgError(error, 'Create office location');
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
    const location = await updateOfficeLocation(user, body.id, body, request);
    return NextResponse.json({ location });
  } catch (error) {
    return handleOrgError(error, 'Update office location');
  }
}

export async function DELETE(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const location = await archiveOfficeLocation(user, searchParams.get('id') || '', request);
    return NextResponse.json({ location });
  } catch (error) {
    return handleOrgError(error, 'Archive office location');
  }
}
