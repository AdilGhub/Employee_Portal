import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../lib/orgRouteHelpers.js';
import {
  listTeams,
  createTeam,
  updateTeam,
  archiveTeam,
} from '../../../../../lib/orgStructureService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const teams = await listTeams({
      departmentId: searchParams.get('departmentId') || null,
      includeArchived: searchParams.get('includeArchived') === 'true',
    });
    return NextResponse.json({ teams });
  } catch (error) {
    return handleOrgError(error, 'List teams');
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
    const team = await createTeam(user, body, request);
    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    return handleOrgError(error, 'Create team');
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
    const team = await updateTeam(user, body.id, body, request);
    return NextResponse.json({ team });
  } catch (error) {
    return handleOrgError(error, 'Update team');
  }
}

export async function DELETE(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const team = await archiveTeam(user, searchParams.get('id') || '', request);
    return NextResponse.json({ team });
  } catch (error) {
    return handleOrgError(error, 'Archive team');
  }
}
