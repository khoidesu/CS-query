export default function CoffeeLogo({ className = 'w-8 h-8' }) {
  return (
    <div
      className={`${className} rounded-xl bg-gradient-to-br from-blue-500 via-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/25 shrink-0`}
    >
      <svg viewBox="0 0 32 32" fill="none" className="w-[65%] h-[65%]">
        <ellipse cx="16" cy="9" rx="9" ry="3.5" stroke="white" strokeWidth="2" />
        <path d="M7 9v6c0 1.93 4.03 3.5 9 3.5s9-1.57 9-3.5V9" stroke="white" strokeWidth="2" />
        <path d="M7 15v6c0 1.93 4.03 3.5 9 3.5s9-1.57 9-3.5v-6" stroke="white" strokeWidth="2" />
        <path
          d="M14.5 6.8c1.5 1.1 1.5 3.3 0 4.4"
          stroke="white"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
