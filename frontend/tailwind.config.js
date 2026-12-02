/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        maroon: {
          primary: '#7D071B',
          deep: '#5C0313',
          sidebar: '#6E0618',
          light: '#A1152E',
          velvet: '#4B020E',
        },
        gold: {
          yellow: '#F4B942',
          premium: '#D4982A',
          soft: '#FFF0C7',
          amber: '#E09F24',
          champagne: '#FFEBA3',
          bronze: '#8F5910',
        },
        ivory: {
          main: '#FAF5EB',
          warm: '#FFF9EC',
          card: '#FFFFFF',
          border: '#E6D6B8',
          parchment: '#F8E9C8',
        },
        ink: {
          primary: '#261816',
          secondary: '#6B584F',
        },
        status: {
          success: '#15803D',
          warning: '#C8780A',
          error: '#B91C1C',
        },
        pastel: {
          peach: '#FDECE8',
          cream: '#FDF4E3',
          lavender: '#F0EEFC',
          green: '#E7F6EC',
          blue: '#EAF3FB',
        },
      },
      fontFamily: {
        brand: ['"Playfair Display"', '"Cormorant Garamond"', 'Georgia', 'serif'],
        display: ['"Cormorant Garamond"', '"Playfair Display"', 'Georgia', 'serif'],
        cinzel: ['Cinzel', '"Playfair Display"', 'Georgia', 'serif'],
        heading: ['"Plus Jakarta Sans"', '"Noto Sans Tamil"', '"Noto Sans Devanagari"', 'sans-serif'],
        sans: [
          'Manrope',
          '"Noto Sans Tamil"',
          '"Noto Sans Devanagari"',
          '"Noto Sans Telugu"',
          '"Noto Sans Kannada"',
          '"Noto Sans Malayalam"',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        card: '20px',
        input: '12px',
      },
      boxShadow: {
        card: '0 4px 18px -4px rgba(101, 0, 25, 0.08), 0 1px 4px 0 rgba(168, 120, 32, 0.08)',
        banner: '0 10px 28px -6px rgba(110, 6, 24, 0.30)',
        luxury: '0 0 0 1px rgba(212, 152, 42, 0.32), 0 18px 42px -10px rgba(101, 0, 25, 0.18), 0 4px 14px rgba(212, 152, 42, 0.14)',
      },
    },
  },
  plugins: [],
};
