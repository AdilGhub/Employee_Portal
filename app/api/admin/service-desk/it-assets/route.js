import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import {
  listITAssets,
  createITAsset,
  assignITAsset,
  returnOrUpdateITAsset,
} from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdDepartmentAdmin(request, 'IT');
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const assets = await listITAssets(user, {
      status: searchParams.get('status') || '',
      assignedToId: searchParams.get('assignedToId') || '',
      q: searchParams.get('q') || '',
    });
    return NextResponse.json({ assets });
  } catch (error) {
    return handleSdError(error, 'List IT assets');
  }
}

export async function POST(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdDepartmentAdmin(request, 'IT');
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const asset = await createITAsset(user, body, request);
    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Create IT asset');
  }
}

export async function PATCH(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdDepartmentAdmin(request, 'IT');
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const action = String(body.action || '').toUpperCase();
    const asset =
      action === 'ASSIGN'
        ? await assignITAsset(user, body.assetId, body, request)
        : await returnOrUpdateITAsset(user, body.assetId, body, request);
    return NextResponse.json({ asset });
  } catch (error) {
    return handleSdError(error, 'Update IT asset');
  }
}
