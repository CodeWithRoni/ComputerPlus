import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { storePath } from '../lib/routes';

// Picture banners at the top of the homepage. Moves on every 6 seconds; pauses while the pointer or
// keyboard focus is on it, and for visitors who prefer less motion.
export default function HeroSlider({ slides }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  useEffect(() => {
    if (count < 2 || paused || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), 6000);
    return () => clearInterval(timer);
  }, [count, paused]);
  const go = (i) => setIndex((i + count) % count);

  return <section className="hero-slider" aria-roledescription="carousel" aria-label="Featured offers"
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    <div className="hero-slides" style={{ transform: `translateX(-${index * 100}%)` }}>
      {slides.map((slide, i) => {
        const img = <img src={slide.image} alt={slide.alt || `Slide ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} fetchPriority={i === 0 ? 'high' : undefined} />;
        const path = storePath(slide.link);
        const props = { className: 'hero-slide', 'aria-hidden': i !== index, tabIndex: i === index ? undefined : -1 };
        return <div key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} className="hero-slide-wrap">
          {path ? <Link to={path} {...props}>{img}</Link> : slide.link ? <a href={slide.link} {...props}>{img}</a> : <div {...props}>{img}</div>}
        </div>;
      })}
    </div>
    {count > 1 && <>
      <button type="button" className="hero-arrow prev" onClick={() => go(index - 1)} aria-label="Previous slide">‹</button>
      <button type="button" className="hero-arrow next" onClick={() => go(index + 1)} aria-label="Next slide">›</button>
      <div className="hero-dots">{slides.map((_, i) => <button key={i} type="button" className={i === index ? 'on' : ''} aria-label={`Show slide ${i + 1}`} aria-current={i === index} onClick={() => go(i)} />)}</div>
    </>}
  </section>;
}
