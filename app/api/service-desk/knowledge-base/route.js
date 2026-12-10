import { NextResponse } from 'next/server';
import {
  requireSdUser,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../lib/serviceDeskHelpers.js';
import {
  listKnowledgeBaseArticles,
  rateKnowledgeBaseArticle,
} from '../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const articles = await listKnowledgeBaseArticles(user, {
      department: searchParams.get('department') || '',
      q: searchParams.get('q') || '',
    });
    return NextResponse.json({ articles });
  } catch (error) {
    return handleSdError(error, 'Knowledge base lookup');
  }
}

export async function POST(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const article = await rateKnowledgeBaseArticle(user, body.articleId, Boolean(body.helpful));
    return NextResponse.json({ article });
  } catch (error) {
    return handleSdError(error, 'Rate knowledge base article');
  }
}
