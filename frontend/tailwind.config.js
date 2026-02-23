/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'chart-bg': '#1E1E1E',
        'chart-panel': '#252525',
        'chart-border': '#3D3D3D',
        'chart-text': '#B0B0B0',
        'chart-text-bright': '#E0E0E0',
        'bullish': '#26A69A',
        'bearish': '#EF5350',
        'wave-impulse': '#00BCD4',
        'wave-corrective': '#E91E63',
        'wave-alt1': '#FFC107',
        'wave-alt2': '#FF9800',
        'fib-line': '#FFD700',
        'ema8': '#FF6D00',
        'ema20': '#2196F3',
        'ema55': '#9C27B0',
        'sma200': '#FFFFFF',
        'sr-support': '#EF5350',
        'sr-resistance': '#26A69A',
      },
    },
  },
  plugins: [],
};
