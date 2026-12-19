import { Moon, Sun } from 'lucide-react';

interface ThemeSliderToggleProps {
  theme: 'dark' | 'light';
  onToggle: () => void;
}

export function ThemeSliderToggle({ theme, onToggle }: ThemeSliderToggleProps) {
  const isLight = theme === 'light';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={`Switch to ${isLight ? 'dark' : 'light'} mode`}
      title={`Switch to ${isLight ? 'dark' : 'light'} mode`}
      onClick={onToggle}
      className="h-8 w-16 rounded-full p-1 border relative flex items-center justify-between cursor-pointer shrink-0 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{
        background: isLight ? '#E2E8F0' : '#18181C',
        borderColor: isLight ? '#CBD5E1' : 'rgba(255,255,255,0.12)',
        boxShadow: isLight
          ? 'inset 0 1px 2px rgba(15,23,42,0.08)'
          : 'inset 0 1px 2px rgba(0,0,0,0.45)',
      }}
    >
      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full flex items-center justify-center z-10 transition-colors duration-200 ${
          !isLight ? 'text-[#0C0E12]' : 'text-[#64748B]'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
      </span>

      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full flex items-center justify-center z-10 transition-colors duration-200 ${
          isLight ? 'text-[#0F172A]' : 'text-[#64748B]'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
      </span>

      <span
        aria-hidden="true"
        className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full transition-transform duration-200 ease-out ${
          isLight ? 'translate-x-8' : 'translate-x-0'
        }`}
        style={{
          background: isLight ? '#FFFFFF' : '#F1F5F9',
          boxShadow: isLight
            ? '0 1px 3px rgba(15,23,42,0.22)'
            : '0 1px 3px rgba(0,0,0,0.5)',
        }}
      />
    </button>
  );
}
