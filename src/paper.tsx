// A small stationery still life. Pure vector shapes stay sharp on offline and high-DPI displays.
export function Paper() {
  return (
    <svg class="paper" viewBox="0 0 482 324" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="folder" x1="0" x2=".75" y1="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stop-color="#ff874a" />
          <stop offset="1" stop-color="#f14d20" />
        </linearGradient>
        <linearGradient id="sheet" x1=".1" y1=".2" x2=".8" y2="1" gradientUnits="objectBoundingBox">
          <stop stop-color="#fff" />
          <stop offset="1" stop-color="#faf8f0" />
        </linearGradient>
        <filter id="lift" x="-50%" y="-40%" width="200%" height="220%">
          <feDropShadow dx="0" dy="12" stdDeviation="10" flood-color="#693a16" flood-opacity=".13" />
          <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#693a16" flood-opacity=".14" />
        </filter>
        <pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1.2" r="1" fill="#aa906e" opacity=".32" />
        </pattern>
        <radialGradient id="fade">
          <stop offset=".62" stop-color="#fff" />
          <stop offset="1" stop-color="#fff" stop-opacity="0" />
        </radialGradient>
        <mask id="soft">
          <ellipse cx="230" cy="170" rx="241" ry="160" fill="url(#fade)" />
        </mask>
      </defs>
      <path d="M0 0h482v324H0z" fill="url(#dots)" mask="url(#soft)" />
      <g transform="translate(65 94) rotate(-13 109 70)" filter="url(#lift)">
        <rect x="1" y="8" width="210" height="149" rx="15" fill="#c4401d" />
        <rect
          x="0"
          y="4"
          width="210"
          height="149"
          rx="15"
          fill="#fff4e8"
          stroke="#eda68a"
          stroke-width="1.6"
        />
        <rect width="210" height="149" rx="15" fill="url(#folder)" />
        <path d="M1 25q-1-23 16-24h171" stroke="#ffb893" stroke-width="2" />
        <rect
          x="18"
          y="18"
          width="174"
          height="112"
          rx="6"
          stroke="white"
          stroke-width="1.4"
          opacity=".55"
        />
        <path d="M75 44a32 32 0 1 0 32 32H75Z" fill="#fff5db" />
        <path d="M81 38a32 32 0 0 1 32 32H81Z" fill="#ffcb9d" />
        <path
          d="M128 59h39m-39 13h23m-23 13h35"
          stroke="#ffe0c3"
          stroke-width="6"
          stroke-linecap="round"
        />
      </g>
      <g transform="translate(212 44) rotate(10 90 112)">
        <g filter="url(#lift)">
          <rect x="4" y="4" width="168" height="222" rx="12" fill="#f3eee3" stroke="#d6cfc5" />
          <rect width="168" height="222" rx="12" fill="url(#sheet)" stroke="#e2ded7" />
        </g>
        <path d="M25 37h63" stroke="#393833" stroke-width="9" stroke-linecap="round" />
        <path d="M23 56h120" stroke="#ddd9d4" stroke-width="2" />
        {[74, 105, 136, 167].map((y, i) => (
          <g transform={'translate(24 ' + y + ')'}>
            <circle cx="8" cy="7" r="7.8" stroke={i === 1 ? '#fa5930' : '#d4cec3'} stroke-width="2.5" />
            <path
              d={'M32 7 h' + [83, 60, 75, 50][i]}
              stroke="#cbc8c0"
              stroke-width="6"
              stroke-linecap="round"
            />
            {i === 1 && (
              <path
                d="M2 5l8 8 14-22"
                stroke="#f45428"
                stroke-width="4.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            )}
          </g>
        ))}
        <path
          d="M116 19q12-7 15 2l4 22q1 11-7 12-8 1-9-7l-3-26q-1-10 8-11 9-1 10 7l4 21"
          stroke="#8f948f"
          stroke-width="2.9"
          stroke-linecap="round"
          transform="translate(0 -16)"
        />
      </g>
      <g transform="translate(413 118) rotate(32)" filter="url(#lift)">
        <path d="M0 0h19v162l-9.5 25L0 162z" fill="#f0c9a0" />
        <path d="M0 4h19v158l-5-4-5 4-5-4-4 4z" fill="#f6a41a" />
        <path d="M4 14h10v144l-5 4-5-4z" fill="#ffd15e" />
        <path d="M15 14h4v148l-4-4z" fill="#da781b" />
        <path d="M0 16V5q0-6 6-6h7q6 0 6 6v11z" fill="#332f2b" />
        <path d="M0 18h19" stroke="#adaba2" stroke-width="6" />
        <path d="M5 175h9l-4.5 12z" fill="#332f2b" />
      </g>
      <g stroke-linecap="round" stroke-linejoin="round">
        <path
          d="M94 74c5-35 54-46 57-25 4 25-46-1-5-17 19-8 38-5 56 2"
          stroke="#52504b"
          stroke-width="2.1"
          stroke-dasharray="4 6"
        />
        <path d="m194 24 12 12-17 3" stroke="#52504b" stroke-width="2.4" />
        <path d="m54 123-16-4m23-8-10-14M399 80l12-13m-4 26 16-5" stroke="#ef5427" stroke-width="3.4" />
      </g>
    </svg>
  )
}
