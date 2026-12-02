import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await prisma.$runCommandRaw({ ping: 1 });
    return NextResponse.json({ ok: true, dbConnected: true });
  } catch {
    return NextResponse.json({ ok: true, dbConnected: false });
  }
}
