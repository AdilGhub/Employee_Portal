import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({
      ok: true,
      dbConnected: false,
      error: 'DATABASE_URL is not set.',
    });
  }

  try {
    await prisma.$connect();
    await prisma.$runCommandRaw({ ping: 1 });
    return NextResponse.json({ ok: true, dbConnected: true });
  } catch (err) {
    console.error('Health check DB error:', err?.message || err);
    return NextResponse.json({
      ok: true,
      dbConnected: false,
      error: err?.message || 'Database connection failed.',
    });
  }
}
