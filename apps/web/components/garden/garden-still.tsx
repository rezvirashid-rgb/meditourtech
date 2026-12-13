import { Bloom } from '@/components/journey';

/** The garden as a still illustration: shown first, and kept for reduced motion, data saver and older devices. */
const SKY = [
  ['#0A1F28', '#2C7C7B'], ['#103440', '#4A9C94'], ['#1F666C', '#8FCDBF'], ['#3F9492', '#F0CDB8'],
  ['#63B3AC', '#F6DFCB'], ['#76C3BC', '#DDF1EA'], ['#8BCDBD', '#E6F3E4'], ['#98D9CE', '#FFF0DB'],
];
const FLOWERS = [[90, 548, 1], [210, 520, 0.7], [330, 566, 1.1], [1010, 556, 1], [1130, 522, 0.75], [1260, 552, 1.15], [1380, 530, 0.8], [470, 588, 0.8], [880, 590, 0.75]];

export function GardenStill({ stop, side = 0 }: { stop: number; side?: -1 | 0 | 1 }) {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-navy">
      {SKY.map(([top, low], i) => (
        <div key={i} className="still-fade absolute inset-0" style={{ opacity: i <= stop ? 1 : 0, background: `linear-gradient(${top}, ${low} 72%)` }} />
      ))}
      <div className="absolute left-1/2 top-[16%] w-[min(62vw,44vh)] -translate-x-1/2 md:top-[14%]" style={{ marginLeft: `${side * 24}vw` }}>
        <Bloom progress={0.35 + (stop / 7) * 0.65} className="w-full" />
      </div>
      <svg viewBox="0 0 1440 640" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 h-[62%] w-full">
        <path d="M0 420C240 340 420 400 660 380s470-90 780 0v260H0z" fill="#2B7F73" opacity=".55" />
        <path d="M0 490c260-70 470 10 720-12s480-60 720 4v158H0z" fill="#1F6A5E" />
        <path d="M640 640C700 560 780 540 730 486c-18-20-8-34 4-44" fill="none" stroke="#8DF0DF" strokeWidth="9" strokeLinecap="round" opacity=".85" />
        {FLOWERS.map(([x, y, s], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s * (0.6 + Math.min(1, stop / 3) * 0.4)})`}>
            <path d="M0 0V64" stroke="#12463F" strokeWidth="3" />
            {[0, 90, 180, 270].map((r) => <path key={r} transform={`rotate(${r})`} d="M0 0C13-10 13-26 0-36C-13-26-13-10 0 0Z" fill={i % 3 === 1 ? '#FFD2C6' : i % 3 === 2 ? '#8FE0D3' : '#fff'} opacity=".95" />)}
            <circle r="5" fill="#F2765E" />
          </g>
        ))}
        <circle cx="706" cy="560" r="9" fill="#FF8A70" /><circle cx="736" cy="548" r="9" fill="#A5FFF0" />
      </svg>
    </div>
  );
}
