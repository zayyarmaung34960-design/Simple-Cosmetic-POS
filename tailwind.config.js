/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: {
          50: '#FDFCFA',
          100: '#FAF8F5',
          200: '#F2EDE6',
          300: '#E5DDD3',
        },
        plum: {
          50: '#F7F5F8',
          100: '#ECE8EF',
          200: '#D6CEDC',
          700: '#3B3347',
          800: '#2A2433',
          900: '#1E1B24',
          950: '#141118',
        },
        rosegold: {
          50: '#FBF6F3',
          100: '#F4E8E1',
          200: '#E8CFC2',
          300: '#D6B09C',
          400: '#C6977F',
          500: '#B8836B',
          600: '#9E6B54',
          700: '#825541',
        },
      },
      fontFamily: {
        sans: ['"Noto Sans Myanmar"', '"Padauk"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
