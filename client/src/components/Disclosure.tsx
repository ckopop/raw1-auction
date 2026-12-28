import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface DisclosureProps {
  title: string;
  meta?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * Clean luxury accordion / dropdown for progressive disclosure.
 * Keeps primary surfaces uncluttered and reveals secondary details on demand.
 */
export function Disclosure({ title, meta, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={`disclosure-box ${open ? 'open' : ''}`}>
      <button
        type="button"
        className="disclosure-trigger"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="disclosure-title">{title}</span>
        <span className="disclosure-right">
          {meta && <span className="disclosure-meta">{meta}</span>}
          <ChevronDown size={15} className={`disclosure-chevron ${open ? 'rotated' : ''}`} />
        </span>
      </button>
      {open && <div className="disclosure-panel">{children}</div>}
    </div>
  );
}
