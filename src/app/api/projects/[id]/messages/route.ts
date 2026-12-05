import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { previewStore } from '@/lib/supabase/preview-store';
import { getCurrentUser } from '@/lib/auth/current-user';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!isSupabaseConfigured) {
      previewStore.seedStarterProjectsForUser(user.id);
      const messages = previewStore.listMessages(id, user.id);
      if (messages === null) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      return NextResponse.json(messages);
    }

    const supabase = await createClient();
    const { data: ownedProject } = await supabase
      .from('projects')
      .select('id')
      .eq('id', id)
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!ownedProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const { data: existingConv, error: convError } = await supabase
      .from('conversations')
      .select('id')
      .eq('project_id', id)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let conversation = existingConv;

    if (convError) {
      return NextResponse.json({ error: convError.message }, { status: 500 });
    }

    if (!conversation) {
      const { data: newConv, error: createError } = await supabase
        .from('conversations')
        .insert({
          project_id: id,
          title: 'Asisten AI PRD',
          status: 'active',
        })
        .select('id')
        .single();

      if (createError) {
        console.error('[MESSAGES ROUTE] Create conversation error:', createError);
        return NextResponse.json({ error: createError.message }, { status: 500 });
      }
      conversation = newConv;
    }

    const { data: messages, error } = await supabase
      .from('conversation_messages')
      .select('*')
      .eq('conversation_id', conversation.id)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('[MESSAGES ROUTE] Fetch error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(messages || []);
  } catch (err: unknown) {
    console.error('[MESSAGES ROUTE] Catch error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
