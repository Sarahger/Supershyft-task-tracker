import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, ExternalLink, Trash2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import clsx from 'clsx';
import { ResourceIcon, resourceIconTone } from './ResourceIcon';
import { apiErrorMessage, previewMedia, uploaderName } from '../../lib/workVault';
import { workVaultApi } from '../../services/endpoints';
import { toast } from '../ui/Toast';
import type { WorkVaultResource } from '../../types';

export function ResourceGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-1.5">
      {children}
    </div>
  );
}

function ResourceThumb({ resource }: { resource: WorkVaultResource }) {
  const media = previewMedia(resource.file_kind, resource.mime_type, resource.filename);
  const canPreview =
    resource.resource_type === 'file' && (media === 'image' || media === 'video');
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !canPreview) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '80px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [canPreview]);

  useEffect(() => {
    if (!canPreview || !visible || failed) return;
    let active = true;
    let objectUrl: string | null = null;
    void workVaultApi
      .fileBlob(resource.id)
      .then((response) => {
        const mime = resource.mime_type || response.data.type || 'application/octet-stream';
        const created = window.URL.createObjectURL(new Blob([response.data], { type: mime }));
        if (!active) {
          window.URL.revokeObjectURL(created);
          return;
        }
        objectUrl = created;
        setUrl(created);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    };
  }, [canPreview, visible, failed, resource.id, resource.mime_type]);

  const well = resourceIconTone(resource.file_kind).well;

  if (url && !failed && media === 'image') {
    return (
      <div
        ref={rootRef}
        className="mx-auto mb-2 h-9 w-9 rounded-md overflow-hidden bg-dark-muted ring-1 ring-dark-border/60"
      >
        <img
          src={url}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  if (url && !failed && media === 'video') {
    return (
      <div
        ref={rootRef}
        className="mx-auto mb-2 h-9 w-9 rounded-md overflow-hidden bg-dark-muted ring-1 ring-dark-border/60"
      >
        <video
          src={url}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={clsx('mx-auto mb-2 h-9 w-9 rounded-md flex items-center justify-center', well)}
    >
      <ResourceIcon kind={resource.file_kind} />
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
  const openTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraftTitle(resource.title);
  }, [resource.title]);

  useEffect(() => {
    if (!renaming) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [renaming]);

  useEffect(() => () => {
    if (openTimerRef.current != null) window.clearTimeout(openTimerRef.current);
  }, []);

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

  const scheduleOpen = () => {
    if (renaming) return;
    if (openTimerRef.current != null) window.clearTimeout(openTimerRef.current);
    openTimerRef.current = window.setTimeout(() => onOpen(resource), 220);
  };

  const cancelScheduledOpen = () => {
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  };

  const startRename = () => {
    if (!resource.can_edit) return;
    cancelScheduledOpen();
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
      className="min-w-0 rounded-lg px-1.5 py-2.5 text-center hover:bg-dark-hover transition-colors duration-hover"
    >
      <button
        type="button"
        onClick={scheduleOpen}
        className="w-full block"
        aria-label={`Open ${resource.title}`}
      >
        <ResourceThumb resource={resource} />
      </button>

      {renaming ? (
        <input
          ref={inputRef}
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onBlur={commitRename}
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
          className="w-full text-xs font-medium text-text-primary text-center bg-dark-card border border-dark-border rounded px-1 py-0.5 outline-none focus:border-accent-primary"
          aria-label="Rename file"
        />
      ) : (
        <p
          className="text-xs font-medium text-text-primary truncate cursor-default"
          onClick={scheduleOpen}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            startRename();
          }}
        >
          {resource.title}
        </p>
      )}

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
        <div key={i} className="h-[96px] rounded-lg bg-dark-muted animate-pulse" />
      ))}
    </ResourceGrid>
  );
}
