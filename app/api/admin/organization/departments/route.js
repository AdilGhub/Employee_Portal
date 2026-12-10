import { NextResponse } from 'next/server';
import {
  requireOrgAdmin,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../../lib/orgRouteHelpers.js';
import {
  listDepartments,
  createDepartment,
  updateDepartment,
  archiveDepartment,
} from '../../../../../lib/orgStructureService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const departments = await listDepartments({
      includeArchived: searchParams.get('includeArchived') === 'true',
      search: searchParams.get('search') || '',
    });
    return NextResponse.json({ departments });
  } catch (error) {
    return handleOrgError(error, 'List departments');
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
    const department = await createDepartment(user, body, request);
    return NextResponse.json({ department }, { status: 201 });
  } catch (error) {
    return handleOrgError(error, 'Create department');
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
    const department = await updateDepartment(user, body.id, body, request);
    return NextResponse.json({ department });
  } catch (error) {
    return handleOrgError(error, 'Update department');
  }
}

export async function DELETE(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';
    const department = await archiveDepartment(user, id, request);
    return NextResponse.json({ department });
  } catch (error) {
    return handleOrgError(error, 'Archive department');
  }
}
