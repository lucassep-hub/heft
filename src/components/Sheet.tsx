import type { ReactNode } from 'react';

export function Sheet({
  title, onClose, children, full = false, footer,
}: {
  title?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  full?: boolean;
  footer?: ReactNode;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className={`sheet ${full ? 'sheet-full' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <div className="sheet-title">{title}</div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">Close</button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}
