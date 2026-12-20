import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  Eye,
  Folder,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Table2,
  X,
  Zap,
} from 'lucide-react';

export default function YourSchemaModal({ open, onClose, schemaData, loading, onRefresh }) {
  const [expandedTables, setExpandedTables] = useState({});
  const [expandedGroups, setExpandedGroups] = useState({
    tables: true,
    views: false,
    functions: false,
    procedures: false,
    triggers: true,
  });
  const [selectedDefinition, setSelectedDefinition] = useState(null);

  if (!open) return null;

  const tables = schemaData?.tables || [];
  const objects = schemaData?.objects || { views: [], functions: [], procedures: [], triggers: [] };
  const isEmpty =
    tables.length === 0 &&
    objects.views.length === 0 &&
    objects.functions.length === 0 &&
    objects.procedures.length === 0 &&
    objects.triggers.length === 0;

  const toggleGroup = (key) => setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleTable = (name) => setExpandedTables((prev) => ({ ...prev, [name]: !prev[name] }));

  const buildTableDdl = (t) => {
    const lines = t.columns.map((c) => `    ${c.name} ${c.type}${c.nullable ? '' : ' NOT NULL'}`);
    const pks = t.columns.filter((c) => c.isPk).map((c) => c.name);
    if (pks.length) lines.push(`    CONSTRAINT PK_${t.name} PRIMARY KEY (${pks.join(', ')})`);
    for (const con of t.constraints || []) {
      if (con.constraintType === 'FOREIGN_KEY_CONSTRAINT') {
        lines.push(`    CONSTRAINT ${con.constraintName} FOREIGN KEY (${con.columns.replace(' -> ', ') REFERENCES ')})`);
      } else if (con.constraintType === 'CHECK_CONSTRAINT') {
        lines.push(`    CONSTRAINT ${con.constraintName} CHECK ${con.columns}`);
      }
    }
    return `CREATE TABLE ${t.name} (\n${lines.join(',\n')}\n);`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
      <div
        className={`w-full max-w-5xl ${
          isEmpty ? 'h-[360px] max-w-3xl' : 'h-[80vh]'
        } rounded-2xl border bg-[hsl(var(--card))] text-[hsl(var(--card-foreground))] shadow-2xl flex flex-col overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[hsl(var(--primary))]" />
            <h2 className="font-semibold text-base">Lược đồ bạn đã tạo</h2>
            {schemaData?.database && (
              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                {schemaData.database}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium hover:bg-[hsl(var(--muted))] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Tải lại lược đồ
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {isEmpty ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-[hsl(var(--muted-foreground))] p-6">
            <Database className="w-10 h-10 opacity-45" />
            <p className="text-sm font-medium">Chưa có bảng hoặc đối tượng nào được tạo (No schema available)</p>
            <p className="text-xs opacity-75">
              Hãy chạy câu lệnh CREATE TABLE / ALTER TABLE / CREATE TRIGGER để xem cấu trúc tại đây.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex min-h-0">
            <div className="w-1/2 border-r overflow-y-auto p-3 text-sm select-none">
              <button
                onClick={() => toggleGroup('tables')}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--muted))]"
              >
                <span className="flex items-center gap-2 font-medium text-amber-600 dark:text-amber-400">
                  {expandedGroups.tables ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  <Folder className="w-4 h-4" />
                  Tables
                </span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                  {tables.length}
                </span>
              </button>

              {expandedGroups.tables && (
                <div className="pl-4 mt-1 space-y-1">
                  {tables.map((t) => {
                    const isOpen = !!expandedTables[t.name];
                    return (
                      <div key={t.name}>
                        <div className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--muted))]">
                          <button
                            onClick={() => {
                              toggleTable(t.name);
                              setSelectedDefinition({ title: `TABLE ${t.name}`, code: buildTableDdl(t) });
                            }}
                            className="flex items-center gap-2 flex-1 text-left"
                          >
                            {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            <Table2 className="w-4 h-4 text-sky-500" />
                            <span className="font-mono text-xs font-semibold">{t.name}</span>
                          </button>
                          <span className="text-[11px] px-1.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                            {t.columns.length}
                          </span>
                        </div>

                        {isOpen && (
                          <div className="pl-6 space-y-1 my-1">
                            <div className="text-[11px] font-medium text-[hsl(var(--muted-foreground))] flex items-center gap-1.5 py-0.5">
                              <Folder className="w-3.5 h-3.5 text-amber-500" /> Columns ({t.columns.length})
                            </div>
                            {t.columns.map((c) => (
                              <div key={c.name} className="flex items-center justify-between pl-4 pr-2 py-0.5 text-xs">
                                <span className="flex items-center gap-1.5 font-mono">
                                  {c.isPk ? (
                                    <KeyRound className="w-3 h-3 text-amber-500" />
                                  ) : (
                                    <span className="w-3 inline-block" />
                                  )}
                                  {c.name}
                                </span>
                                <span className="font-mono text-[11px] text-[hsl(var(--muted-foreground))]">{c.type}</span>
                              </div>
                            ))}
                            <div className="text-[11px] font-medium text-[hsl(var(--muted-foreground))] flex items-center gap-1.5 pt-1 py-0.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Keys & Constraints ({t.constraints.length})
                            </div>
                            {t.constraints.map((con) => (
                              <div
                                key={con.constraintName}
                                className="flex items-center justify-between pl-4 pr-2 py-0.5 text-[11px] gap-2"
                              >
                                <span className="font-mono truncate">{con.constraintName}</span>
                                <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                                  {con.constraintType.replace('_CONSTRAINT', '').replace('_', ' ')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => toggleGroup('triggers')}
                className="w-full flex items-center justify-between px-2 py-1.5 mt-1 rounded-lg hover:bg-[hsl(var(--muted))]"
              >
                <span className="flex items-center gap-2 font-medium">
                  {expandedGroups.triggers ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  <Zap className="w-4 h-4 text-violet-500" />
                  Triggers
                </span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                  {objects.triggers.length}
                </span>
              </button>
              {expandedGroups.triggers && (
                <div className="pl-6 space-y-1 mt-1">
                  {objects.triggers.map((tr) => (
                    <button
                      key={tr.objectName}
                      onClick={() =>
                        setSelectedDefinition({
                          title: `TRIGGER ${tr.objectName} (ON ${tr.parentTable})`,
                          code: tr.definition || '-- Không có định nghĩa',
                        })
                      }
                      className="w-full text-left px-2 py-1 rounded hover:bg-[hsl(var(--muted))] font-mono text-xs flex items-center justify-between"
                    >
                      <span>{tr.objectName}</span>
                      <span className="text-[10px] text-[hsl(var(--muted-foreground))]">{tr.parentTable}</span>
                    </button>
                  ))}
                </div>
              )}

              {[
                { key: 'views', label: 'Views', icon: Eye, items: objects.views },
                { key: 'functions', label: 'Functions', icon: Code2, items: objects.functions },
                { key: 'procedures', label: 'Stored Procedures', icon: Code2, items: objects.procedures },
              ].map((grp) => {
                const Icon = grp.icon;
                return (
                  <div key={grp.key} className="mt-1">
                    <button
                      onClick={() => toggleGroup(grp.key)}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--muted))]"
                    >
                      <span className="flex items-center gap-2 font-medium text-[hsl(var(--muted-foreground))]">
                        {expandedGroups[grp.key] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        <Icon className="w-4 h-4" />
                        {grp.label}
                      </span>
                      <span className="text-xs px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                        {grp.items.length}
                      </span>
                    </button>
                    {expandedGroups[grp.key] && grp.items.length > 0 && (
                      <div className="pl-6 space-y-1 mt-1">
                        {grp.items.map((o) => (
                          <button
                            key={o.objectName}
                            onClick={() =>
                              setSelectedDefinition({
                                title: o.objectName,
                                code: o.definition || '-- Không có định nghĩa',
                              })
                            }
                            className="w-full text-left px-2 py-1 rounded hover:bg-[hsl(var(--muted))] font-mono text-xs"
                          >
                            {o.objectName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="w-1/2 flex flex-col bg-[hsl(var(--muted)/0.15)]">
              {selectedDefinition ? (
                <>
                  <div className="px-4 py-2.5 border-b font-mono text-xs font-semibold">{selectedDefinition.title}</div>
                  <pre className="flex-1 p-4 overflow-auto text-xs font-mono leading-relaxed">{selectedDefinition.code}</pre>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-[hsl(var(--muted-foreground))]">
                  <div className="text-2xl font-mono mb-2 opacity-60">{'{}'}</div>
                  <p className="text-sm">Select an object to view its definition</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
