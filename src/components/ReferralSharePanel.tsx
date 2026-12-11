import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { drawReferralShareCard } from "@/lib/resultShare";

interface Props { referralCode: string; shareUrl: string; }

const ReferralSharePanel = ({ referralCode, shareUrl }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    void drawReferralShareCard(canvas, referralCode, window.location.host).catch((error) => {
      if (active) toast({ title: "Could not prepare referral card", description: error instanceof Error ? error.message : "Please refresh and try again.", variant: "destructive" });
    });
    return () => { active = false; };
  }, [referralCode, toast]);
  const copyLink = async () => {
    if (!shareUrl) return;
    try { await navigator.clipboard.writeText(shareUrl); toast({ title: "Referral link copied", description: "Share it with friends to earn ₦500 for every successful subscription." }); }
    catch { toast({ title: "Could not copy link", description: "Please try again.", variant: "destructive" }); }
  };
  const share = async () => {
    if (!shareUrl || busy) return;
    setBusy(true);
    const message = "I use ROCKCBT to practise JAMB, WAEC and NECO past questions and prepare with CBT exams. Join through my link and start practising: " + shareUrl + "\n\nIf you choose a qualifying ₦2,500 subscription, I receive a ₦500 referral reward. You can also earn by sharing your own link.";
    try {
      if (navigator.share) await navigator.share({ title: "Join ROCKCBT — earn and practise", text: message, url: shareUrl });
      else { await navigator.clipboard.writeText(message); toast({ title: "Invite message copied", description: "Paste it into WhatsApp or your preferred app." }); }
    } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) toast({ title: "Sharing unavailable", description: "Copy your referral link and share it manually.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const download = async () => {
    const canvas = canvasRef.current; if (!canvas) return;
    try {
      await drawReferralShareCard(canvas, referralCode, window.location.host);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not create image.")), "image/png"));
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "rockcbt-referral-card.png"; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast({ title: "Referral card downloaded", description: "Your ROCKCBT ₦500 referral card is ready to share." });
    } catch (error) { toast({ title: "Could not download card", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" }); }
  };
  return <Card className="referral-share referral-card min-w-0 overflow-hidden rounded-3xl border-primary/15 shadow-sm">
    <CardHeader className="pb-3"><CardTitle className="text-lg">Your ₦500 referral card</CardTitle><CardDescription>Share your invite and earn ₦500 for every successful subscription.</CardDescription></CardHeader>
    <CardContent className="space-y-4 pt-0">
      <div className="overflow-hidden rounded-[1.75rem] border border-slate-300/70 bg-slate-950 p-1.5 shadow-lg shadow-blue-950/15">
        <canvas
          ref={canvasRef}
          width={1000}
          height={630}
          className="block h-auto w-full rounded-[1.35rem]"
          aria-label="ROCKCBT referral card: earn ₦500 for every successful subscription."
        />
      </div>
      <div className="flex min-w-0 items-center gap-2 rounded-xl border bg-muted/40 p-3"><span className="min-w-0 flex-1 truncate text-xs">{shareUrl || "Referral link unavailable"}</span><Button type="button" size="icon" variant="outline" className="h-11 w-11 shrink-0" onClick={() => void copyLink()} disabled={!shareUrl} aria-label="Copy referral link"><Copy className="h-4 w-4" /></Button></div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><Button type="button" className="h-11 rounded-xl" onClick={() => void share()} disabled={!shareUrl || busy}><Share2 className="mr-2 h-4 w-4" />{busy ? "Preparing…" : "Share invite"}</Button><Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => void download()}><Download className="mr-2 h-4 w-4" />Download card</Button></div>
      <p className="text-xs leading-relaxed text-muted-foreground">Reward is credited after the invited person completes a successful ₦2,500 subscription. Referral earnings remain subject to the platform’s reward and refund checks.</p>
    </CardContent>
  </Card>;
};
export default ReferralSharePanel;
