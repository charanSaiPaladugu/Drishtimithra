import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BrainCircuit,
  Database,
  Eye,
  FileText,
  History,
  Layers,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';

const FEATURES = [
  {
    icon: Eye,
    title: 'Vision-Language Understanding',
    description:
      'Analyze scenes, activities, spatial layouts, and fine visual details using Groq-powered multimodal models.',
    accent: 'from-indigo-500 to-violet-500',
  },
  {
    icon: Layers,
    title: 'Object & Context Extraction',
    description:
      'Automatically recognize key objects, environmental context, and structured visual metadata.',
    accent: 'from-cyan-500 to-blue-500',
  },
  {
    icon: FileText,
    title: 'OCR & Text Recognition',
    description:
      'Extract readable text from documents, receipts, screenshots, signs, and diagrams with one-click copy.',
    accent: 'from-emerald-500 to-teal-500',
  },
  {
    icon: Database,
    title: 'Hugging Face + ChromaDB RAG',
    description:
      'Index visual descriptions and text into isolated vector collections for semantic retrieval during Q&A.',
    accent: 'from-amber-500 to-orange-500',
  },
  {
    icon: MessageSquareText,
    title: 'Multi-Turn Visual Chat',
    description:
      'Ask natural follow-up questions with full conversation memory grounded in the original image.',
    accent: 'from-pink-500 to-rose-500',
  },
  {
    icon: ShieldCheck,
    title: 'Session Isolation & Persistence',
    description:
      'Every conversation, image, and vector index is stored safely per user in SQLite3 and ChromaDB.',
    accent: 'from-violet-500 to-purple-500',
  },
];

const WORKFLOW_STEPS = [
  { step: '01', title: 'Upload Image', detail: 'Drag & drop JPG, PNG, or WEBP up to 10 MB.' },
  { step: '02', title: 'AI Vision Scan', detail: 'Groq VLM extracts caption, objects & text.' },
  { step: '03', title: 'Vector Indexing', detail: 'Hugging Face embeds context into ChromaDB.' },
  { step: '04', title: 'Interactive Chat', detail: 'Ask grounded questions & follow-ups.' },
];

export default function HomePage() {
  return (
    <div className="space-y-12 animate-fade-slide">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-12 sm:px-12 sm:py-16 shadow-sm">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-cyan-500/15 blur-3xl dark:bg-cyan-500/20"
          aria-hidden="true"
        />

        <div className="relative max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/80 dark:bg-indigo-950/60 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Multimodal Generative AI Platform</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            Intelligent Image Understanding &amp;{' '}
            <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 bg-clip-text text-transparent">
              Interactive Visual Chat
            </span>
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Upload any image to generate rich descriptions, detect objects, extract visible text,
            index semantic embeddings in ChromaDB, and hold context-aware conversations powered by
            Groq vision-language models.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              to="/upload"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500 active:scale-[0.99] transition-all"
            >
              <UploadCloud className="h-4 w-4" />
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              to="/history"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-5 py-3.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <History className="h-4 w-4" />
              <span>View Chat History</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Workflow Strip */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <BrainCircuit className="h-4 w-4 text-indigo-500" />
          <span>End-to-End Multimodal RAG Pipeline</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs"
            >
              <span className="inline-block text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2.5 py-1 rounded-lg mb-3">
                STEP {item.step}
              </span>
              <h3 className="font-semibold text-slate-900 dark:text-white">{item.title}</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities Grid */}
      <section className="space-y-5">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Platform Capabilities</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Built with FastAPI, React, Tailwind CSS, Groq Cloud Vision, Hugging Face embeddings,
            ChromaDB, and SQLite3.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map(({ icon: Icon, title, description, accent }) => (
            <div
              key={title}
              className="group rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs hover:shadow-md hover:border-indigo-300/70 dark:hover:border-indigo-700/70 transition-all"
            >
              <div
                className={`h-11 w-11 rounded-xl bg-gradient-to-br ${accent} flex items-center justify-center text-white shadow-sm mb-4 group-hover:scale-105 transition-transform`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
