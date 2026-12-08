import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Languages,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { analyzeImage, uploadImage } from '../services/api';
import { useWorkspace } from '../hooks/useWorkspace';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SUPPORTED_LANGUAGES } from '../utils/languages';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadPage() {
  const navigate = useNavigate();
  const { userId } = useWorkspace();
  const fileInputRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dimensions, setDimensions] = useState(null);
  const [targetLanguage, setTargetLanguage] = useState('English');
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
      const uploaded = await uploadImage(selectedFile, userId, targetLanguage);
      createdSessionId = uploaded.session_id;

      setStage('analyzing');
      try {
        await analyzeImage(uploaded.image_id, uploaded.session_id, userId, targetLanguage);
      } catch (analyzeErr) {
        // Still navigate to workspace so the user sees the uploaded image & actionable error
        navigate(`/workspace/${uploaded.session_id}`, {
          state: { initialError: analyzeErr.message, targetLanguage },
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
        className={`rounded-3xl border-2 border-dashed p-8 sm:p-10 text-center transition-all ${
          dragActive
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 scale-[1.01]'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 dark:hover:border-indigo-600'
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
            <div className="mx-auto h-16 w-16 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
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
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <FileImage className="h-4 w-4" />
              <span>Browse Image</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="relative mx-auto max-h-96 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
              <img
                src={previewUrl}
                alt={selectedFile.name}
                className="max-h-96 w-auto object-contain"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 px-4 py-3 text-left">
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
                  className="rounded-xl border border-slate-300 dark:border-slate-600 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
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

            <div className="flex flex-col items-center gap-4">
              <div className="w-full max-w-xs text-left space-y-1.5">
                <label
                  htmlFor="output-language"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <Languages className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Select Output Language</span>
                </label>
                <select
                  id="output-language"
                  value={targetLanguage}
                  disabled={isProcessing}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              {isProcessing ? (
                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-6 py-3.5">
                  <LoadingSpinner
                    label={
                      stage === 'uploading'
                        ? 'Validating & uploading image...'
                        : `Analyzing image in ${targetLanguage} with Groq Vision...`
                    }
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleUploadAndAnalyze}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Analyze Image &amp; Start Chat</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
