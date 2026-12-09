import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Globe,
  Images,
  Plus,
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
const MAX_BATCH_IMAGES = 10;
export const MULTI_BATCH_STORAGE_KEY = 'visionrag_multi_batch';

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
  const addMoreInputRef = useRef(null);
  const itemsRef = useRef([]);

  const [dragActive, setDragActive] = useState(false);
  const [selectedItems, setSelectedItems] = useState([]);
  const [error, setError] = useState('');
  const [stage, setStage] = useState(''); // '', 'uploading', 'analyzing'
  const [processingIndex, setProcessingIndex] = useState(0);
  const [itemStatuses, setItemStatuses] = useState({});

  itemsRef.current = selectedItems;

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const addValidatedFiles = (fileList, replaceAll = false) => {
    setError('');
    const incoming = Array.from(fileList || []).filter(Boolean);
    if (!incoming.length) return;

    const currentCount = replaceAll ? 0 : selectedItems.length;
    if (currentCount + incoming.length > MAX_BATCH_IMAGES) {
      setError(`You can upload up to ${MAX_BATCH_IMAGES} separate images at a time.`);
      return;
    }

    const validEntries = [];
    const invalidReasons = [];

    incoming.forEach((file) => {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const validType = ALLOWED_TYPES.includes(file.type) || ALLOWED_EXTS.includes(ext);
      if (!validType) {
        invalidReasons.push(`"${file.name}": unsupported format (use JPG, JPEG, PNG, or WEBP).`);
        return;
      }
      if (file.size === 0) {
        invalidReasons.push(`"${file.name}": file is empty.`);
        return;
      }
      if (file.size > MAX_SIZE_BYTES) {
        invalidReasons.push(`"${file.name}": size (${formatBytes(file.size)}) exceeds 10 MB.`);
        return;
      }

      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const objectUrl = URL.createObjectURL(file);
      validEntries.push({
        id,
        file,
        previewUrl: objectUrl,
        dimensions: null,
      });

      const img = new Image();
      img.onload = () => {
        setSelectedItems((prev) =>
          prev.map((entry) =>
            entry.id === id ? { ...entry, dimensions: { width: img.width, height: img.height } } : entry
          )
        );
      };
      img.src = objectUrl;
    });

    if (invalidReasons.length) {
      setError(invalidReasons[0]);
    }

    if (!validEntries.length) return;

    if (replaceAll) {
      selectedItems.forEach((old) => {
        if (old.previewUrl) URL.revokeObjectURL(old.previewUrl);
      });
      setSelectedItems(validEntries);
    } else {
      setSelectedItems((prev) => [...prev, ...validEntries]);
    }
    setItemStatuses({});
  };

  const handleRemoveItem = (id) => {
    setSelectedItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
    setError('');
  };

  const handleClearAll = () => {
    selectedItems.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    setSelectedItems([]);
    setItemStatuses({});
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (addMoreInputRef.current) addMoreInputRef.current.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const files = e.dataTransfer?.files;
    if (files?.length) {
      addValidatedFiles(files, selectedItems.length === 0);
    }
  };

  const handleUploadAndAnalyze = async () => {
    if (!selectedItems.length) {
      setError('Please select at least one image first.');
      return;
    }

    setError('');
    setItemStatuses({});
    const createdSessions = [];
    let firstWarning = '';

    try {
      for (let i = 0; i < selectedItems.length; i += 1) {
        const item = selectedItems[i];
        setProcessingIndex(i);
        setStage('uploading');
        setItemStatuses((prev) => ({ ...prev, [item.id]: 'uploading' }));

        const uploaded = await uploadImage(item.file, userId);

        setStage('analyzing');
        setItemStatuses((prev) => ({ ...prev, [item.id]: 'analyzing' }));

        let sessionError = '';
        try {
          await analyzeImage(uploaded.image_id, uploaded.session_id, userId, selectedLanguage);
          setItemStatuses((prev) => ({ ...prev, [item.id]: 'done' }));
        } catch (analyzeErr) {
          sessionError = analyzeErr.message || 'Analysis failed.';
          if (!firstWarning) firstWarning = sessionError;
          setItemStatuses((prev) => ({ ...prev, [item.id]: 'error' }));
        }

        createdSessions.push({
          index: i + 1,
          session_id: uploaded.session_id,
          image_id: uploaded.image_id,
          image_name: uploaded.image_name || item.file.name,
        });
      }

      if (createdSessions.length > 1) {
        sessionStorage.setItem(
          MULTI_BATCH_STORAGE_KEY,
          JSON.stringify({
            userId,
            createdAt: Date.now(),
            sessions: createdSessions,
          })
        );
      } else {
        sessionStorage.removeItem(MULTI_BATCH_STORAGE_KEY);
      }

      navigate(`/workspace/${createdSessions[0].session_id}`, {
        state: {
          multiSessions: createdSessions.length > 1 ? createdSessions : undefined,
          initialError: firstWarning || undefined,
        },
      });
    } catch (err) {
      setError(err.message || 'Upload failed. Ensure the backend server is running.');
      if (createdSessions.length > 0) {
        if (createdSessions.length > 1) {
          sessionStorage.setItem(
            MULTI_BATCH_STORAGE_KEY,
            JSON.stringify({
              userId,
              createdAt: Date.now(),
              sessions: createdSessions,
            })
          );
        }
        navigate(`/workspace/${createdSessions[0].session_id}`, {
          state: {
            multiSessions: createdSessions.length > 1 ? createdSessions : undefined,
            initialError: err.message,
          },
        });
      }
    } finally {
      setStage('');
      setProcessingIndex(0);
    }
  };

  const isProcessing = Boolean(stage);
  const totalCount = selectedItems.length;

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-slide">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          Upload Image(s) for AI Analysis
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Upload one or multiple images (JPG, JPEG, PNG, WEBP, up to 10 MB each). Each uploaded image
          is analyzed separately by Groq Vision and gets its own workspace chat.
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
          multiple
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            addValidatedFiles(e.target.files, true);
            e.target.value = '';
          }}
        />
        <input
          ref={addMoreInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            addValidatedFiles(e.target.files, false);
            e.target.value = '';
          }}
        />

        {totalCount === 0 ? (
          <div className="space-y-4">
            <div className="float-3d upload-orbit-3d mx-auto h-16 w-16 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <UploadCloud className="h-8 w-8" />
            </div>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                Drag and drop one or multiple images here
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Select multiple files at once — Image 1, Image 2, etc. will each be processed separately
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-3d prism-sheen-3d inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Images className="h-4 w-4" />
              <span>Browse Image(s)</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Separate Preview Cards: Single full view for 1 image, 2-column numbered cards for 2+ images */}
            {totalCount === 1 ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">
                    <FileImage className="h-3.5 w-3.5" />
                    Image 1
                  </span>
                </div>
                <Tilt3D
                  maxTilt={6}
                  scale={1.01}
                  className="relative mx-auto max-h-96 overflow-hidden rounded-2xl border border-indigo-200/70 dark:border-indigo-800/70 bg-slate-100 dark:bg-slate-950 flex items-center justify-center shadow-lg shadow-indigo-500/10"
                >
                  <img
                    src={selectedItems[0].previewUrl}
                    alt={selectedItems[0].file.name}
                    className="max-h-96 w-auto object-contain"
                  />
                  {isProcessing && <div className="scan-beam-3d" aria-hidden="true" />}
                </Tilt3D>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-[#f8f2e8] dark:bg-stone-800/70 px-4 py-3 text-left">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {selectedItems[0].file.name}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(selectedItems[0].file.size)}
                      {selectedItems[0].dimensions
                        ? ` • ${selectedItems[0].dimensions.width} × ${selectedItems[0].dimensions.height}px`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => addMoreInputRef.current?.click()}
                      className="btn-3d inline-flex items-center gap-1 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/50 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Image 2+</span>
                    </button>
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
                      onClick={handleClearAll}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-200">
                    <Images className="h-4 w-4 text-indigo-500" />
                    <span>{totalCount} Separate Images Selected</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isProcessing || totalCount >= MAX_BATCH_IMAGES}
                      onClick={() => addMoreInputRef.current?.click()}
                      className="btn-3d inline-flex items-center gap-1 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/50 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add More</span>
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={handleClearAll}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear All</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                  {selectedItems.map((item, idx) => {
                    const status = itemStatuses[item.id];
                    const isActiveItem = isProcessing && processingIndex === idx;
                    return (
                      <Tilt3D
                        key={item.id}
                        maxTilt={5}
                        scale={1.01}
                        className="rounded-2xl border border-stone-200/90 dark:border-stone-700 bg-white/85 dark:bg-stone-900/85 overflow-hidden shadow-sm flex flex-col"
                      >
                        <div className="flex items-center justify-between px-3.5 py-2 border-b border-stone-200/80 dark:border-stone-800 bg-[#f8f2e8]/80 dark:bg-stone-800/70">
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-100 via-rose-100/80 to-teal-100/80 dark:from-amber-500/25 dark:to-indigo-500/25 px-2.5 py-0.5 text-xs font-bold text-stone-800 dark:text-amber-200">
                            Image {idx + 1}
                          </span>
                          <div className="flex items-center gap-2">
                            {status && (
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                  status === 'done'
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                    : status === 'error'
                                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                      : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200 animate-pulse'
                                }`}
                              >
                                {status === 'uploading'
                                  ? 'Uploading...'
                                  : status === 'analyzing'
                                    ? 'Analyzing...'
                                    : status === 'done'
                                      ? 'Ready'
                                      : 'Needs Retry'}
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => handleRemoveItem(item.id)}
                              className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
                              title={`Remove Image ${idx + 1}`}
                              aria-label={`Remove Image ${idx + 1}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="relative h-48 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                          <img
                            src={item.previewUrl}
                            alt={`Image ${idx + 1}: ${item.file.name}`}
                            className="h-full w-full object-contain"
                          />
                          {isActiveItem && <div className="scan-beam-3d" aria-hidden="true" />}
                        </div>

                        <div className="px-3.5 py-2.5 space-y-0.5">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {item.file.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatBytes(item.file.size)}
                            {item.dimensions ? ` • ${item.dimensions.width} × ${item.dimensions.height}px` : ''}
                          </p>
                        </div>
                      </Tilt3D>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {isProcessing ? (
                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-6 py-3.5">
                  <LoadingSpinner
                    label={
                      totalCount > 1
                        ? `Image ${processingIndex + 1} of ${totalCount}: ${
                            stage === 'uploading'
                              ? 'Validating & uploading...'
                              : 'Analyzing with Groq Vision...'
                          }`
                        : stage === 'uploading'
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
                    className="btn-3d prism-sheen-3d inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 hover:from-indigo-500 hover:via-violet-500 hover:to-pink-500 active:scale-[0.99] transition-all cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {totalCount > 1
                        ? `Analyze ${totalCount} Images Separately & Start Chat`
                        : 'Analyze Image & Start Chat'}
                    </span>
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
