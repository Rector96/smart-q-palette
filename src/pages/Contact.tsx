import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Facebook,
  Instagram,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Logo from "@/components/Logo";
import SEOHead from "@/components/SEOHead";
import PublicPageFooter from "@/components/PublicPageFooter";

const contacts = [
  {
    icon: MessageCircle,
    title: "WhatsApp",
    value: "09032299387",
    sub: "Chat with us instantly",
    action: "Start a chat",
    href: "https://wa.me/2349032299387",
    external: true,
    color: "bg-emerald-50 text-emerald-700",
  },
  {
    icon: Phone,
    title: "Phone",
    value: "09032299387",
    sub: "Call us directly",
    action: "Call ROCKCBT",
    href: "tel:09032299387",
    external: false,
    color: "bg-primary/10 text-primary",
  },
  {
    icon: Phone,
    title: "Second Phone",
    value: "09050545746",
    sub: "Call us directly",
    action: "Call ROCKCBT",
    href: "tel:09050545746",
    external: false,
    color: "bg-primary/10 text-primary",
  },
  {
    icon: Mail,
    title: "Email",
    value: "weblinescbt@gmail.com",
    sub: "We reply within 24 hours",
    action: "Send an email",
    href: "mailto:weblinescbt@gmail.com",
    external: false,
    color: "bg-rose-50 text-rose-700",
  },
  {
    icon: Instagram,
    title: "Instagram",
    value: "@rockcbt",
    sub: "Follow us for updates",
    action: "Visit Instagram",
    href: "https://www.instagram.com/rockcbt",
    external: true,
    color: "bg-fuchsia-50 text-fuchsia-700",
  },
  {
    icon: ArrowUpRight,
    title: "Facebook",
    value: "@rockcbt",
    sub: "Follow us for updates",
    action: "Visit Facebook",
    href: "https://www.facebook.com/rockcbt",
    external: true,
    color: "bg-primary/10 text-primary",
  },
];const Contact = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50">
      <SEOHead
        title="Contact Us – ROCKCBT"
        description="Get in touch with ROCKCBT via WhatsApp, phone, email, or Instagram for support."
        path="/contact"
      />
      <header className="sticky top-0 z-10 border-b border-border/70 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Go back"
              className="h-9 w-9 rounded-full"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Logo size="sm" />
          </div>
          <Link
            to="/faq"
            className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Help centre <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:space-y-10 sm:px-6 sm:py-10 lg:px-8">
        <section className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
          <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-violet-950 to-indigo-900 p-6 text-white shadow-xl shadow-indigo-950/10 sm:p-9 lg:p-10">
            <div className="pointer-events-none absolute -right-20 -top-24 -z-10 h-72 w-72 rounded-full border-[40px] border-white/[0.06]" />
            <div className="pointer-events-none absolute -bottom-28 right-20 -z-10 h-64 w-64 rounded-full bg-violet-400/10 blur-3xl" />
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-violet-100">
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
              ROCKCBT support
            </div>
            <h1 className="mt-5 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]">
              We're here to help you keep moving forward.
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-indigo-100 sm:text-base sm:leading-7">
              Questions about your account, exam practice, or learning materials? Choose the contact option that works best for you.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3 text-sm text-indigo-100">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2">
                <Clock3 aria-hidden="true" className="h-4 w-4" />
                Email replies within 24 hours
              </span>
            </div>
          </div>

          <Card className="rounded-3xl border-border/70 bg-white shadow-sm">
            <CardContent className="flex h-full flex-col items-start p-6 sm:p-7">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <MessageCircle aria-hidden="true" className="h-6 w-6" />
              </div>
              <h2 className="mt-5 text-lg font-semibold tracking-tight text-foreground">
                Prefer to find an answer yourself?
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Browse common questions about using ROCKCBT, your account, and exam practice.
              </p>
              <Button asChild variant="outline" className="mt-6 min-h-11 w-full rounded-xl sm:mt-auto sm:w-auto">
                <Link to="/faq">
                  Browse FAQs <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="contact-options-title">
          <div className="mb-4 flex flex-col gap-1 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="contact-options-title" className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Talk to our team
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pick a channel to contact us or follow ROCKCBT.
              </p>
            </div>
            <p className="hidden text-xs text-muted-foreground sm:block">Choose an option to continue</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {contacts.map((contact) => (
              <a
                key={contact.title}
                href={contact.href}
                target={contact.external ? "_blank" : undefined}
                rel={contact.external ? "noreferrer" : undefined}
                aria-label={`${contact.action}: ${contact.value}`}
                className="group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <Card className="h-full rounded-2xl border-border/70 bg-white shadow-sm transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/25 group-hover:shadow-md">
                  <CardContent className="flex h-full min-h-[168px] flex-col p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${contact.color}`}>
                        <contact.icon aria-hidden="true" className="h-5 w-5" />
                      </div>
                      <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                    </div>
                    <div className="mt-4">
                      <h3 className="text-sm font-semibold text-foreground">{contact.title}</h3>
                      <p className="mt-1 break-all text-sm text-muted-foreground">{contact.value}</p>
                      <p className="mt-1 text-xs text-muted-foreground/80">{contact.sub}</p>
                    </div>
                    <p className="mt-auto pt-4 text-xs font-semibold text-primary">{contact.action}</p>
                  </CardContent>
                </Card>
              </a>
            ))}
          </div>
        </section>
      </main>
      <PublicPageFooter />
    </div>
  );
};

export default Contact;
