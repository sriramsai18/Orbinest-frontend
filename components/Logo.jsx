/**
 * The Orbinest° logo from the brand sheet: three orbits, the disc, the wordmark.
 * It belongs in the footer. Everywhere else on the site the name is plain text.
 */
export default function Logo({ className }) {
  return (
    <svg viewBox="40 40 1680 470" className={className} role="img" aria-label="Orbinest°">
      <defs>
        <linearGradient id="logo-disc" x1=".25" y1="0" x2=".75" y2="1"><stop offset="0" stopColor="#ffb416" /><stop offset=".5" stopColor="#fb9106" /><stop offset="1" stopColor="#ec6a00" /></linearGradient>
      </defs>
      <g fill="none" stroke="#e8920f" strokeWidth="5">
        <ellipse cx="266" cy="207" rx="168" ry="147" transform="rotate(10 266 207)" />
        <ellipse cx="203" cy="300" rx="143" ry="121" transform="rotate(-22 203 300)" />
        <ellipse cx="222" cy="363" rx="139" ry="127" />
      </g>
      <circle cx="332" cy="294" r="113" fill="url(#logo-disc)" />
      <g fill="none" stroke="currentColor" strokeWidth="8.5" strokeMiterlimit="2" transform="translate(590 216) scale(1.02)">
        <path d="M2 50a45 50 0 1 0 90 0a45 50 0 1 0-90 0M170 100V0h26a27 27 0 0 1 0 54h-26M201 54L236 100M306 0h25a23.5 23.5 0 0 1 0 47h-25M306 47h30a26.5 26.5 0 0 1 0 53h-30V0M449 0V100M538 100V0L605 100V0M741 0H686V100H741M686 48H733M872 11C863 3 855 0 846 0C830 0 820 10 820 24C820 41 834 46 848 50.5C862 55 874 60 874 77C874 92 862 100 846 100C835 100 826 96 817 88M941 0H1009M975 0V100" />
        <circle cx="1072" cy="-32" r="15" stroke="#f9a010" strokeWidth="10" />
      </g>
    </svg>
  );
}
