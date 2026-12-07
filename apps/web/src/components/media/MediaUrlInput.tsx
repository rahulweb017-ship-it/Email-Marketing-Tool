import { useState } from 'react';
import { FileText, Film, FolderOpen, X } from 'lucide-react';
import MediaLibraryModal from './MediaLibraryModal';
import { kindFromUrl } from './mediaKind';
import type { MediaAsset } from '../../api/media';

export type PickedMedia = Pick<MediaAsset, 'url' | 'name' | 'kind' | 'width' | 'height'>;

interface MediaUrlInputProps {
  label?: string;
  value: string;
  /** Called with the link, plus the library file when one was picked or uploaded. */
  onChange: (url: string, asset?: PickedMedia) => void;
  kinds?: MediaAsset['kind'][];
  placeholder?: string;
  /** Shown under the field, e.g. the file name of a picked PDF. */
  fileName?: string;
  compact?: boolean;
}

/**
 * A link field with a "Choose file" button that opens the media library, so users can
 * pick an existing upload or upload a new file instead of pasting a link.
 */
export default function MediaUrlInput({ label, value, onChange, kinds, placeholder = 'https://… or choose a file', fileName, compact }: MediaUrlInputProps) {
  const [open, setOpen] = useState(false);
  const kind = value ? kindFromUrl(value) : null;

  return (
    <div>
      {label && <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</span>}
      <div className="flex gap-2">
        {value && !compact && (
          <div className="h-10 w-10 shrink-0 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex items-center justify-center overflow-hidden">
            {kind === 'image' ? <img src={value} alt="" className="h-full w-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              : kind === 'video' ? <Film className="h-5 w-5 text-gray-400" /> : <FileText className="h-5 w-5 text-gray-400" />}
          </div>
        )}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
        />
        {value && (
          <button type="button" onClick={() => onChange('')} title="Remove"
            className="px-2 text-gray-400 hover:text-red-600"><X className="h-4 w-4" /></button>
        )}
        <button type="button" onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 whitespace-nowrap">
          <FolderOpen className="h-4 w-4" /> Choose file
        </button>
      </div>
      {fileName && <p className="mt-1 text-xs text-gray-500 truncate">{fileName}</p>}
      <MediaLibraryModal isOpen={open} onClose={() => setOpen(false)} kinds={kinds}
        title={kinds?.length === 1 ? `Choose ${{ image: 'an image', video: 'a video', document: 'a document' }[kinds[0]]}` : 'Choose a file'}
        onSelect={(asset) => onChange(asset.url, asset)} />
    </div>
  );
}
