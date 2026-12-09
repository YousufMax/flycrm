import type { Config } from 'tailwindcss';
import path from 'path';

const contentGlob = path
  .join(__dirname, 'src/**/*.{ts,tsx}')
  .replace(/\\/g, '/');

const config: Config = {
  darkMode: 'class',
  content: [contentGlob],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'var(--font-sans)',
          'var(--font-bengali)',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
        mono: [
          'var(--font-sans)',
          'var(--font-bengali)',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        navy: {
          950: '#050814',
          900: '#0a0f1e',
          800: '#11182d',
          700: '#1c2642',
        },
      },
    },
  },
  plugins: [],
};

export default config;
