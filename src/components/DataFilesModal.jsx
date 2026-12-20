import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderOpen, X } from 'lucide-react';
import { apiJson } from '../utils/api';

export default function DataFilesModal({ open, onClose, initialFileId = null }) {
  const [files, setFiles] = useState([]);
  const [selectedId, setSelectedId] = useState(initialFileId);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiJson('/api/data-files')
      .then((data) => {
        if (data.ok && data.files?.length) {
          setFiles(data.files);
          setSelectedId(initialFileId || data.files[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, [open, initialFileId]);

  if (!open) return null;

  const activeFile = files.find((f) => f.id === selectedId) || files[0];

  const handleCopy = async (file) => {
    await navigator.clipboard.writeText(file.content);
    setCopiedId(file.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownload = (file) => {
    const blob = new Blob([file.content], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-5xl h-[82vh] rounded-2xl border bg-[hsl(var(--card))] text-[hsl(var(--card-foreground))] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-5 h-5 text-[hsl(var(--primary))]" />
            <div>
              <h2 className="font-semibold text-base">Các file dữ liệu & lược đồ SQL</h2>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                Lưu riêng trong thư mục <code className="px-1 py-0.5 rounded bg-[hsl(var(--muted))]">Du lieu/</code> và{' '}
                <code className="px-1 py-0.5 rounded bg-[hsl(var(--muted))]">data/schemas/</code> để bạn copy hoặc tải về
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          <div className="w-72 border-r p-3 space-y-1.5 overflow-y-auto bg-[hsl(var(--muted)/0.35)]">
            {files.map((f) => {
              const active = activeFile?.id === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setSelectedId(f.id)}
                  className={`w-full text-left p-2.5 rounded-xl border transition ${
                    active
                      ? 'bg-[hsl(var(--primary)/0.12)] border-[hsl(var(--primary)/0.4)] text-[hsl(var(--foreground))]'
                      : 'border-transparent hover:bg-[hsl(var(--muted))]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 shrink-0 text-[hsl(var(--primary))]" />
                    <span className="font-mono text-xs font-semibold truncate">{f.name}</span>
                  </div>
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1 line-clamp-2">{f.desc}</p>
                  <span className="inline-block mt-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                    {f.folder}/
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 flex flex-col min-w-0">
            {activeFile && (
              <>
                <div className="flex items-center justify-between px-4 py-2.5 border-b bg-[hsl(var(--muted)/0.2)]">
                  <div>
                    <div className="font-mono text-sm font-semibold">{activeFile.path}</div>
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">{activeFile.desc}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopy(activeFile)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border hover:bg-[hsl(var(--muted))]"
                    >
                      {copiedId === activeFile.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" /> Đã copy
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy SQL
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => handleDownload(activeFile)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] hover:opacity-90"
                    >
                      <Download className="w-3.5 h-3.5" /> Tải file .sql
                    </button>
                  </div>
                </div>
                <pre className="flex-1 p-4 overflow-auto text-xs font-mono leading-relaxed bg-[hsl(var(--background))]">
                  {activeFile.content}
                </pre>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
