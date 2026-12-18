import { NextResponse } from 'next/server';
import { RELEASE_VERSION } from '../../../lib/release';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json(
    { status: 'ok', service: 'dong-xuyen', version: RELEASE_VERSION },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
