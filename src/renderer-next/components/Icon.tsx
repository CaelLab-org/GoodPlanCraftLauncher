export function Icon({ name, className = '' }: { name: string; className?: string }) {
  return <span className={`icon icon-${name} ${className}`.trim()} aria-hidden="true" />;
}
