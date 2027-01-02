// Put this at: app/api/documents/signed-url/route.ts  (replace your current file)
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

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

// Files uploaded from the admin panel live in the private Supabase bucket
const UPLOADED = /^certificates\/[a-z0-9-]+\.(webp|jpe?g|png)$/i;

async function readUploaded(filePath: string) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY! // server only
  );

  // Serve the file only if it belongs to a document marked public
  const { data: rows, error } = await supabase
    .from('documents')
    .select('pages')
    .eq('is_public', true);
  if (error) throw error;
  const isPublic = rows.some((row) => (row.pages as string[]).some((p) => p.endsWith(filePath)));
  if (!isPublic) return null;

  const { data } = await supabase.storage.from('compliance-vault').download(filePath);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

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

    let fileBuffer: Buffer;
    const ext = path.extname(rawFile).slice(1).toLowerCase();

    if (UPLOADED.test(rawFile)) {
      const uploaded = await readUploaded(rawFile);
      if (!uploaded) return new NextResponse('Document not found', { status: 404 });
      fileBuffer = uploaded;
    } else {
      const fileName = path.basename(rawFile);
      if (!ALLOWED_DOCS.has(fileName)) {
        return new NextResponse('Unauthorized document request', { status: 403 });
      }

      // Original files must be kept ONLY here (not in /public)
      const filePath = path.join(process.cwd(), 'private_assets', 'certificates', fileName);
      try {
        fileBuffer = await fs.readFile(filePath);
      } catch {
        return new NextResponse('Document not found', { status: 404 });
      }
    }

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        'Content-Type': `image/${ext === 'jpg' ? 'jpeg' : ext}`,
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
