const PublicPageFooter = () => (
  <footer className="border-t border-border/70 bg-card/50">
    <nav aria-label="Footer navigation" className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-5 gap-y-3 px-4 py-6 text-sm text-muted-foreground">
      <a href="/" className="hover:text-foreground">Home</a>
      <a href="/blog/" className="hover:text-foreground">Learning Hub</a>
      <a href="/jamb-cbt-practice" className="hover:text-foreground">JAMB CBT</a>
      <a href="/waec-cbt-practice" className="hover:text-foreground">WAEC CBT</a>
      <a href="/neco-cbt-practice" className="hover:text-foreground">NECO CBT</a>
      <a href="/about" className="hover:text-foreground">About</a>
      <a href="/faq" className="hover:text-foreground">FAQs</a>
      <a href="/contact" className="hover:text-foreground">Contact</a>
      <a href="/privacy" className="hover:text-foreground">Privacy Policy</a>
      <a href="/terms" className="hover:text-foreground">Terms of Service</a>
    </nav>
  </footer>
);

export default PublicPageFooter;
