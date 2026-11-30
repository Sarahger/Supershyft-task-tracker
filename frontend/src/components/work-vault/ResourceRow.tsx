import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import clsx from 'clsx';
import { ResourceIcon, resourceIconTone } from './ResourceIcon';
import {
  buildListingPreview,
  listingPreviewKind,
  loadListingPreview,
  peekListingPreview,
  withPreviewSlot,
  type ListingPreview,
} from './listingPreview';
import { apiErrorMessage, uploaderName } from '../../lib/workVault';
import { workVaultApi } from '../../services/endpoints';
import { toast } from '../ui/Toast';
import type { WorkVaultResource } from '../../types';

export function ResourceGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      {children}
    </div>
  );
}

function PreviewFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx('relative aspect-[4/3] w-full overflow-hidden rounded-lg ring-1 ring-dark-border/70', className)}>
      {children}
    </div>
  );
}

function DocumentPage({ children }: { children: ReactNode }) {
  return (
    <PreviewFrame className="bg-dark-muted">
      <div className="absolute inset-x-[10%] top-2.5 bottom-0 overflow-hidden bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
        {children}
      </div>
    </PreviewFrame>
  );
}

function IconTile({ resource }: { resource: WorkVaultResource }) {
  return (
    <PreviewFrame className={clsx('flex items-center justify-center', resourceIconTone(resource.file_kind).well)}>
      <span className="inline-flex scale-[1.8]">
        <ResourceIcon kind={resource.file_kind} />
      </span>
    </PreviewFrame>
  );
}

function SheetPreview({ rows }: { rows: string[][] }) {
  return (
    <table className="w-full border-collapse text-[7px] leading-tight text-neutral-800">
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex} className="max-w-[4.5rem] truncate border border-neutral-200 px-0.5 py-px">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResourceThumb({ resource }: { resource: WorkVaultResource }) {
  const kind = listingPreviewKind(resource);
  const cacheKey = `${resource.id}:${resource.updated_at}:${kind}`;
  const cached = kind === 'image' || kind === 'video' || kind === 'none'
    ? undefined
    : peekListingPreview(cacheKey);
  const [visible, setVisible] = useState(false);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [preview, setPreview] = useState<ListingPreview | null>(cached ?? null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'fallback'>(
    kind === 'none' ? 'fallback' : cached ? 'ready' : cached === null ? 'fallback' : 'loading',
  );
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || kind === 'none') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '40px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [kind]);

  useEffect(() => {
    if (kind === 'none') {
      setPhase('fallback');
      return;
    }
    if (!visible) return;
    let active = true;
    let objectUrl: string | null = null;

    if (kind === 'image' || kind === 'video') {
      setMediaUrl(null);
      setPhase('loading');
      void withPreviewSlot(async () => {
        if (!active) return;
        const response = await workVaultApi.fileBlob(resource.id);
        if (!active) return;
        const mime = resource.mime_type || response.data.type || 'application/octet-stream';
        const created = window.URL.createObjectURL(new Blob([response.data], { type: mime }));
        if (!active) {
          window.URL.revokeObjectURL(created);
          return;
        }
        objectUrl = created;
        setMediaUrl(created);
        setPhase('ready');
      }).catch(() => {
        if (active) setPhase('fallback');
      });
    } else {
      const stored = peekListingPreview(cacheKey);
      if (stored !== undefined) {
        setPreview(stored);
        setPhase(stored ? 'ready' : 'fallback');
        return () => {
          active = false;
        };
      }
      setPhase('loading');
      void loadListingPreview(cacheKey, async () => {
        const response = await workVaultApi.fileBlob(resource.id);
        return buildListingPreview(kind, response.data as Blob, {
          filename: resource.filename,
          fileKind: resource.file_kind,
        });
      }).then((result) => {
        if (!active) return;
        setPreview(result);
        setPhase(result ? 'ready' : 'fallback');
      });
    }

    return () => {
      active = false;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    };
  }, [cacheKey, kind, visible, resource.id, resource.file_kind, resource.filename, resource.mime_type]);

  let body: ReactNode;
  if (phase === 'fallback' || (phase === 'ready' && kind !== 'image' && kind !== 'video' && !preview)) {
    body = <IconTile resource={resource} />;
  } else if (kind === 'image' && mediaUrl && phase === 'ready') {
    body = (
      <PreviewFrame className="bg-dark-muted">
        <img src={mediaUrl} alt="" className="h-full w-full object-cover" onError={() => setPhase('fallback')} />
      </PreviewFrame>
    );
  } else if (kind === 'video' && mediaUrl && phase === 'ready') {
    body = (
      <PreviewFrame className="bg-black">
        <video
          src={mediaUrl}
          muted
          playsInline
          preload="metadata"
          className="pointer-events-none h-full w-full object-cover"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            if (video.duration > 0.2) video.currentTime = Math.min(0.4, video.duration / 2);
          }}
          onError={() => setPhase('fallback')}
        />
      </PreviewFrame>
    );
  } else if (preview?.type === 'pdf') {
    body = (
      <DocumentPage>
        <img src={preview.src} alt="" className="h-full w-full object-cover object-top" />
      </DocumentPage>
    );
  } else if (preview?.type === 'sheet') {
    body = (
      <DocumentPage>
        <SheetPreview rows={preview.rows} />
      </DocumentPage>
    );
  } else if (preview?.type === 'text') {
    body = (
      <DocumentPage>
        <p
          className={clsx(
            'whitespace-pre-wrap break-words text-neutral-800',
            preview.variant === 'code' && 'p-1.5 font-mono text-[6.5px] leading-tight',
            preview.variant === 'doc' && 'p-1.5 font-sans text-[7.5px] leading-[1.35]',
            preview.variant === 'slide' && 'px-2 pt-3 text-center font-sans text-[9px] leading-snug',
          )}
        >
          {preview.text}
        </p>
      </DocumentPage>
    );
  } else if (kind === 'image' || kind === 'video') {
    body = (
      <PreviewFrame className="bg-dark-muted">
        <div className="h-full w-full animate-pulse bg-black/5" />
      </PreviewFrame>
    );
  } else {
    body = (
      <DocumentPage>
        <div className="h-full w-full animate-pulse bg-neutral-100" />
      </DocumentPage>
    );
  }

  return (
    <div ref={rootRef} className="mb-2">
      {body}
    </div>
  );
}

