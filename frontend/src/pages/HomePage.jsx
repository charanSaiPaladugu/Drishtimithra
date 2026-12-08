import { Link } from 'react-router-dom';
import { Tilt3D } from '../components/Tilt3D';
import { VisionCube3D } from '../components/VisionCube3D';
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
    accent: 'from-indigo-200 to-violet-200',
  },
  {
    icon: Layers,
    title: 'Object & Context Extraction',
    description:
      'Automatically recognize key objects, environmental context, and structured visual metadata.',
    accent: 'from-sky-200 to-teal-200',
  },
  {
    icon: FileText,
    title: 'OCR & Text Recognition',
    description:
      'Extract readable text from documents, receipts, screenshots, signs, and diagrams with one-click copy.',
    accent: 'from-emerald-200 to-teal-200',
  },
  {
    icon: Database,
    title: 'Hugging Face + ChromaDB RAG',
    description:
      'Index visual descriptions and text into isolated vector collections for semantic retrieval during Q&A.',
    accent: 'from-amber-200 to-orange-200',
  },
  {
    icon: MessageSquareText,
    title: 'Multi-Turn Visual Chat',
    description:
      'Ask natural follow-up questions with full conversation memory grounded in the original image.',
    accent: 'from-pink-200 to-rose-200',
  },
  {
    icon: ShieldCheck,
    title: 'Session Isolation & Persistence',
    description:
      'Every conversation, image, and vector index is stored safely per user in SQLite3 and ChromaDB.',
    accent: 'from-purple-200 to-fuchsia-200',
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
      <section className="prism-sheen-3d depth-panel-3d relative overflow-hidden rounded-3xl border border-stone-200/90 dark:border-stone-800/80 bg-gradient-to-br from-[#fdfaf5]/95 via-rose-50/45 to-emerald-50/35 dark:from-stone-900/95 dark:via-indigo-950/35 dark:to-stone-900/95 backdrop-blur-md px-6 py-12 sm:px-12 sm:py-16 shadow-lg shadow-amber-900/10">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-gradient-to-br from-amber-200/35 via-orange-200/25 to-pink-200/25 blur-3xl dark:from-amber-500/15 dark:via-purple-400/20 dark:to-pink-400/15"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-gradient-to-tr from-teal-200/35 via-emerald-200/25 to-amber-100/30 blur-3xl dark:from-teal-400/20 dark:via-emerald-500/15 dark:to-amber-500/15"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="max-w-3xl space-y-6">
          <div
            style={{ '--float-delay': '0ms' }}
            className="badge-float-3d inline-flex items-center gap-2 rounded-full border border-amber-200/90 dark:border-amber-700/50 bg-gradient-to-r from-amber-50 via-rose-50 to-teal-50 dark:from-stone-800/80 dark:to-indigo-950/60 px-3.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Multimodal Generative AI Platform</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            Intelligent Image Understanding &amp;{' '}
            <span className="bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-cyan-500 bg-clip-text text-transparent">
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
              className="btn-3d prism-sheen-3d ring-pulse-3d inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 hover:from-indigo-500 hover:via-violet-500 hover:to-pink-500 active:scale-[0.99] transition-all"
            >
              <UploadCloud className="h-4 w-4" />
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              to="/history"
              className="btn-3d inline-flex items-center gap-2 rounded-xl border border-amber-300/80 dark:border-stone-700 bg-gradient-to-r from-[#f7efe4] to-[#eef4ec] dark:from-stone-800/90 dark:to-stone-800/70 px-5 py-3.5 text-sm font-semibold text-stone-800 dark:text-stone-200 hover:border-amber-400 dark:hover:border-amber-500/60 transition-colors"
            >
              <History className="h-4 w-4" />
              <span>View Chat History</span>
            </Link>
          </div>
          </div>

          <VisionCube3D />
        </div>
      </section>

      {/* Workflow Strip */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-400">
          <BrainCircuit className="h-4 w-4 text-amber-700 dark:text-amber-400" />
          <span>End-to-End Multimodal RAG Pipeline</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WORKFLOW_STEPS.map((item, idx) => (
            <Tilt3D
              key={item.step}
              maxTilt={8}
              style={{ '--stagger-delay': `${idx * 75}ms` }}
              className="stagger-3d step-3d prism-sheen-3d rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/90 dark:bg-stone-900/90 backdrop-blur-sm p-5 shadow-xs hover:border-amber-400/70 dark:hover:border-amber-500/60"
            >
              <div>
                <span className="inline-block text-xs font-bold text-amber-800 dark:text-amber-200 bg-gradient-to-r from-amber-100 via-orange-100/80 to-emerald-100/70 dark:from-amber-500/25 dark:to-emerald-500/20 px-2.5 py-1 rounded-lg mb-3">
                  STEP {item.step}
                </span>
                <h3 className="font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{item.detail}</p>
              </div>
            </Tilt3D>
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
          {FEATURES.map(({ icon: Icon, title, description, accent }, idx) => (
            <Tilt3D
              key={title}
              maxTilt={8}
              style={{ '--stagger-delay': `${idx * 65}ms` }}
              className="stagger-3d card-3d group rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/90 dark:bg-stone-900/90 backdrop-blur-sm p-6 shadow-xs hover:shadow-md hover:border-amber-400/75 dark:hover:border-amber-500/60 transition-all"
            >
              <div>
                <div
                  className={`icon-3d icon-halo-3d h-11 w-11 rounded-xl bg-gradient-to-br ${accent} flex items-center justify-center text-slate-800 shadow-sm mb-4`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="title-3d text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {description}
                </p>
              </div>
            </Tilt3D>
          ))}
        </div>
      </section>
    </div>
  );
}
