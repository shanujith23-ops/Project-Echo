import React from 'react';

interface EchoLogoProps {
  size?: number;
  className?: string;
}

export const EchoLogo: React.FC<EchoLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="echoGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="10" fill="#0F1629" stroke="url(#echoGrad)" strokeWidth="1.5" />
      {/* Echo concentric resonance arcs */}
      <path
        d="M11 26C11 19.9249 15.9249 15 22 15"
        stroke="#8B5CF6"
        strokeWidth="1.75"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M15.5 26C15.5 22.4101 18.4101 19.5 22 19.5"
        stroke="#22D3EE"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Interconnected organizational memory nodes */}
      <line x1="12" y1="14" x2="21" y2="25" stroke="url(#echoGrad)" strokeWidth="1.4" opacity="0.75" />
      <line x1="21" y1="25" x2="29" y2="16" stroke="url(#echoGrad)" strokeWidth="1.4" opacity="0.75" />
      <line x1="12" y1="14" x2="27" y2="11" stroke="#8B5CF6" strokeWidth="1.2" opacity="0.5" />
      <circle cx="12" cy="14" r="2.7" fill="#8B5CF6" />
      <circle cx="27" cy="11" r="2.3" fill="#A78BFA" />
      <circle cx="29" cy="16" r="2.7" fill="#22D3EE" />
      <circle cx="21" cy="25" r="3.2" fill="#0E1322" stroke="url(#echoGrad)" strokeWidth="2" />
    </svg>
  );
};
