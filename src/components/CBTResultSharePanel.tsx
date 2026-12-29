import { useEffect, useRef, useState } from "react";
import { Copy, Download, Link2, MessageCircle, Share2, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { buildResultShareUrl, drawResultShareCard } from "@/lib/resultShare";

interface Props {
  sessionId: string;
  userId: string;
  profileName: string;
  referralCode: string;
  correct: number;
  total: number;
  subject: string;
  examLabel: string;
  examYear: number | null;
  scorePercentage: number;
  completedAt: string | null;
  disabled?: boolean;
}

const validDisplayName = (value: string) =>
  /^[\p{L}][\p{L} .'-]{1,79}$/u.test(value.trim());

const CBTResultSharePanel = ({
  sessionId, userId, profileName, referralCode, correct, total, subject,
  examLabel, examYear, scorePercentage, completedAt, disabled = false,
}: Props) => {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [displayName, setDisplayName] = useState(profileName.trim());
  const [token, setToken] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!displayName) setDisplayName(profileName.trim());
  }, [displayName, profileName]);

  useEffect(() => {
    if (disabled || !userId || !sessionId || !referralCode) return;
    let active = true;
    const restoreShareLink = async () => {
      const { data, error } = await supabase.rpc("get_my_cbt_result_share_card", {
        p_session_id: sessionId,
      });
      if (!active || error || !data?.length) return;
      const latest = data[0];
      if (latest.is_revoked) return;
      const link = buildResultShareUrl(window.location.origin, latest.token, referralCode, "share");
      setToken(latest.token);
      if (latest.student_name) setDisplayName(latest.student_name);
      setShareUrl(link);
    };
    void restoreShareLink();
    return () => { active = false; };
  }, [disabled, referralCode, sessionId, userId]);

  const cardData = {
    firstName: displayName,
    displayName,
    score: correct,
    totalQuestions: total,
    subject,
    rankPosition: null,
    participantCount: null,
    bestScoreThisWeek: null,
    referralCode,
    siteHost: window.location.host,
    layout: "landscape" as const,
    examLabel,
    examYear,
    scorePercentage,
    completedAt,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      void drawResultShareCard(canvas, cardData).catch((error) => toast({ title: "Could not prepare your result card", description: error instanceof Error ? error.message : "Please refresh and try again.", variant: "destructive" }));
    } catch (error) {
      toast({
        title: "Could not prepare your result card",
        description: error instanceof Error ? error.message : "Please refresh and try again.",
        variant: "destructive",
      });
    }
  }, [displayName, correct, total, subject, examLabel, examYear, scorePercentage, completedAt, referralCode, disabled, toast]);

  const ensureLink = async () => {
    if (shareUrl) return shareUrl;
    if (!userId || !sessionId || !referralCode) {
      toast({ title: "Sharing is not ready", description: "Refresh your result and try again.", variant: "destructive" });
      return "";
    }
    if (!validDisplayName(displayName)) {
      toast({ title: "Enter your name", description: "Use your name as you want friends to see it (up to 80 characters).", variant: "destructive" });
      return "";
    }
    const { data, error } = await supabase.rpc("create_cbt_result_share_card", {
      p_session_id: sessionId,
      p_student_name: displayName.trim(),
    });
    if (error || !data) {
      toast({ title: "Could not create your result link", description: error?.message || "Please try again.", variant: "destructive" });
      return "";
    }
    const link = buildResultShareUrl(window.location.origin, data, referralCode, "share");
    setToken(data);
    setShareUrl(link);
    return link;
  };

  const recordShare = async (eventName: "share_clicked" | "link_copied" | "share_card_saved", app?: "whatsapp") => {
    const { error } = await supabase.from("share_analytics_events").insert({
      user_id: userId,
      event_name: eventName,
      app: app || null,
      referral_code: referralCode || null,
    });
    if (error) console.warn("Could not record result share activity:", error.message);
  };

  const handleWhatsApp = async () => {
    if (busy) return;
    setBusy(true);
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    try {
      const link = await ensureLink();
      if (!link) { popup?.close(); return; }
      const message = `${displayName.trim()} scored ${correct}/${total} (${Math.round(scorePercentage)}%) in ${[examLabel, examYear, subject].filter(Boolean).join(" · ")} on ROCKCBT.\n\nCan you beat my score? Practise JAMB, WAEC and NECO questions and take your own CBT here: ${link}`;
      void recordShare("share_clicked", "whatsapp");
      const target = `https://wa.me/?text=${encodeURIComponent(message)}`;
      if (popup) popup.location.href = target;
      else if (navigator.share) await navigator.share({ title: "My ROCKCBT result", text: message, url: link });
      else window.location.assign(target);
    } catch (error) {
      popup?.close();
      if (!(error instanceof Error && error.name === "AbortError")) {
        toast({ title: "Could not share your result", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleNativeShare = async () => {
    if (busy || disabled || !navigator.share) return;
    setBusy(true);
    try {
      const link = await ensureLink();
      if (!link) return;
      await navigator.share({
        title: "My ROCKCBT CBT result",
        text: `${displayName.trim()} scored ${correct}/${total} (${Math.round(scorePercentage)}%) in ${[examLabel, examYear, subject].filter(Boolean).join(" · ")}. Can you beat my score?`,
        url: link,
      });
      void recordShare("share_clicked");
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        toast({ title: "Could not open sharing options", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const link = await ensureLink();
      if (!link) return;
      await navigator.clipboard.writeText(link);
      void recordShare("link_copied");
      toast({ title: "Result link copied", description: "Send it to friends so they can discover ROCKCBT." });
    } catch (error) {
      toast({ title: "Could not copy the link", description: error instanceof Error ? error.message : "Please copy the link from the preview.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const canvas = canvasRef.current;
      if (!canvas) throw new Error("The result card is still preparing.");
      await drawResultShareCard(canvas, cardData);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not create the image file.")), "image/png"));
      const fileUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = fileUrl;
      anchor.download = "rockcbt-cbt-result.png";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
      void recordShare("share_card_saved");
      toast({ title: "Result card downloaded", description: "Your ROCKCBT achievement card is ready to share." });
    } catch (error) {
      toast({ title: "Could not download the result card", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("revoke_result_share_card", { p_token: token });
      if (error || !data) throw new Error(error?.message || "This share link could not be revoked.");
      setToken("");
      setShareUrl("");
      toast({ title: "Share link disabled", description: "People can no longer open this public result preview." });
    } catch (error) {
      toast({ title: "Could not disable the link", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card id="cbt-result-share" className="cbt-result-share-panel">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base"><Share2 className="h-4 w-4 text-primary" /> Share your achievement</CardTitle>
            <CardDescription className="mt-1">Turn your result into a ROCKCBT invitation.</CardDescription>
          </div>
          <span className="hidden rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary sm:inline-flex">Your result, your choice</span>
        </div>
      </CardHeader>
      <CardContent className="cbt-result-share-content grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(250px,0.8fr)]">
        <div className="min-w-0 space-y-3">
          <div className="cbt-result-share-ready">
            <span className="cbt-result-share-ready-icon"><Share2 aria-hidden="true" /></span>
            <div className="cbt-result-share-ready-copy">
              <span>Your result card is ready</span>
              <p>{examLabel}{examYear ? ` · ${examYear}` : ""}{subject ? ` · ${subject}` : ""}</p>
            </div>
            <strong>{Math.round(scorePercentage)}<small>%</small></strong>
          </div>
          <canvas
            ref={canvasRef}
            width={1200}
            height={675}
            className="sr-only"
            aria-hidden="true"
          />
          {disabled && <p className="px-1 text-xs text-muted-foreground">Your achievement card is ready to save. Public result links are not available for this result type yet.</p>}
          {shareUrl && (
            <div className="cbt-result-share-link flex min-w-0 items-center gap-2 rounded-lg border bg-muted/30 p-2">
              <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-xs">{shareUrl}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => void handleCopy()} disabled={busy}><Copy className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="space-y-1">
            <label htmlFor="cbt-result-share-name" className="text-sm font-medium">Name shown on your card</label>
            <Input id="cbt-result-share-name" value={displayName} maxLength={80} disabled={busy || Boolean(token)} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your full name" autoComplete="name" />
            <p className="text-xs text-muted-foreground">Your name appears on the card. Disable an existing link before changing the name. Private answers and account details are never shared.</p>
          </div>
          <div className="cbt-result-share-privacy rounded-lg border bg-muted/20 p-3 text-sm">
            <div className="mb-1 flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" /> Public preview only</div>
            Friends see your name, score and exam details—not your answer sheet or account.
          </div>
          <div className="cbt-result-share-actions" role="group" aria-label="Share result options">
            <Button className="cbt-result-share-whatsapp" type="button" onClick={() => void handleWhatsApp()} disabled={disabled || busy || !referralCode}>
              <MessageCircle aria-hidden="true" />{busy ? "Preparing..." : "Share on WhatsApp"}
            </Button>
            <Button className="cbt-result-share-action" type="button" variant="outline" onClick={() => void handleCopy()} disabled={disabled || busy || !referralCode}>
              <Copy aria-hidden="true" />Copy result link
            </Button>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Button className="cbt-result-share-action" type="button" variant="outline" onClick={() => void handleNativeShare()} disabled={disabled || busy || !referralCode}>
                <Share2 aria-hidden="true" />More sharing options
              </Button>
            )}
            <Button className="cbt-result-share-action" type="button" variant="outline" onClick={() => void handleDownload()} disabled={busy}>
              <Download aria-hidden="true" />Download result card
            </Button>
            {token && (
              <Button type="button" variant="ghost" className="cbt-result-share-revoke text-destructive hover:text-destructive" onClick={() => void handleRevoke()} disabled={busy}>
                <ShieldOff aria-hidden="true" />Disable public link
              </Button>
            )}
          </div>
          {disabled && <p className="text-xs text-muted-foreground">Sharing is not available for this result provider yet.</p>}
        </div>
      </CardContent>
    </Card>
  );
};

export default CBTResultSharePanel;
