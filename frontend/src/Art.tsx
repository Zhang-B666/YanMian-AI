const sequence = (n: number) => Array.from({ length: n }, (_, i) => i);
export function Campus() {
  return (
    <svg
      preserveAspectRatio="xMidYMax meet"
      className="campus"
      aria-hidden="true"
      viewBox="0 0 760 170"
      fill="none"
      stroke="#8b99dc"
      strokeWidth="1"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id="wash" x2="0" y2="1">
          <stop stopColor="#d3dafe" />
          <stop offset="1" stopColor="#f4f6ff" />
        </linearGradient>
        <linearGradient id="trees" x2="0" y2="1">
          <stop stopColor="#dce4ff" />
          <stop offset="1" stopColor="#aab9f0" />
        </linearGradient>
        <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="m0 4 4-4" strokeWidth=".55" />
        </pattern>
        <g id="tree">
          <path
            fill="url(#trees)"
            d="M-2-76Q-8-67-6-63Q-13-55-10-50Q-16-44-12-37Q-19-25-13-19Q-20-8-3-9L4-10Q18-9 12-21Q18-26 10-41Q14-44 8-54Q9-63 2-73Z"
          />
          <path d="M0 0V-65M0-18l9-11m-9-5-6-8m6-3 5-7M0-26l-9-5M0-14l-7-4" />
        </g>
        <g id="bush">
          <path
            fill="#c8d3f9"
            d="M-32 0q-9-6-3-14q-3-7 6-12q-2-8 9-10q4-6 10-3q-1-9 9-10q12-2 16 8q9-1 10 9q10 1 9 12q9 9 1 20Z"
          />
          <path d="M0-41V6M0-23l-13-8m13 19 19-17m-36 11 17 9m9-10v-13" />
        </g>
        <g id="window">
          <rect width="9" height="18" fill="#b5c1f3" />
          <path d="M4.5 0v18M0 6h9M-1 19h11" />
        </g>
        <g id="wing">
          <path fill="#e4e9ff" d="M0 166V96l18-11h136v81Z" />
          <path fill="url(#hatch)" d="M-3 96l22-13h137v13Z" />
          <path
            fill="#d4dcfc"
            d="M-4 96h160v5H-4zM0 128h156v4H0zM0 154h156v5H0z"
          />
          {sequence(9).map((i) => (
            <g key={i}>
              <use href="#window" x={7 + i * 16} y="106" />
              <use href="#window" x={7 + i * 16} y="134" />
            </g>
          ))}
          <path
            fill="#eef1ff"
            d="M17 163V89h48v74Zm-3-74V84l27-9 27 9v5ZM17 93h48m-48 34h48"
          />
          {[22, 36, 50].map((x) => (
            <g key={x}>
              <use href="#window" x={x} y="102" />
              <use href="#window" x={x} y="132" />
            </g>
          ))}
        </g>
      </defs>
      <g opacity=".55" stroke="#b7c5f5">
        <path d="M93 105h86m-54-4q2-9 19-8q12-20 29-10q16-1 23 12h22m-16 6h42M505 46h56m-38-4h8q9-15 24-11q12-21 30 1q16-1 19 9h19m-39 6h63M276 64h40m-80-6h39m419 38h53" />
        <path
          fill="#e6ebff"
          d="M64 165v-33h43v-9h43v-10h30v17h18V98h18v16h21V87h23v44h363V105h30V85h28v32h61v48Z"
        />
      </g>
      <g stroke="#7684ce" strokeWidth="1.5">
        <path d="M269 38q6-1 9 5q1-7 9-9m10-10q5 0 7 4q2-5 8-6m16 22q4-1 6 3q2-4 6-5m261 31q5-1 7 3q1-5 7-6" />
      </g>
      <g opacity=".6">
        {[130, 171, 228, 591, 664, 715].map((x, i) => (
          <use
            key={x}
            href="#bush"
            transform={
              "translate(" + x + " 163) scale(" + (1 + (i % 3) * 0.21) + ")"
            }
          />
        ))}
      </g>
      <use href="#wing" x="219" />
      <use href="#wing" transform="translate(623 0) scale(-1 1)" />
      <g transform="translate(421 0)">
        <path fill="#eaf0ff" d="M-54 102V68H54v34Z" />
        <path d="M0 23V7m0 3q6-4 15 0v7q-9-4-15 0" fill="#a7b4f5" />
        <path fill="#d7dffd" d="M-7 34V23H7v11m-16-10 9-6 9 6Z" />
        <path fill="url(#wash)" d="M-50 68Q-47 38-8 32h16q39 6 42 36Z" />
        {[-39, -27, -14, 0, 14, 27, 39].map((x) => (
          <path
            key={x}
            d={"M" + x + " 68 Q" + x * 0.95 + " 42 " + x * 0.16 + " 32"}
          />
        ))}
        <path d="M-52 65h104v4H-52zM-54 70h108v4H-54Z" fill="#c6cff7" />
        {sequence(11).map((i) => (
          <path
            key={i}
            d={"M" + (i * 9 - 47) + " 76h4v14h-4Z"}
            fill="#aebbef"
          />
        ))}
        <path fill="#b1bfee" d="M-81 100H81v60H-81Z" />
        <path
          fill="#e8eeff"
          d="M-87 99 0 70l87 29v5H-87Zm11 0L0 75l76 24ZM-82 104h164v5H-82Z"
        />
        <path d="M-56 96 0 79l56 17Z" fill="url(#hatch)" opacity=".7" />
        <circle cy="89" r="7" fill="#edf1ff" />
        <path d="M0 85v4l3 2" />
        {sequence(7).map((i) => (
          <path
            key={i}
            fill="#8f9fda"
            d={"M" + (i * 20 - 65) + " 155v-27a5 5 0 0 1 10 0v27Z"}
          />
        ))}
        {sequence(8).map((i) => (
          <g
            key={i}
            transform={"translate(" + (i * 20 - 70) + " 109)"}
            fill="#f2f5ff"
          >
            <path d="M-6 0H6v4H-6zM-4 4h8l1 41H-5ZM-7 45H7v4H-7z" />
            <path d="M2 6v37m-4-37v37" opacity=".45" />
          </g>
        ))}
        <path
          fill="#e4eaff"
          d="M-86 158H86v4H-86Zm-6 4H92v4H-92Zm-5 4H97v4H-97Z"
        />
      </g>
      {[191, 218, 260, 304, 537, 578, 634, 670].map((x, i) => (
        <use
          key={x}
          href="#tree"
          transform={
            "translate(" +
            x +
            " 170) scale(" +
            (i % 3 === 1 ? 1.35 : i % 3 === 2 ? 1.07 : 0.84) +
            ")"
          }
        />
      ))}
      {[43, 100, 155, 240, 285, 330, 515, 601, 643, 708, 745].map((x, i) => (
        <use
          key={x}
          href="#bush"
          transform={
            "translate(" +
            x +
            " 180) scale(" +
            (i % 3 === 1 ? 0.8 : i % 3 === 2 ? 0.65 : 1.1) +
            ")"
          }
        />
      ))}
    </svg>
  );
}
export function Folder() {
  return (
    <svg
      className="folder"
      viewBox="0 0 130 104"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="back" x2=".4" y2="1">
          <stop stopColor="#a9b5ff" />
          <stop offset="1" stopColor="#5456da" />
        </linearGradient>
        <linearGradient id="face" x1=".3" x2=".6" y2="1">
          <stop stopColor="#9aa8ff" />
          <stop offset="1" stopColor="#6364ed" />
        </linearGradient>
      </defs>
      <ellipse cx="66" cy="91" rx="48" ry="5" fill="#dfe3ff" />
      <path
        d="M23 82 16 32q0-6 6-6h24l8 7h47q5 0 5 6l-1 44q0 6-7 6H30q-6 0-7-7"
        fill="url(#back)"
      />
      <rect
        x="41"
        y="9"
        width="56"
        height="66"
        rx="5"
        transform="rotate(10 41 9)"
        fill="#e3e7ff"
        stroke="#c5cdff"
      />
      <g transform="rotate(-7 60 48)">
        <rect
          x="34"
          y="15"
          width="58"
          height="65"
          rx="5"
          fill="white"
          stroke="#c5ceff"
        />
        <path
          d="M45 26h19m-19 7h36m-36 7h31"
          stroke="#c7d1ff"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M26 51q-.2-6 6-6h77q6 0 5 6l-8 34q-1 5-7 5H32q-6 0-6-6Z"
        fill="url(#face)"
        stroke="#abb9ff"
      />
      <path
        d="M67 78V57m-9 9 9-9 9 9"
        stroke="white"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m110 15 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM11 60l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5Z"
        fill="#aeb8fc"
      />
    </svg>
  );
}
