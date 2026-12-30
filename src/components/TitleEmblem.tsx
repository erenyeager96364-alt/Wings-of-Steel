export function TitleEmblem({ className = '' }: { className?: string }) {
  return (
    <div
      className={`flex items-center gap-3 [@media(min-height:520px)]:flex-col [@media(min-height:520px)]:items-start [@media(min-height:520px)]:gap-0 select-none ${className}`}
    >
      <svg
        width="56"
        height="50"
        viewBox="0 0 64 58"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 w-11 h-10 [@media(min-height:520px)]:mb-2 [@media(min-height:520px)]:w-14 [@media(min-height:520px)]:h-12 md:w-16 md:h-14"
        aria-hidden="true"
      >
        <path
          d="M32 4L56 12V28C56 41.5 45.2 50.8 32 55C18.8 50.8 8 41.5 8 28V12L32 4Z"
          fill="#1b2228"
          stroke="#d99b26"
          strokeWidth="2.5"
        />
        {/* Left & right stylized steel wings */}
        <path
          d="M31 15L14 19L19 25L15 31L27 29L31 35"
          fill="#f3efe6"
        />
        <path
          d="M33 15L50 19L45 25L49 31L37 29L33 35"
          fill="#2f5d4a"
        />
        {/* Crossed ultrahard blades */}
        <path d="M22 44L41 18" stroke="#e4ecf2" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M42 44L23 18" stroke="#b91c1c" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="32" cy="31" r="3" fill="#d99b26" />
      </svg>

      <h1 className="font-display text-4xl [@media(min-height:520px)]:text-5xl md:text-7xl font-extrabold tracking-tight leading-[0.88] text-[#f3efe6] drop-shadow-[0_4px_18px_rgba(0,0,0,0.72)]">
        WINGS OF
        <br />
        <span className="text-[#d99b26]">STEEL</span>
      </h1>
    </div>
  );
}
