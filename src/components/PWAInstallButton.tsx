import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Download, CheckCircle2, Share2, MoreVertical, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const INSTALL_STATE_KEY = "rockcbt:pwa-installed:v1";

const isStandalone = () =>
  (window.matchMedia?.("(display-mode: standalone)").matches ?? false) ||
  Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

const hasSavedInstallState = () => {
  try {
    return window.localStorage.getItem(INSTALL_STATE_KEY) === "true";
  } catch {
    return false;
  }
};

const saveInstallState = () => {
  try {
    window.localStorage.setItem(INSTALL_STATE_KEY, "true");
  } catch {
    // The browser may block storage; standalone detection still works.
  }
};

const isAppleMobile = () =>
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const PWAInstallButton = () => {
  const location = useLocation();
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() =>
    typeof window !== "undefined" && (isStandalone() || hasSavedInstallState()),
  );
  const [showGuide, setShowGuide] = useState(false);
  const [isApple, setIsApple] = useState(false);

  useEffect(() => {
    setIsApple(isAppleMobile());

    // Remember installations across page reloads and future visits.
    if (isStandalone()) {
      saveInstallState();
      setInstalled(true);
    } else if (hasSavedInstallState()) {
      setInstalled(true);
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      saveInstallState();
      setInstalled(true);
      setInstallPrompt(null);
      setShowGuide(false);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === INSTALL_STATE_KEY && event.newValue === "true") {
        setInstalled(true);
        setInstallPrompt(null);
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const handleInstall = async () => {
    if (installed) return;

    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === "accepted") {
          saveInstallState();
          setInstalled(true);
        }
        setInstallPrompt(null);
        return;
      } catch {
        setInstallPrompt(null);
      }
    }

    setShowGuide(true);
  };

  if (installed || location.pathname === "/exam" || location.pathname.startsWith("/quiz-room/")) return null;

  return (
    <>
      <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] right-4 z-[60] lg:bottom-5">
      <Button
        type="button"
        variant="default"
        className="group h-11 gap-2 rounded-xl border border-primary/20 bg-gradient-to-r from-primary to-blue-600 px-3 text-xs font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all duration-200 hover:-translate-y-0.5 hover:from-primary/90 hover:to-blue-700 hover:shadow-xl hover:shadow-primary/30 active:translate-y-0 sm:h-12 sm:gap-3 sm:rounded-full sm:px-6 sm:text-sm"
        onClick={handleInstall}
        aria-label="Install ROCKCBT app"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 ring-1 ring-white/25 sm:h-8 sm:w-8">
          <Download className="h-4 w-4 transition-transform duration-200 group-hover:translate-y-0.5" />
        </span>
        <span>Install App</span>
      </Button>
      </div>

      <Dialog open={showGuide} onOpenChange={setShowGuide}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-primary" />
              Add ROCKCBT to your phone
            </DialogTitle>
            <DialogDescription>
              Install ROCKCBT on your Home Screen for quick access like a regular app. No app store download is needed.
            </DialogDescription>
          </DialogHeader>

          {isApple ? (
            <ol className="space-y-4 py-2 text-sm">
              <li className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Share2 className="h-4 w-4" /></span>
                <span><strong>1. Tap the Share icon</strong><br /><span className="text-muted-foreground">At the bottom of Safari (or at the top on some iPads).</span></span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><MoreVertical className="h-4 w-4" /></span>
                <span><strong>2. Choose “Add to Home Screen”</strong><br /><span className="text-muted-foreground">You may need to scroll down in the Share menu.</span></span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><CheckCircle2 className="h-4 w-4" /></span>
                <span><strong>3. Tap “Add”</strong><br /><span className="text-muted-foreground">ROCKCBT will appear on your Home Screen.</span></span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3 py-2 text-sm">
              <li><strong>1. Open your browser menu</strong><span className="block text-muted-foreground">Tap the three dots in Chrome.</span></li>
              <li><strong>2. Choose “Install app” or “Add to Home screen”</strong><span className="block text-muted-foreground">The wording depends on your browser and device.</span></li>
              <li><strong>3. Confirm installation</strong><span className="block text-muted-foreground">ROCKCBT will be added to your device.</span></li>
            </ol>
          )}

          <p className="text-xs text-muted-foreground">
            {isApple ? "For the smoothest iPhone installation, open this page in Safari." : "If you don't see an install option, update your browser and try Chrome."}
          </p>
          <Button className="w-full" onClick={() => setShowGuide(false)}>Got it</Button>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default PWAInstallButton;
