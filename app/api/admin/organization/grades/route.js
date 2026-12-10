import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../lib/orgRouteHelpers.js';
import {
  listJobGrades,
  createJobGrade,
  updateJobGrade,
  archiveJobGrade,
} from '../../../../../lib/orgStructureService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const grades = await listJobGrades({
      includeArchived: searchParams.get('includeArchived') === 'true',
    });
    return NextResponse.json({ grades });
  } catch (error) {
    return handleOrgError(error, 'List job grades');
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
    const grade = await createJobGrade(user, body, request);
    return NextResponse.json({ grade }, { status: 201 });
  } catch (error) {
    return handleOrgError(error, 'Create job grade');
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
    const grade = await updateJobGrade(user, body.id, body, request);
    return NextResponse.json({ grade });
  } catch (error) {
    return handleOrgError(error, 'Update job grade');
  }
}

export async function DELETE(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const grade = await archiveJobGrade(user, searchParams.get('id') || '', request);
    return NextResponse.json({ grade });
  } catch (error) {
    return handleOrgError(error, 'Archive job grade');
  }
}
