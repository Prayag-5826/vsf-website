// Put this at: app/api/documents/signed-url/route.ts  (replace your current file)
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ALLOWED_DOCS = new Set([
  'psara-license-current-p1.webp',
  'psara-license-heritage-p1.webp',
  'proprietor-training-p1.webp',
  'epf-certificate-p1.webp',
  'epf-certificate-p2.webp',
  'esic-certificate-p1.webp',
  'esic-certificate-p2.webp',
  'gst-certificate-p1.webp',
  'gst-certificate-p2.webp',
  'gst-certificate-p3.webp',
  'labour-welfare-license-p1.webp',
  'professional-tax-certificate-p1.webp',
  'gumasta-license-p1.webp',
]);

// Only allow requests that come from our own website pages (<img> tags).
// Blocks: opening the image URL directly in a new tab, and other websites using our images.
function isFromOurSite(req: NextRequest): boolean {
  const dest = req.headers.get('sec-fetch-dest');
  const site = req.headers.get('sec-fetch-site');

  if (dest === 'document' || dest === 'iframe' || dest === 'embed' || dest === 'object') return false;
  if (site) return site === 'same-origin';

  // Old browsers: fall back to Referer
  const host = req.headers.get('host');
  const referer = req.headers.get('referer');
  if (!host || !referer) return false;
  try {
    return new URL(referer).host === host;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  try {
    if (!isFromOurSite(req)) {
      return new NextResponse('Forbidden', { status: 403 });
    }

    const rawFile = new URL(req.url).searchParams.get('file');
    if (!rawFile) return new NextResponse('Missing file parameter', { status: 400 });

    const fileName = path.basename(rawFile);
    if (!ALLOWED_DOCS.has(fileName)) {
      return new NextResponse('Unauthorized document request', { status: 403 });
    }

    // Original files must be kept ONLY here (not in /public)
    const filePath = path.join(process.cwd(), 'private_assets', 'certificates', fileName);
    let fileBuffer: Buffer;
    try {
      fileBuffer = await fs.readFile(filePath);
    } catch {
      return new NextResponse('Document not found', { status: 404 });
    }

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/webp',
        'Content-Length': fileBuffer.length.toString(),
        'Cache-Control': 'private, max-age=300',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, noimageindex',
      },
    });
  } catch (error: any) {
    console.error('[Doc Stream Error]:', error?.message);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
