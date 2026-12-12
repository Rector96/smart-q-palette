const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export function getBlogCoverImageUrl(path: string): string {
  if (!supabaseUrl || !path) return "";
  const safePath = path.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return supabaseUrl.replace(/\/$/, "") + "/storage/v1/object/public/blog-images/" + safePath;
}
