// Put this at: app/api/documents/public/route.ts  (new file)
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

// Handles both stored paths and older full public URLs
const toPageUrl = (p: string) =>
  `/api/documents/signed-url?file=${p.split('/compliance-vault/').pop()}`;

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY! // server only
  );

  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('is_public', true)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json([], { status: 500 });

  return NextResponse.json(
    data.map((d) => ({
      id: String(d.id),
      title: d.title,
      category: d.category,
      categoryLabel: d.category_label,
      authority: d.authority ?? '',
      regNumber: d.reg_number ?? '',
      validity: d.validity ?? '',
      legalBasis: d.legal_basis ?? '',
      description: d.description ?? '',
      pages: (d.pages as string[]).map(toPageUrl),
      keyHighlights: d.key_highlights ?? [],
    }))
  );
}