export function ResourceRow({
  resource,
  onOpen,
}: {
  resource: WorkVaultResource;
  onOpen: (resource: WorkVaultResource) => void;
}) {
  const qc = useQueryClient();
  const name = uploaderName(resource.uploaded_by);
  const date = format(parseISO(resource.created_at), 'MMM d');
  const subtitle = resource.http_method && resource.url
    ? `${resource.http_method} ${resource.url}`
    : name;

  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(resource.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftTitle(resource.title);
  }, [resource.title]);

  useEffect(() => {
    if (!renaming) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [renaming]);

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const renameMutation = useMutation({
    mutationFn: (title: string) => workVaultApi.update(resource.id, { title }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['work-vault'] });
      toast.success('Name updated');
      setRenaming(false);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not rename')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => workVaultApi.remove(resource.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['work-vault'] });
      toast.success('Resource deleted');
    },
    onError: (err) => {
      setConfirmDelete(false);
      toast.error(apiErrorMessage(err, 'Could not delete resource'));
    },
  });

  const startRename = () => {
    if (!resource.can_edit) return;
    setDraftTitle(resource.title);
    setRenaming(true);
    setConfirmDelete(false);
  };

  const commitRename = () => {
    const next = draftTitle.trim();
    if (!next || next === resource.title) {
      setDraftTitle(resource.title);
      setRenaming(false);
      return;
    }
    renameMutation.mutate(next);
  };

  const handleDownload = () => {
    if (resource.resource_type === 'file') {
      void workVaultApi.download(resource.id, resource.filename || resource.title);
      return;
    }
    const target = resource.url?.trim();
    if (!target) {
      toast.error('No link available');
      return;
    }
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      void navigator.clipboard.writeText(target).then(
        () => toast.success('Copied'),
        () => toast.error('Could not copy'),
      );
    }
  };

  return (
    <div
      title={`${resource.title} · ${subtitle} · ${date}`}
      className="min-w-0 rounded-xl px-1.5 py-2 text-center hover:bg-dark-hover transition-colors duration-hover"
    >
      <button
        type="button"
        onClick={() => {
          if (!renaming) onOpen(resource);
        }}
        className="w-full block"
        aria-label={`Open ${resource.title}`}
      >
        <ResourceThumb resource={resource} />
      </button>

      <div className="flex items-center gap-1 min-w-0">
        <ResourceIcon kind={resource.file_kind} />
        {renaming ? (
          <input
            ref={inputRef}
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitRename}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitRename();
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setDraftTitle(resource.title);
                setRenaming(false);
              }
            }}
            disabled={renameMutation.isPending}
            className="min-w-0 flex-1 text-xs font-medium text-text-primary text-center bg-dark-card border border-dark-border rounded px-1 py-0.5 outline-none focus:border-accent-primary"
            aria-label="Rename file"
          />
        ) : (
          <button
            type="button"
            onClick={() => onOpen(resource)}
            className="min-w-0 flex-1 truncate text-left text-xs font-medium text-text-primary"
          >
            {resource.title}
          </button>
        )}
      </div>

      <div className="flex items-center justify-center gap-0.5 mt-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDownload();
          }}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-dark-muted transition-colors"
          aria-label={resource.resource_type === 'file' ? `Download ${resource.title}` : `Open ${resource.title}`}
          title={resource.resource_type === 'file' ? 'Download' : 'Open'}
        >
          {resource.resource_type === 'file' ? (
            <Download className="h-3.5 w-3.5" />
          ) : (
            <ExternalLink className="h-3.5 w-3.5" />
          )}
        </button>
        {resource.can_edit ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              startRename();
            }}
            className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-dark-muted transition-colors"
            aria-label={`Rename ${resource.title}`}
            title="Rename"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        ) : null}
        {resource.can_delete ? (
          confirmDelete ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                deleteMutation.mutate();
              }}
              disabled={deleteMutation.isPending}
              className="px-1.5 py-0.5 rounded text-2xs font-medium text-red-400 hover:bg-red-500/10 transition-colors"
              aria-label={`Confirm delete ${resource.title}`}
              title="Confirm delete"
            >
              {deleteMutation.isPending ? '…' : 'Yes'}
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDelete(true);
              }}
              className="p-1 rounded text-text-muted hover:text-red-400 hover:bg-dark-muted transition-colors"
              aria-label={`Delete ${resource.title}`}
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )
        ) : null}
      </div>
    </div>
  );
}

export function ResourceGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <ResourceGrid>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-[210px] rounded-xl bg-dark-muted animate-pulse" />
      ))}
    </ResourceGrid>
  );
}
