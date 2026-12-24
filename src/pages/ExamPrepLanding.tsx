import { ArrowRight, BookOpenCheck, Clock3, ListChecks, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import SEOHead from "@/components/SEOHead";
import PublicPageFooter from "@/components/PublicPageFooter";

type ExamName = "JAMB" | "WAEC" | "NECO";

const examCopy: Record<ExamName, { title: string; description: string; heading: string; intro: string; details: string[]; preparation: string[] }> = {
  JAMB: {
    title: "JAMB CBT Practice Online | ROCKCBT",
    description: "Prepare for JAMB with online CBT-style practice on ROCKCBT. Choose available subjects and years, practise questions and review explanations.",
    heading: "JAMB CBT Practice Online",
    intro: "Prepare for the Joint Admissions and Matriculation Board (JAMB) examination with ROCKCBT. Practise in a computer-based test format, work through available past-question material and review explanations to understand your answers.",
    details: ["Choose JAMB practice by subject and available year.", "Set the number of questions you want to attempt, within the available question count.", "Use timed CBT or untimed practice modes where available.", "Review your result and explanations after completing a session."],
    preparation: ["Practise consistently instead of cramming at the last minute.", "Review incorrect answers and revisit the topics behind them.", "Use a timer during mock practice to build exam-day pacing.", "Check the subject and year selection before starting each session."]
  },
  WAEC: {
    title: "WAEC CBT Practice Online | ROCKCBT",
    description: "Prepare for WAEC with ROCKCBT online exam practice. Check available subjects and years, practise in a CBT-style interface and review results.",
    heading: "WAEC Exam Practice Online",
    intro: "Use ROCKCBT to support your West African Examinations Council (WAEC) preparation. Select from the WAEC subjects and question sets currently available on the platform, practise in a CBT-style interface and use feedback to guide further study.",
    details: ["Choose WAEC and check the subjects and years currently available.", "Select a question count that the available set can support.", "Practise at your own pace or use a timed mode where available.", "Review your answers and explanations to identify topics that need more work."],
    preparation: ["Build a revision timetable around your WAEC subjects.", "Practise questions after revising each topic.", "Keep notes on repeated mistakes and difficult concepts.", "Confirm that your selected subject and year have enough available questions before beginning."]
  },
  NECO: {
    title: "NECO CBT Practice Online | ROCKCBT",
    description: "Prepare for NECO with ROCKCBT online exam practice. Check available subjects and years, practise in a CBT-style interface and review results.",
    heading: "NECO Exam Practice Online",
    intro: "Prepare for the National Examinations Council (NECO) examinations with structured practice on ROCKCBT. Choose from the NECO subjects and question sets currently available, attempt questions in a CBT-style environment and review your performance.",
    details: ["Select NECO and check the subjects and years currently available.", "Choose a question count supported by the available questions.", "Use practice or timed exam modes where available.", "Review your result and explanations to plan your next revision session."],
    preparation: ["Start with the topics you find most difficult.", "Mix topic revision with timed question practice.", "Review every incorrect answer before repeating a question set.", "Check the current availability for your chosen subject and year."]
  }
};

const ExamPrepLanding = ({ exam }: { exam: ExamName }) => {
  const copy = examCopy[exam];
  const startUrl = "/auth?redirect=%2Fselect-subjects";
  return (
    <div className="min-h-screen bg-background">
      <SEOHead title={copy.title} description={copy.description} path={`/${exam.toLowerCase()}-cbt-practice`} />
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Link to="/" className="font-extrabold tracking-tight text-primary">ROCKCBT</Link>
          <Link to="/blog/" className="text-sm text-muted-foreground hover:text-foreground">Study guides</Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-10 sm:py-16">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground"><Link to="/" className="hover:text-primary">Home</Link> <span aria-hidden="true">/</span> {exam} practice</nav>
        <section>
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-primary">ROCKCBT exam preparation</p>
          <h1 className="max-w-3xl text-3xl font-extrabold leading-tight sm:text-5xl">{copy.heading}</h1>
          <p className="mt-5 max-w-3xl text-base leading-8 text-muted-foreground">{copy.intro}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to={startUrl}>Start {exam} practice <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link to="/blog/">Read study guides</Link></Button>
          </div>
        </section>
        <section className="mt-14 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-border p-5">
            <BookOpenCheck className="mb-3 h-6 w-6 text-primary" />
            <h2 className="text-lg font-bold">Choose your available questions</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">ROCKCBT checks its question bank first. Where supported, it can request additional questions from the connected question provider. Availability varies by exam, subject and year.</p>
          </article>
          <article className="rounded-2xl border border-border p-5">
            <Clock3 className="mb-3 h-6 w-6 text-primary" />
            <h2 className="text-lg font-bold">Practise at your pace</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">Choose the question count you want to attempt from the available set. Timed exam options are available where supported by the selected mode.</p>
          </article>
          <article className="rounded-2xl border border-border p-5">
            <ListChecks className="mb-3 h-6 w-6 text-primary" />
            <h2 className="text-lg font-bold">Learn from your results</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">Use result feedback and available explanations to identify gaps and decide what to revise next.</p>
          </article>
          <article className="rounded-2xl border border-border p-5">
            <ShieldCheck className="mb-3 h-6 w-6 text-primary" />
            <h2 className="text-lg font-bold">Clear availability information</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">The platform does not invent missing questions. If a selected subject cannot provide your requested count, ROCKCBT will show an availability message.</p>
          </article>
        </section>
        <section className="mt-14">
          <h2 className="text-2xl font-bold">How to prepare with ROCKCBT</h2>
          <ol className="mt-5 space-y-3">
            {copy.details.map((item, index) => <li key={item} className="flex gap-3 text-sm leading-7 text-muted-foreground"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary">{index + 1}</span><span>{item}</span></li>)}
          </ol>
        </section>
        <section className="mt-12 rounded-2xl bg-secondary/60 p-6 sm:p-8">
          <h2 className="text-xl font-bold">Practical study tips for {exam}</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-7 text-muted-foreground">{copy.preparation.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
        <section className="mt-12 border-t border-border pt-8">
          <h2 className="text-xl font-bold">Explore other exam preparation</h2>
          <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold text-primary">
            {(["JAMB", "WAEC", "NECO"] as ExamName[]).filter((name) => name !== exam).map((name) => <Link key={name} to={`/${name.toLowerCase()}-cbt-practice`} className="hover:underline">{name} practice</Link>)}
            <Link to="/faq" className="hover:underline">Frequently asked questions</Link>
          </div>
        </section>
      </main>
      <PublicPageFooter />
    </div>
  );
};

export default ExamPrepLanding;
