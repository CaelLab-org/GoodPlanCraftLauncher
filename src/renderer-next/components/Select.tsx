import { useCallback, useEffect, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange(value: string): void;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  dropdownClassName?: string;
  selectId?: string;
}

export function Select({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  className = '',
  dropdownClassName = '',
  selectId,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((option) => option.value === value) || options[0];

  const toggle = useCallback(() => {
    if (disabled) return;
    setOpen((current) => {
      if (!current && triggerRef.current) {
        const rect = triggerRef.current.getBoundingClientRect();
        const below = window.innerHeight - rect.bottom;
        setOpenUp(below < 220 && rect.top > below);
      }
      return !current;
    });
  }, [disabled]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={`custom-select ${className}`.trim()} data-select-id={selectId} ref={wrapRef}>
      <div
        ref={triggerRef}
        className={`custom-select-trigger${open ? ' active' : ''}`}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            toggle();
          }
        }}
      >
        <span className="custom-select-value">{selected?.label ?? ''}</span>
        <span className="custom-select-arrow icon icon-chevron" />
      </div>
      <div className={`custom-select-dropdown${dropdownClassName ? ` ${dropdownClassName}` : ''}${open ? ' open' : ''}${openUp ? ' open-up' : ''}`}>
        {options.map((option) => (
          <div
            key={option.value}
            className={`custom-select-option${option.value === value ? ' selected' : ''}`}
            data-value={option.value}
            onClick={() => {
              onChange(option.value);
              setOpen(false);
            }}
          >
            {option.label}
          </div>
        ))}
      </div>
    </div>
  );
}
