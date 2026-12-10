import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import { listCatalogItems, createCatalogItem } from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const items = await listCatalogItems({
      department: searchParams.get('department') || null,
      actorRole: user.role,
      includeInactive: true,
    });
    return NextResponse.json({ items });
  } catch (error) {
    return handleSdError(error, 'List service catalogue');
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
    const item = await createCatalogItem(user, body, request);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Create service catalogue item');
  }
}
