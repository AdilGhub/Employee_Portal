import { NextResponse } from 'next/server';
import {
  requireOrgUser,
  checkOrgCsrf,
  readOrgJsonBody,
  handleOrgError,
} from '../../../../lib/orgRouteHelpers.js';
import {
  listMySkillsAndCertifications,
  upsertMySkill,
  deleteMySkill,
} from '../../../../lib/orgLifecycleService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  try {
    const data = await listMySkillsAndCertifications(user);
    return NextResponse.json(data);
  } catch (error) {
    return handleOrgError(error, 'Skills lookup');
  }
}

export async function POST(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readOrgJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const skill = await upsertMySkill(user, body, request);
    return NextResponse.json({ skill }, { status: 201 });
  } catch (error) {
    return handleOrgError(error, 'Save skill');
  }
}

export async function DELETE(request) {
  const csrfError = checkOrgCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || '';
    const result = await deleteMySkill(user, id, request);
    return NextResponse.json(result);
  } catch (error) {
    return handleOrgError(error, 'Delete skill');
  }
}
