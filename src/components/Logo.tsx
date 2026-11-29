/** The cairn mark: stacked stones. */
export default function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="logomark">
      <rect width="64" height="64" rx="14" fill="#1d6a86" /><ellipse cx="31" cy="50.2" rx="21" ry="8.5" fill="#14566e" /><ellipse cx="31" cy="49" rx="21" ry="8.5" fill="#cfe3ea" />
      <ellipse cx="33" cy="37.7" rx="16" ry="7" fill="#14566e" /><ellipse cx="33" cy="36.5" rx="16" ry="7" fill="#e8f2f5" /><ellipse cx="31" cy="26.2" rx="11.5" ry="5.8" fill="#14566e" />
      <ellipse cx="31" cy="25" rx="11.5" ry="5.8" fill="#fff" /><ellipse cx="32.5" cy="16.7" rx="6.5" ry="4.4" fill="#14566e" /><ellipse cx="32.5" cy="15.5" rx="6.5" ry="4.4" fill="#f7b955" />
    </svg>
  );
}
