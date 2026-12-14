import { supabase } from "@/integrations/supabase/client";

const SESSION_STORAGE_KEY = "rockcbt_blog_analytics_session";

export interface BlogPostViewCount {
  post_id: string;
  views_total: number;
  views_7d: number;
  views_30d: number;
  last_viewed_at: string | null;
}

function getAnalyticsSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    // Storage can be disabled; this visit still records without persisting an ID.
    return crypto.randomUUID();
  }
}

export async function recordBlogPostView(postId: string): Promise<void> {
  const { error } = await supabase.rpc("record_blog_post_view", {
    p_post_id: postId,
    p_session_id: getAnalyticsSessionId(),
  });
  if (error) throw error;
}

export async function loadBlogPostViewCounts(): Promise<BlogPostViewCount[]> {
  const { data, error } = await supabase.rpc("get_blog_post_view_counts");
  if (error) throw error;
  return (data ?? []) as BlogPostViewCount[];
}
