import { useState, useRef, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Bot, User, Loader2, Sparkles, Lock, GraduationCap, BookMarked, Crown, Target } from "lucide-react";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import SubscriptionModal from "@/components/SubscriptionModal";
import { TutorMessage, type TutorStructured } from "@/components/tutor/TutorMessage";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Message = { role: "user" | "assistant"; content: string; structured?: TutorStructured; retryPrompt?: string };
const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-tutor`;
const MAX_FREE_USES = 5;

type JsonRecord = Record<string, unknown>;
type TutorCardRecord = JsonRecord & { heading: string; explanation: string; formula?: string | null };

const isJsonRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTutorCard = (value: unknown): value is TutorCardRecord =>
  isJsonRecord(value) &&
  typeof value.heading === "string" &&
  typeof value.explanation === "string" &&
  (value.formula === undefined || value.formula === null || typeof value.formula === "string");

function parseTutorResponse(raw: string): TutorStructured {
  const cleaned = raw.trim().replace(/^\uFEFF/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const parsed: unknown = JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
  if (!isJsonRecord(parsed)) throw new Error("The tutor returned an incomplete lesson. Please try asking once more.");
  if (parsed.type === "chat" && typeof parsed.message === "string") {
    return { type: "chat", message: parsed.message };
  }
  const title = parsed.title;
  const summary = parsed.summary;
  const cards = parsed.cards;
  const callout = parsed.callout;
  const practice = parsed.practice;
  const validCards = Array.isArray(cards) ? cards.filter(isTutorCard) : [];
  if (
    parsed.type === "lesson" &&
    typeof title === "string" &&
    typeof summary === "string" &&
    Array.isArray(cards) &&
    cards.length >= 2 &&
    cards.length <= 5 &&
    validCards.length === cards.length &&
    isJsonRecord(callout) &&
    typeof callout.text === "string" &&
    isJsonRecord(practice) &&
    typeof practice.question === "string" &&
    typeof practice.hint === "string"
  ) {
    return {
      type: "lesson",
      title,
      summary,
      cards: validCards.map((card) => ({
        badge: typeof card.badge === "string" ? card.badge : "",
        heading: card.heading,
        explanation: card.explanation,
        formula: typeof card.formula === "string" ? card.formula : null,
        is_final_answer: card.is_final_answer === true,
      })),
      callout: { label: typeof callout.label === "string" ? callout.label : "Exam tip", text: callout.text },
      practice: { question: practice.question, hint: practice.hint },
    };
  }
  throw new Error("The tutor returned an incomplete lesson. Please try asking once more.");
}

const AITutor = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const studentName = String(user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split("@")[0] || "").trim();
  const firstName = studentName.split(/\s+/)[0] || "there";
  const welcomeMessage = `Hello ${firstName}! 👋 I'm your ROCKCBT study coach. Tell me what you're learning or send me a question. I'll explain it clearly, then we'll practise together.`;
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", content: welcomeMessage, structured: { type: "chat", message: welcomeMessage } }]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showSub, setShowSub] = useState(false);
  const [showTutorWelcome, setShowTutorWelcome] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [usageCount, setUsageCount] = useState(0);
  const [isCheckingUsage, setIsCheckingUsage] = useState(true);
  const [usageCheckError, setUsageCheckError] = useState<string | null>(null);
  const [usageCheckAttempt, setUsageCheckAttempt] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!user?.id) return;
    const welcomeKey = "rockcbt-tutor-welcomed-" + user.id;
    let hasSeenWelcome = false;
    try {
      hasSeenWelcome = window.localStorage.getItem(welcomeKey) === "true";
      if (!hasSeenWelcome) window.localStorage.setItem(welcomeKey, "true");
    } catch {
      // Storage may be unavailable in private or restricted browsing modes.
      // Keep the welcome experience usable for this session.
    }
    setShowTutorWelcome(!hasSeenWelcome);
    setMessages([{ role: "assistant", content: welcomeMessage, structured: { type: "chat", message: welcomeMessage } }]);
  }, [user?.id, welcomeMessage]);

  const proceedToTutor = () => {
    setShowTutorWelcome(false);
  };

  useEffect(() => {
    if (!user) return;
    let active = true;
    const checkUsage = async () => {
      setIsCheckingUsage(true);
      setUsageCheckError(null);
      try {
        const { data, error } = await supabase.from("profiles").select("ai_tutor_usage, is_subscribed").eq("user_id", user.id).single();
        if (error) throw error;
        if (!data) throw new Error("Your tutor usage details were not returned.");
        if (!active) return;
        const subscribed = Boolean(data.is_subscribed);
        const count = typeof data.ai_tutor_usage === "number" ? data.ai_tutor_usage : 0;
        setIsPro(subscribed);
        setUsageCount(count);
        setBlocked(!subscribed && count >= MAX_FREE_USES);
      } catch (error) {
        if (!active) return;
        console.error("Could not check AI Tutor usage:", error);
        setUsageCheckError("We couldn't check your free AI Tutor sessions. Check your connection and try again.");
      } finally {
        if (active) setIsCheckingUsage(false);
      }
    };
    void checkUsage();
    return () => { active = false; };
  }, [user?.id, usageCheckAttempt]);

  useEffect(() => {
    const viewport = scrollRef.current;
    if (viewport) viewport.scrollTo({ top: viewport.scrollHeight, behavior: isLoading ? "auto" : "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 128)}px`;
  }, [input]);

  const sendMessage = async (messageText = input) => {
    const trimmed = messageText.trim();
    if (!trimmed || isLoading) return;
    if (isCheckingUsage || usageCheckError) {
      toast({ title: "Usage check needed", description: usageCheckError || "Please wait while we check your AI Tutor access." });
      return;
    }
    if (!isPro && usageCount >= MAX_FREE_USES) {
      setBlocked(true);
      setShowSub(true);
      return;
    }
    const userMsg: Message = { role: "user", content: trimmed };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);
    let assistantSoFar = "";
    let responseSucceeded = false;
    const thinkingStartedAt = Date.now();

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Your session has expired. Please sign in again.");
      const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE;
      if (!publishableKey) throw new Error("The app connection is not configured. Please contact support.");

      const resp = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
          apikey: publishableKey,
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          studentName,
          structured: true,
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
        }),
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        if (resp.status === 403 && errData.error === "FREE_TUTOR_LIMIT_REACHED") {
          setBlocked(true);
          setShowSub(true);
          throw new Error(errData.message || "You've used all 5 free AI Tutor answers. Unlock Lifetime PRO to continue.");
        }
        throw new Error(errData.message || errData.error || `Error ${resp.status}`);
      }
      if (!resp.body) throw new Error("No response body");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let textBuffer = "";
      let streamFinished = false;
      while (!streamFinished) {
        const { done, value } = await reader.read();
        if (done) break;
        textBuffer += decoder.decode(value, { stream: true });
        let newlineIndex: number;
        while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
          let line = textBuffer.slice(0, newlineIndex);
          textBuffer = textBuffer.slice(newlineIndex + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") { streamFinished = true; break; }
          try {
            const parsed = JSON.parse(jsonStr);
            const chunk = parsed.choices?.[0]?.delta?.content;
            if (typeof chunk === "string") assistantSoFar += chunk;
          } catch {
            // Ignore incomplete or malformed SSE frames; the final JSON is validated below.
          }
        }
      }
      if (!assistantSoFar.trim()) throw new Error("The AI service returned an empty response. Please try again.");
      const structured = parseTutorResponse(assistantSoFar);
      // Keep a short, consistent thinking moment without slowing down responses that already took longer.
      const remainingThinkingTime = Math.max(0, 5000 - (Date.now() - thinkingStartedAt));
      if (remainingThinkingTime > 0) await new Promise(resolve => window.setTimeout(resolve, remainingThinkingTime));
      setMessages(prev => [...prev, { role: "assistant", content: assistantSoFar, structured }]);
      responseSucceeded = true;
    } catch (e: unknown) {
      toast({
        title: "AI Tutor couldn't finish",
        description: e instanceof Error ? e.message : "Please try again.",
        variant: "destructive",
      });
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "I couldn't complete that explanation just now. Your question is still here — please tap send again and I'll try once more.",
        structured: { type: "chat", message: "The explanation could not be completed. Use the retry button below to try again." },
        retryPrompt: trimmed,
      }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
      if (user && !isPro && responseSucceeded) {
        // The Edge Function records usage securely; update only the local display here.
        const newCount = usageCount + 1;
        setUsageCount(newCount);
        // Keep the fifth answer visible; the next request opens the PRO offer.
      }
    }
  };

  useEffect(() => {
    const revisionPrompt = (location.state as { revisionPrompt?: unknown } | null)?.revisionPrompt;
    if (typeof revisionPrompt !== "string" || !revisionPrompt.trim()) return;
    setInput(revisionPrompt);
    navigate(location.pathname, { replace: true, state: null });
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [location.key]);

  const quickPrompts = [
    "Explain quadratic equations step by step",
    "Help me understand English comprehension",
    "Teach me Newton's laws with examples",
    "Quiz me on Biology",
  ];

  if (blocked) {
    return (
      <div className="flex min-h-[calc(100dvh-5.25rem)] flex-col items-center justify-center bg-background px-4 py-8 lg:min-h-[100dvh]">
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="max-w-sm w-full space-y-4 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10"><Lock className="h-8 w-8 text-primary" /></div>
          <h2 className="text-lg font-bold">AI Tutor Limit Reached</h2>
          <p className="text-sm text-muted-foreground">You've used all {MAX_FREE_USES} free AI Tutor answers. Unlock Lifetime PRO for just <span className="font-bold text-foreground">₦2,500</span> and keep learning without limits!</p>
          <Button className="h-11 w-full" onClick={() => setShowSub(true)}>Unlock Lifetime PRO — ₦2,500</Button>
          <Button variant="ghost" className="w-full" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
        </motion.div>
        <SubscriptionModal open={showSub} onOpenChange={setShowSub} />
      </div>
    );
  }

  return (
    <section className="flex h-[calc(100dvh_-_5.25rem_-_env(safe-area-inset-bottom,0px))] min-h-0 w-full min-w-0 flex-col overflow-hidden bg-background lg:h-dvh">
      <header className="z-10 shrink-0 bg-gradient-to-br from-[#17133F] via-[#39218A] to-[#6D28D9] text-white shadow-md shadow-blue-950/10">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-5 sm:py-4 safe-area-top">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 shadow-md"><Sparkles className="h-5 w-5 text-white" /></div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white sm:text-base">ROCKCBT AI Tutor</p>
            <p className="truncate text-xs text-blue-100 sm:text-xs">Ask · Understand · Practise · Improve</p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => navigate("/saved-lessons")} className="h-9 shrink-0 gap-1.5 rounded-xl border border-white/20 bg-white/10 px-2.5 text-[11px] font-semibold text-white hover:bg-white/20 hover:text-white sm:px-3 sm:text-xs"><BookMarked className="h-4 w-4" /><span className="hidden sm:inline">Saved</span><span className="sr-only">Open saved lessons</span></Button>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white sm:text-xs"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Ready to learn</span>
        </div>
      </header>

      <div ref={scrollRef} role="log" aria-live="polite" aria-label="Tutor conversation" className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain scroll-smooth [scrollbar-gutter:stable]">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-start gap-5 px-3 py-5 sm:gap-6 sm:px-5 sm:py-7 lg:grid-cols-[minmax(0,1fr)_270px]"><div className="min-w-0 space-y-5 sm:space-y-6">
          {messages.map((msg, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex w-full min-w-0 gap-2 sm:gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {msg.role === "assistant" && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:h-9 sm:w-9"><Bot className="h-4 w-4 sm:h-[18px] sm:w-[18px]" /></div>}
              <div className={`min-w-0 rounded-2xl px-3.5 py-3 text-[14px] leading-7 shadow-sm [overflow-wrap:anywhere] sm:px-5 sm:py-4 sm:text-[15px] ${msg.role === "user" ? "max-w-[calc(100%-2.5rem)] rounded-br-md bg-primary text-primary-foreground sm:max-w-[88%]" : msg.structured?.type === "lesson" ? "w-full max-w-full rounded-bl-md border border-border/70 bg-card text-card-foreground sm:max-w-[min(100%,48rem)]" : "max-w-[calc(100%-2.5rem)] rounded-bl-md border border-border/70 bg-card text-card-foreground sm:max-w-[88%]"}`}>
                {msg.role === "assistant"
                  ? msg.structured
                    ? <div className="space-y-3"><TutorMessage response={msg.structured} onPracticeAnswer={(answer) => sendMessage(`My answer to the practice question is: ${answer}. Please check my answer, explain gently if I made a mistake, and help me try again if needed.`)} onFollowUp={(prompt) => sendMessage(prompt)} onRetry={() => { const previousQuestion = messages.slice(0, i).reverse().find(item => item.role === "user"); if (previousQuestion) void sendMessage(previousQuestion.content); }} />{msg.retryPrompt && <Button type="button" size="sm" variant="outline" className="h-9 rounded-xl" onClick={() => void sendMessage(msg.retryPrompt!)} disabled={isLoading}><Sparkles className="mr-2 h-3.5 w-3.5" /> Try again</Button>}</div>
                    : <p>{msg.content}</p>
                  : <p className="whitespace-pre-wrap break-words">{msg.content}</p>}
              </div>
              {msg.role === "user" && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground sm:h-9 sm:w-9"><User className="h-4 w-4" /></div>}
            </motion.div>
          ))}

          {isLoading && (
            <div className="flex items-start gap-2.5 sm:gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:h-9 sm:w-9"><Bot className="h-4 w-4" /></div>
              <div className="rounded-2xl rounded-bl-md border border-border/70 bg-card px-4 py-3 shadow-sm"><span className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Tutor is thinking through your question…</span></div>
            </div>
          )}

          {messages.length === 1 && !isLoading && (
            <div className="ml-10 space-y-3 sm:ml-12">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground"><GraduationCap className="h-4 w-4 text-primary" /> Start with one of these</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {quickPrompts.map(prompt => <button key={prompt} type="button" onClick={() => sendMessage(prompt)} className="min-h-12 rounded-xl border border-border/70 bg-card px-3.5 py-3 text-left text-[13px] leading-relaxed text-muted-foreground transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99] sm:text-sm">{prompt}</button>)}
              </div>
            </div>
          )}
        </div>
        <aside className="hidden space-y-4 lg:sticky lg:top-5 lg:block" aria-label="Your learning dashboard">
          <section className="rounded-2xl border border-violet-200 bg-white p-4 shadow-sm dark:border-violet-900 dark:bg-card">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground"><Target className="h-4 w-4 text-violet-600" /> Your learning progress</div>
            <p className="mt-4 text-xs font-semibold text-muted-foreground">AI Tutor access</p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all" style={{ width: `${isPro ? 100 : Math.min(100, (usageCount / MAX_FREE_USES) * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{isPro ? "Lifetime PRO · Unlimited answers" : `${Math.max(0, MAX_FREE_USES - usageCount)} of ${MAX_FREE_USES} free answers remaining`}</p>
          </section>
          {!isPro && (
            <section className="overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-violet-50 p-4 shadow-sm dark:border-amber-900 dark:from-amber-950/30 dark:via-card dark:to-violet-950/20">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"><Crown className="h-5 w-5" /></div>
              <h3 className="mt-3 text-sm font-extrabold text-foreground">Keep learning without limits</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Lifetime PRO includes unlimited AI Tutor answers and AI Quiz Builder generations.</p>
              <p className="mt-3 text-xl font-black text-violet-700 dark:text-violet-300">₦2,500 <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">once</span></p>
              <Button type="button" onClick={() => setShowSub(true)} className="mt-3 h-10 w-full rounded-xl bg-violet-700 text-white hover:bg-violet-800">Explore Lifetime PRO</Button>
              <p className="mt-2 text-center text-[10px] text-muted-foreground">Optional · No recurring charges</p>
            </section>
          )}
          <section className="rounded-2xl border border-violet-100 bg-violet-50/70 p-4 dark:border-violet-900 dark:bg-violet-950/20">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground"><GraduationCap className="h-4 w-4 text-violet-600" /> Study tip</div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">Ask follow-up questions whenever a step is unclear. Understanding why an answer works is better than memorising it.</p>
          </section>
        </aside>
        </div>
      </div>

      <footer className="z-10 shrink-0 border-t border-border/80 bg-card/95 backdrop-blur-xl">
        <div className="mx-auto w-full max-w-7xl px-3 pb-2 pt-3 sm:px-5 sm:pb-3 safe-area-bottom">
          {usageCheckError && (
            <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-muted-foreground">
              <span>{usageCheckError}</span>
              <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 rounded-lg" onClick={() => setUsageCheckAttempt(value => value + 1)}>Try again</Button>
            </div>
          )}
          {isCheckingUsage && <p role="status" className="mb-2 text-center text-xs text-muted-foreground">Checking your AI Tutor access…</p>}
          {!isPro && !isCheckingUsage && !usageCheckError && <p className="mb-2 text-center text-[11px] text-muted-foreground">{Math.max(0, MAX_FREE_USES - usageCount)} of {MAX_FREE_USES} free AI Tutor answers remaining · Lifetime PRO is optional and gives unlimited AI learning for a one-time ₦2,500</p>}
          <form onSubmit={e => { e.preventDefault(); void sendMessage(); }} className="flex items-end gap-2 rounded-2xl border border-border bg-background p-2 shadow-sm transition-colors focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10">
            <Textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void sendMessage(); } }} placeholder="Ask a question or paste an exam question…" aria-label="Write your message to ROCKCBT AI" rows={1} className="max-h-32 min-h-10 min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-2 py-2 text-base shadow-none focus-visible:ring-0" disabled={isLoading || isCheckingUsage || Boolean(usageCheckError)} />
            <Button type="submit" size="icon" aria-label="Send message" className="mb-0.5 h-10 w-10 shrink-0 rounded-xl shadow-sm" disabled={isLoading || isCheckingUsage || Boolean(usageCheckError) || !input.trim()}>{isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
          </form>
          <p className="mt-2 text-center text-xs leading-4 text-muted-foreground sm:text-xs">Enter to send · Shift + Enter for a new line · Learn at your own pace.</p>
        </div>
      </footer>
      <SubscriptionModal open={showSub} onOpenChange={setShowSub} />
      <Dialog open={showTutorWelcome} onOpenChange={setShowTutorWelcome}>
        <DialogContent className="max-w-xs rounded-2xl p-5">
          <DialogHeader className="items-center text-center">
            <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Sparkles className="h-5 w-5" />
            </div>
            <DialogTitle className="text-lg">Welcome{firstName === "there" ? "" : `, ${firstName}`}!</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed">
              Ask ROCKCBT AI a question and get clear, step-by-step help with your studies.
            </DialogDescription>
          </DialogHeader>
          <Button onClick={proceedToTutor} className="h-10 w-full rounded-xl">
            Start learning <Send className="ml-2 h-4 w-4" />
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
};
export default AITutor;
