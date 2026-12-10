import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import {
  listKnowledgeBaseArticles,
  createKnowledgeBaseArticle,
} from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const articles = await listKnowledgeBaseArticles(user, {
      department: searchParams.get('department') || '',
      status: searchParams.get('status') || '',
      q: searchParams.get('q') || '',
    });
    return NextResponse.json({ articles });
  } catch (error) {
    return handleSdError(error, 'List KB articles');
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
    const article = await createKnowledgeBaseArticle(user, body, request);
    return NextResponse.json({ article }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Create KB article');
  }
}
