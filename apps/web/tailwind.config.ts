import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const hsl = (v: string) => `hsl(var(${v}) / <alpha-value>)`;
const status = (name: string) => ({ DEFAULT: hsl(`--status-${name}`), fg: hsl(`--status-${name}-fg`) });

const config: Config = {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1.5rem', screens: { '2xl': '1440px' } },
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      colors: {
        border: hsl('--border'),
        input: hsl('--input'),
        ring: hsl('--ring'),
        background: hsl('--background'),
        foreground: hsl('--foreground'),
        primary: { DEFAULT: hsl('--primary'), foreground: hsl('--primary-foreground') },
        secondary: { DEFAULT: hsl('--secondary'), foreground: hsl('--secondary-foreground') },
        destructive: { DEFAULT: hsl('--destructive'), foreground: hsl('--destructive-foreground') },
        muted: { DEFAULT: hsl('--muted'), foreground: hsl('--muted-foreground') },
        accent: { DEFAULT: hsl('--accent'), foreground: hsl('--accent-foreground') },
        popover: { DEFAULT: hsl('--popover'), foreground: hsl('--popover-foreground') },
        card: { DEFAULT: hsl('--card'), foreground: hsl('--card-foreground') },
        sidebar: { DEFAULT: hsl('--sidebar'), foreground: hsl('--sidebar-foreground'), muted: hsl('--sidebar-muted') },
        // Ticket status palette (DEFAULT = solid/accent, fg = AA-contrast text on a 12% tint)
        status: {
          new: status('new'),
          assigned: status('assigned'),
          accepted: status('accepted'),
          progress: status('progress'),
          hold: status('hold'),
          resolved: status('resolved'),
          closed: status('closed'),
          overdue: status('overdue'),
        },
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      keyframes: {
        'accordion-down': { from: { height: '0' }, to: { height: 'var(--radix-accordion-content-height)' } },
        'accordion-up': { from: { height: 'var(--radix-accordion-content-height)' }, to: { height: '0' } },
      },
    },
  },
  plugins: [animate],
};

export default config;
