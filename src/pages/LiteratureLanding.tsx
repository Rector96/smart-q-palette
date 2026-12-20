import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BookOpen, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

interface PublicBook {
  id: string;
  title: string;
  description: string | null;
  cover_image_url: string | null;
  author: string | null;
  category: string | null;
  target_level: string | null;
  is_free: boolean | null;
}

const LiteratureLanding = () => {
  const { slug = "" } = useParams();
  const { user } = useAuth();
  const [book, setBook] = useState<PublicBook | null>(null);
  const [loading, setLoading] = useState(true);
  const id = slug.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)?.[0];

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!id) { setLoading(false); return; }
      const { data } = await supabase
        .from("digital_library")
        .select("id,title,description,cover_image_url,author,category,target_level,is_free")
        .eq("id", id)
        .maybeSingle();
      if (active) {
        setBook(data as PublicBook | null);
        setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [id]);

  const libraryUrl = user ? "/library" : "/auth?redirect=%2Flibrary";

  if (loading) return <main className="min-h-screen grid place-items-center"><Loader2 className="h-7 w-7 animate-spin" aria-label="Loading literature" /></main>;

  if (!book) return (
    <main className="mx-auto max-w-3xl px-5 py-20 text-center">
      <BookOpen className="mx-auto mb-4 h-10 w-10 text-primary" />
      <h1 className="text-2xl font-bold">Literature not found</h1>
      <p className="mt-2 text-muted-foreground">This title may have been removed or is not currently available.</p>
      <Button asChild className="mt-6"><Link to={libraryUrl}>Open ROCKCBT Library</Link></Button>
    </main>
  );

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Link to="/" className="font-extrabold tracking-tight text-primary">ROCKCBT</Link>
          <Link to={libraryUrl} className="text-sm font-semibold text-primary">Digital Library</Link>
        </div>
      </header>
      <article className="mx-auto grid max-w-5xl gap-8 px-5 py-10 md:grid-cols-[260px_1fr] md:py-16">
        {book.cover_image_url ? <img src={book.cover_image_url} alt={`Cover of ${book.title}`} className="mx-auto max-h-[420px] w-full max-w-[260px] rounded-xl object-cover shadow-md" /> : <div className="mx-auto grid aspect-[3/4] w-full max-w-[260px] place-items-center rounded-xl bg-secondary"><BookOpen className="h-16 w-16 text-primary/40" /></div>}
        <div className="space-y-5">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">{book.category || "Literature"}{book.target_level ? ` · ${book.target_level}` : ""}</p>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{book.title}</h1>
          {book.author && <p className="text-lg text-muted-foreground">By {book.author}</p>}
          {book.description && <div className="prose max-w-none"><h2 className="text-lg font-bold">About this book</h2><p className="leading-7 text-muted-foreground">{book.description}</p></div>}
          <p className="text-sm text-muted-foreground">{book.is_free ? "Available free to ROCKCBT students." : "Available to eligible ROCKCBT members."} The complete reading experience is available inside the ROCKCBT Digital Library.</p>
          <Button asChild size="lg" className="gap-2"><Link to={libraryUrl}>Continue to ROCKCBT Library <ArrowRight className="h-4 w-4" /></Link></Button>
          <p className="text-xs text-muted-foreground">Sign in or create your ROCKCBT account to continue to the Digital Library. Protected book files remain inside the platform.</p>
        </div>
      </article>
    </main>
  );
};

export default LiteratureLanding;
