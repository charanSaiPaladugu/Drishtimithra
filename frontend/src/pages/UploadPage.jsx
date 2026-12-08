import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Globe,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { analyzeImage, uploadImage } from '../services/api';
import { useWorkspace } from '../hooks/useWorkspace';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Tilt3D } from '../components/Tilt3D';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024;
const ANALYSIS_LANGUAGES = [
  'Auto',
  'English',
  'Hindi',
  'Telugu',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Gujarati',
  'Punjabi',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Arabic',
  'Japanese',
  'Chinese',
];

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadPage() {
  const navigate = useNavigate();
  const { userId, selectedLanguage, setSelectedLanguage } = useWorkspace();
  const fileInputRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dimensions, setDimensions] = useState(null);
  const [error, setError] = useState('');
  const [stage, setStage] = useState(''); // '', 'uploading', 'analyzing'

  const validateAndSelectFile = (file) => {
    setError('');
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const validType = ALLOWED_TYPES.includes(file.type) || ALLOWED_EXTS.includes(ext);
    if (!validType) {
      setError('Unsupported file format. Please select a JPG, JPEG, PNG, or WEBP image.');
      return;
    }

    if (file.size === 0) {
      setError('The selected file is empty.');
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setError(`Image size (${formatBytes(file.size)}) exceeds the 10 MB maximum limit.`);
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);

    const img = new Image();
    img.onload = () => setDimensions({ width: img.width, height: img.height });
    img.onerror = () => setDimensions(null);
    img.src = objectUrl;
  };

  const handleClear = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    setDimensions(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    validateAndSelectFile(file);
  };

  const handleUploadAndAnalyze = async () => {
    if (!selectedFile) {
      setError('Please select an image first.');
      return;
    }
    setError('');
    let createdSessionId = null;

    try {
      setStage('uploading');
      const uploaded = await uploadImage(selectedFile, userId);
      createdSessionId = uploaded.session_id;

      setStage('analyzing');
      try {
        await analyzeImage(uploaded.image_id, uploaded.session_id, userId, selectedLanguage);
      } catch (analyzeErr) {
        // Still navigate to workspace so the user sees the uploaded image & actionable error
        navigate(`/workspace/${uploaded.session_id}`, {
          state: { initialError: analyzeErr.message },
        });
        return;
      }

      navigate(`/workspace/${uploaded.session_id}`);
    } catch (err) {
      setError(err.message || 'Upload failed. Ensure the backend server is running.');
      if (createdSessionId) {
        navigate(`/workspace/${createdSessionId}`);
      }
    } finally {
      setStage('');
    }
  };

  const isProcessing = Boolean(stage);

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-slide">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          Upload Image for AI Analysis
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Supported formats: JPG, JPEG, PNG, WEBP (maximum 10 MB). Your image is analyzed by Groq
          Vision and indexed in ChromaDB.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3.5 text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Drag & Drop Zone */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragActive(false);
        }}
        onDrop={handleDrop}
        className={`dropzone-3d rounded-3xl border-2 border-dashed p-8 sm:p-10 text-center transition-all ${
          dragActive
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 scale-[1.01]'
            : 'border-stone-300 dark:border-stone-700 bg-[#fdfaf5]/95 dark:bg-stone-900/90 hover:border-amber-400 dark:hover:border-amber-500'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => validateAndSelectFile(e.target.files?.[0])}
        />

        {!selectedFile ? (
          <div className="space-y-4">
            <div className="float-3d upload-orbit-3d mx-auto h-16 w-16 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <UploadCloud className="h-8 w-8" />
            </div>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                Drag and drop your image here
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                or click below to browse from your device
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-3d prism-sheen-3d inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <FileImage className="h-4 w-4" />
              <span>Browse Image</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <Tilt3D
              maxTilt={6}
              scale={1.01}
              className="relative mx-auto max-h-96 overflow-hidden rounded-2xl border border-indigo-200/70 dark:border-indigo-800/70 bg-slate-100 dark:bg-slate-950 flex items-center justify-center shadow-lg shadow-indigo-500/10"
            >
              <img
                src={previewUrl}
                alt={selectedFile.name}
                className="max-h-96 w-auto object-contain"
              />
              {isProcessing && <div className="scan-beam-3d" aria-hidden="true" />}
            </Tilt3D>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-[#f8f2e8] dark:bg-stone-800/70 px-4 py-3 text-left">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {selectedFile.name}
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(selectedFile.size)}
                  {dimensions ? ` • ${dimensions.width} × ${dimensions.height}px` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-3d rounded-xl border border-slate-300 dark:border-slate-600 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  Change
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {isProcessing ? (
                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-6 py-3.5">
                  <LoadingSpinner
                    label={
                      stage === 'uploading'
                        ? 'Validating & uploading image...'
                        : 'Analyzing image with Groq Vision...'
                    }
                  />
                </div>
              ) : (
                <>
                  <label className="inline-flex items-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white/90 dark:bg-stone-800/80 px-3.5 py-3 text-xs font-semibold text-stone-700 dark:text-stone-200">
                    <Globe className="h-4 w-4 text-indigo-500" />
                    <span>Language:</span>
                    <select
                      aria-label="Analysis language"
                      value={selectedLanguage}
                      onChange={(e) => setSelectedLanguage(e.target.value)}
                      className="bg-transparent text-xs font-semibold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                    >
                      {ANALYSIS_LANGUAGES.map((lang) => (
                        <option
                          key={lang}
                          value={lang}
                          className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                        >
                          {lang}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    onClick={handleUploadAndAnalyze}
                    className="btn-3d inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 hover:from-indigo-500 hover:via-violet-500 hover:to-pink-500 active:scale-[0.99] transition-all cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Analyze Image &amp; Start Chat</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
