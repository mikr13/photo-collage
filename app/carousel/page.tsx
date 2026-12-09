import type { Metadata } from 'next';
import CarouselApp from '@/components/CarouselApp';

export const metadata: Metadata = {
  title: 'Seamless photo carousel maker',
  description: 'Arrange photos across a continuous panorama, preview every swipe and export numbered slides. Free, with all photo processing on your device.',
  alternates: { canonical: '/carousel' },
};

export default function CarouselPage() { return <CarouselApp />; }
